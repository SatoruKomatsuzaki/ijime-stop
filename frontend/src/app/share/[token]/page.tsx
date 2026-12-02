"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  Lock,
  Printer,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import IijimeLogo from "@/components/IijimeLogo";
import {
  fetchPublicShareBundle,
  getEvidenceFileUrl,
  SharedBundle,
} from "@/lib/api";
import { DOMAIN_CONFIG, RESPONSE_STATUS_META } from "@/lib/domainConfig";

export default function SharedVerificationPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token || "";

  const [bundle, setBundle] = useState<SharedBundle | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    fetchPublicShareBundle(token)
      .then((data) => {
        setBundle(data);
        setError(null);
      })
      .catch((err: unknown) => {
        setError(
          err instanceof Error
            ? err.message
            : "共有トークンが無効または期限切れです。"
        );
      })
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="text-sm font-bold text-slate-600 animate-pulse">
          SHA-256 ハッシュチェーン整合性と閲覧トークンを検証しています...
        </div>
      </div>
    );
  }

  if (error || !bundle) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-6 space-y-4">
        <ShieldAlert className="w-12 h-12 text-rose-600" />
        <h1 className="text-lg font-extrabold text-slate-900">
          限定検証リンクにアクセスできません
        </h1>
        <p className="text-sm text-slate-600">{error}</p>
        <Link
          href="/"
          className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
        >
          トップ画面へ戻る
        </Link>
      </div>
    );
  }

  const dict = DOMAIN_CONFIG[bundle.share_info.domain_mode];

  return (
    <div className="min-h-screen bg-slate-100 pb-12">
      {/* Read-Only Verification Header */}
      <header className="no-print bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <IijimeLogo compact />
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-900 text-xs font-bold">
              <Eye className="w-3.5 h-3.5" />
              公的機関・担当者専用 読み取り専用検証ビュー
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold"
            >
              <Printer className="w-3.5 h-3.5" />
              A4印刷 / PDF保存
            </button>
            <Link
              href="/"
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              ダッシュボードへ
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 pt-6 space-y-6">
        {/* Token Recipient & Chain Verification Certificate */}
        <section
          data-testid="shared-verification-banner"
          className="no-print bg-emerald-950 text-white rounded-2xl p-5 shadow-md border border-emerald-700 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 text-emerald-300 text-xs font-bold">
              <Lock className="w-4 h-4" />
              ワンタイム検証トークン認証済（検索エンジン非公開・第三者転送厳禁）
            </div>
            <span className="text-xs font-mono text-emerald-200">
              有効期限: {bundle.share_info.expires_at_iso.slice(0, 16).replace("T", " ")} ／ 累計確認回数:{" "}
              {bundle.share_info.access_count}回
            </span>
          </div>
          <h1 className="text-base sm:text-lg font-extrabold">
            宛先：{bundle.share_info.recipient_label}
          </h1>
          <div className="flex items-center gap-2 pt-1 text-xs text-emerald-200 font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              {bundle.chain_verification.status_label}（全{" "}
              {bundle.chain_verification.total_records} ブロック検証完了 ／ Head:{" "}
              {bundle.chain_verification.head_hash.slice(0, 24)}...）
            </span>
          </div>
        </section>

        {/* Printable Read-Only Dossier */}
        <article className="print-sheet bg-white rounded-2xl border border-slate-300 shadow-sm p-6 sm:p-8 space-y-6">
          <div className="border-b-2 border-slate-900 pb-4 flex flex-wrap justify-between gap-3">
            <div>
              <span className="text-xs font-extrabold text-rose-800 border border-rose-700 px-2 py-0.5">
                読み取り専用・改ざん防止検証書面
              </span>
              <h2 className="text-lg font-extrabold text-slate-900 mt-2">
                {dict.reportDocumentTitle}
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                開示対象：{bundle.share_info.recipient_label}
              </p>
            </div>
            <div className="text-xs font-mono text-right text-slate-600">
              <div>検証時刻: {bundle.chain_verification.verified_at_iso.slice(0, 19)}</div>
              <div className="text-emerald-700 font-bold flex items-center justify-end gap-1 mt-1">
                <ShieldCheck className="w-4 h-4" />
                Tamper-Check: {bundle.chain_verification.valid ? "PASSED" : "FAILED"}
              </div>
            </div>
          </div>

          {/* Statutory Risk Box */}
          <div className="bg-rose-50 border border-rose-300 rounded-xl p-4 text-xs space-y-1.5">
            <div className="font-extrabold text-rose-950 text-sm">
              {bundle.risk_summary.statutory_alert_headline}
            </div>
            <div className="text-rose-900 font-semibold">
              初回報告からの未解決経過: {bundle.risk_summary.inaction_days_float} 日間 ／ 別室:{" "}
              {bundle.risk_summary.separate_room_count}件 ／ 欠席・休職:{" "}
              {bundle.risk_summary.absent_count}件
            </div>
            <ul className="list-disc list-inside text-slate-800 space-y-0.5">
              {bundle.risk_summary.statutory_reasons.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </div>

          {/* Organization Reports */}
          <div className="space-y-2">
            <h3 className="text-sm font-extrabold text-slate-900">
              1. 組織への相談・報告履歴（全 {bundle.organization_reports.length} 件）
            </h3>
            <div className="space-y-2">
              {bundle.organization_reports.map((rep) => (
                <div key={rep.id} className="border border-slate-300 rounded-lg p-3 text-xs space-y-1">
                  <div className="flex flex-wrap justify-between font-bold">
                    <span>
                      {rep.reported_at_iso.slice(0, 16).replace("T", " ")} → {rep.reported_to}（
                      {rep.report_method}）
                    </span>
                    <span className="text-rose-800">
                      状態: {RESPONSE_STATUS_META[rep.response_status]?.label || rep.response_status}
                    </span>
                  </div>
                  <div>申入内容: {rep.report_summary}</div>
                  <div className="text-slate-600">組織側回答: {rep.response_note}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Evidence Records */}
          <div className="space-y-3">
            <h3 className="text-sm font-extrabold text-slate-900">
              2. 時系列エビデンスおよびSHA-256証跡チェーン（全 {bundle.evidence_records.length} 件）
            </h3>
            {bundle.evidence_records.map((rec) => {
              const fileUrl = rec.attachment_stored_name
                ? getEvidenceFileUrl(rec.attachment_stored_name)
                : null;
              return (
                <div
                  key={rec.id}
                  className="border border-slate-300 rounded-xl p-4 text-xs space-y-2 break-inside-avoid"
                >
                  <div className="flex flex-wrap justify-between gap-2 font-bold border-b border-slate-200 pb-1.5">
                    <span>
                      Block #{rec.sequence_no} ｜ 発生: {rec.occurred_at.replace("T", " ")} ｜ 場所:{" "}
                      {rec.location}
                    </span>
                    <span className="text-slate-600">関与: {rec.involved_parties}</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                    <div className="md:col-span-8 bg-sky-50/70 p-2.5 rounded border border-sky-200">
                      <div className="font-bold text-sky-950 mb-0.5">【客観的な行動・発言の事実】</div>
                      <p className="leading-relaxed text-slate-900">{rec.objective_fact}</p>
                    </div>
                    <div className="md:col-span-4 bg-amber-50/70 p-2.5 rounded border border-amber-200">
                      <div className="font-bold text-amber-950 mb-0.5">【推測・心情・心身状況】</div>
                      <p className="leading-relaxed text-slate-800">{rec.subjective_note || "—"}</p>
                    </div>
                  </div>
                  {fileUrl && rec.attachment_mime?.startsWith("image/") && (
                    <img
                      src={fileUrl}
                      alt={rec.attachment_original_name || "証拠画像"}
                      className="max-h-40 rounded border border-slate-300"
                    />
                  )}
                  {fileUrl && rec.attachment_mime?.startsWith("audio/") && (
                    <audio controls preload="metadata" src={fileUrl} className="w-full h-8 no-print" />
                  )}
                  <div className="font-mono text-[10px] text-slate-500 break-all">
                    SHA-256: {rec.current_hash} (Prev: {rec.prev_hash.slice(0, 20)}...)
                  </div>
                </div>
              );
            })}
          </div>
        </article>
      </main>
    </div>
  );
}
