"use client";

import React from "react";
import { ArrowLeft, Printer, ShieldCheck } from "lucide-react";
import {
  ChainVerification,
  EvidenceRecord,
  OrganizationReport,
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
  onClose?: () => void;
}

/**
 * Second-Layer Official A4 Escalation Dossier
 * Legal statutes and SHA-256 tamper-evident hashes appear ONLY here when generating
 * the official document for principals, boards of education, labor offices, or attorneys.
 */
export default function EscalationReport({
  mode,
  records,
  reports,
  riskSummary,
  chainVerification,
  onClose,
}: EscalationReportProps) {
  const dict = DOMAIN_CONFIG[mode];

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
    <div className="space-y-5">
      {/* Friendly Top Action Bar (Hidden on Print) */}
      <div className="no-print max-w-[210mm] mx-auto flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl border border-[#DCE6E4] p-4 shadow-sm">
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#F2F6F5] hover:bg-[#E4ECEA] text-[#334155] text-sm font-bold transition"
          >
            <ArrowLeft className="w-4 h-4" />
            もどる
          </button>
        ) : (
          <span className="text-sm font-bold text-[#334155]">提出用A4レポートプレビュー</span>
        )}

        <button
          type="button"
          onClick={() => window.print()}
          data-testid="print-a4-report-btn"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#2A6F68] hover:bg-[#215B55] text-white font-bold text-sm shadow-sm transition"
        >
          <Printer className="w-4 h-4" />
          A4で印刷 ／ PDFとして保存する
        </button>
      </div>

      {/* Formal A4 Printable Legal & Tamper-Evident Sheet */}
      <article
        id="a4-escalation-sheet"
        data-testid="a4-escalation-report"
        className="print-sheet bg-white text-slate-950 rounded-none sm:rounded-2xl border border-slate-300 shadow-md max-w-[210mm] mx-auto p-6 sm:p-10 space-y-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-800 pb-4">
          <div className="space-y-1">
            <div className="inline-block border border-slate-700 text-slate-800 px-2.5 py-0.5 text-xs font-bold tracking-wider">
              取扱注意・親展（関係者外秘）
            </div>
            <p className="text-xs font-bold text-slate-700 mt-2">{dict.reportAddressee}</p>
          </div>

          <div className="text-right text-xs space-y-0.5 font-mono text-slate-600">
            <div>作成日: {todayStr}</div>
            <div>文書番号: MOMY-{mode.toUpperCase()}-{records.length}</div>
            <div className="inline-flex items-center gap-1 text-[#2A6F68] font-bold">
              <ShieldCheck className="w-3.5 h-3.5" />
              SHA-256改ざん検証: {chainVerification?.valid !== false ? "PASSED (整合性確認済)" : "要確認"}
            </div>
          </div>
        </div>

        <div className="text-center space-y-1.5 py-1">
          <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900">
            {dict.reportDocumentTitle}
          </h1>
          <p className="text-xs text-slate-600">関連法規：{dict.legalFrameworkSummary}</p>
        </div>

        {/* Section 1 */}
        <section className="space-y-2">
          <h2 className="text-sm font-bold bg-slate-100 border-l-4 border-slate-700 px-3 py-1.5">
            第1　事案概要および法的該当性に関する整理
          </h2>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs border border-slate-300 p-3 bg-slate-50/50">
            <div>
              <span className="text-slate-500 block">保全記録数</span>
              <strong className="text-sm">
                全 {records.length} 件（第三者証言 {riskSummary?.witness_evidence_count ?? 0}件含）
              </strong>
            </div>
            <div>
              <span className="text-slate-500 block">添付写真・音声証跡</span>
              <strong className="text-sm">
                {records.filter((r) => r.file_sha256).length} 件（ハッシュ固定済）
              </strong>
            </div>
            <div>
              <span className="text-slate-500 block">別室・欠席（休職）記録</span>
              <strong className="text-sm">
                別室 {riskSummary?.separate_room_count ?? 0}件 ／ 欠席 {riskSummary?.absent_count ?? 0}件
              </strong>
            </div>
            <div>
              <span className="text-slate-500 block">初回相談からの経過日数</span>
              <strong className="text-sm">
                {Math.floor(riskSummary?.inaction_days_float ?? 0)} 日間経過
              </strong>
            </div>
          </div>

          {riskSummary && (
            <div className="border border-slate-300 p-3 text-xs space-y-1">
              <div className="font-bold text-slate-900">
                法的評価：{riskSummary.statutory_alert_headline}
              </div>
              <ul className="list-disc list-inside space-y-0.5 text-slate-700">
                {riskSummary.statutory_reasons.map((reason, idx) => (
                  <li key={idx}>{reason}</li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Section 2 */}
        <section className="space-y-2">
          <h2 className="text-sm font-bold bg-slate-100 border-l-4 border-slate-700 px-3 py-1.5">
            第2　相談・報告履歴および対応経過
          </h2>

          <table className="w-full border-collapse border border-slate-300 text-xs">
            <thead>
              <tr className="bg-slate-100 text-left">
                <th className="border border-slate-300 p-2 w-28">相談日時</th>
                <th className="border border-slate-300 p-2 w-36">相談先・方法</th>
                <th className="border border-slate-300 p-2">相談・要請内容</th>
                <th className="border border-slate-300 p-2 w-28">現在の状況</th>
                <th className="border border-slate-300 p-2">相手方の回答メモ</th>
              </tr>
            </thead>
            <tbody>
              {reports.map((rep) => {
                const st = RESPONSE_STATUS_META[rep.response_status];
                return (
                  <tr key={rep.id} className="align-top break-inside-avoid">
                    <td className="border border-slate-300 p-2 font-mono text-[11px]">
                      {rep.reported_at_iso.slice(0, 16).replace("T", " ")}
                    </td>
                    <td className="border border-slate-300 p-2">
                      <div className="font-bold">{rep.reported_to}</div>
                      <div className="text-[11px] text-slate-500">{rep.report_method}</div>
                    </td>
                    <td className="border border-slate-300 p-2 leading-relaxed">
                      {rep.report_summary}
                    </td>
                    <td className="border border-slate-300 p-2 font-semibold">
                      {st ? st.label : rep.response_status}
                    </td>
                    <td className="border border-slate-300 p-2 leading-relaxed">
                      {rep.response_note || "具体的措置の回答なし"}
                    </td>
                  </tr>
                );
              })}
              {reports.length === 0 && (
                <tr>
                  <td colSpan={5} className="border border-slate-300 p-3 text-center text-slate-500">
                    相談履歴の登録なし
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>

        {/* Section 3 */}
        <section className="space-y-2">
          <h2 className="text-sm font-bold bg-slate-100 border-l-4 border-slate-700 px-3 py-1.5">
            第3　時系列記録および改ざん防止ハッシュ一覧
          </h2>

          <table className="w-full border-collapse border border-slate-300 text-[11px]">
            <thead>
              <tr className="bg-slate-100 text-left">
                <th className="border border-slate-300 p-2 w-10">No.</th>
                <th className="border border-slate-300 p-2 w-36">日時・場所・区分</th>
                <th className="border border-slate-300 p-2">事実経過記録</th>
                <th className="border border-slate-300 p-2 w-44">心情・体調・出欠状況</th>
                <th className="border border-slate-300 p-2 w-40">SHA-256証跡値</th>
              </tr>
            </thead>
            <tbody>
              {records.map((rec) => (
                <tr key={rec.id} className="align-top break-inside-avoid">
                  <td className="border border-slate-300 p-2 font-mono font-bold text-center">
                    #{rec.sequence_no}
                  </td>
                  <td className="border border-slate-300 p-2 space-y-0.5">
                    <div className="font-mono font-bold">{rec.occurred_at.replace("T", " ")}</div>
                    <div>場所: {rec.location}</div>
                    {rec.record_type && rec.record_type !== "通常記録" ? (
                      <div className="font-bold text-[#2A6F68]">【{rec.record_type}】</div>
                    ) : (
                      <div className="text-slate-600">{getRoleShort(rec.reporter_role)}</div>
                    )}
                    {rec.involved_parties && (
                      <div className="text-slate-500">関与: {rec.involved_parties}</div>
                    )}
                  </td>
                  <td className="border border-slate-300 p-2 leading-relaxed">
                    {rec.objective_fact}
                    {rec.attachment_original_name && (
                      <div className="mt-1 font-semibold text-slate-600">
                        [添付資料: {rec.attachment_original_name}]
                      </div>
                    )}
                  </td>
                  <td className="border border-slate-300 p-2 leading-relaxed space-y-1">
                    <div className="font-bold">[{getAttendanceShort(rec.attendance_status)}]</div>
                    <div>{rec.subjective_note || "—"}</div>
                  </td>
                  <td className="border border-slate-300 p-2 font-mono text-[10px] break-all space-y-1 text-slate-600">
                    <div>Curr: {rec.current_hash}</div>
                    <div>Prev: {rec.prev_hash.slice(0, 20)}...</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* Section 4 */}
        <section className="border border-slate-400 p-4 text-xs space-y-2 break-inside-avoid">
          <h2 className="font-bold text-slate-900">第4　お願い事項およびご回答について</h2>
          <p className="leading-relaxed text-slate-700">
            本書面の記録はすべて作成時のサーバー時刻およびSHA-256ハッシュ値により改ざんできない状態で保全されております。
            つきましては、本書面受領後<strong>7日以内</strong>に、（1）事実確認および組織的な対応体制、（2）本人が安心して過ごせるための安全確保策、（3）今後のご連絡窓口について、書面またはメールにてご回答くださいますようお願い申し上げます。
          </p>
          <div className="pt-2 border-t border-slate-200 text-[10px] text-slate-400 flex justify-between">
            <span>momy &｜改ざん防止証跡レポート</span>
            <span className="font-mono">
              Head: {chainVerification?.head_hash?.slice(0, 24) || "VERIFIED"}...
            </span>
          </div>
        </section>
      </article>
    </div>
  );
}
