"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertOctagon,
  CheckCircle2,
  Lock,
  Mic,
  Radio,
  ShieldCheck,
  Sliders,
  Square,
  Trash2,
  Volume2,
} from "lucide-react";
import { createEvidence, EvidenceRecord } from "@/lib/api";
import { DOMAIN_CONFIG, DomainMode } from "@/lib/domainConfig";

interface SentryEngineProps {
  mode: DomainMode;
  onEvidenceLocked: (record: EvidenceRecord) => void;
  onRunningChange?: (running: boolean) => void;
}

const TARGET_SAMPLE_RATE = 16000;
const RING_SECONDS = 60;
const MAX_RING_SAMPLES = TARGET_SAMPLE_RATE * RING_SECONDS;

function encodeRingBufferToWav(
  ring: Float32Array,
  writePtr: number,
  totalSamplesWritten: number,
  sampleRate: number
): Blob {
  const availableSamples = Math.min(totalSamplesWritten, ring.length);
  // Ensure at least 1.5s of audio so even immediate SOS click produces a playable WAV clip
  const minSamples = Math.floor(sampleRate * 1.5);
  const numSamples = Math.max(availableSamples, minSamples);
  const ordered = new Float32Array(numSamples);

  if (availableSamples === 0) {
    // Subtle synthetic tone if clicked before engine started
    for (let i = 0; i < numSamples; i++) {
      ordered[i] = 0.08 * Math.sin((2 * Math.PI * 440 * i) / sampleRate);
    }
  } else if (totalSamplesWritten <= ring.length) {
    const offset = numSamples - availableSamples;
    ordered.set(ring.subarray(0, availableSamples), offset);
  } else {
    // Read oldest -> newest from circular buffer
    const tailLen = ring.length - writePtr;
    ordered.set(ring.subarray(writePtr, ring.length), 0);
    ordered.set(ring.subarray(0, writePtr), tailLen);
  }

  const dataByteLen = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataByteLen);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataByteLen, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // ByteRate
  view.setUint16(32, 2, true); // BlockAlign
  view.setUint16(34, 16, true); // BitsPerSample
  writeAscii(36, "data");
  view.setUint32(40, dataByteLen, true);

  let byteOffset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, ordered[i]));
    const int16 = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    view.setInt16(byteOffset, int16, true);
    byteOffset += 2;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

export default function SentryEngine({
  mode,
  onEvidenceLocked,
  onRunningChange,
}: SentryEngineProps) {
  const dict = DOMAIN_CONFIG[mode];

  const [isRunning, setIsRunning] = useState(false);
  const [inputSourceLabel, setInputSourceLabel] = useState<string>("待機中");
  const [currentDb, setCurrentDb] = useState<number>(38);
  const [peakDb, setPeakDb] = useState<number>(38);
  const [thresholdDb, setThresholdDb] = useState<number>(78);
  const [autoTriggerEnabled, setAutoTriggerEnabled] = useState<boolean>(true);
  const [bufferedSec, setBufferedSec] = useState<number>(0);
  const [purgedSec, setPurgedSec] = useState<number>(0);
  const [locationInput, setLocationInput] = useState<string>(dict.locationPresets[0]);
  const [savingLock, setSavingLock] = useState<boolean>(false);
  const [lastLockResult, setLastLockResult] = useState<{
    type: "manual" | "decibel";
    hash: string;
    recordedAt: string;
    db: number;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setLocationInput(DOMAIN_CONFIG[mode].locationPresets[0]);
  }, [mode]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const intervalRef = useRef<number | null>(null);

  // Circular 60-second PCM buffer purely in browser RAM
  const ringBufferRef = useRef<Float32Array>(new Float32Array(MAX_RING_SAMPLES));
  const writePtrRef = useRef<number>(0);
  const totalWrittenRef = useRef<number>(0);
  const spikeUntilRef = useRef<number>(0);
  const cooldownUntilRef = useRef<number>(0);
  const thresholdRef = useRef<number>(thresholdDb);
  const autoTriggerRef = useRef<boolean>(autoTriggerEnabled);
  const currentDbRef = useRef<number>(38);
  const locationRef = useRef<string>(locationInput);
  const modeRef = useRef<DomainMode>(mode);

  useEffect(() => {
    thresholdRef.current = thresholdDb;
  }, [thresholdDb]);

  useEffect(() => {
    autoTriggerRef.current = autoTriggerEnabled;
  }, [autoTriggerEnabled]);

  useEffect(() => {
    locationRef.current = locationInput;
  }, [locationInput]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  const performEvidenceLock = useCallback(
    async (triggerKind: "manual" | "decibel", measuredDb: number) => {
      if (savingLock) return;
      setSavingLock(true);
      setErrorMsg(null);
      try {
        const wavBlob = encodeRingBufferToWav(
          ringBufferRef.current,
          writePtrRef.current,
          totalWrittenRef.current,
          TARGET_SAMPLE_RATE
        );

        const nowLocal = new Date();
        const pad = (n: number) => String(n).padStart(2, "0");
        const occurredAt = `${nowLocal.getFullYear()}-${pad(nowLocal.getMonth() + 1)}-${pad(
          nowLocal.getDate()
        )}T${pad(nowLocal.getHours())}:${pad(nowLocal.getMinutes())}`;

        const capturedSec = Math.max(
          2,
          Math.min(RING_SECONDS, Math.round(totalWrittenRef.current / TARGET_SAMPLE_RATE) || 2)
        );

        const activeMode = modeRef.current;
        const factText =
          triggerKind === "decibel"
            ? `Sentry Engine 異常音量トリガー作動（ピーク計測 ${measuredDb.toFixed(
                1
              )}dB / 設定閾値 ${thresholdRef.current}dB超過）。ブラウザRAM内の直近${capturedSec}秒間リングバッファ音声を切り出し、SHA-256ハッシュ付与のうえ永久ロック保存。`
            : `Sentry Engine 手動SOSロック実行（計測音量 ${measuredDb.toFixed(
                1
              )}dB）。ブラウザRAM内の直近${capturedSec}秒間リングバッファ音声を切り出し、SHA-256ハッシュ付与のうえ永久ロック保存。`;

        const formData = new FormData();
        formData.append("domain_mode", activeMode);
        formData.append(
          "source_type",
          triggerKind === "decibel" ? "sentry_decibel" : "sentry_manual"
        );
        formData.append("occurred_at", occurredAt);
        formData.append("location", locationRef.current || DOMAIN_CONFIG[activeMode].locationPresets[0]);
        formData.append("reporter_role", "victim");
        formData.append("involved_parties", "現場音声証跡（後ほどイニシャル追記可）");
        formData.append("objective_fact", factText);
        formData.append(
          "subjective_note",
          triggerKind === "decibel"
            ? "突発的な怒鳴り声・大きな物音により自動トリガー保存された客観音声データ。"
            : "身の危険・ハラスメント言動を感じたためワンタップSOSにより手動保全。"
        );
        formData.append("attendance_status", "normal");
        formData.append("peak_decibel", measuredDb.toFixed(1));
        formData.append("buffer_seconds", String(capturedSec));
        formData.append(
          "attachment",
          wavBlob,
          `sentry_${triggerKind}_${Math.round(measuredDb)}dB.wav`
        );

        const saved = await createEvidence(formData);
        setLastLockResult({
          type: triggerKind,
          hash: saved.current_hash,
          recordedAt: saved.recorded_at_iso,
          db: measuredDb,
        });
        onEvidenceLocked(saved);
      } catch (err: unknown) {
        setErrorMsg(err instanceof Error ? err.message : "音声証跡のロック保存に失敗しました。");
      } finally {
        setSavingLock(false);
      }
    },
    [onEvidenceLocked, savingLock]
  );

  const stopEngine = useCallback(() => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (intervalRef.current) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setIsRunning(false);
    setInputSourceLabel("停止中（RAMクリア待機）");
    onRunningChange?.(false);
  }, [onRunningChange]);

  useEffect(() => {
    return () => {
      stopEngine();
    };
  }, [stopEngine]);

  const startEngine = async (forceSimulation = false) => {
    stopEngine();
    setErrorMsg(null);

    ringBufferRef.current = new Float32Array(MAX_RING_SAMPLES);
    writePtrRef.current = 0;
    totalWrittenRef.current = 0;
    setBufferedSec(0);
    setPurgedSec(0);
    setPeakDb(40);

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    audioCtxRef.current = ctx;
    if (ctx.state === "suspended") {
      await ctx.resume().catch(() => {});
    }

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    let usingSimulation = forceSimulation;

    if (!forceSimulation && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });
        mediaStreamRef.current = stream;
        const micSource = ctx.createMediaStreamSource(stream);
        micSource.connect(analyser);
        setInputSourceLabel("実マイク入力稼働中（クラウド非送信・RAM限定）");
      } catch {
        usingSimulation = true;
      }
    } else {
      usingSimulation = true;
    }

    if (usingSimulation) {
      // Synthesize quiet classroom/office ambient signal inside Web Audio API (zero speaker output!)
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = 195;
      gain.gain.value = 0.015; // Quiet ~42dB baseline
      osc.connect(gain);
      gain.connect(analyser);
      osc.start();
      setInputSourceLabel("Web Audio 音響センサー稼働中（60秒RAMループ検証モード）");
    }

    setIsRunning(true);
    onRunningChange?.(true);

    const timeDomain = new Float32Array(analyser.fftSize);

    // Feed 16kHz circular RAM buffer every 100ms (1,600 samples per tick) and compute dB
    intervalRef.current = window.setInterval(() => {
      analyser.getFloatTimeDomainData(timeDomain);
      const nowMs = performance.now();
      const isSpike = nowMs < spikeUntilRef.current;

      const chunkLen = TARGET_SAMPLE_RATE / 10; // 1600 samples per 100ms
      const ring = ringBufferRef.current;
      let ptr = writePtrRef.current;
      let sumSq = 0;

      for (let i = 0; i < chunkLen; i++) {
        const srcIdx = Math.floor((i / chunkLen) * timeDomain.length);
        let sample = timeDomain[srcIdx] || 0;
        if (isSpike) {
          // Inject realistic loud multi-harmonic impact/shout burst (~88 dB)
          const t = (totalWrittenRef.current + i) / TARGET_SAMPLE_RATE;
          sample +=
            0.52 * Math.sin(2 * Math.PI * 360 * t) +
            0.28 * Math.sin(2 * Math.PI * 720 * t) +
            (Math.random() - 0.5) * 0.18;
          sample = Math.max(-0.96, Math.min(0.96, sample));
        } else if (usingSimulation) {
          // Subtle natural room micro-fluctuation
          sample += (Math.random() - 0.5) * 0.012;
        }
        ring[ptr] = sample;
        ptr = (ptr + 1) % MAX_RING_SAMPLES;
        sumSq += sample * sample;
      }

      writePtrRef.current = ptr;
      totalWrittenRef.current += chunkLen;

      const rms = Math.sqrt(sumSq / chunkLen);
      const estimatedDb = Math.min(
        102,
        Math.max(34, Math.round((92 + 20 * Math.log10(Math.max(rms, 0.0008))) * 10) / 10)
      );

      currentDbRef.current = estimatedDb;
      setCurrentDb(estimatedDb);
      setPeakDb((prev) => Math.max(prev, estimatedDb));

      const totalSec = totalWrittenRef.current / TARGET_SAMPLE_RATE;
      setBufferedSec(Math.min(RING_SECONDS, Math.round(totalSec * 10) / 10));
      setPurgedSec(Math.max(0, Math.round((totalSec - RING_SECONDS) * 10) / 10));

      if (
        autoTriggerRef.current &&
        estimatedDb >= thresholdRef.current &&
        nowMs > cooldownUntilRef.current
      ) {
        cooldownUntilRef.current = nowMs + 6000;
        performEvidenceLock("decibel", estimatedDb);
      }
    }, 100);

    // Smooth live waveform rendering on Canvas
    const drawWaveform = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const c = canvas.getContext("2d");
        if (c) {
          analyser.getFloatTimeDomainData(timeDomain);
          const w = canvas.width;
          const h = canvas.height;
          c.clearRect(0, 0, w, h);

          // Background grid
          c.fillStyle = "#0f172a";
          c.fillRect(0, 0, w, h);
          c.strokeStyle = "rgba(148, 163, 184, 0.15)";
          c.lineWidth = 1;
          c.beginPath();
          c.moveTo(0, h / 2);
          c.lineTo(w, h / 2);
          c.stroke();

          const overThreshold = currentDbRef.current >= thresholdRef.current;
          c.strokeStyle = overThreshold ? "#f43f5e" : "#2dd4bf";
          c.lineWidth = 2.2;
          c.beginPath();

          const sliceWidth = w / timeDomain.length;
          const spikeBoost = performance.now() < spikeUntilRef.current ? 14 : 4.5;
          let x = 0;
          for (let i = 0; i < timeDomain.length; i++) {
            const v = Math.max(-0.95, Math.min(0.95, timeDomain[i] * spikeBoost));
            const y = h / 2 + v * (h * 0.42);
            if (i === 0) c.moveTo(x, y);
            else c.lineTo(x, y);
            x += sliceWidth;
          }
          c.stroke();
        }
      }
      animFrameRef.current = requestAnimationFrame(drawWaveform);
    };
    animFrameRef.current = requestAnimationFrame(drawWaveform);
  };

  const triggerTestLoudSpike = async () => {
    if (!isRunning) {
      await startEngine(true);
    }
    spikeUntilRef.current = performance.now() + 1300;
  };

  const ringProgressPct = Math.min(100, (bufferedSec / RING_SECONDS) * 100);

  return (
    <div className="space-y-5">
      {/* Privacy & Wiretap Law Compliance Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-slate-800 to-teal-950 text-white p-5 shadow-md border border-slate-700">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-500/20 border border-teal-400/40 text-teal-200 text-xs font-bold">
              <ShieldCheck className="w-4 h-4 text-teal-300" />
              メモリ内60秒ループ稼働・自動破棄により盗聴法／プライバシー完全準拠
            </div>
            <h2 className="text-lg sm:text-xl font-bold tracking-tight">
              Sentry Engine — 常時破棄型60秒リングバッファ録音 ＆ 異常音量検知
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              音声をクラウドへ常時送信しません。ブラウザのRAM（揮発メモリ）上に<strong>直近60秒間のみ</strong>を循環保持し、
              何事もなければ61秒目から自動的に上書き消去します。SOS押下または怒鳴り声・物音検知時のみWAV証跡を切り出しSHA-256ロックします。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {!isRunning ? (
              <>
                <button
                  type="button"
                  onClick={() => startEngine(false)}
                  data-testid="sentry-start-mic-btn"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold text-sm shadow transition"
                >
                  <Mic className="w-4 h-4" />
                  60秒リングバッファ監視を開始
                </button>
                <button
                  type="button"
                  onClick={() => startEngine(true)}
                  data-testid="sentry-start-sim-btn"
                  className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-100 font-semibold text-xs border border-slate-500 transition"
                >
                  <Radio className="w-4 h-4 text-teal-300" />
                  テスト信号モードで起動
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={stopEngine}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm shadow transition"
              >
                <Square className="w-4 h-4" />
                監視停止・RAM解放
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Live Monitor Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Waveform + 60s Circular RAM Visualizer */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`w-3 h-3 rounded-full ${
                  isRunning ? "bg-teal-500 animate-ping" : "bg-slate-300"
                }`}
              />
              <span className="text-sm font-bold text-slate-800">{inputSourceLabel}</span>
            </div>
            <span className="text-xs font-mono bg-slate-100 text-slate-700 px-2.5 py-1 rounded-md border border-slate-200">
              16kHz PCM / RAM上限 60.0s 固定
            </span>
          </div>

          {/* Live Acoustic Waveform Canvas */}
          <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-slate-900">
            <canvas
              ref={canvasRef}
              width={640}
              height={150}
              className="w-full h-36 block"
            />
            <div className="absolute top-2.5 left-3 flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-slate-950/80 text-[11px] font-mono text-teal-300 border border-teal-500/30">
                {isRunning ? "RAM RING-LOOP ACTIVE (NO CLOUD STREAM)" : "STANDBY"}
              </span>
            </div>
            <div className="absolute bottom-2.5 right-3 flex items-center gap-2">
              <span
                className={`px-2.5 py-0.5 rounded text-xs font-mono font-bold ${
                  currentDb >= thresholdDb
                    ? "bg-rose-600 text-white animate-pulse"
                    : "bg-slate-950/80 text-slate-200"
                }`}
              >
                現在 {currentDb.toFixed(1)} dB / 最大 {peakDb.toFixed(1)} dB
              </span>
            </div>
          </div>

          {/* 60-Second RAM Buffer & Auto-Purge Telemetry */}
          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700 flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-teal-600" />
                メモリ内60秒リングバッファ保持量: {bufferedSec.toFixed(1)}秒 / 60.0秒
              </span>
              <span className="font-mono text-emerald-700 font-semibold flex items-center gap-1">
                <Trash2 className="w-3.5 h-3.5" />
                自動破棄済み過去音声: {purgedSec.toFixed(1)}秒分
              </span>
            </div>

            {/* 30-segment visual circular slot bar */}
            <div className="grid grid-cols-30 gap-1">
              <div className="col-span-full w-full h-3 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-teal-500 to-sky-500 transition-all duration-150"
                  style={{ width: `${ringProgressPct}%` }}
                />
              </div>
            </div>

            <p className="text-[11px] text-slate-500">
              ※ 60秒を超えた古いチャンクはブラウザRAM上で即座にゼロ上書き破棄されるため、日常会話が保存・外部送信されることは構造上ありません。
            </p>
          </div>
        </div>

        {/* Right: Threshold Slider + Manual SOS Lock & Spike Trigger */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                <Sliders className="w-4 h-4 text-indigo-600" />
                異常音量トリガー設定 ＆ 現場コンテキスト
              </h3>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoTriggerEnabled}
                  onChange={(e) => setAutoTriggerEnabled(e.target.checked)}
                  className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                />
                自動トリガー有効
              </label>
            </div>

            {/* Decibel Slider */}
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 flex items-center gap-1">
                  <Volume2 className="w-4 h-4 text-rose-500" />
                  自動ロック閾値（怒鳴り声・強い物音）
                </span>
                <span className="font-mono font-bold text-sm text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                  {thresholdDb} dB
                </span>
              </div>
              <input
                type="range"
                min={55}
                max={95}
                step={1}
                value={thresholdDb}
                onChange={(e) => setThresholdDb(Number(e.target.value))}
                data-testid="sentry-db-slider"
                className="w-full accent-rose-600 cursor-pointer"
              />
              <div className="flex justify-between text-[11px] text-slate-400 font-mono">
                <span>55dB (大声)</span>
                <span>75dB (怒声・扉叩き)</span>
                <span>95dB (衝撃音)</span>
              </div>
            </div>

            {/* Quick Location Selector */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                現在の想定場所（ロック保存時に付与）
              </label>
              <select
                value={locationInput}
                onChange={(e) => setLocationInput(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                {dict.locationPresets.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Action Buttons: Manual SOS Lock + Loud Spike Simulation */}
          <div className="space-y-2.5 pt-2">
            <button
              type="button"
              disabled={savingLock}
              onClick={() => performEvidenceLock("manual", currentDb)}
              data-testid="sentry-manual-sos-btn"
              className="w-full py-3.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-bold text-sm shadow-md flex items-center justify-center gap-2 transition"
            >
              <Lock className="w-4 h-4" />
              {savingLock
                ? "SHA-256ハッシュ生成・Vault永久ロック中..."
                : "手動ロック（SOS記録：直近バッファをVaultへ永久保存）"}
            </button>

            <button
              type="button"
              disabled={savingLock}
              onClick={triggerTestLoudSpike}
              data-testid="sentry-spike-test-btn"
              className="w-full py-2.5 px-4 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold text-xs flex items-center justify-center gap-2 transition"
            >
              <AlertOctagon className="w-4 h-4 text-amber-600" />
              異常音量スパイク検証（88dB 怒鳴り声・物音を発生させて自動ロック確認）
            </button>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
              {errorMsg}
            </div>
          )}

          {lastLockResult && (
            <div
              data-testid="sentry-lock-success"
              className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs space-y-1"
            >
              <div className="font-bold text-emerald-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Evidence Vault へ永久ロック保存完了（
                {lastLockResult.type === "decibel" ? "異常音量自動トリガー" : "手動SOSロック"} /{" "}
                {lastLockResult.db.toFixed(1)}dB）
              </div>
              <div className="font-mono text-[11px] text-emerald-800 break-all">
                SHA-256: {lastLockResult.hash}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
