"use client";

import React, { useEffect, useState } from "react";
import { BookOpen, Calculator, Clock, Play, Pause, RotateCcw, Sparkles, CheckCircle2 } from "lucide-react";

interface CamouflageStudyAppProps {
  onExitCamouflage: () => void;
  sentryActiveInBackground: boolean;
}

const KANJI_CARDS = [
  { kanji: "温", reading: "オン ／ あた（たかい）", example: "温かい言葉・気温を測る", grade: "小3配当" },
  { kanji: "守", reading: "シュ・ス ／ まも（る）", example: "約束を守る・お守り", grade: "小3配当" },
  { kanji: "礼", reading: "レイ・ライ", example: "お礼を言う・礼儀正しい", grade: "小3配当" },
  { kanji: "陽", reading: "ヨウ ／ ひ", example: "太陽の光・陽気な天気", grade: "小3配当" },
  { kanji: "証", reading: "ショウ ／ あかし", example: "証明する・保証書", grade: "小5配当" },
  { kanji: "静", reading: "セイ・ジョウ ／ しず（か）", example: "静かな図書室・冷静", grade: "小4配当" },
];

export default function CamouflageStudyApp({
  onExitCamouflage,
  sentryActiveInBackground,
}: CamouflageStudyAppProps) {
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [kanjiIndex, setKanjiIndex] = useState(0);
  const [showReading, setShowReading] = useState(false);
  const [studyMemo, setStudyMemo] = useState(
    "【今日のめあて】\n・漢字ドリル 24ページ〜25ページをていねいに書く\n・算数のわり算・筆算のたしかめ算をする\n・わからない言葉は国語辞典で調べる"
  );
  const [mathA, setMathA] = useState(24);
  const [mathB, setMathB] = useState(7);
  const [mathAnswer, setMathAnswer] = useState("");
  const [mathFeedback, setMathFeedback] = useState<string | null>(null);

  useEffect(() => {
    const prevTitle = document.title;
    document.title = "StudyNote - 学習タイマー＆漢字・計算ノート";
    return () => {
      document.title = prevTitle;
    };
  }, []);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const secs = String(secondsLeft % 60).padStart(2, "0");
  const currentCard = KANJI_CARDS[kanjiIndex % KANJI_CARDS.length];

  const checkMath = (e: React.FormEvent) => {
    e.preventDefault();
    if (Number(mathAnswer.trim()) === mathA * mathB) {
      setMathFeedback("せいかい！ よくできました ◎");
    } else {
      setMathFeedback(`おしい！ もう一度計算してみよう（ヒント: ${mathA} × ${mathB}）`);
    }
  };

  const nextMath = () => {
    setMathA(Math.floor(Math.random() * 18) + 12);
    setMathB(Math.floor(Math.random() * 8) + 3);
    setMathAnswer("");
    setMathFeedback(null);
  };

  return (
    <div
      data-testid="camouflage-study-screen"
      onDoubleClick={onExitCamouflage}
      className="fixed inset-0 z-[9999] overflow-y-auto bg-[#f4f8fb] text-slate-800 font-sans"
    >
      {/* Innocent GIGA School Tablet Header */}
      <header className="bg-sky-700 text-white shadow-sm">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="bg-white/20 p-1.5 rounded-lg">
              <BookOpen className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold tracking-wide">
                StudyNote まなびノート
              </h1>
              <p className="text-[11px] text-sky-100">
                じしゅうタイマー ＆ 漢字・計算れんしゅう帳
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Subtle disguised indicator: looks like ordinary cloud-autosave badge */}
            <span className="inline-flex items-center gap-1.5 text-xs bg-sky-800/80 px-2.5 py-1 rounded-full text-sky-100">
              <span
                className={`w-2 h-2 rounded-full ${
                  sentryActiveInBackground ? "bg-emerald-400 animate-pulse" : "bg-sky-300"
                }`}
              />
              ノート自動保存オン
            </span>

            {/* Discreet exit button disguised as workbook switcher (also Esc or double-tap works) */}
            <button
              type="button"
              onClick={onExitCamouflage}
              data-testid="exit-camouflage-btn"
              title="ワーク切替 (Esc)"
              className="text-xs bg-white/15 hover:bg-white/25 px-3 py-1.5 rounded-md font-medium transition"
            >
              ワーク切替 (Esc)
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto p-4 sm:p-6 grid grid-cols-1 md:grid-cols-12 gap-5">
        {/* Left Column: Study Timer & Kanji Flashcard */}
        <div className="md:col-span-5 space-y-5">
          {/* Study Timer */}
          <section className="bg-white rounded-2xl border border-sky-100 shadow-sm p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-sky-900 flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-sky-600" />
                集中学習タイマー
              </h2>
              <div className="flex gap-1.5 text-xs">
                {[25, 15, 5].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setTimerRunning(false);
                      setSecondsLeft(m * 60);
                    }}
                    className="px-2 py-0.5 rounded bg-sky-50 hover:bg-sky-100 text-sky-700 font-medium"
                  >
                    {m}分
                  </button>
                ))}
              </div>
            </div>

            <div className="text-center py-4 bg-sky-50/70 rounded-xl border border-sky-100">
              <div className="text-5xl font-mono font-bold text-sky-900 tracking-wider">
                {mins}:{secs}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                しずかに集中して問題にとりくもう
              </p>
            </div>

            <div className="flex items-center justify-center gap-3 mt-4">
              <button
                type="button"
                onClick={() => setTimerRunning((v) => !v)}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-bold shadow-sm transition"
              >
                {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                {timerRunning ? "一時停止" : "スタート"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setTimerRunning(false);
                  setSecondsLeft(25 * 60);
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium transition"
              >
                <RotateCcw className="w-4 h-4" />
                リセット
              </button>
            </div>
          </section>

          {/* Kanji Practice Card */}
          <section className="bg-white rounded-2xl border border-emerald-100 shadow-sm p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-emerald-900 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-emerald-600" />
                今日の漢字れんしゅう
              </h2>
              <span className="text-xs bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded font-medium">
                {currentCard.grade}
              </span>
            </div>

            <div className="flex flex-col items-center justify-center py-5 bg-emerald-50/40 rounded-xl border border-emerald-100">
              <div className="text-6xl font-bold text-slate-800 mb-3">{currentCard.kanji}</div>
              {showReading ? (
                <div className="text-center px-3">
                  <p className="text-sm font-bold text-emerald-800">{currentCard.reading}</p>
                  <p className="text-xs text-slate-600 mt-1">れい：{currentCard.example}</p>
                </div>
              ) : (
                <p className="text-xs text-slate-400">「答えを見る」で読み方を確認</p>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 mt-4">
              <button
                type="button"
                onClick={() => setShowReading((v) => !v)}
                className="flex-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition"
              >
                {showReading ? "読み方をかくす" : "答えを見る"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setKanjiIndex((i) => i + 1);
                  setShowReading(false);
                }}
                className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition"
              >
                つぎの漢字 →
              </button>
            </div>
          </section>
        </div>

        {/* Right Column: Calculation Drill & Free Study Memo */}
        <div className="md:col-span-7 space-y-5">
          {/* Quick Calculation */}
          <section className="bg-white rounded-2xl border border-amber-100 shadow-sm p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-amber-900 flex items-center gap-1.5">
                <Calculator className="w-4 h-4 text-amber-600" />
                計算トレーニング（かけ算・暗算）
              </h2>
              <button
                type="button"
                onClick={nextMath}
                className="text-xs text-amber-700 hover:underline font-medium"
              >
                あたらしい問題
              </button>
            </div>

            <form onSubmit={checkMath} className="flex flex-wrap items-center gap-3">
              <div className="text-2xl font-mono font-bold text-slate-800 bg-amber-50 px-4 py-2 rounded-xl border border-amber-200">
                {mathA} × {mathB} ＝
              </div>
              <input
                type="number"
                value={mathAnswer}
                onChange={(e) => setMathAnswer(e.target.value)}
                placeholder="こたえ"
                className="w-28 px-3 py-2 text-lg font-mono rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-bold transition"
              >
                答えあわせ
              </button>
            </form>

            {mathFeedback && (
              <p className="mt-2.5 text-xs font-bold text-emerald-700 flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" />
                {mathFeedback}
              </p>
            )}
          </section>

          {/* Study Notebook Pad */}
          <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-bold text-slate-800">
                じしゅうメモ・授業ノート（自由記述）
              </h2>
              <span className="text-[11px] text-slate-400">
                文字数: {studyMemo.length}文字
              </span>
            </div>
            <textarea
              rows={9}
              value={studyMemo}
              onChange={(e) => setStudyMemo(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-[#fffef8] p-3.5 text-sm leading-7 text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-400"
              placeholder="授業のめあてや調べたことをメモしよう..."
            />
            <p className="text-[11px] text-slate-400 mt-2 text-right">
              StudyNote GIGA Edition v2.4 — ダブルタップまたは Esc キーでワーク切替
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
