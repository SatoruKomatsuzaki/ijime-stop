"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  Camera,
  Clock,
  FileText,
  HeartHandshake,
  Lock,
  MessageCircleHeart,
  Mic,
  PenLine,
  Sparkles,
} from "lucide-react";
import EscalationReport from "./EscalationReport";
import PersonPillText from "./PersonPillText";
import { fetchSampleShowcase, SampleShowcaseBundle } from "@/lib/api";
import {
  DOMAIN_CONFIG,
  DomainMode,
  RESPONSE_STATUS_META,
} from "@/lib/domainConfig";

interface SampleShowcaseViewProps {
  mode: DomainMode;
  onClose: () => void;
}

type SampleSubTab = "diary" | "consult" | "report";

function formatFriendlySampleDate(isoOrLocal: string): string {
  const d = new Date(isoOrLocal);
  if (Number.isNaN(d.getTime())) {
    return isoOrLocal.replace("T", " ");
  }
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const hours = String(d.getHours()).padStart(2, "0");
  const mins = String(d.getMinutes()).padStart(2, "0");
  return `${month}月${day}日 ${hours}:${mins}ごろ`;
}

export default function SampleShowcaseView({
  mode,
  onClose,
}: SampleShowcaseViewProps) {
  const dict = DOMAIN_CONFIG[mode];
  const [subTab, setSubTab] = useState<SampleSubTab>("diary");
  const [bundle, setBundle] = useState<SampleShowcaseBundle | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [highlightedSampleId, setHighlightedSampleId] = useState<number | null>(
    null
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchSampleShowcase(mode)
      .then((data) => {
        if (active) setBundle(data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [mode]);

  const sampleNoMap = new Map<number, number>();
  (bundle?.evidence_records || []).forEach((r, idx) => {
    sampleNoMap.set(r.id, idx + 1);
  });

  const handleSampleJumpToRecord = (recordId: number) => {
    setSubTab("diary");
    setHighlightedSampleId(recordId);
    window.setTimeout(() => {
      const el = document.getElementById(`record-card-${recordId}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 60);
    window.setTimeout(() => {
      setHighlightedSampleId((curr) => (curr === recordId ? null : curr));
    }, 2600);
  };

  const sampleRecords = bundle ? [...bundle.evidence_records].reverse() : [];
  const sampleReports = bundle?.organization_reports || [];
  const sampleAliases = bundle?.person_aliases || [];
  const elapsedDays = Math.max(
    0,
    Math.floor(bundle?.risk_summary.inaction_days_float ?? 14)
  );

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* ===================================================================== */}
      {/* TOP SAMPLE MODE REASSURANCE BANNER                                    */}
      {/* ===================================================================== */}
      <div
        data-testid="sample-mode-banner"
        className="no-print rounded-3xl bg-[#FEF8EC] border-2 border-[#EED5A4] p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-sm sm:text-base font-bold text-[#8A5A00]">
            <BookOpen className="w-4 h-4 shrink-0" />
            <span>
              お手本モード（これはサンプルです・あなたの記録には混ざりません）
            </span>
          </div>
          <p className="text-xs text-[#9C6E19] leading-relaxed">
            普段のメモがどのように仮名保護され、学校への相談経過やA4提出レポートになるかを確認できます。
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          data-testid="close-sample-mode-btn"
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full bg-[#2A6F68] hover:bg-[#215B55] text-white text-xs sm:text-sm font-bold shrink-0 shadow-xs transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>お手本を閉じて自分の記録にもどる</span>
        </button>
      </div>

      {/* ===================================================================== */}
      {/* 3 SAMPLE SHOWCASE SUB-TABS                                            */}
      {/* ===================================================================== */}
      <div className="no-print grid grid-cols-1 sm:grid-cols-3 gap-2 p-1.5 rounded-2xl bg-[#EEF3F2]">
        <button
          type="button"
          data-testid="sample-tab-diary"
          onClick={() => setSubTab("diary")}
          className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition ${
            subTab === "diary"
              ? "bg-white text-[#2A6F68] shadow-sm"
              : "text-slate-600 hover:text-[#334155]"
          }`}
        >
          <PenLine className="w-4 h-4 shrink-0" />
          <span>1. 日記タイムラインの例</span>
        </button>

        <button
          type="button"
          data-testid="sample-tab-consult"
          onClick={() => setSubTab("consult")}
          className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition ${
            subTab === "consult"
              ? "bg-white text-[#2A6F68] shadow-sm"
              : "text-slate-600 hover:text-[#334155]"
          }`}
        >
          <MessageCircleHeart className="w-4 h-4 shrink-0" />
          <span>
            2. {mode === "school" ? "学校相談・経過日数" : "窓口相談・経過日数"}の例
          </span>
        </button>

        <button
          type="button"
          data-testid="sample-tab-report"
          onClick={() => setSubTab("report")}
          className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition ${
            subTab === "report"
              ? "bg-white text-[#2A6F68] shadow-sm"
              : "text-slate-600 hover:text-[#334155]"
          }`}
        >
          <FileText className="w-4 h-4 shrink-0" />
          <span>3. 完成A4レポートの例</span>
        </button>
      </div>

      {loading || !bundle ? (
        <div className="rounded-3xl bg-white border border-[#E6ECEA] p-10 text-center text-sm text-slate-400">
          お手本データを読み込んでいます…
        </div>
      ) : (
        <>
          {/* ================================================================= */}
          {/* SECTION 1: 日記タイムラインの入力例                                */}
          {/* ================================================================= */}
          {subTab === "diary" && (
            <div className="max-w-2xl mx-auto space-y-5">
              {/* How-to-Write Input Example Box */}
              <section className="rounded-3xl bg-white border border-[#DCE7E5] p-5 sm:p-6 space-y-3 shadow-[0_4px_20px_rgba(42,111,104,0.04)]">
                <div className="flex items-center gap-2 text-sm font-bold text-[#2A6F68]">
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>普段の話し言葉でそのまま書くだけで大丈夫です</span>
                </div>

                <div className="rounded-2xl bg-[#F8FAF9] border border-[#E2ECEA] p-4 space-y-2.5 text-sm text-[#334155]">
                  <div className="text-xs font-bold text-slate-400">
                    ▼ 入力イメージ（音声やチャットでそのまま入力）
                  </div>
                  <p className="leading-relaxed">
                    {mode === "school"
                      ? "「今日2時間目の休み時間に田中くんと鈴木くんにトイレを上から覗かれて怖かった。もう学校のトイレに行きたくないって泣いている」"
                      : "「今日の会議で村田課長から机を強く叩かれて、みんなの前で辞表を書いてこいと怒鳴られて手が震えた」"}
                  </p>
                  <div className="pt-2 border-t border-[#E6EFED] flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-slate-500">自動で仮名ピル化：</span>
                    {sampleAliases.slice(0, 2).map((pa) => (
                      <span
                        key={pa.id}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FDF2F0] text-[#9E473B] border border-[#F2D3CE] font-bold"
                      >
                        <Lock className="w-3 h-3" />
                        {pa.real_name} → @{pa.alias_label}
                      </span>
                    ))}
                  </div>
                </div>
              </section>

              {/* Sample Diary Cards */}
              <section className="space-y-4">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-base font-bold text-[#334155]">
                    整理されたタイムラインのお手本（{sampleRecords.length}件）
                  </h2>
                  <span className="text-xs text-slate-400">※サンプル表示</span>
                </div>

                {sampleRecords.map((rec) => {
                  const roleItem = dict.friendlyRoles.find(
                    (r) => r.value === rec.reporter_role
                  );
                  const attItem = dict.friendlyAttendance.find(
                    (a) => a.value === rec.attendance_status
                  );
                  const recordNo = sampleNoMap.get(rec.id) ?? rec.sequence_no;
                  const isHighlighted = highlightedSampleId === rec.id;

                  return (
                    <article
                      key={rec.id}
                      id={`record-card-${rec.id}`}
                      className={`rounded-3xl border p-5 sm:p-6 space-y-3.5 transition-all duration-500 ${
                        isHighlighted
                          ? "bg-[#F4FAF8] border-[#2A6F68]/50 ring-2 ring-[#2A6F68] shadow-[0_8px_28px_rgba(42,111,104,0.14)]"
                          : "bg-white border-[#EAEFED] shadow-[0_2px_12px_rgba(15,23,42,0.02)]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-[#F2F6F5] border border-[#DCE7E5] font-mono text-[11px] font-bold text-[#2A6F68]">
                            No.{recordNo}
                          </span>
                          <span className="text-sm font-bold text-[#334155]">
                            {formatFriendlySampleDate(rec.occurred_at)}
                          </span>
                          <span className="px-3 py-0.5 rounded-full text-xs font-semibold bg-[#EDF5F4] text-[#2A6F68]">
                            {rec.location}
                          </span>

                          {rec.record_type === "第三者証言（目撃フォロー）" ? (
                            <span className="inline-flex items-center gap-1 px-3 py-0.5 rounded-full text-xs font-bold bg-[#EBF6F2] text-[#226658] border border-[#CBE6DC]">
                              <HeartHandshake className="w-3 h-3" />
                              第三者証言
                            </span>
                          ) : (
                            roleItem && (
                              <span className="px-2.5 py-0.5 rounded-full text-xs bg-slate-100 text-slate-600">
                                {roleItem.label}
                              </span>
                            )
                          )}
                        </div>

                        {attItem && rec.attendance_status !== "normal" && (
                          <span
                            className={`px-3 py-0.5 rounded-full text-xs font-semibold ${attItem.gentleBadge}`}
                          >
                            {attItem.label}
                          </span>
                        )}
                      </div>

                      <p className="text-[15px] leading-7 text-[#334155]">
                        <PersonPillText
                          text={rec.objective_fact}
                          aliases={sampleAliases}
                        />
                      </p>

                      {rec.subjective_note && (
                        <div className="rounded-2xl bg-[#FAF8F4] px-4 py-3 text-sm text-slate-600 leading-relaxed">
                          <span className="font-semibold text-slate-700">
                            気持ち・ようす：
                          </span>
                          <PersonPillText
                            text={rec.subjective_note}
                            aliases={sampleAliases}
                          />
                        </div>
                      )}

                      {rec.source_type === "sentry_decibel" && (
                        <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-[#EDF5F4] border border-[#CFE3E0] text-xs font-bold text-[#2A6F68]">
                          <Mic className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            音声おまもりメモ（ピーク {rec.peak_decibel}dB・直前
                            {rec.buffer_seconds}秒を保存）
                          </span>
                        </div>
                      )}

                      {rec.attachment_mime === "image/png" &&
                        rec.attachment_original_name && (
                          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-[#F8FAF9] border border-[#E2ECEA] text-xs font-medium text-slate-600">
                            <Camera className="w-3.5 h-3.5 text-[#2A6F68] shrink-0" />
                            <span>
                              添付写真サンプル：{rec.attachment_original_name}
                              （位置情報EXIF自動消去済）
                            </span>
                          </div>
                        )}
                    </article>
                  );
                })}
              </section>
            </div>
          )}

          {/* ================================================================= */}
          {/* SECTION 2: 学校への相談履歴と放置日数カウントの例                  */}
          {/* ================================================================= */}
          {subTab === "consult" && (
            <div className="max-w-2xl mx-auto space-y-5">
              <section className="bg-white rounded-3xl border border-[#E6ECEA] p-6 sm:p-7 space-y-4 shadow-[0_4px_24px_rgba(42,111,104,0.05)]">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#FEF7EA] border border-[#F3DEC0] text-[#9A6700] text-sm sm:text-base font-bold">
                    <Clock className="w-4 h-4 shrink-0" />
                    {dict.consultedQuestion} {elapsedDays}日 経っています
                  </span>
                </div>

                <p className="text-sm text-slate-600 leading-relaxed">
                  「いつ・誰に・何を伝えて、どう返答されたか」をメモしておくと、具体的な対応がないまま経過した日数を自動でカウントし、提出用A4レポートに反映します。
                </p>

                <div className="space-y-3 pt-2">
                  {sampleReports.map((rep) => {
                    const st =
                      RESPONSE_STATUS_META[rep.response_status] ||
                      RESPONSE_STATUS_META.unaddressed;
                    return (
                      <div
                        key={rep.id}
                        className="rounded-2xl bg-[#FAF9F6] border border-[#E6ECEA] p-4 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-sm font-bold text-[#334155]">
                            {rep.reported_to}
                            <span className="ml-2 text-xs font-normal text-slate-500">
                              （{rep.report_method}・
                              {rep.reported_at_iso.slice(0, 10)}）
                            </span>
                          </div>
                          <span
                            className={`px-3 py-0.5 rounded-full text-xs font-bold ${
                              st.isUnresolved
                                ? "bg-[#FEF7EA] text-[#9A6700]"
                                : "bg-[#EDF5F4] text-[#2A6F68]"
                            }`}
                          >
                            {st.friendlyLabel}
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                          <strong>伝えた内容：</strong>
                          {rep.report_summary}
                        </p>
                        {rep.response_note && (
                          <p className="text-xs text-slate-500 bg-white rounded-xl px-3 py-2 border border-[#EEF2F1]">
                            <strong>先方の返答メモ：</strong>
                            {rep.response_note}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          )}

          {/* ================================================================= */}
          {/* SECTION 3: 完成したA4提出用レポートのプレビュー例                  */}
          {/* ================================================================= */}
          {subTab === "report" && (
            <div className="space-y-4">
              <EscalationReport
                mode={mode}
                records={bundle.evidence_records}
                reports={bundle.organization_reports}
                riskSummary={bundle.risk_summary}
                chainVerification={bundle.chain_verification}
                overrideAliases={bundle.person_aliases}
                onJumpToRecord={handleSampleJumpToRecord}
              />
            </div>
          )}
        </>
      )}

      {/* ===================================================================== */}
      {/* BOTTOM ONE-TAP RETURN BUTTON                                          */}
      {/* ===================================================================== */}
      <div className="no-print pt-2 flex justify-center">
        <button
          type="button"
          onClick={onClose}
          data-testid="bottom-close-sample-mode-btn"
          className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full bg-[#2A6F68] hover:bg-[#215B55] text-white text-sm font-bold shadow-sm transition"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>お手本を閉じて自分の記録にもどる</span>
        </button>
      </div>
    </div>
  );
}
