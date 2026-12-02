"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Check,
  Copy,
  ExternalLink,
  FileCheck2,
  KeyRound,
  Printer,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  ChainVerification,
  createShareToken,
  EvidenceRecord,
  OrganizationReport,
  revokeShareToken,
  ShareToken,
  StatutoryRiskSummary,
} from "@/lib/api";
import {
  DOMAIN_CONFIG,
  DomainMode,
  RESPONSE_STATUS_META,
} from "@/lib/domainConfig";

interface EscalationReportProps {
  mode: DomainMode;
  records: EvidenceRecord[];
  reports: OrganizationReport[];
  riskSummary: StatutoryRiskSummary | null;
  chainVerification: ChainVerification | null;
  shareTokens: ShareToken[];
  onSharesUpdated: () => void;
}

export default function EscalationReport({
  mode,
  records,
  reports,
  riskSummary,
  chainVerification,
  shareTokens,
  onSharesUpdated,
}: EscalationReportProps) {
  const dict = DOMAIN_CONFIG[mode];

  const [recipientLabel, setRecipientLabel] = useState<string>(
    mode === "school"
      ? "〇〇市教育委員会 学校教育部 指導課 担当官様"
      : "都道府県労働局 総合労働相談コーナー 担当官様"
  );
  const [expiresHours, setExpiresHours] = useState<number>(168);
  const [creatingToken, setCreatingToken] = useState<boolean>(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const handleIssueToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipientLabel.trim()) return;
    setCreatingToken(true);
    try {
      await createShareToken({
        domain_mode: mode,
        recipient_label: recipientLabel.trim(),
        purpose: dict.reportDocumentTitle,
        expires_hours: expiresHours,
      });
      onSharesUpdated();
    } finally {
      setCreatingToken(false);
    }
  };

  const handleRevoke = async (id: number) => {
    await revokeShareToken(id);
    onSharesUpdated();
  };

  const copyShareUrl = async (share: ShareToken) => {
    const url = `${window.location.origin}/share/${share.token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(share.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Fallback ignore
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const todayStr = new Date().toLocaleDateString("ja-JP", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const getRoleShort = (role: string) => {
    const r = dict.reporterRoles.find((x) => x.value === role);
    return r ? r.label : role;
  };

  const getAttendanceShort = (st: string) => {
    const a = dict.attendanceOptions.find((x) => x.value === st);
    return a ? a.label : st;
  };

  return (
    <div className="space-y-6">
      {/* Top Action Bar & Token-Gated Share Issuer (Hidden when printing A4) */}
      <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Print / PDF Action Card */}
        <div className="lg:col-span-5 bg-slate-900 text-white rounded-2xl p-5 shadow-md flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-teal-500/20 border border-teal-400/40 text-teal-200 text-xs font-bold">
              <FileCheck2 className="w-3.5 h-3.5" />
              A4公式書面出力・PDF保存最適化済
            </span>
            <h2 className="text-lg font-extrabold">
              公的機関・管理職提出用「客観エスカレーション報告書」
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              感情的表現を排し、<strong>「客観的5W1H事実」</strong>・<strong>「放置日数」</strong>・<strong>「SHA-256証跡一覧」</strong>をA4書面に自動整形しました。校長・教育委員会・弁護士・労基署への書面申入れにそのまま利用できます。
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={handlePrint}
              data-testid="print-a4-report-btn"
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-extrabold text-sm shadow transition"
            >
              <Printer className="w-4 h-4" />
              A4印刷 ／ PDFとして保存
            </button>
            <Link
              href={`/report?mode=${mode}`}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-bold text-xs border border-slate-600 transition"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              単体印刷ページ
            </Link>
          </div>
        </div>

        {/* Token-Gated Limited Verification Link Panel */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-indigo-600" />
                トークン付き限定検証リンク発行（ネット非公開・私刑防止設計）
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                SNS晒しではなく、ワンタイム検証トークンを受け取った担当者（教育委員会・弁護士・家族）のみが読み取り専用でハッシュ整合性を確認できます。
              </p>
            </div>
          </div>

          <form onSubmit={handleIssueToken} className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              required
              value={recipientLabel}
              onChange={(e) => setRecipientLabel(e.target.value)}
              placeholder="提出先・閲覧者名（例：〇〇市教育委員会 指導課 担当官様）"
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm"
            />
            <select
              value={expiresHours}
              onChange={(e) => setExpiresHours(Number(e.target.value))}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm bg-white"
            >
              <option value={72}>有効72時間</option>
              <option value={168}>有効7日間</option>
              <option value={336}>有効14日間</option>
              <option value={720}>有効30日間</option>
            </select>
            <button
              type="submit"
              disabled={creatingToken}
              data-testid="issue-share-token-btn"
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs sm:text-sm shrink-0 transition"
            >
              {creatingToken ? "発行中..." : "限定リンク発行"}
            </button>
          </form>

          {/* Issued Share Tokens */}
          <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
            {shareTokens.map((sh) => (
              <div
                key={sh.id}
                className={`flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl border text-xs ${
                  sh.is_revoked
                    ? "bg-slate-100 border-slate-200 opacity-60"
                    : "bg-indigo-50/50 border-indigo-200"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-slate-800 truncate">{sh.recipient_label}</div>
                  <div className="font-mono text-[11px] text-slate-500 truncate">
                    /share/{sh.token} ・ 閲覧数: {sh.access_count}回 ・ 期限:{" "}
                    {sh.expires_at_iso.slice(0, 10)}
                  </div>
                </div>
                {!sh.is_revoked ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => copyShareUrl(sh)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 font-semibold text-slate-700"
                    >
                      {copiedId === sh.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          コピー済
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          URLコピー
                        </>
                      )}
                    </button>
                    <Link
                      href={`/share/${sh.token}`}
                      data-testid={`open-share-link-${sh.id}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      検証画面を開く
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleRevoke(sh.id)}
                      title="即時失効"
                      className="p-1 text-rose-600 hover:bg-rose-100 rounded"
                    >
                      <XCircle className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] font-bold text-rose-700">失効済</span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ======================================================== */}
      {/* A4 OFFICIAL ESCALATION REPORT PREVIEW / PRINT DOCUMENT   */}
      {/* ======================================================== */}
      <article
        id="a4-escalation-sheet"
        data-testid="a4-escalation-report"
        className="print-sheet bg-white text-slate-950 rounded-none sm:rounded-xl border border-slate-300 shadow-lg max-w-[210mm] mx-auto p-6 sm:p-10 space-y-6"
      >
        {/* Top Stamp & Metadata */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-900 pb-4">
          <div className="space-y-1">
            <div className="inline-block border-2 border-rose-700 text-rose-800 px-2.5 py-0.5 text-xs font-extrabold tracking-widest">
              取扱注意・親展（関係者外秘／一般公開厳禁）
            </div>
            <p className="text-xs font-bold text-slate-700 mt-2">{dict.reportAddressee}</p>
          </div>

          <div className="text-right text-xs space-y-0.5 font-mono">
            <div>作成日: {todayStr}</div>
            <div>文書管理ID: IIJIME-{mode.toUpperCase()}-{records.length}BLK</div>
            <div className="inline-flex items-center gap-1 text-emerald-800 font-bold">
              <ShieldCheck className="w-3.5 h-3.5" />
              SHA-256改ざん検証: {chainVerification?.valid !== false ? "PASSED (整合性確認済)" : "ALERT"}
            </div>
          </div>
        </div>

        {/* Formal Document Title */}
        <div className="text-center space-y-1.5 py-1">
          <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-950">
            {dict.reportDocumentTitle}
          </h1>
          <p className="text-xs text-slate-600">
            準拠法規：{dict.legalFrameworkSummary}
          </p>
        </div>

        {/* Section 1: Summary Metrics & Statutory Risk */}
        <section className="space-y-2">
          <h2 className="text-sm font-extrabold bg-slate-100 border-l-4 border-slate-900 px-3 py-1.5">
            第1　事案統計および法的該当性評価（サマリー）
          </h2>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs border border-slate-300 p-3 bg-slate-50/50">
            <div>
              <span className="text-slate-500 block">保全証拠ブロック数</span>
              <strong className="text-sm">{records.length} 件（第三者証言 {riskSummary?.witness_evidence_count ?? 0}件含）</strong>
            </div>
            <div>
              <span className="text-slate-500 block">音声・画像添付証跡</span>
              <strong className="text-sm">
                {records.filter((r) => r.file_sha256).length} 件（SHA-256固定済）
              </strong>
            </div>
            <div>
              <span className="text-slate-500 block">別室・欠席（休職）記録</span>
              <strong className="text-sm text-rose-800">
                別室 {riskSummary?.separate_room_count ?? 0}件 ／ 欠席 {riskSummary?.absent_count ?? 0}件
              </strong>
            </div>
            <div>
              <span className="text-slate-500 block">初回報告からの未解決経過</span>
              <strong className="text-sm text-rose-800">
                {riskSummary?.inaction_days_float ?? 0} 日間経過
              </strong>
            </div>
          </div>

          {riskSummary && (
            <div className="border border-slate-400 p-3 text-xs space-y-1">
              <div className="font-extrabold text-slate-900">
                判定所見：{riskSummary.statutory_alert_headline}
              </div>
              <ul className="list-disc list-inside space-y-0.5 text-slate-800">
                {riskSummary.statutory_reasons.map((reason, idx) => (
                  <li key={idx}>{reason}</li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Section 2: Organizational Report & Inaction History */}
        <section className="space-y-2">
          <h2 className="text-sm font-extrabold bg-slate-100 border-l-4 border-slate-900 px-3 py-1.5">
            第2　組織への相談・報告履歴および対応状況（不作為経過記録）
          </h2>

          <table className="w-full border-collapse border border-slate-400 text-xs">
            <thead>
              <tr className="bg-slate-100 text-left">
                <th className="border border-slate-400 p-2 w-28">報告日時</th>
                <th className="border border-slate-400 p-2 w-36">報告先・手段</th>
                <th className="border border-slate-400 p-2">申し入れ内容要旨</th>
                <th className="border border-slate-400 p-2 w-28">対応区分</th>
                <th className="border border-slate-400 p-2">相手方の回答・措置状況</th>
              </tr>
            </thead>
            <tbody>
              {reports.map((rep) => {
                const st = RESPONSE_STATUS_META[rep.response_status];
                return (
                  <tr key={rep.id} className="align-top break-inside-avoid">
                    <td className="border border-slate-400 p-2 font-mono text-[11px]">
                      {rep.reported_at_iso.slice(0, 16).replace("T", " ")}
                    </td>
                    <td className="border border-slate-400 p-2">
                      <div className="font-bold">{rep.reported_to}</div>
                      <div className="text-[11px] text-slate-600">{rep.report_method}</div>
                    </td>
                    <td className="border border-slate-400 p-2 leading-relaxed">
                      {rep.report_summary}
                    </td>
                    <td className="border border-slate-400 p-2 font-bold">
                      {st ? st.label : rep.response_status}
                    </td>
                    <td className="border border-slate-400 p-2 leading-relaxed">
                      {rep.response_note || "具体的措置の回答なし"}
                    </td>
                  </tr>
                );
              })}
              {reports.length === 0 && (
                <tr>
                  <td colSpan={5} className="border border-slate-400 p-3 text-center text-slate-500">
                    組織報告履歴はまだ登録されていません。
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>

        {/* Section 3: Chronological Objective Evidence Log + SHA-256 Digest */}
        <section className="space-y-2">
          <h2 className="text-sm font-extrabold bg-slate-100 border-l-4 border-slate-900 px-3 py-1.5">
            第3　時系列事実経過およびSHA-256改ざん防止証跡一覧（事実と心情の分離記録）
          </h2>

          <table className="w-full border-collapse border border-slate-400 text-[11px]">
            <thead>
              <tr className="bg-slate-100 text-left">
                <th className="border border-slate-400 p-2 w-12">No.</th>
                <th className="border border-slate-400 p-2 w-36">発生日時・場所・区分</th>
                <th className="border border-slate-400 p-2">【客観的な行動・発言の事実（5W1H）】</th>
                <th className="border border-slate-400 p-2 w-48">【心情・心身影響・出欠】</th>
                <th className="border border-slate-400 p-2 w-40">SHA-256証跡ハッシュ</th>
              </tr>
            </thead>
            <tbody>
              {records.map((rec) => (
                <tr key={rec.id} className="align-top break-inside-avoid">
                  <td className="border border-slate-400 p-2 font-mono font-bold text-center">
                    #{rec.sequence_no}
                  </td>
                  <td className="border border-slate-400 p-2 space-y-1">
                    <div className="font-mono font-bold">{rec.occurred_at.replace("T", " ")}</div>
                    <div>場所: {rec.location}</div>
                    <div className="font-semibold text-slate-700">{getRoleShort(rec.reporter_role)}</div>
                    <div className="text-slate-600">関与: {rec.involved_parties}</div>
                  </td>
                  <td className="border border-slate-400 p-2 leading-relaxed">
                    {rec.objective_fact}
                    {rec.attachment_original_name && (
                      <div className="mt-1 font-semibold text-slate-700">
                        [添付証跡: {rec.attachment_original_name}]
                      </div>
                    )}
                  </td>
                  <td className="border border-slate-400 p-2 leading-relaxed space-y-1">
                    <div className="font-bold">[{getAttendanceShort(rec.attendance_status)}]</div>
                    <div>{rec.subjective_note || "—"}</div>
                  </td>
                  <td className="border border-slate-400 p-2 font-mono text-[10px] break-all space-y-1">
                    <div>
                      <span className="text-slate-500">Curr:</span> {rec.current_hash}
                    </div>
                    <div>
                      <span className="text-slate-500">Prev:</span> {rec.prev_hash.slice(0, 24)}...
                    </div>
                    {rec.file_sha256 && (
                      <div>
                        <span className="text-slate-500">File:</span> {rec.file_sha256.slice(0, 24)}...
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* Section 4: Formal Request & Accountability Notice */}
        <section className="border-2 border-slate-800 p-4 text-xs space-y-2 break-inside-avoid">
          <h2 className="font-extrabold text-slate-950">
            第4　要請事項および書面回答のお願い
          </h2>
          <p className="leading-relaxed text-slate-800">
            上記の通り、各事案および貴組織への相談履歴はサーバータイムスタンプおよびSHA-256ハッシュチェーンにより改ざん不能な状態で保全されております。
            つきましては、本書面受領後<strong>7日以内</strong>に、（1）組織的調査体制の発足日時、（2）対象者の物理的・心理的安全確保措置の具体的内容、（3）今後の再発防止および連絡窓口について、<strong>書面（または電子メール）にてご回答</strong>くださいますよう正式に要請いたします。
          </p>
          <div className="pt-2 border-t border-slate-300 font-mono text-[10px] text-slate-600 flex flex-wrap justify-between gap-2">
            <span>Chain Head Digest: {chainVerification?.head_hash || records[records.length - 1]?.current_hash || "NONE"}</span>
            <span>Generated by iijime (SafeNote Sentry Open Platform)</span>
          </div>
        </section>
      </article>
    </div>
  );
}
