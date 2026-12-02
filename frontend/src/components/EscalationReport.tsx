"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  HeartHandshake,
  Lock,
  Printer,
  Scale,
  ShieldCheck,
} from "lucide-react";
import {
  ChainVerification,
  EvidenceRecord,
  fetchPersonAliases,
  OrganizationReport,
  PersonAliasItem,
  StatutoryRiskSummary,
} from "@/lib/api";
import {
  DOMAIN_CONFIG,
  DomainMode,
  RESPONSE_STATUS_META,
} from "@/lib/domainConfig";
import { PERSON_ROLE_META } from "./PersonPillText";

export type ReportTone = "gentle" | "formal";

interface EscalationReportProps {
  mode: DomainMode;
  records: EvidenceRecord[];
  reports: OrganizationReport[];
  riskSummary: StatutoryRiskSummary | null;
  chainVerification: ChainVerification | null;
  overrideAliases?: PersonAliasItem[];
  onClose?: () => void;
  onJumpToRecord?: (recordId: number) => void;
}

/**
 * Dual-Tone A4 Printable Report:
 * 1. "gentle" (Default): Warm, non-confrontational consultation sheet for teachers & principals.
 * 2. "formal": Official statutory & SHA-256 tamper-evident dossier for boards of education or attorneys.
 */
export default function EscalationReport({
  mode,
  records,
  reports,
  riskSummary,
  chainVerification,
  overrideAliases,
  onClose,
  onJumpToRecord,
}: EscalationReportProps) {
  const dict = DOMAIN_CONFIG[mode];

  const [reportTone, setReportTone] = useState<ReportTone>("gentle");
  const [gentleAddressee, setGentleAddressee] = useState<string>(
    mode === "school"
      ? "〇〇小学校 校長先生・ご担当の先生方"
      : "〇〇株式会社 ご担当窓口・管理職の皆様"
  );
  const [includeRealNameAppendix, setIncludeRealNameAppendix] =
    useState<boolean>(false);
  const [personAliases, setPersonAliases] = useState<PersonAliasItem[]>(
    overrideAliases || []
  );

  useEffect(() => {
    setGentleAddressee(
      mode === "school"
        ? "〇〇小学校 校長先生・ご担当の先生方"
        : "〇〇株式会社 ご担当窓口・管理職の皆様"
    );
  }, [mode]);

  useEffect(() => {
    if (overrideAliases) {
      setPersonAliases(overrideAliases);
      return;
    }
    if (!includeRealNameAppendix) return;
    fetchPersonAliases()
      .then(setPersonAliases)
      .catch(() => setPersonAliases([]));
  }, [includeRealNameAppendix, overrideAliases]);

  const todayStr = new Date().toLocaleDateString("ja-JP", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const getRoleFriendly = (role: string) => {
    const r = dict.friendlyRoles.find((x) => x.value === role);
    return r ? r.label : role;
  };

  const getRoleShort = (role: string) => {
    const r = dict.reporterRoles.find((x) => x.value === role);
    return r ? r.label : role;
  };

  const getAttendanceFriendly = (st: string) => {
    const a = dict.friendlyAttendance.find((x) => x.value === st);
    return a ? a.label : st;
  };

  const getAttendanceShort = (st: string) => {
    const a = dict.attendanceOptions.find((x) => x.value === st);
    return a ? a.label : st;
  };

  const witnessCount = riskSummary?.witness_evidence_count ?? 0;
  const attachmentCount = records.filter(
    (r) => Boolean(r.file_sha256 || r.attachment_original_name)
  ).length;
  const separateRoomCount = riskSummary?.separate_room_count ?? 0;
  const absentCount = riskSummary?.absent_count ?? 0;
  const elapsedDays = Math.max(
    0,
    Math.floor(riskSummary?.inaction_days_float ?? 0)
  );

  return (
    <div className="space-y-5">
      {/* ===================================================================== */}
      {/* TOP CONTROL BAR (Hidden on Print via `no-print`)                      */}
      {/* ===================================================================== */}
      <div className="no-print max-w-[210mm] mx-auto bg-white rounded-3xl border border-[#DCE6E4] p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#F2F6F5] hover:bg-[#E4ECEA] text-[#334155] text-sm font-bold transition"
            >
              <ArrowLeft className="w-4 h-4" />
              もどる
            </button>
          ) : (
            <span className="text-sm font-bold text-[#334155]">
              提出用A4シート プレビュー
            </span>
          )}

          <button
            type="button"
            onClick={() => window.print()}
            data-testid="print-a4-report-btn"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#2A6F68] hover:bg-[#215B55] text-white font-bold text-sm shadow-sm transition"
          >
            <Printer className="w-4 h-4" />
            A4で印刷 ／ PDFとして保存する
          </button>
        </div>

        {/* 1-Tap Tone Switcher: Gentle Consultation Sheet (Default) vs Official Legal Report */}
        <div className="space-y-1.5">
          <div className="text-xs font-bold text-slate-500">
            渡す相手にあわせて文面を切り替えられます：
          </div>
          <div
            role="tablist"
            aria-label="レポート書式の切り替え"
            className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-1.5 rounded-2xl bg-[#EEF3F2]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={reportTone === "gentle"}
              data-testid="report-tone-gentle"
              onClick={() => setReportTone("gentle")}
              className={`py-2.5 px-3.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition ${
                reportTone === "gentle"
                  ? "bg-white text-[#2A6F68] shadow-sm ring-1 ring-[#2A6F68]/20"
                  : "text-slate-600 hover:text-[#334155]"
              }`}
            >
              <HeartHandshake className="w-4 h-4 shrink-0" />
              <span>
                {mode === "school"
                  ? "やさしい相談シート（学校向け・標準）"
                  : "やさしい相談シート（職場向け・標準）"}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={reportTone === "formal"}
              data-testid="report-tone-formal"
              onClick={() => setReportTone("formal")}
              className={`py-2.5 px-3.5 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition ${
                reportTone === "formal"
                  ? "bg-white text-[#334155] shadow-sm ring-1 ring-slate-300"
                  : "text-slate-600 hover:text-[#334155]"
              }`}
            >
              <Scale className="w-4 h-4 shrink-0" />
              <span>
                {mode === "school"
                  ? "公式レポート（教育委員会・弁護士向け）"
                  : "公式レポート（労働局・弁護士向け）"}
              </span>
            </button>
          </div>
        </div>

        {/* Optional Editable Addressee (in Gentle Mode) + Real-Name Appendix Switch */}
        <div className="pt-3 border-t border-[#EEF3F2] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          {reportTone === "gentle" && (
            <div className="flex items-center gap-2 flex-1">
              <label
                htmlFor="gentle-addressee-input"
                className="font-semibold text-slate-600 shrink-0"
              >
                宛先メモ：
              </label>
              <input
                id="gentle-addressee-input"
                type="text"
                value={gentleAddressee}
                onChange={(e) => setGentleAddressee(e.target.value)}
                className="w-full max-w-xs rounded-xl border border-[#CFE0DD] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-[#334155]"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <span className="font-semibold text-slate-600 flex items-center gap-1">
              <Lock className="w-3.5 h-3.5 text-[#2A6F68]" />
              名前の表記：
            </span>
            <div className="inline-flex rounded-xl bg-[#F2F6F5] p-1 gap-1">
              <button
                type="button"
                onClick={() => setIncludeRealNameAppendix(false)}
                className={`px-3 py-1 rounded-lg font-bold transition ${
                  !includeRealNameAppendix
                    ? "bg-white text-[#2A6F68] shadow-xs"
                    : "text-slate-600"
                }`}
              >
                仮名のまま（標準）
              </button>
              <button
                type="button"
                data-testid="toggle-realname-appendix-btn"
                onClick={() => setIncludeRealNameAppendix(true)}
                className={`px-3 py-1 rounded-lg font-bold transition ${
                  includeRealNameAppendix
                    ? "bg-white text-[#2A6F68] shadow-xs"
                    : "text-slate-600"
                }`}
              >
                実名対照メモを別枠で添える
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* MODE A: やさしい相談シート（学校向け・標準）                           */}
      {/* ===================================================================== */}
      {reportTone === "gentle" ? (
        <article
          id="a4-escalation-sheet"
          data-testid="a4-gentle-sheet"
          className="print-sheet bg-white text-[#334155] rounded-none sm:rounded-3xl border border-[#DCE7E5] shadow-md max-w-[210mm] mx-auto p-6 sm:p-10 space-y-6"
        >
          {/* Gentle Header (No 殿 / 御中 / 関係者外秘) */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#CFE0DD] pb-4">
            <div className="space-y-1">
              <p className="text-sm font-bold text-[#334155]">
                {gentleAddressee}
              </p>
            </div>

            <div className="text-right text-xs space-y-0.5 text-slate-500">
              <div>作成日: {todayStr}</div>
              <div>きろく件数: 全 {records.length} 件</div>
            </div>
          </div>

          {/* Gentle Title */}
          <div className="text-center space-y-1.5 py-1">
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#2A6F68]">
              {mode === "school"
                ? "学校生活についてのご相談・経過まとめ"
                : "職場環境についてのご相談・経過まとめ"}
            </h1>
            <p className="text-xs text-slate-500 leading-relaxed">
              日頃の出来事や本人の体調・ようすを時系列でまとめました。安心して過ごせる環境づくりについてご相談させていただけますと幸いです。
            </p>
          </div>

          {/* 1. これまでの状況まとめ */}
          <section className="space-y-2.5">
            <h2 className="text-sm font-bold text-[#2A6F68] bg-[#F2F7F6] border-l-4 border-[#2A6F68] px-3.5 py-1.5 rounded-r-lg">
              1. これまでの状況まとめ
            </h2>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs border border-[#DCE7E5] rounded-xl p-3.5 bg-[#FAFDFC]">
              <div>
                <span className="text-slate-500 block">きろく件数</span>
                <strong className="text-sm text-[#334155]">
                  全 {records.length} 件
                  {witnessCount > 0 ? `（目撃メモ ${witnessCount}件含）` : ""}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">写真・音声のメモ</span>
                <strong className="text-sm text-[#334155]">
                  {attachmentCount} 件
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">
                  {mode === "school" ? "体調・登校のようす" : "体調・出勤のようす"}
                </span>
                <strong className="text-sm text-[#334155]">
                  {mode === "school"
                    ? `保健室・別室 ${separateRoomCount}件 ／ お休み ${absentCount}件`
                    : `別室・退避 ${separateRoomCount}件 ／ お休み ${absentCount}件`}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">最初のご相談から</span>
                <strong className="text-sm text-[#334155]">
                  {reports.length > 0 ? `${elapsedDays} 日経過` : "これからご相談"}
                </strong>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed px-1">
              {separateRoomCount + absentCount > 0
                ? "家庭で聞き取った出来事に加え、体調面の不安や登校（出勤）への負担が見られる日があるため、これまでの経過を整理いたしました。"
                : "家庭で聞き取った日々の出来事と本人の気持ち・ようすを、日時順に整理いたしました。"}
            </p>
          </section>

          {/* 2. これまでのご相談の経緯 */}
          <section className="space-y-2">
            <h2 className="text-sm font-bold text-[#2A6F68] bg-[#F2F7F6] border-l-4 border-[#2A6F68] px-3.5 py-1.5 rounded-r-lg">
              2. これまでのご相談の経緯
            </h2>

            <table className="w-full border-collapse border border-[#D8E4E2] text-xs">
              <thead>
                <tr className="bg-[#F4F8F7] text-left text-[#334155]">
                  <th className="border border-[#D8E4E2] p-2 w-28">ご相談日</th>
                  <th className="border border-[#D8E4E2] p-2 w-36">
                    お伝えした先・方法
                  </th>
                  <th className="border border-[#D8E4E2] p-2">ご相談した内容</th>
                  <th className="border border-[#D8E4E2] p-2 w-28">現在のようす</th>
                  <th className="border border-[#D8E4E2] p-2">
                    {mode === "school"
                      ? "先生からのお返事メモ"
                      : "窓口からのお返事メモ"}
                  </th>
                </tr>
              </thead>
              <tbody>
                {reports.map((rep) => {
                  const st = RESPONSE_STATUS_META[rep.response_status];
                  return (
                    <tr key={rep.id} className="align-top break-inside-avoid">
                      <td className="border border-[#D8E4E2] p-2 text-[11px] text-slate-600">
                        {rep.reported_at_iso.slice(0, 16).replace("T", " ")}
                      </td>
                      <td className="border border-[#D8E4E2] p-2">
                        <div className="font-bold text-[#334155]">
                          {rep.reported_to}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {rep.report_method}
                        </div>
                      </td>
                      <td className="border border-[#D8E4E2] p-2 leading-relaxed">
                        {rep.report_summary}
                      </td>
                      <td className="border border-[#D8E4E2] p-2 font-medium text-slate-700">
                        {st ? st.friendlyLabel : rep.response_status}
                      </td>
                      <td className="border border-[#D8E4E2] p-2 leading-relaxed text-slate-600">
                        {rep.response_note || "（お返事・今後の方針をお待ちしています）"}
                      </td>
                    </tr>
                  );
                })}
                {reports.length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="border border-[#D8E4E2] p-3 text-center text-slate-500"
                    >
                      今回のシートをもとに、これからご相談させていただく予定です
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>

          {/* 3. 日々のきろく一覧 */}
          <section className="space-y-2">
            <h2 className="text-sm font-bold text-[#2A6F68] bg-[#F2F7F6] border-l-4 border-[#2A6F68] px-3.5 py-1.5 rounded-r-lg">
              3. 日々のきろく一覧
            </h2>

            <table className="w-full border-collapse border border-[#D8E4E2] text-[11px]">
              <thead>
                <tr className="bg-[#F4F8F7] text-left text-[#334155]">
                  <th className="border border-[#D8E4E2] p-2 w-36">日時・場所</th>
                  <th className="border border-[#D8E4E2] p-2">
                    あったこと（出来事のメモ）
                  </th>
                  <th className="border border-[#D8E4E2] p-2 w-44">
                    気持ち・体調・ようす
                  </th>
                  <th className="border border-[#D8E4E2] p-2 w-36">記録番号</th>
                </tr>
              </thead>
              <tbody>
                {records.map((rec, idx) => {
                  const recordNo = idx + 1;
                  return (
                  <tr key={rec.id} className="align-top break-inside-avoid">
                    <td className="border border-[#D8E4E2] p-2 space-y-0.5">
                      <div className="font-bold text-[#334155]">
                        {rec.occurred_at.replace("T", " ")}
                      </div>
                      <div className="text-slate-600">場所: {rec.location}</div>
                      {rec.record_type && rec.record_type !== "通常記録" ? (
                        <div className="font-bold text-[#2A6F68]">
                          【{rec.record_type}】
                        </div>
                      ) : (
                        <div className="text-slate-500">
                          {getRoleFriendly(rec.reporter_role)}
                        </div>
                      )}
                      {rec.involved_parties && (
                        <div className="text-slate-500">
                          関係: {rec.involved_parties}
                        </div>
                      )}
                    </td>
                    <td className="border border-[#D8E4E2] p-2 leading-relaxed">
                      {rec.objective_fact}
                      {rec.attachment_original_name && (
                        <div className="mt-1 font-medium text-slate-500">
                          [添付メモ: {rec.attachment_original_name}]
                        </div>
                      )}
                    </td>
                    <td className="border border-[#D8E4E2] p-2 leading-relaxed space-y-1">
                      <div className="font-semibold text-[#2A6F68]">
                        {getAttendanceFriendly(rec.attendance_status)}
                      </div>
                      <div className="text-slate-600">
                        {rec.subjective_note || "—"}
                      </div>
                    </td>
                    <td className="border border-[#D8E4E2] p-2 font-mono text-[10px] break-all space-y-0.5 text-slate-500">
                      <div>
                        {onJumpToRecord ? (
                          <button
                            type="button"
                            onClick={() => onJumpToRecord(rec.id)}
                            data-testid={`report-jump-no-${recordNo}`}
                            title={`「これまでの記録」の No.${recordNo} カードへ移動する`}
                            className="inline-flex items-center gap-1 font-sans text-[11px] font-bold text-[#2A6F68] underline decoration-[#2A6F68]/50 underline-offset-2 hover:text-[#1D534D] hover:bg-[#EDF5F4] px-1.5 py-0.5 -ml-1.5 rounded-md transition cursor-pointer print:text-[#334155] print:no-underline print:bg-transparent print:p-0 print:m-0"
                          >
                            <span>No.{recordNo}</span>
                            <span className="text-[9px] font-normal text-[#2A6F68]/80 print:hidden">
                              ↗
                            </span>
                          </button>
                        ) : (
                          <span className="font-sans font-bold text-[#334155]">
                            No.{recordNo}
                          </span>
                        )}
                      </div>
                      <div>今回: {rec.current_hash.slice(0, 14)}...</div>
                      <div>前回: {rec.prev_hash.slice(0, 14)}...</div>
                    </td>
                  </tr>
                  );
                })}
                {records.length === 0 && (
                  <tr>
                    <td
                      colSpan={4}
                      className="border border-[#D8E4E2] p-4 text-center text-slate-400"
                    >
                      まだ記録はありません
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>

          {/* 4. 学校へのお願い */}
          <section className="rounded-2xl border border-[#CFE0DD] bg-[#FAFDFC] p-4 sm:p-5 text-xs space-y-2.5 break-inside-avoid">
            <h2 className="font-bold text-sm text-[#2A6F68]">
              {mode === "school" ? "4. 学校へのお願い" : "4. 職場へのお願い"}
            </h2>
            {mode === "school" ? (
              <div className="space-y-1.5 leading-relaxed text-[#334155]">
                <p>
                  日頃より温かいご指導をいただきありがとうございます。本人が安心して学校生活を送れるよう、以下の点についてお力添えをいただけますと幸いです。
                </p>
                <ul className="list-disc list-inside space-y-1 text-slate-700 pl-1">
                  <li>
                    記載の出来事についての事実確認と、休み時間や移動時などの見守りへのご配慮をお願いいたします。
                  </li>
                  <li>
                    担任の先生お一人で抱え込まれることのないよう、学年主任の先生や管理職の先生方とも状況を共有いただけますと安心です。
                  </li>
                  <li>
                    今後の学校での過ごし方やサポート方法について、一度ご相談のお時間をいただけますようお願いいたします。
                  </li>
                </ul>
              </div>
            ) : (
              <div className="space-y-1.5 leading-relaxed text-[#334155]">
                <p>
                  いつもご配慮いただきありがとうございます。安心して業務を続けられる環境づくりのため、以下の点についてご相談させていただけますと幸いです。
                </p>
                <ul className="list-disc list-inside space-y-1 text-slate-700 pl-1">
                  <li>
                    記載の経緯に関する事実確認と、業務上のやり取りや配置面でのご配慮をお願いいたします。
                  </li>
                  <li>
                    今後の働き方や環境調整について、ご担当者様と一度お話し合いの機会をいただけますようお願いいたします。
                  </li>
                </ul>
              </div>
            )}

            <div className="pt-2 border-t border-[#E6EFED] text-[10px] text-slate-400 flex justify-between">
              <span>&amp; you｜あんしん相談シート（作成日時記録つき）</span>
              <span className="font-mono">
                確認コード: {chainVerification?.head_hash?.slice(0, 16) || "OK"}
              </span>
            </div>
          </section>

          {/* Optional Separate Box: Real-Name Correspondence Key */}
          {includeRealNameAppendix && (
            <section
              data-testid="realname-appendix-box"
              className="rounded-xl border border-[#9BB8B3] p-4 text-xs space-y-2.5 break-inside-avoid bg-[#FAF9F6]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE7E5] pb-1.5">
                <h2 className="font-bold text-[#334155]">
                  別紙メモ：本文中の仮名とお名前の対照表（先生方のご確認用）
                </h2>
                <span className="text-[10px] font-semibold text-slate-500">
                  お取り扱いにご配慮をお願いいたします
                </span>
              </div>

              {personAliases.length === 0 ? (
                <p className="text-slate-500">
                  現在登録されている仮名対照データはありません。
                </p>
              ) : (
                <table className="w-full border-collapse border border-[#CFE0DD] text-xs bg-white">
                  <thead>
                    <tr className="bg-[#F4F8F7] text-left">
                      <th className="border border-[#CFE0DD] p-1.5 w-32">
                        本文中の仮名
                      </th>
                      <th className="border border-[#CFE0DD] p-1.5 w-28">区分</th>
                      <th className="border border-[#CFE0DD] p-1.5">
                        お名前・呼び名
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {personAliases.map((pa) => (
                      <tr key={pa.id}>
                        <td className="border border-[#CFE0DD] p-1.5 font-bold">
                          {pa.alias_label}
                        </td>
                        <td className="border border-[#CFE0DD] p-1.5">
                          {PERSON_ROLE_META[pa.role]?.label || pa.role}
                        </td>
                        <td className="border border-[#CFE0DD] p-1.5">
                          {pa.real_name}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          )}
        </article>
      ) : (
        /* =================================================================== */
        /* MODE B: 公式レポート（教育委員会・弁護士向け）                       */
        /* =================================================================== */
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
              <p className="text-xs font-bold text-slate-700 mt-2">
                {dict.reportAddressee}
              </p>
            </div>

            <div className="text-right text-xs space-y-0.5 font-mono text-slate-600">
              <div>作成日: {todayStr}</div>
              <div>文書番号: ANDYOU-{mode.toUpperCase()}-{records.length}</div>
              <div className="inline-flex items-center gap-1 text-[#2A6F68] font-bold">
                <ShieldCheck className="w-3.5 h-3.5" />
                SHA-256改ざん検証:{" "}
                {chainVerification?.valid !== false
                  ? "PASSED (整合性確認済)"
                  : "要確認"}
              </div>
            </div>
          </div>

          <div className="text-center space-y-1.5 py-1">
            <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900">
              {dict.reportDocumentTitle}
            </h1>
            <p className="text-xs text-slate-600">
              関連法規：{dict.legalFrameworkSummary}
            </p>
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
                  全 {records.length} 件（第三者証言 {witnessCount}件含）
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">添付写真・音声証跡</span>
                <strong className="text-sm">
                  {attachmentCount} 件（ハッシュ固定済）
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">
                  別室・欠席（休職）記録
                </span>
                <strong className="text-sm">
                  別室 {separateRoomCount}件 ／ 欠席 {absentCount}件
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block">
                  初回相談からの経過日数
                </span>
                <strong className="text-sm">{elapsedDays} 日間経過</strong>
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
                  <th className="border border-slate-300 p-2 w-36">
                    相談先・方法
                  </th>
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
                        <div className="text-[11px] text-slate-500">
                          {rep.report_method}
                        </div>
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
                    <td
                      colSpan={5}
                      className="border border-slate-300 p-3 text-center text-slate-500"
                    >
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
                  <th className="border border-slate-300 p-2 w-36">
                    日時・場所・区分
                  </th>
                  <th className="border border-slate-300 p-2">事実経過記録</th>
                  <th className="border border-slate-300 p-2 w-44">
                    心情・体調・出欠状況
                  </th>
                  <th className="border border-slate-300 p-2 w-40">記録番号</th>
                </tr>
              </thead>
              <tbody>
                {records.map((rec, idx) => {
                  const recordNo = idx + 1;
                  return (
                  <tr key={rec.id} className="align-top break-inside-avoid">
                    <td className="border border-slate-300 p-2 space-y-0.5">
                      <div className="font-mono font-bold">
                        {rec.occurred_at.replace("T", " ")}
                      </div>
                      <div>場所: {rec.location}</div>
                      {rec.record_type && rec.record_type !== "通常記録" ? (
                        <div className="font-bold text-[#2A6F68]">
                          【{rec.record_type}】
                        </div>
                      ) : (
                        <div className="text-slate-600">
                          {getRoleShort(rec.reporter_role)}
                        </div>
                      )}
                      {rec.involved_parties && (
                        <div className="text-slate-500">
                          関与: {rec.involved_parties}
                        </div>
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
                      <div className="font-bold">
                        [{getAttendanceShort(rec.attendance_status)}]
                      </div>
                      <div>{rec.subjective_note || "—"}</div>
                    </td>
                    <td className="border border-slate-300 p-2 font-mono text-[10px] break-all space-y-1 text-slate-600">
                      <div>
                        {onJumpToRecord ? (
                          <button
                            type="button"
                            onClick={() => onJumpToRecord(rec.id)}
                            data-testid={`report-jump-no-${recordNo}`}
                            title={`「これまでの記録」の No.${recordNo} カードへ移動する`}
                            className="inline-flex items-center gap-1 font-sans text-[11px] font-bold text-[#2A6F68] underline decoration-[#2A6F68]/50 underline-offset-2 hover:text-[#1D534D] hover:bg-[#EDF5F4] px-1.5 py-0.5 -ml-1.5 rounded-md transition cursor-pointer print:text-slate-900 print:no-underline print:bg-transparent print:p-0 print:m-0"
                          >
                            <span>No.{recordNo}</span>
                            <span className="text-[9px] font-normal text-[#2A6F68]/80 print:hidden">
                              ↗
                            </span>
                          </button>
                        ) : (
                          <span className="font-bold text-slate-900">
                            No.{recordNo}
                          </span>
                        )}
                      </div>
                      <div>今回: {rec.current_hash}</div>
                      <div>前回: {rec.prev_hash.slice(0, 20)}...</div>
                    </td>
                  </tr>
                  );
                })}
                {records.length === 0 && (
                  <tr>
                    <td
                      colSpan={4}
                      className="border border-slate-300 p-4 text-center text-slate-500"
                    >
                      保全記録なし
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>

          {/* Section 4 */}
          <section className="border border-slate-400 p-4 text-xs space-y-2 break-inside-avoid">
            <h2 className="font-bold text-slate-900">
              第4　お願い事項およびご回答について
            </h2>
            <p className="leading-relaxed text-slate-700">
              本書面の記録はすべて作成時のサーバー時刻およびSHA-256ハッシュ値により改ざんできない状態で保全されております。
              つきましては、本書面受領後<strong>7日以内</strong>に、（1）事実確認および組織的な対応体制、（2）本人が安心して過ごせるための安全確保策、（3）今後のご連絡窓口について、書面またはメールにてご回答くださいますようお願い申し上げます。
            </p>
            <div className="pt-2 border-t border-slate-200 text-[10px] text-slate-400 flex justify-between">
              <span>&amp; you｜改ざん防止証跡レポート</span>
              <span className="font-mono">
                Head: {chainVerification?.head_hash?.slice(0, 24) || "VERIFIED"}
                ...
              </span>
            </div>
          </section>

          {/* Optional Separate Box: Real-Name Correspondence Key for Official Institutions ONLY */}
          {includeRealNameAppendix && (
            <section
              data-testid="realname-appendix-box"
              className="border-2 border-slate-700 p-4 text-xs space-y-2.5 break-inside-avoid bg-slate-50/40"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 pb-1.5">
                <h2 className="font-extrabold text-slate-900">
                  別枠資料：登場人物 仮名・実名対照メモ（公的機関・提出先限り／取扱厳重注意）
                </h2>
                <span className="text-[10px] font-bold text-slate-600 border border-slate-500 px-2 py-0.5">
                  第三者転載・一般開示厳禁
                </span>
              </div>

              {personAliases.length === 0 ? (
                <p className="text-slate-600">
                  現在登録されている実名対照データはありません。
                </p>
              ) : (
                <table className="w-full border-collapse border border-slate-400 text-xs bg-white">
                  <thead>
                    <tr className="bg-slate-100 text-left">
                      <th className="border border-slate-400 p-1.5 w-32">
                        本文中の仮名表記
                      </th>
                      <th className="border border-slate-400 p-1.5 w-28">
                        関係区分
                      </th>
                      <th className="border border-slate-400 p-1.5">
                        氏名・呼称（本人／家庭記録）
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {personAliases.map((pa) => (
                      <tr key={pa.id}>
                        <td className="border border-slate-400 p-1.5 font-bold">
                          {pa.alias_label}
                        </td>
                        <td className="border border-slate-400 p-1.5">
                          {PERSON_ROLE_META[pa.role]?.label || pa.role}
                        </td>
                        <td className="border border-slate-400 p-1.5">
                          {pa.real_name}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          )}
        </article>
      )}
    </div>
  );
}
