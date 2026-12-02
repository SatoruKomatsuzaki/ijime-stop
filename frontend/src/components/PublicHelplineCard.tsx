"use client";

import React from "react";
import { AlertCircle, HeartHandshake, PhoneCall } from "lucide-react";

interface PublicHelplineCardProps {
  compact?: boolean;
}

/**
 * Safety-net section displaying official public helplines in Japan:
 * - 24時間子供SOSダイヤル (0120-0-78310)
 * - チャイルドライン (0120-99-7777)
 * - よりそいホットライン (0120-279-338)
 * - Emergency Police 110 notice
 */
export default function PublicHelplineCard({
  compact = false,
}: PublicHelplineCardProps) {
  return (
    <section
      data-testid={compact ? "footer-helpline-section" : "consult-helpline-section"}
      className={`rounded-3xl border border-[#DCE7E5] ${
        compact
          ? "bg-white/85 p-4 sm:p-5 space-y-3"
          : "bg-white p-6 sm:p-7 space-y-4 shadow-[0_4px_24px_rgba(42,111,104,0.04)]"
      }`}
    >
      <div className="space-y-1">
        <h2 className="text-sm sm:text-base font-bold text-[#2A6F68] flex items-center gap-2">
          <HeartHandshake className="w-4 h-4 shrink-0" />
          <span>今すぐ誰かに助けを求めたいとき（公的相談窓口）</span>
        </h2>
        <p className="text-xs text-slate-500 leading-relaxed">
          つらい気持ちや不安を、名前を言わずに無料でお話しできる公的な電話窓口です。
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
        <a
          href="tel:0120078310"
          className="rounded-2xl bg-[#F8FAF9] hover:bg-[#EDF5F4] border border-[#E2ECEA] p-3.5 space-y-1 transition block"
        >
          <div className="font-bold text-[#334155]">24時間子供SOSダイヤル</div>
          <div className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#2A6F68] font-mono">
            <PhoneCall className="w-3.5 h-3.5 shrink-0" />
            <span>0120-0-78310</span>
          </div>
          <div className="text-[11px] text-slate-500">
            24時間受付・通話無料（文部科学省）
          </div>
        </a>

        <a
          href="tel:0120997777"
          className="rounded-2xl bg-[#F8FAF9] hover:bg-[#EDF5F4] border border-[#E2ECEA] p-3.5 space-y-1 transition block"
        >
          <div className="font-bold text-[#334155]">チャイルドライン</div>
          <div className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#2A6F68] font-mono">
            <PhoneCall className="w-3.5 h-3.5 shrink-0" />
            <span>0120-99-7777</span>
          </div>
          <div className="text-[11px] text-slate-500">
            18歳まで専用・毎日16時〜21時（無料）
          </div>
        </a>

        <a
          href="tel:0120279338"
          className="rounded-2xl bg-[#F8FAF9] hover:bg-[#EDF5F4] border border-[#E2ECEA] p-3.5 space-y-1 transition block"
        >
          <div className="font-bold text-[#334155]">よりそいホットライン</div>
          <div className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#2A6F68] font-mono">
            <PhoneCall className="w-3.5 h-3.5 shrink-0" />
            <span>0120-279-338</span>
          </div>
          <div className="text-[11px] text-slate-500">
            年齢問わず誰でも・24時間受付（無料）
          </div>
        </a>
      </div>

      <div className="rounded-2xl bg-[#FDF5F3] border border-[#F2DAD5] px-3.5 py-2.5 text-xs text-[#8C3D32] flex items-start gap-2 leading-relaxed">
        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
        <span>
          いま身の危険や緊急の暴力・脅迫がある場合は、迷わず{" "}
          <a href="tel:110" className="font-extrabold underline">
            110番（警察）
          </a>{" "}
          へ連絡してください。
        </span>
      </div>
    </section>
  );
}
