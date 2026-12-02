"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Clock,
  Gavel,
  Plus,
  RefreshCw,
  Scale,
  Send,
} from "lucide-react";
import {
  createOrgReport,
  OrganizationReport,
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
  reports: OrganizationReport[];
  riskSummary: StatutoryRiskSummary | null;
  onChanged: () => void;
  onJumpToReportTab?: () => void;
}

function formatDurationDHMS(totalSeconds: number) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(safe / 86400);
  const hours = Math.floor((safe % 86400) / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return { days, hours: pad(hours), mins: pad(mins), secs: pad(secs) };
}

export default function InactionTracker({
  mode,
  reports,
  riskSummary,
  onChanged,
  onJumpToReportTab,
}: InactionTrackerProps) {
  const dict = DOMAIN_CONFIG[mode];

  // Live ticking counter anchored to oldest_unresolved_reported_at
  const [liveElapsedSec, setLiveElapsedSec] = useState<number>(
    riskSummary?.inaction_seconds || 0
  );

  useEffect(() => {
    if (!riskSummary?.oldest_unresolved_reported_at) {
      setLiveElapsedSec(0);
      return;
    }
    const originMs = new Date(riskSummary.oldest_unresolved_reported_at).getTime();
    const updateTick = () => {
      const diff = Math.max(0, Math.floor((Date.now() - originMs) / 1000));
      setLiveElapsedSec(diff);
    };
    updateTick();
    const id = window.setInterval(updateTick, 1000);
    return () => window.clearInterval(id);
  }, [riskSummary?.oldest_unresolved_reported_at]);

  // Form state for adding a school/workplace report
  const getNowLocal = () => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
      d.getHours()
    )}:${pad(d.getMinutes())}`;
  };

  const [reportedAt, setReportedAt] = useState<string>(getNowLocal());
  const [reportedTo, setReportedTo] = useState<string>("");
  const [reportMethod, setReportMethod] = useState<string>(
    mode === "school" ? "連絡帳および電話連絡" : "社内相談窓口メール・面談"
  );
  const [reportSummary, setReportSummary] = useState<string>("");
  const [responseStatus, setResponseStatus] = useState<string>("unaddressed");
  const [responseNote, setResponseNote] = useState<string>("");
  const [saving, setSaving] = useState<boolean>(false);
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  useEffect(() => {
    setReportMethod(mode === "school" ? "連絡帳および電話連絡" : "社内相談窓口メール・面談");
  }, [mode]);

  const handleAddReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportedTo.trim() || !reportSummary.trim()) return;
    setSaving(true);
    try {
      await createOrgReport({
        domain_mode: mode,
        reported_at_iso: reportedAt,
        reported_to: reportedTo.trim(),
        report_method: reportMethod.trim(),
        report_summary: reportSummary.trim(),
        response_status: responseStatus,
        response_note: responseNote.trim(),
      });
      setReportedTo("");
      setReportSummary("");
      setResponseNote("");
      onChanged();
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatusUpdate = async (
    rep: OrganizationReport,
    nextStatus: string
  ) => {
    setUpdatingId(rep.id);
    try {
      await updateOrgReportStatus(rep.id, {
        response_status: nextStatus,
        response_note: rep.response_note,
      });
      onChanged();
    } finally {
      setUpdatingId(null);
    }
  };

  const dhms = formatDurationDHMS(liveElapsedSec);
  const hasUnresolved = (riskSummary?.unresolved_report_count || 0) > 0;

  return (
    <div className="space-y-6">
      {/* Top Grid: Live Red Inaction Counter + Statutory Risk Alert */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Red Inaction Timer Card */}
        <div
          data-testid="inaction-timer-card"
          className={`lg:col-span-5 rounded-2xl p-5 border-2 shadow-sm flex flex-col justify-between ${
            hasUnresolved
              ? "bg-rose-950 text-white border-rose-600"
              : "bg-emerald-950 text-white border-emerald-600"
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold ${
                  hasUnresolved
                    ? "bg-rose-600 text-white animate-pulse"
                    : "bg-emerald-600 text-white"
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                {hasUnresolved
                  ? "組織の不作為（放置日数）カウントアップ中"
                  : "未対応・放置案件なし"}
              </span>
              <span className="text-[11px] font-mono text-rose-200">
                初期対応SLA基準: 48時間以内
              </span>
            </div>

            <h2 className="mt-3 text-sm font-semibold text-rose-100">
              初回報告（{dict.orgUnitName}）からの未解決経過時間：
            </h2>

            {hasUnresolved ? (
              <div
                data-testid="inaction-red-counter"
                className="mt-2 py-4 px-3 rounded-xl bg-black/35 border border-rose-500/50 text-center"
              >
                <div className="font-mono font-extrabold text-3xl sm:text-4xl text-rose-400 tracking-tight">
                  {dhms.days}
                  <span className="text-lg text-rose-200 mx-1">日</span>
                  {dhms.hours}
                  <span className="text-lg text-rose-200 mx-1">時間</span>
                  {dhms.mins}
                  <span className="text-lg text-rose-200 mx-1">分</span>
                  {dhms.secs}
                  <span className="text-lg text-rose-200 ml-1">秒</span>
                </div>
                <p className="text-xs text-rose-200 mt-2">
                  「未対応」または具体的措置のない「様子見」が {riskSummary?.unresolved_report_count} 件継続中
                </p>
              </div>
            ) : (
              <div className="mt-3 py-6 px-4 rounded-xl bg-black/25 text-center text-emerald-200 text-sm font-bold">
                現在、放置状態の相談履歴はありません（すべて指導・エスカレーション対応済）
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-white/15 flex items-center justify-between text-xs">
            <span className="text-rose-200">
              保健室/別室: <strong>{riskSummary?.separate_room_count ?? 0}件</strong> ／ 欠席/休職:{" "}
              <strong>{riskSummary?.absent_count ?? 0}件</strong>
            </span>
            {onJumpToReportTab && (
              <button
                type="button"
                onClick={onJumpToReportTab}
                className="px-3 py-1.5 rounded-lg bg-white text-rose-950 font-bold hover:bg-rose-100 transition"
              >
                A4報告書を生成 →
              </button>
            )}
          </div>
        </div>

        {/* Legal / Statutory Alert Box */}
        <div
          data-testid="statutory-alert-card"
          className={`lg:col-span-7 rounded-2xl p-5 border-2 shadow-sm space-y-3 ${
            riskSummary?.risk_level === "critical"
              ? "bg-rose-50 border-rose-400 text-rose-950"
              : riskSummary?.risk_level === "high"
              ? "bg-amber-50 border-amber-400 text-amber-950"
              : "bg-slate-50 border-slate-300 text-slate-900"
          }`}
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className={`w-6 h-6 shrink-0 mt-0.5 ${
                riskSummary?.risk_level === "critical" ? "text-rose-600" : "text-amber-600"
              }`}
            />
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-rose-700 flex items-center gap-1.5">
                <Scale className="w-3.5 h-3.5" />
                法的根拠・該当リスク自動判定（{riskSummary?.primary_law_title}）
              </div>
              <h3 className="text-base sm:text-lg font-extrabold mt-0.5 leading-snug">
                {riskSummary?.statutory_alert_headline}
              </h3>
            </div>
          </div>

          <div className="space-y-1.5 bg-white/85 rounded-xl p-3.5 border border-rose-200/80">
            <div className="text-xs font-bold text-slate-800">【判定根拠ファクト】</div>
            <ul className="list-disc list-inside space-y-1 text-xs text-slate-800 leading-relaxed">
              {riskSummary?.statutory_reasons.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </div>

          <div className="space-y-1.5 bg-white/85 rounded-xl p-3.5 border border-slate-200">
            <div className="text-xs font-bold text-slate-800 flex items-center gap-1">
              <Gavel className="w-3.5 h-3.5 text-indigo-600" />
              推奨される構造的エスカレーション手順（私刑ではなく公的説明責任ルート）
            </div>
            <ol className="list-decimal list-inside space-y-1 text-xs text-slate-700 leading-relaxed">
              {riskSummary?.recommended_actions.map((act, i) => (
                <li key={i}>{act}</li>
              ))}
            </ol>
          </div>
        </div>
      </div>

      {/* Log New Report to School / Workplace */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6">
        <h3 className="text-base font-bold text-slate-900 flex items-center gap-2 mb-3">
          <Plus className="w-5 h-5 text-teal-600" />
          {dict.orgUnitName}への相談・報告履歴を記録（放置タイマー起点登録）
        </h3>

        <form onSubmit={handleAddReport} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">報告日時</label>
              <input
                type="datetime-local"
                value={reportedAt}
                onChange={(e) => setReportedAt(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">報告先（役職・担当者）</label>
              <input
                type="text"
                required
                value={reportedTo}
                onChange={(e) => setReportedTo(e.target.value)}
                placeholder={dict.orgRecipientPlaceholder}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">報告手段</label>
              <input
                type="text"
                value={reportMethod}
                onChange={(e) => setReportMethod(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">相手方の対応ステータス</label>
              <select
                value={responseStatus}
                onChange={(e) => setResponseStatus(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                {Object.entries(RESPONSE_STATUS_META).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                申し入れた事実および要請事項
              </label>
              <textarea
                rows={2}
                required
                value={reportSummary}
                onChange={(e) => setReportSummary(e.target.value)}
                placeholder="何を伝え、どのような安全配慮・事実確認を求めたかを記録"
                className="w-full rounded-xl border border-slate-300 p-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                学校・職場側の回答内容（「様子を見ましょう」等の発言を正確に記録）
              </label>
              <textarea
                rows={2}
                value={responseNote}
                onChange={(e) => setResponseNote(e.target.value)}
                placeholder="相手方の実際の返答・対応の有無を記録"
                className="w-full rounded-xl border border-slate-300 p-2.5 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold shadow-sm transition"
            >
              <Send className="w-4 h-4" />
              {saving ? "記録中..." : "報告・対応履歴を刻印する"}
            </button>
          </div>
        </form>
      </section>

      {/* Organization Report History List */}
      <section className="space-y-3">
        <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <Building2 className="w-5 h-5 text-slate-700" />
          記録済み組織報告・対応ステータス履歴（全 {reports.length} 件）
        </h3>

        <div className="space-y-3">
          {reports.map((rep) => {
            const st = RESPONSE_STATUS_META[rep.response_status] || {
              label: rep.response_status,
              colorClass: "bg-slate-100 text-slate-800 border-slate-300",
              isUnresolved: false,
            };
            const elapsedDays = Math.max(
              0,
              Math.floor(
                (Date.now() - new Date(rep.reported_at_iso).getTime()) / (1000 * 86400)
              )
            );

            return (
              <div
                key={rep.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">
                      報告先: {rep.reported_to}
                    </span>
                    <span className="text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                      {rep.reported_at_iso.slice(0, 16).replace("T", " ")}（{rep.report_method}）
                    </span>
                    {st.isUnresolved && (
                      <span className="text-xs font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                        報告から {elapsedDays}日 経過中
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${st.colorClass}`}>
                      {st.label}
                    </span>
                    <select
                      aria-label="対応ステータス変更"
                      disabled={updatingId === rep.id}
                      value={rep.response_status}
                      onChange={(e) => handleQuickStatusUpdate(rep, e.target.value)}
                      className="text-xs rounded-lg border border-slate-300 px-2 py-1 bg-slate-50 font-semibold"
                    >
                      {Object.entries(RESPONSE_STATUS_META).map(([k, m]) => (
                        <option key={k} value={k}>
                          変更: {m.label}
                        </option>
                      ))}
                    </select>
                    {updatingId === rep.id && (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-slate-500" />
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-200">
                    <div className="font-bold text-slate-700 mb-1">【報告・要請内容】</div>
                    <p className="text-slate-800 leading-relaxed">{rep.report_summary}</p>
                  </div>
                  <div
                    className={`rounded-xl p-3 border ${
                      st.isUnresolved
                        ? "bg-rose-50/60 border-rose-200"
                        : "bg-emerald-50/60 border-emerald-200"
                    }`}
                  >
                    <div className="font-bold text-slate-700 mb-1">【組織側の回答・対応状況】</div>
                    <p className="text-slate-800 leading-relaxed">
                      {rep.response_note || "（具体的な回答・措置記録なし）"}
                    </p>
                  </div>
                </div>

                <div className="text-[11px] font-mono text-slate-400">
                  監査ハッシュ SHA-256: {rep.record_hash}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
