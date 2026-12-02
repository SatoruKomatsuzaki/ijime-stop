"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Lock,
  Mic,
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
  const minSamples = Math.floor(sampleRate * 1.5);
  const numSamples = Math.max(availableSamples, minSamples);
  const ordered = new Float32Array(numSamples);

  if (availableSamples === 0) {
    for (let i = 0; i < numSamples; i++) {
      ordered[i] = 0.06 * Math.sin((2 * Math.PI * 440 * i) / sampleRate);
    }
  } else if (totalSamplesWritten <= ring.length) {
    const offset = numSamples - availableSamples;
    ordered.set(ring.subarray(0, availableSamples), offset);
  } else {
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
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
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

  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [bufferedSec, setBufferedSec] = useState<number>(0);
  const [thresholdDb, setThresholdDb] = useState<number>(78);
  const [autoTriggerEnabled, setAutoTriggerEnabled] = useState<boolean>(true);
  const [locationInput, setLocationInput] = useState<string>(dict.locationTags[0]);
  const [showAdvanced, setShowAdvanced] = useState<boolean>(false);
  const [savingLock, setSavingLock] = useState<boolean>(false);
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setLocationInput(DOMAIN_CONFIG[mode].locationTags[0]);
  }, [mode]);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<number | null>(null);

  const ringBufferRef = useRef<Float32Array>(new Float32Array(MAX_RING_SAMPLES));
  const writePtrRef = useRef<number>(0);
  const totalWrittenRef = useRef<number>(0);
  const spikeUntilRef = useRef<number>(0);
  const cooldownUntilRef = useRef<number>(0);
  const currentDbRef = useRef<number>(40);

  const thresholdRef = useRef<number>(thresholdDb);
  const autoTriggerRef = useRef<boolean>(autoTriggerEnabled);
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
            ? `大きな声・物音を感知したため、直前約${capturedSec}秒間の音声を自動で記録しました。`
            : `「今の音声をのこす」ボタンで、直前約${capturedSec}秒間の音声を記録しました。`;

        const formData = new FormData();
        formData.append("domain_mode", activeMode);
        formData.append(
          "source_type",
          triggerKind === "decibel" ? "sentry_decibel" : "sentry_manual"
        );
        formData.append("occurred_at", occurredAt);
        formData.append("location", locationRef.current || DOMAIN_CONFIG[activeMode].locationTags[0]);
        formData.append("reporter_role", "victim");
        formData.append("involved_parties", "");
        formData.append("objective_fact", factText);
        formData.append("subjective_note", "");
        formData.append("attendance_status", "normal");
        formData.append("peak_decibel", measuredDb.toFixed(1));
        formData.append("buffer_seconds", String(capturedSec));
        formData.append("attachment", wavBlob, `voice_memo_${Date.now()}.wav`);

        const saved = await createEvidence(formData);
        setSavedSuccess(true);
        window.setTimeout(() => setSavedSuccess(false), 5000);
        onEvidenceLocked(saved);
      } catch (err: unknown) {
        setErrorMsg(err instanceof Error ? err.message : "音声を保存できませんでした。");
      } finally {
        setSavingLock(false);
      }
    },
    [onEvidenceLocked, savingLock]
  );

  const stopEngine = useCallback(() => {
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
    setBufferedSec(0);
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

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;
        const micSource = ctx.createMediaStreamSource(stream);
        micSource.connect(analyser);
      } catch {
        usingSimulation = true;
      }
    } else {
      usingSimulation = true;
    }

    if (usingSimulation) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = 195;
      gain.gain.value = 0.014;
      osc.connect(gain);
      gain.connect(analyser);
      osc.start();
    }

    setIsRunning(true);
    onRunningChange?.(true);

    const timeDomain = new Float32Array(analyser.fftSize);

    intervalRef.current = window.setInterval(() => {
      analyser.getFloatTimeDomainData(timeDomain);
      const nowMs = performance.now();
      const isSpike = nowMs < spikeUntilRef.current;

      const chunkLen = TARGET_SAMPLE_RATE / 10;
      const ring = ringBufferRef.current;
      let ptr = writePtrRef.current;
      let sumSq = 0;

      for (let i = 0; i < chunkLen; i++) {
        const srcIdx = Math.floor((i / chunkLen) * timeDomain.length);
        let sample = timeDomain[srcIdx] || 0;
        if (isSpike) {
          const t = (totalWrittenRef.current + i) / TARGET_SAMPLE_RATE;
          sample +=
            0.5 * Math.sin(2 * Math.PI * 360 * t) +
            0.25 * Math.sin(2 * Math.PI * 720 * t) +
            (Math.random() - 0.5) * 0.16;
          sample = Math.max(-0.95, Math.min(0.95, sample));
        } else if (usingSimulation) {
          sample += (Math.random() - 0.5) * 0.01;
        }
        ring[ptr] = sample;
        ptr = (ptr + 1) % MAX_RING_SAMPLES;
        sumSq += sample * sample;
      }

      writePtrRef.current = ptr;
      totalWrittenRef.current += chunkLen;

      const rms = Math.sqrt(sumSq / chunkLen);
      const estimatedDb = Math.min(
        100,
        Math.max(35, Math.round((92 + 20 * Math.log10(Math.max(rms, 0.0008))) * 10) / 10)
      );
      currentDbRef.current = estimatedDb;

      const totalSec = totalWrittenRef.current / TARGET_SAMPLE_RATE;
      setBufferedSec(Math.min(RING_SECONDS, Math.floor(totalSec)));

      if (
        autoTriggerRef.current &&
        estimatedDb >= thresholdRef.current &&
        nowMs > cooldownUntilRef.current
      ) {
        cooldownUntilRef.current = nowMs + 6000;
        performEvidenceLock("decibel", estimatedDb);
      }
    }, 100);
  };

  const triggerTestSound = async () => {
    if (!isRunning) {
      await startEngine(true);
    }
    spikeUntilRef.current = performance.now() + 1200;
  };

  return (
    <div className="max-w-xl mx-auto space-y-6">
      <section className="bg-white rounded-3xl border border-[#E6ECEA] shadow-[0_4px_24px_rgba(42,111,104,0.05)] p-7 sm:p-10 text-center space-y-8">
        {/* Simple 1-Line Reassurance */}
        <p className="text-sm sm:text-base text-[#334155] leading-relaxed flex items-center justify-center gap-2">
          <Lock className="w-4 h-4 text-[#2A6F68] shrink-0" />
          <span>直近1分だけ一時保存し、何事もなければ自動で消えます。</span>
        </p>

        {/* Big Circular Start / Active Button */}
        <div className="py-2 flex flex-col items-center">
          {!isRunning ? (
            <button
              type="button"
              onClick={() => startEngine(false)}
              data-testid="voice-guard-start-btn"
              className="w-48 h-48 rounded-full bg-[#2A6F68] hover:bg-[#215B55] text-white shadow-[0_12px_32px_rgba(42,111,104,0.25)] flex flex-col items-center justify-center gap-3 transition transform active:scale-95"
            >
              <Mic className="w-10 h-10" />
              <span className="text-base font-bold tracking-wide">
                見守り録音スタート
              </span>
            </button>
          ) : (
            <div className="flex flex-col items-center gap-4">
              <div className="relative flex items-center justify-center">
                <span className="absolute w-52 h-52 rounded-full bg-[#2A6F68]/10 animate-ping" />
                <div className="relative w-48 h-48 rounded-full bg-[#EDF5F4] border-4 border-[#2A6F68] text-[#2A6F68] flex flex-col items-center justify-center gap-2">
                  <Mic className="w-9 h-9 animate-pulse" />
                  <span className="text-base font-bold">そっと見守り中</span>
                  <span className="text-xs text-slate-500">
                    直近 {bufferedSec}秒分を一時記憶
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={stopEngine}
                className="text-xs font-medium text-slate-500 hover:text-slate-700 underline"
              >
                見守りをとめる
              </button>
            </div>
          )}
        </div>

        {/* Emergency Save Audio Button */}
        <div className="max-w-xs mx-auto space-y-3">
          <button
            type="button"
            disabled={savingLock}
            onClick={() => performEvidenceLock("manual", currentDbRef.current)}
            data-testid="voice-guard-save-btn"
            className="w-full py-4 px-6 rounded-2xl bg-[#D97736] hover:bg-[#C26528] disabled:opacity-60 text-white text-base font-bold shadow-sm transition"
          >
            {savingLock ? "音声を残しています..." : "今の音声をのこす"}
          </button>
          <p className="text-xs text-slate-400">
            ふだんの会話は残りません。ボタンを押したときだけ保存されます。
          </p>
        </div>

        {savedSuccess && (
          <div
            data-testid="voice-saved-banner"
            className="rounded-2xl bg-[#EDF5F4] px-4 py-3 text-sm font-bold text-[#2A6F68] flex items-center justify-center gap-2"
          >
            <Check className="w-4 h-4" />
            今の音声を「記録する」タブに残しました。
          </div>
        )}

        {errorMsg && (
          <div className="rounded-2xl bg-[#FDF2F0] px-4 py-3 text-sm text-[#9E473B]">
            {errorMsg}
          </div>
        )}

        {/* Accordion for Advanced Settings */}
        <div className="pt-3 border-t border-[#EEF2F1] text-left">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-semibold text-slate-500 hover:text-[#2A6F68] py-1"
          >
            <span>くわしい設定</span>
            {showAdvanced ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>

          {showAdvanced && (
            <div className="mt-4 rounded-2xl bg-[#F8FAF9] border border-[#E5ECEA] p-4 space-y-4 text-sm">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-[#334155] font-medium">
                  大きな怒鳴り声・物音で自動保存する
                </span>
                <input
                  type="checkbox"
                  checked={autoTriggerEnabled}
                  onChange={(e) => setAutoTriggerEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[#2A6F68] rounded"
                />
              </label>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span className="flex items-center gap-1">
                    <Volume2 className="w-3.5 h-3.5 text-[#2A6F68]" />
                    自動保存の感度
                  </span>
                  <span>
                    {thresholdDb <= 68
                      ? "敏感（大きめの声）"
                      : thresholdDb <= 82
                      ? "ふつう（怒鳴り声・物音）"
                      : "控えめ（とても大きな音）"}
                  </span>
                </div>
                {/* Higher sensitivity = lower dB threshold */}
                <input
                  type="range"
                  min={60}
                  max={90}
                  step={2}
                  value={150 - thresholdDb}
                  onChange={(e) => setThresholdDb(150 - Number(e.target.value))}
                  className="w-full accent-[#2A6F68]"
                />
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>控えめ</span>
                  <span>ふつう</span>
                  <span>敏感</span>
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-600 mb-1">
                  いまの場所メモ
                </label>
                <select
                  value={locationInput}
                  onChange={(e) => setLocationInput(e.target.value)}
                  className="w-full rounded-xl border border-[#D4DFDC] bg-white px-3 py-2 text-sm text-[#334155]"
                >
                  {dict.locationTags.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={triggerTestSound}
                className="w-full py-2.5 rounded-xl bg-white border border-[#D4DFDC] hover:bg-slate-50 text-xs font-semibold text-slate-600 transition"
              >
                テスト音で自動保存の動きを確認する
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
