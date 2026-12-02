"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Award,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Handshake,
  Lock,
  Plus,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import IijimeLogo from "@/components/IijimeLogo";
import {
  AuthUser,
  CommunityNote,
  createCommunityNote,
  fetchCurrentUser,
  fetchPendingNotes,
  fetchSchoolDetail,
  getStoredToken,
  SchoolDetail,
  voteCommunityNote,
} from "@/lib/api";

export default function SchoolDetailPage() {
  const params = useParams<{ school_code: string }>();
  const schoolCode = params?.school_code || "";

  const [detail, setDetail] = useState<SchoolDetail | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [pendingNotes, setPendingNotes] = useState<CommunityNote[]>([]);

  // Note creation & voting state
  const [showPostForm, setShowPostForm] = useState<boolean>(false);
  const [authorStance, setAuthorStance] = useState<"parent" | "educator_or_third_party">("parent");
  const [noteBody, setNoteBody] = useState<string>("");
  const [posting, setPosting] = useState<boolean>(false);
  const [postNotice, setPostNotice] = useState<string | null>(null);
  const [postError, setPostError] = useState<string | null>(null);

  const [showPendingReview, setShowPendingReview] = useState<boolean>(false);
  const [voterStance, setVoterStance] = useState<"parent" | "educator_or_third_party">("parent");
  const [votingId, setVotingId] = useState<number | null>(null);

  const loadDetail = useCallback(async () => {
    if (!schoolCode) return;
    setLoading(true);
    try {
      const data = await fetchSchoolDetail(schoolCode);
      setDetail(data);
      setErrorMsg(null);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "学校情報を読み込めませんでした。");
    } finally {
      setLoading(false);
    }
  }, [schoolCode]);

  const loadUserAndPending = useCallback(async () => {
    if (!schoolCode || !getStoredToken()) return;
    try {
      const u = await fetchCurrentUser();
      setCurrentUser(u);
      const pNotes = await fetchPendingNotes(schoolCode);
      setPendingNotes(pNotes);
    } catch {
      setCurrentUser(null);
    }
  }, [schoolCode]);

  useEffect(() => {
    loadDetail();
    loadUserAndPending();
  }, [loadDetail, loadUserAndPending]);

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    setPostError(null);
    setPostNotice(null);
    setPosting(true);
    try {
      await createCommunityNote(schoolCode, {
        author_stance: authorStance,
        note_body: noteBody,
      });
      setNoteBody("");
      setShowPostForm(false);
      setPostNotice(
        "補足ノートを受け付けました。保護者側と教育・第三者側の双方から客観的と評価されると公開されます。"
      );
      await loadUserAndPending();
    } catch (err: unknown) {
      setPostError(err instanceof Error ? err.message : "投稿できませんでした。");
    } finally {
      setPosting(false);
    }
  };

  const handleVote = async (noteId: number, vote: "helpful" | "not_helpful") => {
    setVotingId(noteId);
    try {
      await voteCommunityNote(schoolCode, noteId, {
        vote,
        stance: voterStance,
      });
      await Promise.all([loadDetail(), loadUserAndPending()]);
    } finally {
      setVotingId(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF9F6] text-sm text-slate-400">
        読み込み中…
      </div>
    );
  }

  if (errorMsg || !detail) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#FAF9F6] p-6 space-y-4">
        <p className="text-sm text-slate-600">{errorMsg || "学校が見つかりません"}</p>
        <Link
          href="/schools"
          className="px-5 py-2.5 rounded-full bg-[#2A6F68] text-white text-sm font-bold"
        >
          学校一覧へもどる
        </Link>
      </div>
    );
  }

  const { school, telemetry, official_actions, published_notes } = detail;

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#334155] pb-16">
      <header className="sticky top-0 z-20 bg-[#FAF9F6]/95 backdrop-blur border-b border-[#E6ECEA]">
        <div className="max-w-3xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <Link href="/">
            <IijimeLogo compact />
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href="/schools"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white border border-[#DCE5E3] hover:bg-slate-50 text-xs sm:text-sm font-bold text-[#334155] transition"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>学校一覧へ</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 pt-7 space-y-6">
        {/* School Header Card */}
        <section className="bg-white rounded-3xl border border-[#E6ECEA] p-6 sm:p-8 space-y-2 shadow-[0_4px_24px_rgba(42,111,104,0.04)]">
          <div className="text-xs text-slate-400">
            {school.prefecture} {school.municipality} ・ {school.school_type} ・ 学校コード:{" "}
            <span className="font-mono">{school.school_code}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#334155]">{school.name}</h1>
        </section>

        {/* ================================================================= */}
        {/* LAYER 1: 公的ベースライン（文科省・自治体公表統計）                */}
        {/* ================================================================= */}
        <section className="bg-white rounded-3xl border border-[#E6ECEA] p-6 sm:p-7 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#334155]">
              1. 公的ベースライン統計（自治体・公表値）
            </h2>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-2xl bg-[#F8FAF9] border border-[#EBF1F0] p-4">
              <div className="text-xs text-slate-500">年間認知件数</div>
              <div className="text-xl sm:text-2xl font-bold text-[#334155] mt-1">
                {school.official_bullying_cases}
                <span className="text-xs font-normal ml-0.5">件</span>
              </div>
            </div>

            <div className="rounded-2xl bg-[#F8FAF9] border border-[#EBF1F0] p-4">
              <div className="text-xs text-slate-500">公表解消率</div>
              <div className="text-xl sm:text-2xl font-bold text-[#2A6F68] mt-1">
                {school.official_resolution_rate}
                <span className="text-xs font-normal ml-0.5">%</span>
              </div>
            </div>

            <div className="rounded-2xl bg-[#F8FAF9] border border-[#EBF1F0] p-4">
              <div className="text-xs text-slate-500">不登校率</div>
              <div className="text-xl sm:text-2xl font-bold text-[#334155] mt-1">
                {school.official_truancy_rate}
                <span className="text-xs font-normal ml-0.5">%</span>
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-500 leading-relaxed">
            ※ いじめ認知件数は「小さな違和感や初期トラブルを隠さずアンケート等で積極的に見つけている学校」ほど多くなるため、件数の多さではなく<strong>対応の速さ</strong>を見ることが大切です。
          </p>
        </section>

        {/* ================================================================= */}
        {/* LAYER 2: リアルタイム対応指標（k-匿名性ロック保護）                */}
        {/* ================================================================= */}
        <section
          data-testid="telemetry-layer-card"
          className="bg-white rounded-3xl border border-[#E6ECEA] p-6 sm:p-7 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#334155]">
              2. 保護者・当事者の匿名対応スピード指標
            </h2>
          </div>

          {telemetry.is_locked ? (
            <div
              data-testid="k-anonymity-locked-box"
              className="rounded-2xl bg-[#F4F7F6] border border-[#DCE6E4] p-6 text-center space-y-2"
            >
              <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-white text-[#2A6F68] mb-1">
                <Lock className="w-5 h-5" />
              </div>
              <div className="text-sm sm:text-base font-bold text-[#334155]">
                {telemetry.lock_message}
              </div>
              <p className="text-xs text-slate-500 leading-relaxed max-w-md mx-auto">
                どの家庭の記録か推測されることを防ぐため、同じ学校で3世帯以上の独立したオプトイン数値が集まるまで詳細は自動的にマスクされています。
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Safe Campus Badge */}
              <div
                className={`rounded-2xl p-4 flex items-center gap-3 border ${
                  telemetry.safe_campus_tier === "Platinum" ||
                  telemetry.safe_campus_tier === "Gold"
                    ? "bg-[#EDF5F4] border-[#CFE3E0] text-[#2A6F68]"
                    : "bg-[#FEF7EA] border-[#F3DEC0] text-[#9A6700]"
                }`}
              >
                {telemetry.safe_campus_tier === "Platinum" ||
                telemetry.safe_campus_tier === "Gold" ? (
                  <Award className="w-5 h-5 shrink-0" />
                ) : (
                  <Clock className="w-5 h-5 shrink-0" />
                )}
                <div className="text-sm font-bold">{telemetry.safe_campus_label}</div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-2xl bg-[#F8FAF9] border border-[#EBF1F0] p-4">
                  <div className="text-xs text-slate-500">初回相談からの対応スピード（中央値）</div>
                  <div className="text-2xl font-bold text-[#334155] mt-1">
                    {telemetry.median_lead_time_hours}
                    <span className="text-sm font-normal ml-1">時間</span>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#F8FAF9] border border-[#EBF1F0] p-4">
                  <div className="text-xs text-slate-500">48時間以内の初期対応率</div>
                  <div className="text-2xl font-bold text-[#2A6F68] mt-1">
                    {telemetry.within_48h_rate}
                    <span className="text-sm font-normal ml-1">%</span>
                  </div>
                </div>
              </div>

              <p className="text-xs text-slate-400">
                集計対象：独立した {telemetry.household_count} 世帯の匿名数値データ（本文・個人情報は含まれません）
              </p>
            </div>
          )}
        </section>

        {/* ================================================================= */}
        {/* LAYER 3: 学校の公式アクション ＆ コミュニティノート               */}
        {/* ================================================================= */}
        <section className="bg-white rounded-3xl border border-[#E6ECEA] p-6 sm:p-7 space-y-6">
          <h2 className="text-base font-bold text-[#334155]">
            3. 学校の公式アクション ＆ コミュニティノート
          </h2>

          {/* Verified Official School Actions */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-[#2A6F68] flex items-center gap-1.5">
              <Building2 className="w-4 h-4" />
              学校が公表している取り組み（{official_actions.length}件）
            </h3>

            {official_actions.length === 0 ? (
              <p className="text-xs text-slate-400 bg-[#FAF9F6] rounded-2xl p-4">
                現在登録されている公式アクションはありません。
              </p>
            ) : (
              official_actions.map((act) => (
                <div
                  key={act.id}
                  className="rounded-2xl bg-[#F4F9F8] border border-[#D7E8E5] p-4 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[#2A6F68]">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {act.department_name}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {act.published_at_iso.slice(0, 10)}
                    </span>
                  </div>
                  <div className="text-sm font-bold text-[#334155]">{act.title}</div>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {act.action_body}
                  </p>
                </div>
              ))
            )}
          </div>

          {/* Bridging-Approved Community Notes */}
          <div className="space-y-3 pt-2 border-t border-[#EEF3F2]">
            <div className="space-y-1">
              <h3 className="text-xs font-bold text-[#334155] flex items-center gap-1.5">
                <Handshake className="w-4 h-4 text-[#2A6F68]" />
                双方合意で公開された現場の補足ノート（{published_notes.length}件）
              </h3>
              <p className="text-[11px] text-slate-400">
                ※ 一方的な批判を防ぐため、「保護者側」と「教育関係者・第三者側」の両方から客観的と評価されたノートだけが表示されます。
              </p>
            </div>

            {published_notes.length === 0 ? (
              <p className="text-xs text-slate-400 bg-[#FAF9F6] rounded-2xl p-4">
                双方合意に達した公開ノートはまだありません。
              </p>
            ) : (
              published_notes.map((note) => (
                <div
                  key={note.id}
                  data-testid={`published-note-${note.id}`}
                  className="rounded-2xl bg-[#FAF9F6] border border-[#E5ECEA] p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#EDF5F4] text-[#2A6F68] text-[11px] font-bold">
                      <Check className="w-3 h-3" />
                      保護者・教育関係者の双方から客観的と評価済
                    </span>
                    <span className="text-[11px] text-slate-400">
                      保護者賛同 {note.parent_helpful_count} ・ 教育/第三者賛同{" "}
                      {note.educator_helpful_count}
                    </span>
                  </div>
                  <p className="text-sm text-[#334155] leading-relaxed">{note.note_body}</p>
                </div>
              ))
            )}
          </div>

          {/* Post & Review Controls for Logged-in Users */}
          <div className="pt-3 border-t border-[#EEF3F2] space-y-4">
            {!currentUser ? (
              <p className="text-xs text-slate-500">
                <Link href="/" className="text-[#2A6F68] font-bold underline">
                  ログイン
                </Link>
                すると、補足ノートの投稿や客観性チェックに参加できます。
              </p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowPostForm((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#2A6F68] hover:bg-[#215B55] text-white text-xs font-bold transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>現場の客観的な補足ノートを書く</span>
                  </button>

                  {pendingNotes.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowPendingReview((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#F2F6F5] hover:bg-[#E4ECEA] text-[#334155] text-xs font-bold transition"
                    >
                      <span>評価待ちのノートをチェックする（{pendingNotes.length}件）</span>
                      {showPendingReview ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </div>

                {postNotice && (
                  <div className="rounded-2xl bg-[#EDF5F4] px-4 py-3 text-xs font-semibold text-[#2A6F68]">
                    {postNotice}
                  </div>
                )}

                {postError && (
                  <div className="rounded-2xl bg-[#FDF2F0] px-4 py-3 text-xs text-[#9E473B]">
                    {postError}
                  </div>
                )}

                {showPostForm && (
                  <form
                    onSubmit={handleCreateNote}
                    className="rounded-2xl bg-[#F8FAF9] border border-[#E2ECEA] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-slate-600">あなたの立場：</span>
                      <button
                        type="button"
                        onClick={() => setAuthorStance("parent")}
                        className={`px-3 py-1 rounded-full font-bold ${
                          authorStance === "parent"
                            ? "bg-[#2A6F68] text-white"
                            : "bg-white border border-[#D4DFDC] text-slate-600"
                        }`}
                      >
                        保護者・当事者側
                      </button>
                      <button
                        type="button"
                        onClick={() => setAuthorStance("educator_or_third_party")}
                        className={`px-3 py-1 rounded-full font-bold ${
                          authorStance === "educator_or_third_party"
                            ? "bg-[#2A6F68] text-white"
                            : "bg-white border border-[#D4DFDC] text-slate-600"
                        }`}
                      >
                        教育関係者・第三者
                      </button>
                    </div>

                    <textarea
                      rows={3}
                      required
                      value={noteBody}
                      onChange={(e) => setNoteBody(e.target.value)}
                      placeholder="個人名・電話番号・感情的な批判は書かず、「副校長宛てに書面を出したら3日で対策会議が開かれた」「水曜午後にSC直通枠がある」など客観的な制度・対応情報を記入してください。"
                      className="w-full rounded-xl border border-[#D4DFDC] bg-white p-3 text-xs sm:text-sm text-[#334155]"
                    />

                    <button
                      type="submit"
                      disabled={posting}
                      className="px-5 py-2.5 rounded-xl bg-[#2A6F68] hover:bg-[#215B55] text-white text-xs font-bold transition"
                    >
                      {posting ? "送信中…" : "補足ノートを提案する"}
                    </button>
                  </form>
                )}

                {showPendingReview && pendingNotes.length > 0 && (
                  <div className="rounded-2xl bg-[#FAF9F6] border border-[#E5ECEA] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-600">
                        評価するあなたの立場を選択：
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => setVoterStance("parent")}
                          className={`px-3 py-1 rounded-full font-bold ${
                            voterStance === "parent"
                              ? "bg-[#2A6F68] text-white"
                              : "bg-white border border-[#D4DFDC] text-slate-600"
                          }`}
                        >
                          保護者側として評価
                        </button>
                        <button
                          type="button"
                          onClick={() => setVoterStance("educator_or_third_party")}
                          className={`px-3 py-1 rounded-full font-bold ${
                            voterStance === "educator_or_third_party"
                              ? "bg-[#2A6F68] text-white"
                              : "bg-white border border-[#D4DFDC] text-slate-600"
                          }`}
                        >
                          教育・第三者として評価
                        </button>
                      </div>
                    </div>

                    {pendingNotes.map((pn) => (
                      <div
                        key={pn.id}
                        className="rounded-xl bg-white border border-[#E5ECEA] p-3.5 space-y-2.5 text-xs"
                      >
                        <p className="text-sm text-[#334155] leading-relaxed">{pn.note_body}</p>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <span className="text-[11px] text-slate-400">
                            現在の賛同：保護者 {pn.parent_helpful_count} ／ 教育・第三者{" "}
                            {pn.educator_helpful_count}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={votingId === pn.id}
                              onClick={() => handleVote(pn.id, "helpful")}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#EDF5F4] hover:bg-[#DFECEA] text-[#2A6F68] font-bold"
                            >
                              <ThumbsUp className="w-3.5 h-3.5" />
                              客観的で参考になる
                            </button>
                            <button
                              type="button"
                              disabled={votingId === pn.id}
                              onClick={() => handleVote(pn.id, "not_helpful")}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 font-medium"
                            >
                              <ThumbsDown className="w-3.5 h-3.5" />
                              偏りがある
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
