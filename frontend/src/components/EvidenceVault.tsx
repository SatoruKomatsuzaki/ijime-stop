"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  FileCheck2,
  FileText,
  Image as ImageIcon,
  Link2,
  Lock,
  Mic,
  PlusCircle,
  ShieldAlert,
  ShieldCheck,
  Upload,
  Users,
} from "lucide-react";
import {
  ChainVerification,
  createEvidence,
  EvidenceRecord,
  getEvidenceFileUrl,
  verifyEvidenceChain,
} from "@/lib/api";
import { DOMAIN_CONFIG, DomainMode } from "@/lib/domainConfig";

interface EvidenceVaultProps {
  mode: DomainMode;
  records: EvidenceRecord[];
  onRecordCreated: (rec: EvidenceRecord) => void;
}

export default function EvidenceVault({
  mode,
  records,
  onRecordCreated,
}: EvidenceVaultProps) {
  const dict = DOMAIN_CONFIG[mode];

  const getInitialDatetime = () => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(
      now.getHours()
    )}:${pad(now.getMinutes())}`;
  };

  const [occurredAt, setOccurredAt] = useState<string>(getInitialDatetime());
  const [locationPreset, setLocationPreset] = useState<string>(dict.locationPresets[0]);
  const [locationDetail, setLocationDetail] = useState<string>("");
  const [reporterRole, setReporterRole] = useState<string>("guardian");
  const [involvedParties, setInvolvedParties] = useState<string>("");
  const [objectiveFact, setObjectiveFact] = useState<string>("");
  const [subjectiveNote, setSubjectiveNote] = useState<string>("");
  const [attendanceStatus, setAttendanceStatus] = useState<string>("normal");
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const [chainResult, setChainResult] = useState<ChainVerification | null>(null);
  const [verifyingChain, setVerifyingChain] = useState<boolean>(false);
  const [showBlockDetails, setShowBlockDetails] = useState<boolean>(false);

  useEffect(() => {
    setLocationPreset(DOMAIN_CONFIG[mode].locationPresets[0]);
    setReporterRole(mode === "school" ? "guardian" : "victim");
    setChainResult(null);
  }, [mode]);

  const handleRunTamperCheck = async () => {
    setVerifyingChain(true);
    try {
      const res = await verifyEvidenceChain(mode);
      setChainResult(res);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "ハッシュチェーン検証に失敗しました。");
    } finally {
      setVerifyingChain(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const combinedLocation = locationDetail.trim()
      ? `${locationPreset}（${locationDetail.trim()}）`
      : locationPreset;

    if (!objectiveFact.trim()) {
      setFormError("「客観的な行動・発言の事実」を入力してください。");
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("domain_mode", mode);
      fd.append("source_type", "vault_log");
      fd.append("occurred_at", occurredAt);
      fd.append("location", combinedLocation);
      fd.append("reporter_role", reporterRole);
      fd.append("involved_parties", involvedParties.trim() || "未特定（追記予定）");
      fd.append("objective_fact", objectiveFact.trim());
      fd.append("subjective_note", subjectiveNote.trim());
      fd.append("attendance_status", attendanceStatus);
      if (attachmentFile) {
        fd.append("attachment", attachmentFile);
      }

      const created = await createEvidence(fd);
      onRecordCreated(created);
      setObjectiveFact("");
      setSubjectiveNote("");
      setLocationDetail("");
      setAttachmentFile(null);
      setFormSuccess(
        `証跡ブロック #${created.sequence_no} をSHA-256チェーンに連結保存しました（Hash: ${created.current_hash.slice(
          0,
          16
        )}...）`
      );
      // Automatically refresh chain check if already open
      if (chainResult) {
        const updatedChain = await verifyEvidenceChain(mode);
        setChainResult(updatedChain);
      }
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "記録の保存に失敗しました。");
    } finally {
      setSubmitting(false);
    }
  };

  const getRoleBadge = (roleVal: string) => {
    const found = dict.reporterRoles.find((r) => r.value === roleVal);
    return found || { label: roleVal, badgeColor: "bg-slate-100 text-slate-800 border-slate-300" };
  };

  const getAttendanceBadge = (statusVal: string) => {
    const found = dict.attendanceOptions.find((a) => a.value === statusVal);
    return found || { label: statusVal, alertColor: "bg-slate-100 text-slate-700 border-slate-300" };
  };

  return (
    <div className="space-y-6">
      {/* Blockchain Hash Chain Integrity Verifier Bar */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-teal-600" />
              <h2 className="text-base sm:text-lg font-bold text-slate-900">
                SHA-256 ハッシュチェーン改ざん検知（Evidence Vault Integrity）
              </h2>
            </div>
            <p className="text-xs text-slate-600">
              各記録は <code className="bg-slate-100 px-1.5 py-0.5 rounded font-mono">prev_hash + server_timestamp + 5W1H + file_sha256</code> から連鎖ハッシュを生成。後から1文字・1バイトでも書き換えると即座に不整合が検出されます。
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleRunTamperCheck}
              disabled={verifyingChain}
              data-testid="verify-hash-chain-btn"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold shadow-sm transition"
            >
              <FileCheck2 className="w-4 h-4 text-teal-400" />
              {verifyingChain ? "全ブロック再計算中..." : "チェーン整合性検証を実行（Tamper-Check）"}
            </button>
          </div>
        </div>

        {chainResult && (
          <div
            data-testid="chain-verification-banner"
            className={`mt-4 rounded-xl p-4 border ${
              chainResult.valid
                ? "bg-emerald-50/90 border-emerald-300 text-emerald-950"
                : "bg-rose-50 border-rose-300 text-rose-950"
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-sm">
                {chainResult.valid ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                ) : (
                  <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0" />
                )}
                <span>{chainResult.status_label}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowBlockDetails((v) => !v)}
                className="text-xs font-semibold underline text-left sm:text-right"
              >
                {showBlockDetails ? "ブロック詳細を閉じる" : `全${chainResult.total_records}ブロックの連鎖ハッシュ詳細を表示`}
              </button>
            </div>

            <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono opacity-90">
              <div>検証件数: 全 {chainResult.total_records} ブロック（添付ファイル実体ハッシュ照合を含む）</div>
              <div className="truncate">最新Head Hash: {chainResult.head_hash}</div>
            </div>

            {showBlockDetails && (
              <div className="mt-3 overflow-x-auto bg-white/90 rounded-lg border border-emerald-200 p-2">
                <table className="w-full text-[11px] font-mono text-left">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-1 px-2">Seq</th>
                      <th className="py-1 px-2">発生日時</th>
                      <th className="py-1 px-2">前ブロック連結</th>
                      <th className="py-1 px-2">本文ハッシュ</th>
                      <th className="py-1 px-2">添付実体照合</th>
                      <th className="py-1 px-2">Current Hash</th>
                    </tr>
                  </thead>
                  <tbody>
                    {chainResult.blocks.map((b) => (
                      <tr key={b.record_id} className="border-b border-slate-100 last:border-none">
                        <td className="py-1 px-2 font-bold">#{b.sequence_no}</td>
                        <td className="py-1 px-2">{b.occurred_at}</td>
                        <td className="py-1 px-2 text-emerald-700">{b.prev_hash_ok ? "OK" : "NG"}</td>
                        <td className="py-1 px-2 text-emerald-700">{b.content_hash_ok ? "OK" : "NG"}</td>
                        <td className="py-1 px-2 text-emerald-700">{b.file_hash_ok ? "OK" : "NG"}</td>
                        <td className="py-1 px-2 truncate max-w-[200px]">{b.actual_hash}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 30-Second Multi-Actor 5W1H Input Form */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <PlusCircle className="w-5 h-5 text-teal-600" />
              30秒マルチ証跡入力（スマホ持ち込み禁止環境突破：帰宅後メモ・友人証言・連絡帳写真）
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              公的機関・弁護士提出時に証拠能力を最大化するため、<strong>「客観的な事実」</strong>と<strong>「推測・心情」</strong>を明確に分離して記録します。
            </p>
          </div>
          <span className="text-[11px] px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 font-semibold shrink-0">
            一般ネット公開なし・厳格ローカル/限定共有保全
          </span>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Occurred At */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                1. 発生日時（おおよそ可）
              </label>
              <input
                type="datetime-local"
                value={occurredAt}
                onChange={(e) => setOccurredAt(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>

            {/* Reporter Role */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                2. 記録・証言の区分
              </label>
              <select
                value={reporterRole}
                onChange={(e) => setReporterRole(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                {dict.reporterRoles.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Attendance / Work Status */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                3. 現在の登校・出勤ステータス
              </label>
              <select
                value={attendanceStatus}
                onChange={(e) => setAttendanceStatus(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                {dict.attendanceOptions.map((a) => (
                  <option key={a.value} value={a.value}>
                    {a.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Location Quick Pills + Detail + Involved Parties */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-7 space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                4. 発生場所（タップ選択 ＋ 詳細補足）
              </label>
              <div className="flex flex-wrap gap-1.5">
                {dict.locationPresets.map((loc) => (
                  <button
                    key={loc}
                    type="button"
                    onClick={() => setLocationPreset(loc)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
                      locationPreset === loc
                        ? "bg-teal-600 text-white border-teal-600"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {loc}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={locationDetail}
                onChange={(e) => setLocationDetail(e.target.value)}
                placeholder="場所の補足（例：東校舎3階 奥から2番目の個室、第2会議室など）"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>

            <div className="md:col-span-5">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                5. 関与者・同席した目撃者（イニシャル・仮名推奨）
              </label>
              <input
                type="text"
                value={involvedParties}
                onChange={(e) => setInvolvedParties(e.target.value)}
                placeholder={
                  mode === "school"
                    ? "例：児童A、児童B ／ 目撃サポート：児童C"
                    : "例：M課長 ／ 同席目撃：主任K"
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                ※ 私刑・晒し防止および個人情報保護のためイニシャル管理に対応しています。
              </p>
            </div>
          </div>

          {/* STRICT SEPARATION: Objective Facts vs Subjective Feelings */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl bg-sky-50/60 border border-sky-200 p-3.5">
              <label className="block text-xs font-bold text-sky-950 mb-1">
                6A. 【客観的な行動・発言の事実】（必須・公的報告書の主証跡）
              </label>
              <p className="text-[11px] text-sky-800 mb-2">
                見聞きした具体的な動作・発言・回数・時刻のみを記述（「〜と言った」「〜を床に落とした」）
              </p>
              <textarea
                rows={4}
                required
                value={objectiveFact}
                onChange={(e) => setObjectiveFact(e.target.value)}
                data-testid="vault-objective-input"
                placeholder="例：休み時間10:25頃、女子トイレ個室の上部から児童Aが覗き込み、扉を5回叩いて「入ってるー！」と発言した。"
                className="w-full rounded-lg border border-sky-300 bg-white p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div className="rounded-xl bg-amber-50/60 border border-amber-200 p-3.5">
              <label className="block text-xs font-bold text-amber-950 mb-1">
                6B. 【推測・背景・本人の心情・心身症状】（分離保存）
              </label>
              <p className="text-[11px] text-amber-800 mb-2">
                本人の恐怖心、腹痛・不眠などの体調変化、背景の推測を事実欄と混同せず記録
              </p>
              <textarea
                rows={4}
                value={subjectiveNote}
                onChange={(e) => setSubjectiveNote(e.target.value)}
                placeholder="例：帰宅後に泣きながら話し、「明日もトイレに行けない」と水分摂取を控えている。夜間に腹痛を訴えた。"
                className="w-full rounded-lg border border-amber-300 bg-white p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          {/* Handwritten Note / Screenshot Attachment + Submit */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-2">
            <div className="flex-1">
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer transition">
                <Upload className="w-4 h-4 text-teal-600" />
                <span>
                  {attachmentFile
                    ? `添付選択済: ${attachmentFile.name} (${Math.round(attachmentFile.size / 1024)} KB)`
                    : "連絡帳・手書きメモ写真／スクショ／音声を添付（任意・最大10MB）"}
                </span>
                <input
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp,.pdf,.wav,.webm,.ogg"
                  onChange={(e) => setAttachmentFile(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>
              <p className="text-[11px] text-slate-400 mt-1">
                {dict.attachmentHint} ※マジックバイト検証・JPEG位置情報(EXIF)自動消去対応
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting}
              data-testid="vault-submit-btn"
              className="px-6 py-3 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition shrink-0"
            >
              <Lock className="w-4 h-4" />
              {submitting ? "ハッシュチェーン計算・保存中..." : "SHA-256チェーンで証拠保全する"}
            </button>
          </div>

          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-semibold">
              {formError}
            </div>
          )}
          {formSuccess && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-semibold">
              {formSuccess}
            </div>
          )}
        </form>
      </section>

      {/* Chronological Evidence Timeline */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <FileText className="w-5 h-5 text-slate-700" />
            保全済み時系列エビデンス一覧（全 {records.length} 件）
          </h3>
          <span className="text-xs text-slate-500">古い順（Genesis #1 → 最新ブロック）</span>
        </div>

        <div className="space-y-4">
          {records.map((rec) => {
            const roleMeta = getRoleBadge(rec.reporter_role);
            const attMeta = getAttendanceBadge(rec.attendance_status);
            const fileUrl = rec.attachment_stored_name
              ? getEvidenceFileUrl(rec.attachment_stored_name)
              : null;

            return (
              <article
                key={rec.id}
                data-testid={`evidence-card-${rec.sequence_no}`}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3.5"
              >
                {/* Card Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-md bg-slate-900 text-white font-mono text-xs font-bold">
                      Block #{rec.sequence_no}
                    </span>
                    <span className="text-sm font-bold text-slate-900">
                      発生: {rec.occurred_at.replace("T", " ")}
                    </span>
                    <span className="text-xs font-semibold text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-md">
                      場所: {rec.location}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {rec.source_type !== "vault_log" && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-900 border border-rose-300">
                        <Mic className="w-3 h-3" />
                        {rec.source_type === "sentry_decibel"
                          ? `Sentry自動ロック (${rec.peak_decibel}dB)`
                          : "Sentry手動SOSロック"}
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border ${roleMeta.badgeColor}`}
                    >
                      <Users className="w-3 h-3" />
                      {roleMeta.label}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${attMeta.alertColor}`}
                    >
                      {attMeta.label}
                    </span>
                  </div>
                </div>

                {/* Involved Parties */}
                <div className="text-xs text-slate-600">
                  <span className="font-bold text-slate-700">関与・同席者：</span>
                  {rec.involved_parties || "記録なし"}
                </div>

                {/* Separated Fact vs Subjective Columns */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="md:col-span-7 rounded-xl bg-sky-50/60 border border-sky-200/80 p-3.5">
                    <div className="text-[11px] font-bold text-sky-900 mb-1">
                      【客観的な行動・発言の事実（5W1H）】
                    </div>
                    <p className="text-xs sm:text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
                      {rec.objective_fact}
                    </p>
                  </div>

                  <div className="md:col-span-5 rounded-xl bg-amber-50/50 border border-amber-200/80 p-3.5">
                    <div className="text-[11px] font-bold text-amber-900 mb-1">
                      【推測・本人の心情・心身状況】
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                      {rec.subjective_note || "（特記事項なし）"}
                    </p>
                  </div>
                </div>

                {/* Attachment Preview (Image / Audio / PDF) */}
                {fileUrl && rec.attachment_mime && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-700 flex items-center gap-1.5">
                        <ImageIcon className="w-4 h-4 text-teal-600" />
                        添付証跡: {rec.attachment_original_name} ({rec.attachment_mime})
                        {rec.exif_stripped && (
                          <span className="px-2 py-0.5 rounded bg-teal-100 text-teal-800 text-[10px]">
                            EXIF位置情報除去済
                          </span>
                        )}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        File SHA-256: {rec.file_sha256?.slice(0, 20)}...
                      </span>
                    </div>

                    {rec.attachment_mime.startsWith("image/") && (
                      <div className="mt-1">
                        <img
                          src={fileUrl}
                          alt={rec.attachment_original_name || "連絡帳・手書きメモ証跡"}
                          className="max-h-44 rounded-lg border border-slate-300 shadow-sm"
                        />
                      </div>
                    )}

                    {rec.attachment_mime.startsWith("audio/") && (
                      <audio controls preload="metadata" src={fileUrl} className="w-full h-9 mt-1" />
                    )}

                    {rec.attachment_mime === "application/pdf" && (
                      <a
                        href={fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block text-xs text-teal-700 font-bold underline"
                      >
                        PDF証跡を別タブで確認する
                      </a>
                    )}
                  </div>
                )}

                {/* Hash Chain Footer */}
                <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] font-mono text-slate-500">
                  <div className="flex items-center gap-1.5 truncate">
                    <Link2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                    <span className="truncate">Prev: {rec.prev_hash.slice(0, 20)}...</span>
                    <span>→</span>
                    <span className="text-slate-800 font-semibold truncate">
                      Curr: {rec.current_hash}
                    </span>
                  </div>
                  <div className="shrink-0">Server刻印: {rec.recorded_at_iso}</div>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
