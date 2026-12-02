"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  HeartHandshake,
  Share2,
  X,
} from "lucide-react";
import EscalationReport from "./EscalationReport";
import {
  CertifiedOrganization,
  ChainVerification,
  createOrgReport,
  createShareToken,
  EvidenceRecord,
  OrganizationReport,
  revokeShareToken,
  ShareToken,
  StatutoryRiskSummary,
  updateOrgReportStatus,
} from "@/lib/api";
import {
  DOMAIN_CONFIG,
  DomainMode,
  RESPONSE_STATUS_META,
} from "@/lib/domainConfig";

interface InactionTrackerProps {
  mode: DomainMode;
  records: EvidenceRecord[];
  reports: OrganizationReport[];
  riskSummary: StatutoryRiskSummary | null;
  chainVerification: ChainVerification | null;
  shareTokens: ShareToken[];
  safeOrgs: CertifiedOrganization[];
  onChanged: () => void;
  onSharesUpdated: () => void;
}

export default function InactionTracker({
  mode,
  records,
  reports,
  riskSummary,
  chainVerification,
  shareTokens,
  safeOrgs,
  onChanged,
  onSharesUpdated,
}: InactionTrackerProps) {
  const dict = DOMAIN_CONFIG[mode];

  const [showOfficialReport, setShowOfficialReport] = useState<boolean>(false);
  const [showShareBox, setShowShareBox] = useState<boolean>(false);
  const [showConsultForm, setShowConsultForm] = useState<boolean>(false);
  const [showSafeGuide, setShowSafeGuide] = useState<boolean>(false);

  // Consultation memo form
  const getNowLocal = () => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
      d.getHours()
    )}:${pad(d.getMinutes())}`;
  };

  const [reportedAt, setReportedAt] = useState<string>(getNowLocal());
  const [reportedTo, setReportedTo] = useState<string>("");
  const [reportSummary, setReportSummary] = useState<string>("");
  const [responseNote, setResponseNote] = useState<string>("");
  const [savingConsult, setSavingConsult] = useState<boolean>(false);

  // Trusted share link form
  const [recipientLabel, setRecipientLabel] = useState<string>("");
  const [creatingToken, setCreatingToken] = useState<boolean>(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const elapsedDays = Math.max(0, Math.floor(riskSummary?.inaction_days_float ?? 0));
  const hasUnresolved = (riskSummary?.unresolved_report_count ?? 0) > 0;

  const handleAddConsult = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportedTo.trim() || !reportSummary.trim()) return;
    setSavingConsult(true);
    try {
      await createOrgReport({
        domain_mode: mode,
        reported_at_iso: reportedAt,
        reported_to: reportedTo.trim(),
        report_method: mode === "school" ? "連絡帳・電話・面談" : "窓口相談・メール",
        report_summary: reportSummary.trim(),
        response_status: "monitoring",
        response_note: responseNote.trim(),
      });
      setReportedTo("");
      setReportSummary("");
      setResponseNote("");
      setShowConsultForm(false);
      onChanged();
    } finally {
      setSavingConsult(false);
    }
  };

  const handleStatusChange = async (rep: OrganizationReport, status: string) => {
    await updateOrgReportStatus(rep.id, {
      response_status: status,
      response_note: rep.response_note,
    });
    onChanged();
  };

  const handleCreateShare = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetName =
      recipientLabel.trim() ||
      (mode === "school" ? "教育委員会・ご相談担当者様" : "相談窓口・弁護士先生");
    setCreatingToken(true);
    try {
      await createShareToken({
        domain_mode: mode,
        recipient_label: targetName,
        purpose: dict.reportDocumentTitle,
        expires_hours: 168,
      });
      setRecipientLabel("");
      onSharesUpdated();
    } finally {
      setCreatingToken(false);
    }
  };

  const copyUrl = async (share: ShareToken) => {
    const url = `${window.location.origin}/share/${share.token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(share.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore
    }
  };

  // When Official A4 Report is opened, display the clean printable second-layer sheet
  if (showOfficialReport) {
    return (
      <EscalationReport
        mode={mode}
        records={records}
        reports={reports}
        riskSummary={riskSummary}
        chainVerification={chainVerification}
        onClose={() => setShowOfficialReport(false)}
      />
    );
  }

  const activeShares = shareTokens.filter((s) => !s.is_revoked);

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* 1. Gentle Amber Elapsed Days Card */}
      <section className="bg-white rounded-3xl border border-[#E6ECEA] shadow-[0_4px_24px_rgba(42,111,104,0.05)] p-6 sm:p-7 space-y-4">
        {hasUnresolved ? (
          <div className="flex flex-wrap items-center gap-3">
            <span
              data-testid="gentle-days-badge"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#FEF7EA] border border-[#F3DEC0] text-[#9A6700] text-sm sm:text-base font-bold"
            >
              <Clock className="w-4 h-4 shrink-0" />
              {dict.consultedQuestion} {elapsedDays}日 経っています
            </span>
          </div>
        ) : (
          <p className="text-sm text-slate-600">
            まだ{dict.orgShortName}への相談メモはありません（または対応済みです）。
          </p>
        )}

        <p className="text-sm text-slate-600 leading-relaxed">
          相談しても「様子を見ましょう」のままで改善しないときは、ひとりで抱え込まず、これまでの記録をまとめたレポートを校長先生や教育委員会・専門窓口へ渡すことができます。
        </p>

        {/* Collapsible Consultation Log & Entry */}
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setShowConsultForm((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#2A6F68] hover:underline"
          >
            {showConsultForm ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
            {dict.orgShortName}へ相談した日や返事をメモ・確認する（{reports.length}件）
          </button>

          {showConsultForm && (
            <div className="mt-4 space-y-4 pt-3 border-t border-[#EEF2F1]">
              {reports.map((rep) => {
                const st = RESPONSE_STATUS_META[rep.response_status];
                return (
                  <div
                    key={rep.id}
                    className="rounded-2xl bg-[#FAF9F6] border border-[#E6ECEA] p-4 space-y-2 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[#334155]">
                        {rep.reported_at_iso.slice(0, 10)} ・ {rep.reported_to}
                      </span>
                      <select
                        value={rep.response_status}
                        onChange={(e) => handleStatusChange(rep, e.target.value)}
                        className="rounded-xl border border-[#D4DFDC] bg-white px-2.5 py-1 text-xs font-medium text-[#334155]"
                      >
                        {Object.entries(RESPONSE_STATUS_META).map(([k, m]) => (
                          <option key={k} value={k}>
                            {m.friendlyLabel}
                          </option>
                        ))}
                      </select>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{rep.report_summary}</p>
                    {rep.response_note && (
                      <p className="text-xs text-[#9A6700] bg-[#FEF7EA]/70 px-3 py-2 rounded-xl">
                        返事メモ：{rep.response_note}
                      </p>
                    )}
                    {st && <span className="sr-only">{st.friendlyLabel}</span>}
                  </div>
                );
              })}

              {/* Simple form to add a consultation record */}
              <form
                onSubmit={handleAddConsult}
                className="rounded-2xl bg-[#F8FAF9] border border-[#E4ECEA] p-4 space-y-3"
              >
                <div className="text-xs font-bold text-[#334155]">
                  ＋ 新しく相談した記録を追加する
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="datetime-local"
                    value={reportedAt}
                    onChange={(e) => setReportedAt(e.target.value)}
                    className="rounded-xl border border-[#D4DFDC] bg-white px-3 py-2 text-xs text-[#334155]"
                  />
                  <input
                    type="text"
                    required
                    value={reportedTo}
                    onChange={(e) => setReportedTo(e.target.value)}
                    placeholder={dict.consultRecipientPlaceholder}
                    className="rounded-xl border border-[#D4DFDC] bg-white px-3 py-2 text-xs text-[#334155]"
                  />
                </div>
                <textarea
                  rows={2}
                  required
                  value={reportSummary}
                  onChange={(e) => setReportSummary(e.target.value)}
                  placeholder="伝えた内容（例：トイレでの出来事を連絡帳で伝え、見守りをお願いした）"
                  className="w-full rounded-xl border border-[#D4DFDC] bg-white p-2.5 text-xs text-[#334155]"
                />
                <input
                  type="text"
                  value={responseNote}
                  onChange={(e) => setResponseNote(e.target.value)}
                  placeholder="先生の返事（例：「しばらく様子を見ます」と言われた）"
                  className="w-full rounded-xl border border-[#D4DFDC] bg-white px-3 py-2 text-xs text-[#334155]"
                />
                <button
                  type="submit"
                  disabled={savingConsult}
                  className="px-4 py-2 rounded-xl bg-[#2A6F68] hover:bg-[#215B55] text-white text-xs font-bold transition"
                >
                  {savingConsult ? "保存中..." : "相談メモを残す"}
                </button>
              </form>
            </div>
          )}
        </div>
      </section>

      {/* 2. Big Primary Button: Create Official A4 Report */}
      <section className="bg-white rounded-3xl border border-[#E6ECEA] shadow-[0_4px_24px_rgba(42,111,104,0.05)] p-6 sm:p-8 space-y-4">
        <div className="space-y-1.5">
          <h2 className="text-base sm:text-lg font-bold text-[#334155]">
            紙やPDFにまとめて相談する
          </h2>
          <p className="text-sm text-slate-500 leading-relaxed">
            {dict.reportButtonSub}（全 {records.length} 件の記録を自動で整理します）。
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowOfficialReport(true)}
          data-testid="open-a4-report-btn"
          className="w-full py-5 px-6 rounded-2xl bg-[#2A6F68] hover:bg-[#215B55] text-white text-base sm:text-lg font-bold shadow-sm flex items-center justify-center gap-3 transition"
        >
          <FileText className="w-5 h-5 shrink-0" />
          <span>{dict.reportButtonTitle}</span>
        </button>
      </section>

      {/* 3. Trusted Share Link Card */}
      <section className="bg-white rounded-3xl border border-[#E6ECEA] shadow-[0_4px_24px_rgba(42,111,104,0.05)] p-6 sm:p-8 space-y-4">
        <div className="space-y-1.5">
          <h2 className="text-base sm:text-lg font-bold text-[#334155]">
            離れた家族や専門家にだけ見せる
          </h2>
          <p className="text-sm text-slate-500 leading-relaxed">
            専用リンクを知っている相手だけが、内容を書き換えられない安全な画面で確認できます。
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowShareBox((v) => !v)}
          data-testid="toggle-share-box-btn"
          className="w-full py-4 px-5 rounded-2xl bg-[#F2F6F5] hover:bg-[#E5EEEC] text-[#2A6F68] text-sm sm:text-base font-bold flex items-center justify-center gap-2.5 transition"
        >
          <Share2 className="w-4 h-4 shrink-0" />
          <span>信頼できる人（教育委員会・弁護士など）だけに共有リンクをつくる</span>
        </button>

        {(showShareBox || activeShares.length > 0) && (
          <div className="pt-2 space-y-4">
            {showShareBox && (
              <form
                onSubmit={handleCreateShare}
                className="flex flex-col sm:flex-row gap-2.5 bg-[#F8FAF9] p-3.5 rounded-2xl border border-[#E4ECEA]"
              >
                <input
                  type="text"
                  value={recipientLabel}
                  onChange={(e) => setRecipientLabel(e.target.value)}
                  placeholder="渡す相手（例：教育委員会の担当者様、弁護士の先生）"
                  className="flex-1 rounded-xl border border-[#D4DFDC] bg-white px-3.5 py-2.5 text-sm text-[#334155]"
                />
                <button
                  type="submit"
                  disabled={creatingToken}
                  className="px-5 py-2.5 rounded-xl bg-[#2A6F68] hover:bg-[#215B55] text-white text-sm font-bold shrink-0 transition"
                >
                  {creatingToken ? "作成中..." : "リンクをつくる"}
                </button>
              </form>
            )}

            {activeShares.length > 0 && (
              <div className="space-y-2.5">
                {activeShares.map((sh) => (
                  <div
                    key={sh.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#FAF9F6] border border-[#E6ECEA] px-4 py-3 text-xs sm:text-sm"
                  >
                    <span className="font-medium text-[#334155] truncate max-w-[240px]">
                      {sh.recipient_label}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => copyUrl(sh)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white border border-[#D4DFDC] hover:bg-slate-50 text-xs font-bold text-[#334155]"
                      >
                        {copiedId === sh.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#2A6F68]" />
                            コピーしました
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            リンクをコピー
                          </>
                        )}
                      </button>
                      <Link
                        href={`/share/${sh.token}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#EDF5F4] hover:bg-[#DFECEA] text-xs font-bold text-[#2A6F68]"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        画面を見る
                      </Link>
                      <button
                        type="button"
                        onClick={async () => {
                          await revokeShareToken(sh.id);
                          onSharesUpdated();
                        }}
                        title="このリンクを無効にする"
                        className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Subtle Gentle Benchmark Accordion at the Bottom */}
      <div className="px-2">
        <button
          type="button"
          onClick={() => setShowSafeGuide((v) => !v)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-[#2A6F68]"
        >
          <HeartHandshake className="w-4 h-4 text-[#2A6F68]" />
          <span>安心できる学校・職場の対応めやす（2日以内のチーム対応）</span>
          {showSafeGuide ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>

        {showSafeGuide && (
          <div className="mt-3 rounded-2xl bg-white border border-[#E6ECEA] p-4 space-y-2.5 text-xs text-slate-600 leading-relaxed">
            <p>
              誠実な学校や職場では、相談から<strong>48時間（2日）以内</strong>に担任や上司ひとりではなく複数人のチームで事実確認と安全確保に動きます。
            </p>
            {safeOrgs.slice(0, 2).map((org) => (
              <div key={org.id} className="rounded-xl bg-[#F8FAF9] p-3 border border-[#EBF1F0]">
                <div className="font-bold text-[#2A6F68]">
                  モデル例：{org.org_name}（平均初期対応 {org.avg_initial_response_hours}時間）
                </div>
                <div className="text-slate-500 mt-0.5">{org.public_pledge}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Link to School Transparency Index (/schools) */}
      <div className="pt-1">
        <Link
          href="/schools"
          data-testid="consult-schools-index-link"
          className="flex items-center justify-between gap-3 rounded-3xl bg-white hover:bg-[#FAFDFC] border border-[#E6ECEA] hover:border-[#BFD9D5] px-5 py-4 text-xs sm:text-sm font-bold text-[#2A6F68] transition shadow-[0_2px_12px_rgba(15,23,42,0.02)]"
        >
          <span className="flex items-center gap-2.5">
            <Building2 className="w-4 h-4 shrink-0" />
            <span>学校ごとの対応スピード・公式アクションを見る（安心できる学校インデックス）</span>
          </span>
          <ChevronRight className="w-4 h-4 shrink-0 text-slate-400" />
        </Link>
      </div>
    </div>
  );
}
