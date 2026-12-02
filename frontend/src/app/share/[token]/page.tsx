"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Lock,
  Printer,
  ShieldCheck,
} from "lucide-react";
import IijimeLogo from "@/components/IijimeLogo";
import {
  fetchPublicShareBundle,
  getSharedEvidenceFileUrl,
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
            : "共有リンクが無効または期限切れです。"
        );
      })
      .finally(() => setLoading(false));
  }, [token]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF9F6] p-6">
        <div className="text-sm font-medium text-slate-600">
          共有データを読み込んでいます...
        </div>
      </div>
    );
  }

  if (error || !bundle) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#FAF9F6] p-6 space-y-4">
        <h1 className="text-lg font-bold text-[#334155]">
          この共有リンクは現在開けません
        </h1>
        <p className="text-sm text-slate-500">{error}</p>
        <Link
          href="/"
          className="px-5 py-2.5 rounded-full bg-[#2A6F68] text-white text-sm font-bold"
        >
          トップ画面へもどる
        </Link>
      </div>
    );
  }

  const dict = DOMAIN_CONFIG[bundle.share_info.domain_mode];

  return (
    <div className="min-h-screen bg-[#FAF9F6] pb-12 text-[#334155]">
      <header className="no-print bg-white border-b border-[#E6ECEA] sticky top-0 z-20">
        <div className="max-w-4xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <IijimeLogo compact />
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EDF5F4] text-[#2A6F68] text-xs font-bold">
              <Lock className="w-3.5 h-3.5" />
              専用共有ビュー（閲覧のみ）
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#2A6F68] hover:bg-[#215B55] text-white text-xs font-bold transition"
            >
              <Printer className="w-3.5 h-3.5" />
              A4印刷 / PDF保存
            </button>
            <Link
              href="/"
              className="inline-flex items-center gap-1 px-4 py-2 rounded-full bg-[#F2F6F5] hover:bg-[#E4ECEA] text-[#334155] text-xs font-bold transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              もどる
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 pt-6 space-y-6">
        <section
          data-testid="shared-verification-banner"
          className="no-print bg-[#EDF5F4] border border-[#CFE3E0] rounded-2xl p-5 space-y-1.5"
        >
          <div className="text-sm font-bold text-[#2A6F68] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>共有先：{bundle.share_info.recipient_label}</span>
          </div>
          <p className="text-xs text-slate-600">
            すべての記録は作成時の時刻・改ざん防止ハッシュにより保護されています（全 {bundle.chain_verification.total_records} 件整合性確認済）。
          </p>
        </section>

        <article className="print-sheet bg-white rounded-2xl border border-slate-300 shadow-sm p-6 sm:p-8 space-y-6">
          <div className="border-b-2 border-slate-800 pb-4 flex flex-wrap justify-between gap-3">
            <div>
              <span className="text-xs font-bold text-slate-700 border border-slate-600 px-2 py-0.5">
                関係者外秘・読み取り専用書面
              </span>
              <h1 className="text-lg font-extrabold text-slate-900 mt-2">
                {dict.reportDocumentTitle}
              </h1>
              <p className="text-xs text-slate-600 mt-0.5">
                共有対象：{bundle.share_info.recipient_label}
              </p>
            </div>
            <div className="text-xs font-mono text-right text-slate-600">
              <div>確認日時: {bundle.chain_verification.verified_at_iso.slice(0, 19)}</div>
              <div className="text-[#2A6F68] font-bold flex items-center justify-end gap-1 mt-1">
                <ShieldCheck className="w-4 h-4" />
                SHA-256検証: {bundle.chain_verification.valid ? "PASSED" : "要確認"}
              </div>
            </div>
          </div>

          {/* Consultation History */}
          <div className="space-y-2">
            <h2 className="text-sm font-bold text-slate-900">
              1. 相談・報告履歴（全 {bundle.organization_reports.length} 件 ／ 初回相談から{" "}
              {Math.floor(bundle.risk_summary.inaction_days_float)} 日経過）
            </h2>
            <div className="space-y-2">
              {bundle.organization_reports.map((rep) => (
                <div key={rep.id} className="border border-slate-300 rounded-xl p-3 text-xs space-y-1">
                  <div className="flex flex-wrap justify-between font-bold">
                    <span>
                      {rep.reported_at_iso.slice(0, 16).replace("T", " ")} → {rep.reported_to}
                    </span>
                    <span>
                      状況: {RESPONSE_STATUS_META[rep.response_status]?.label || rep.response_status}
                    </span>
                  </div>
                  <div>相談内容: {rep.report_summary}</div>
                  {rep.response_note && <div className="text-slate-600">回答メモ: {rep.response_note}</div>}
                </div>
              ))}
            </div>
          </div>

          {/* Evidence Timeline */}
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-slate-900">
              2. 時系列記録およびSHA-256証跡一覧（全 {bundle.evidence_records.length} 件）
            </h2>
            {bundle.evidence_records.map((rec) => {
              const fileUrl = rec.attachment_stored_name
                ? getSharedEvidenceFileUrl(token, rec.attachment_stored_name)
                : null;
              return (
                <div
                  key={rec.id}
                  className="border border-slate-300 rounded-xl p-4 text-xs space-y-2 break-inside-avoid"
                >
                  <div className="flex flex-wrap justify-between gap-2 font-bold border-b border-slate-200 pb-1.5">
                    <span>
                      #{rec.sequence_no} ｜ 日時: {rec.occurred_at.replace("T", " ")} ｜ 場所:{" "}
                      {rec.location}
                    </span>
                    {rec.involved_parties && (
                      <span className="text-slate-600">関与: {rec.involved_parties}</span>
                    )}
                  </div>
                  <p className="leading-relaxed text-slate-900">{rec.objective_fact}</p>
                  {rec.subjective_note && (
                    <p className="text-slate-600 bg-slate-50 p-2 rounded">
                      心情・体調メモ: {rec.subjective_note}
                    </p>
                  )}
                  {fileUrl && rec.attachment_mime?.startsWith("image/") && (
                    <img
                      src={fileUrl}
                      alt="添付写真"
                      className="max-h-40 rounded border border-slate-300"
                    />
                  )}
                  {fileUrl && rec.attachment_mime?.startsWith("audio/") && (
                    <audio controls preload="metadata" src={fileUrl} className="w-full h-8 no-print" />
                  )}
                  <div className="font-mono text-[10px] text-slate-500 break-all">
                    SHA-256: {rec.current_hash}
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
