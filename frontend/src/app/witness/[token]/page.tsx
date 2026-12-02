"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Check, HeartHandshake, Lock } from "lucide-react";
import IijimeLogo from "@/components/IijimeLogo";
import {
  fetchWitnessInvitePublic,
  submitWitnessInviteMemo,
  WitnessInvitePublicInfo,
} from "@/lib/api";
import { DOMAIN_CONFIG } from "@/lib/domainConfig";

type WhenChoice = "today" | "yesterday" | "custom";

function toLocalDatetimeValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export default function WitnessSubmitPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token || "";

  const [info, setInfo] = useState<WitnessInvitePublicInfo | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [whenChoice, setWhenChoice] = useState<WhenChoice>("today");
  const [occurredAt, setOccurredAt] = useState<string>(() => toLocalDatetimeValue(new Date()));
  const [selectedPlace, setSelectedPlace] = useState<string>("教室");
  const [customPlace, setCustomPlace] = useState<string>("");
  const [factText, setFactText] = useState<string>("");
  const [witnessName, setWitnessName] = useState<string>("");

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submittedMsg, setSubmittedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    fetchWitnessInvitePublic(token)
      .then((data) => {
        setInfo(data);
        const tags = DOMAIN_CONFIG[data.domain_mode]?.locationTags || ["教室"];
        setSelectedPlace(tags[0]);
      })
      .catch((err: unknown) => {
        setErrorMsg(
          err instanceof Error ? err.message : "このお願いリンクは現在ご利用いただけません。"
        );
      })
      .finally(() => setLoading(false));
  }, [token]);

  const selectToday = () => {
    setWhenChoice("today");
    setOccurredAt(toLocalDatetimeValue(new Date()));
  };

  const selectYesterday = () => {
    setWhenChoice("yesterday");
    const y = new Date();
    y.setDate(y.getDate() - 1);
    setOccurredAt(toLocalDatetimeValue(y));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!factText.trim()) return;

    const finalLoc =
      selectedPlace === "その他" && customPlace.trim()
        ? customPlace.trim()
        : selectedPlace;

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await submitWitnessInviteMemo(token, {
        occurred_at: occurredAt,
        location: finalLoc,
        fact_text: factText.trim(),
        witness_name: witnessName.trim(),
      });
      setSubmittedMsg(res.message);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "送信できませんでした。");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF9F6] text-sm text-slate-400">
        読み込み中…
      </div>
    );
  }

  // Thank-You Completion Screen
  if (submittedMsg) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] text-[#334155] flex flex-col items-center justify-center p-4">
        <div
          data-testid="witness-thankyou-card"
          className="w-full max-w-md bg-white rounded-3xl border border-[#DCE7E5] shadow-[0_8px_32px_rgba(42,111,104,0.06)] p-8 sm:p-10 text-center space-y-5"
        >
          <div className="w-14 h-14 rounded-full bg-[#EDF5F4] text-[#2A6F68] flex items-center justify-center mx-auto">
            <Check className="w-7 h-7" />
          </div>
          <h1 className="text-lg sm:text-xl font-bold text-[#334155] leading-relaxed">
            {submittedMsg}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
            お寄せいただいたメモは、外に公開されることなく依頼されたご家庭のノートにのみ大切に保管されました。この画面はそのまま閉じていただけます。
          </p>
        </div>
      </div>
    );
  }

  if (!info || !info.is_valid) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] text-[#334155] flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl border border-[#E6ECEA] p-8 text-center space-y-4">
          <IijimeLogo compact className="justify-center" />
          <h1 className="text-base font-bold text-[#334155]">
            {info?.is_used
              ? "このリンクからはすでにメモが送信されています"
              : errorMsg || "このお願いリンクは有効期限が切れています"}
          </h1>
          <p className="text-xs text-slate-500">ご協力ありがとうございました。</p>
        </div>
      </div>
    );
  }

  const dict = DOMAIN_CONFIG[info.domain_mode];

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#334155] py-8 px-4">
      <div className="max-w-lg mx-auto space-y-6">
        <div className="flex justify-center">
          <IijimeLogo compact />
        </div>

        {/* Gentle Greeting Card */}
        <section className="bg-white rounded-3xl border border-[#E6ECEA] p-6 sm:p-7 space-y-2.5 shadow-[0_4px_24px_rgba(42,111,104,0.05)]">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2A6F68]">
            <HeartHandshake className="w-4 h-4" />
            <span>見守りメモのお願い（{info.label} 宛て）</span>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">{info.gentle_message}</p>
        </section>

        {/* Simple 10-Second Witness Form */}
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-3xl border border-[#E6ECEA] p-6 sm:p-7 space-y-5 shadow-[0_4px_24px_rgba(42,111,104,0.05)]"
        >
          {/* 1. When */}
          <div className="space-y-2">
            <label className="block text-sm font-bold text-[#334155]">
              1. いつごろのことですか？（だいたいで大丈夫です）
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={selectToday}
                className={`px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition ${
                  whenChoice === "today"
                    ? "bg-[#2A6F68] text-white"
                    : "bg-[#F2F6F5] text-[#334155]"
                }`}
              >
                今日
              </button>
              <button
                type="button"
                onClick={selectYesterday}
                className={`px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition ${
                  whenChoice === "yesterday"
                    ? "bg-[#2A6F68] text-white"
                    : "bg-[#F2F6F5] text-[#334155]"
                }`}
              >
                きのう
              </button>
              <button
                type="button"
                onClick={() => setWhenChoice("custom")}
                className={`px-4 py-2 rounded-full text-xs sm:text-sm font-bold transition ${
                  whenChoice === "custom"
                    ? "bg-[#2A6F68] text-white"
                    : "bg-[#F2F6F5] text-[#334155]"
                }`}
              >
                日時をえらぶ
              </button>
            </div>
            {whenChoice === "custom" && (
              <input
                type="datetime-local"
                value={occurredAt}
                onChange={(e) => setOccurredAt(e.target.value)}
                className="w-full rounded-2xl border border-[#D4DFDC] bg-[#FAF9F6] px-3.5 py-2 text-sm"
              />
            )}
          </div>

          {/* 2. Where */}
          <div className="space-y-2">
            <label className="block text-sm font-bold text-[#334155]">2. 場所</label>
            <div className="flex flex-wrap gap-2">
              {dict.locationTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedPlace(tag)}
                  className={`px-3.5 py-2 rounded-full text-xs sm:text-sm font-semibold transition ${
                    selectedPlace === tag
                      ? "bg-[#2A6F68] text-white"
                      : "bg-[#F2F6F5] text-[#334155]"
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
            {selectedPlace === "その他" && (
              <input
                type="text"
                value={customPlace}
                onChange={(e) => setCustomPlace(e.target.value)}
                placeholder="場所をひとことメモ"
                className="w-full rounded-2xl border border-[#D4DFDC] bg-[#FAF9F6] px-3.5 py-2 text-sm"
              />
            )}
          </div>

          {/* 3. What was seen/heard */}
          <div className="space-y-2">
            <label className="block text-sm font-bold text-[#334155]">
              3. お子さまから聞いたこと・見かけたこと
            </label>
            <textarea
              rows={4}
              required
              value={factText}
              onChange={(e) => setFactText(e.target.value)}
              placeholder="例：帰りの会でプリントが床に落とされているのをうちの子が見て、一緒に拾ったと話していました。"
              className="w-full rounded-2xl border border-[#D4DFDC] bg-[#FCFBF9] p-3.5 text-sm sm:text-base leading-relaxed text-[#334155]"
            />
          </div>

          {/* 4. Optional Name / Initial */}
          <div className="space-y-1.5">
            <label className="block text-sm font-bold text-[#334155]">
              4. お名前（イニシャル・空欄でも送れます）
            </label>
            <input
              type="text"
              value={witnessName}
              onChange={(e) => setWitnessName(e.target.value)}
              placeholder="例：Sの母（イニシャル可）"
              className="w-full rounded-2xl border border-[#D4DFDC] bg-[#FCFBF9] px-3.5 py-2.5 text-sm text-[#334155]"
            />
          </div>

          {errorMsg && (
            <div className="rounded-2xl bg-[#FDF2F0] px-4 py-3 text-xs text-[#9E473B] text-center">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            data-testid="witness-submit-btn"
            className="w-full py-4 px-6 rounded-2xl bg-[#2A6F68] hover:bg-[#215B55] disabled:opacity-60 text-white text-base font-bold shadow-sm transition"
          >
            {submitting ? "送信しています…" : "この内容でそっと届ける"}
          </button>

          <p className="text-center text-xs text-slate-400 flex items-center justify-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-[#2A6F68]" />
            ログイン不要・ネット上に公開されることはありません
          </p>
        </form>
      </div>
    </div>
  );
}
