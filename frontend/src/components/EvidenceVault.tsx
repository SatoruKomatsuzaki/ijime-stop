"use client";

import React, { useEffect, useState } from "react";
import {
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Lock,
  Volume2,
  X,
} from "lucide-react";
import {
  createEvidence,
  EvidenceRecord,
  getEvidenceFileUrl,
} from "@/lib/api";
import { DOMAIN_CONFIG, DomainMode } from "@/lib/domainConfig";

interface EvidenceVaultProps {
  mode: DomainMode;
  records: EvidenceRecord[];
  onRecordCreated: (rec: EvidenceRecord) => void;
}

type WhenChoice = "today" | "yesterday" | "custom";

function toLocalDatetimeValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function formatFriendlyDate(isoOrLocal: string): string {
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

export default function EvidenceVault({
  mode,
  records,
  onRecordCreated,
}: EvidenceVaultProps) {
  const dict = DOMAIN_CONFIG[mode];

  const [whenChoice, setWhenChoice] = useState<WhenChoice>("today");
  const [occurredAt, setOccurredAt] = useState<string>(() => toLocalDatetimeValue(new Date()));
  const [selectedPlace, setSelectedPlace] = useState<string>(dict.locationTags[0]);
  const [customPlace, setCustomPlace] = useState<string>("");
  const [memoText, setMemoText] = useState<string>("");

  // Optional accordion fields
  const [showMoreOptions, setShowMoreOptions] = useState<boolean>(false);
  const [feelingText, setFeelingText] = useState<string>("");
  const [reporterRole, setReporterRole] = useState<string>(
    mode === "school" ? "guardian" : "victim"
  );
  const [attendanceStatus, setAttendanceStatus] = useState<string>("normal");
  const [involvedParties, setInvolvedParties] = useState<string>("");

  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [savedNotice, setSavedNotice] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setSelectedPlace(DOMAIN_CONFIG[mode].locationTags[0]);
    setReporterRole(mode === "school" ? "guardian" : "victim");
  }, [mode]);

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
    setErrorMsg(null);
    setSavedNotice(false);

    if (!memoText.trim()) {
      setErrorMsg("「なにがあったか」をひとこと書いてください。");
      return;
    }

    const finalLocation =
      selectedPlace === "その他" && customPlace.trim()
        ? customPlace.trim()
        : selectedPlace;

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("domain_mode", mode);
      fd.append("source_type", "vault_log");
      fd.append("occurred_at", occurredAt);
      fd.append("location", finalLocation);
      fd.append("reporter_role", reporterRole);
      fd.append("involved_parties", involvedParties.trim());
      fd.append("objective_fact", memoText.trim());
      fd.append("subjective_note", feelingText.trim());
      fd.append("attendance_status", attendanceStatus);
      if (attachmentFile) {
        fd.append("attachment", attachmentFile);
      }

      const created = await createEvidence(fd);
      onRecordCreated(created);

      setMemoText("");
      setFeelingText("");
      setCustomPlace("");
      setInvolvedParties("");
      setAttachmentFile(null);
      setShowMoreOptions(false);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 4000);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "保存できませんでした。もう一度お試しください。");
    } finally {
      setSubmitting(false);
    }
  };

  const diaryRecords = [...records].reverse();

  return (
    <div className="max-w-2xl mx-auto space-y-10">
      {/* Simple 10-Second Memo Form */}
      <section className="bg-white rounded-3xl border border-[#E6ECEA] shadow-[0_4px_24px_rgba(42,111,104,0.05)] p-6 sm:p-8">
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* 1. いつ？ */}
          <div className="space-y-2.5">
            <label className="block text-base font-bold text-[#334155]">
              1. いつありましたか？
            </label>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={selectToday}
                className={`px-5 py-2.5 rounded-full text-sm font-bold transition ${
                  whenChoice === "today"
                    ? "bg-[#2A6F68] text-white shadow-sm"
                    : "bg-[#F2F6F5] text-[#334155] hover:bg-[#E5EEEC]"
                }`}
              >
                今日
              </button>
              <button
                type="button"
                onClick={selectYesterday}
                className={`px-5 py-2.5 rounded-full text-sm font-bold transition ${
                  whenChoice === "yesterday"
                    ? "bg-[#2A6F68] text-white shadow-sm"
                    : "bg-[#F2F6F5] text-[#334155] hover:bg-[#E5EEEC]"
                }`}
              >
                きのう
              </button>
              <button
                type="button"
                onClick={() => setWhenChoice("custom")}
                className={`px-5 py-2.5 rounded-full text-sm font-bold transition ${
                  whenChoice === "custom"
                    ? "bg-[#2A6F68] text-white shadow-sm"
                    : "bg-[#F2F6F5] text-[#334155] hover:bg-[#E5EEEC]"
                }`}
              >
                日時をえらぶ
              </button>
            </div>

            {whenChoice === "custom" && (
              <div className="pt-1">
                <input
                  type="datetime-local"
                  value={occurredAt}
                  onChange={(e) => setOccurredAt(e.target.value)}
                  className="w-full sm:w-auto rounded-2xl border border-[#D4DFDC] bg-[#FAF9F6] px-4 py-2.5 text-sm text-[#334155] focus:outline-none focus:ring-2 focus:ring-[#2A6F68]/40"
                />
              </div>
            )}
          </div>

          {/* 2. どこで？ */}
          <div className="space-y-2.5">
            <label className="block text-base font-bold text-[#334155]">
              2. どこでありましたか？
            </label>
            <div className="flex flex-wrap gap-2">
              {dict.locationTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedPlace(tag)}
                  className={`px-4 py-2.5 rounded-full text-sm font-semibold transition ${
                    selectedPlace === tag
                      ? "bg-[#2A6F68] text-white shadow-sm"
                      : "bg-[#F2F6F5] text-[#334155] hover:bg-[#E5EEEC]"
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
                placeholder="場所をメモ（例：音楽室、公園、昇降口など）"
                className="w-full rounded-2xl border border-[#D4DFDC] bg-[#FAF9F6] px-4 py-2.5 text-sm text-[#334155] focus:outline-none focus:ring-2 focus:ring-[#2A6F68]/40"
              />
            )}
          </div>

          {/* 3. なにがあった？ */}
          <div className="space-y-2.5">
            <label className="block text-base font-bold text-[#334155]">
              3. なにがありましたか？（そのままメモ）
            </label>
            <textarea
              rows={4}
              value={memoText}
              onChange={(e) => setMemoText(e.target.value)}
              data-testid="simple-memo-input"
              placeholder={dict.memoPlaceholder}
              className="w-full rounded-2xl border border-[#D4DFDC] bg-[#FCFBF9] p-4 text-base leading-relaxed text-[#334155] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2A6F68]/40"
            />

            {/* Optional Collapsible Feelings & Details */}
            <div>
              <button
                type="button"
                onClick={() => setShowMoreOptions((v) => !v)}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#2A6F68] hover:underline py-1"
              >
                {showMoreOptions ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
                気持ち・体調や、お休みのようすも書き添える（任意）
              </button>

              {showMoreOptions && (
                <div className="mt-3 rounded-2xl bg-[#F8FAF9] border border-[#E4ECEA] p-4 space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1.5">
                      気持ち・体調メモ
                    </label>
                    <textarea
                      rows={2}
                      value={feelingText}
                      onChange={(e) => setFeelingText(e.target.value)}
                      placeholder={dict.feelingPlaceholder}
                      className="w-full rounded-xl border border-[#D4DFDC] bg-white p-3 text-sm text-[#334155] focus:outline-none focus:ring-2 focus:ring-[#2A6F68]/40"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1.5">
                        登校・出勤のようす
                      </label>
                      <select
                        value={attendanceStatus}
                        onChange={(e) => setAttendanceStatus(e.target.value)}
                        className="w-full rounded-xl border border-[#D4DFDC] bg-white px-3 py-2 text-sm text-[#334155]"
                      >
                        {dict.friendlyAttendance.map((a) => (
                          <option key={a.value} value={a.value}>
                            {a.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1.5">
                        だれのメモ？
                      </label>
                      <select
                        value={reporterRole}
                        onChange={(e) => setReporterRole(e.target.value)}
                        className="w-full rounded-xl border border-[#D4DFDC] bg-white px-3 py-2 text-sm text-[#334155]"
                      >
                        {dict.friendlyRoles.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1.5">
                      相手の名前・イニシャル（わからなければ空欄でOK）
                    </label>
                    <input
                      type="text"
                      value={involvedParties}
                      onChange={(e) => setInvolvedParties(e.target.value)}
                      placeholder="例：Aさん、Bくん"
                      className="w-full rounded-xl border border-[#D4DFDC] bg-white px-3 py-2 text-sm text-[#334155]"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 4. 写真・メモを追加 */}
          <div>
            {!attachmentFile ? (
              <label className="inline-flex items-center gap-2.5 px-5 py-3 rounded-2xl bg-[#F2F6F5] hover:bg-[#E5EEEC] text-sm font-semibold text-[#334155] cursor-pointer transition">
                <Camera className="w-4 h-4 text-[#2A6F68]" />
                <span>{dict.photoButtonLabel}</span>
                <input
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp,.pdf,.wav,.webm,.ogg"
                  onChange={(e) => setAttachmentFile(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>
            ) : (
              <div className="inline-flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-[#EDF5F4] text-sm text-[#2A6F68] font-medium">
                <Camera className="w-4 h-4 shrink-0" />
                <span className="truncate max-w-[240px]">{attachmentFile.name}</span>
                <button
                  type="button"
                  onClick={() => setAttachmentFile(null)}
                  aria-label="添付をとりけす"
                  className="p-1 rounded-full hover:bg-white/70"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* 5. Submit Button */}
          <div className="pt-1 space-y-3">
            <button
              type="submit"
              disabled={submitting}
              data-testid="vault-submit-btn"
              className="w-full py-4 px-6 rounded-2xl bg-[#2A6F68] hover:bg-[#215B55] disabled:opacity-60 text-white text-base font-bold shadow-sm transition"
            >
              {submitting ? "保存しています..." : "この内容で記録をのこす"}
            </button>

            <p className="text-center text-xs text-slate-500 flex items-center justify-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#2A6F68]" />
              記録は自動で守られています（ネットに公開されることはありません）
            </p>
          </div>

          {errorMsg && (
            <div className="rounded-2xl bg-[#FDF2F0] px-4 py-3 text-sm text-[#9E473B] text-center">
              {errorMsg}
            </div>
          )}

          {savedNotice && (
            <div
              data-testid="saved-reassurance-banner"
              className="rounded-2xl bg-[#EDF5F4] px-4 py-3 text-sm font-bold text-[#2A6F68] flex items-center justify-center gap-2"
            >
              <Check className="w-4 h-4" />
              記録を大切に保存しました。
            </div>
          )}
        </form>
      </section>

      {/* Clean Diary / Timeline */}
      <section className="space-y-4">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-base font-bold text-[#334155]">
            これまでの記録（{diaryRecords.length}件）
          </h2>
          <span className="text-xs text-slate-400 flex items-center gap-1">
            <Lock className="w-3 h-3 text-[#2A6F68]" />
            すべて保護済み
          </span>
        </div>

        <div className="space-y-4">
          {diaryRecords.map((rec) => {
            const roleItem = dict.friendlyRoles.find((r) => r.value === rec.reporter_role);
            const attItem = dict.friendlyAttendance.find((a) => a.value === rec.attendance_status);
            const fileUrl = rec.attachment_stored_name
              ? getEvidenceFileUrl(rec.attachment_stored_name)
              : null;

            return (
              <article
                key={rec.id}
                data-testid={`diary-card-${rec.sequence_no}`}
                className="bg-white rounded-3xl border border-[#EAEFED] p-5 sm:p-6 space-y-3.5 shadow-[0_2px_12px_rgba(15,23,42,0.02)]"
              >
                {/* Gentle Meta Row */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-[#334155]">
                      {formatFriendlyDate(rec.occurred_at)}
                    </span>
                    <span className="px-3 py-0.5 rounded-full text-xs font-semibold bg-[#EDF5F4] text-[#2A6F68]">
                      {rec.location}
                    </span>
                    {roleItem && (
                      <span className="px-2.5 py-0.5 rounded-full text-xs bg-slate-100 text-slate-600">
                        {roleItem.label}
                      </span>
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

                {/* Main Diary Text */}
                <p className="text-[15px] leading-7 text-[#334155] whitespace-pre-wrap">
                  {rec.objective_fact}
                </p>

                {/* Optional Feeling Memo */}
                {rec.subjective_note && (
                  <div className="rounded-2xl bg-[#FAF8F4] px-4 py-3 text-sm text-slate-600 leading-relaxed">
                    <span className="font-semibold text-slate-700">気持ち・ようす：</span>
                    {rec.subjective_note}
                  </div>
                )}

                {/* Photo / Audio Attachment */}
                {fileUrl && rec.attachment_mime?.startsWith("image/") && (
                  <div className="pt-1">
                    <img
                      src={fileUrl}
                      alt="添付した写真メモ"
                      className="max-h-52 rounded-2xl border border-slate-200"
                    />
                  </div>
                )}

                {fileUrl && rec.attachment_mime?.startsWith("audio/") && (
                  <div className="pt-1 space-y-1.5">
                    <div className="text-xs font-medium text-[#2A6F68] flex items-center gap-1.5">
                      <Volume2 className="w-3.5 h-3.5" />
                      残した音声メモ
                    </div>
                    <audio controls preload="metadata" src={fileUrl} className="w-full h-9" />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
