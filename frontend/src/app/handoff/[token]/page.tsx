"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Check, Gift, Lock } from "lucide-react";
import IijimeLogo from "@/components/IijimeLogo";
import LoginScreen from "@/components/LoginScreen";
import {
  AuthUser,
  claimRecordHandoff,
  fetchCurrentUser,
  fetchHandoffPublicPreview,
  getStoredToken,
  HandoffPublicPreview,
} from "@/lib/api";

export default function HandoffClaimPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token || "";

  const [preview, setPreview] = useState<HandoffPublicPreview | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState<boolean>(false);

  const [claiming, setClaiming] = useState<boolean>(false);
  const [claimedMsg, setClaimedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadPreview = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const p = await fetchHandoffPublicPreview(token);
      setPreview(p);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : "この引き継ぎリンクは見つかりません。"
      );
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadPreview();
    if (getStoredToken()) {
      fetchCurrentUser()
        .then(setCurrentUser)
        .catch(() => setCurrentUser(null))
        .finally(() => setAuthChecked(true));
    } else {
      setAuthChecked(true);
    }
  }, [loadPreview]);

  const handleClaim = async () => {
    setClaiming(true);
    setErrorMsg(null);
    try {
      const res = await claimRecordHandoff(token);
      setClaimedMsg(res.message);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "取り込みに失敗しました。");
    } finally {
      setClaiming(false);
    }
  };

  if (loading || !authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF9F6] text-sm text-slate-400">
        読み込み中…
      </div>
    );
  }

  // Success view after claiming into Vault
  if (claimedMsg) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] text-[#334155] flex flex-col items-center justify-center p-4">
        <div
          data-testid="handoff-claimed-card"
          className="w-full max-w-md bg-white rounded-3xl border border-[#DCE7E5] shadow-[0_8px_32px_rgba(42,111,104,0.06)] p-8 sm:p-10 text-center space-y-6"
        >
          <div className="w-14 h-14 rounded-full bg-[#EDF5F4] text-[#2A6F68] flex items-center justify-center mx-auto">
            <Check className="w-7 h-7" />
          </div>
          <h1 className="text-lg sm:text-xl font-bold text-[#334155] leading-relaxed">
            {claimedMsg}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
            「保護者からのバトン」としてあなたの非公開ノートに合流し、提出用A4レポートの裏付け証言としても使えるようになりました。
          </p>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 w-full py-4 px-6 rounded-2xl bg-[#2A6F68] hover:bg-[#215B55] text-white text-sm sm:text-base font-bold transition"
          >
            <span>きろくノートで確認する</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    );
  }

  if (!preview || !preview.is_valid) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] text-[#334155] flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl border border-[#E6ECEA] p-8 text-center space-y-4">
          <IijimeLogo compact className="justify-center" />
          <h1 className="text-base font-bold text-[#334155]">
            {preview?.is_claimed
              ? "このバトンリンクはすでに取り込み済みです"
              : errorMsg || "このバトンリンクは有効期限が切れています"}
          </h1>
          <Link
            href="/"
            className="inline-block px-5 py-2.5 rounded-full bg-[#2A6F68] text-white text-xs font-bold"
          >
            きろくノートへ
          </Link>
        </div>
      </div>
    );
  }

  // If recipient is not logged in yet, show preview banner + inline LoginScreen
  if (!currentUser) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] pt-6">
        <div className="max-w-md mx-auto px-4">
          <div className="rounded-3xl bg-[#EDF5F4] border border-[#CFE3E0] p-5 text-center space-y-1.5">
            <div className="text-sm font-bold text-[#2A6F68]">
              見守りメモのバトン（{preview.record_count}件）が届いています
            </div>
            {preview.message && (
              <p className="text-xs text-[#334155]">「{preview.message}」</p>
            )}
            <p className="text-xs text-slate-500">
              下のボタンでログインすると、あなたの記録ノートへそのまま取り込めます。
            </p>
          </div>
        </div>
        <LoginScreen onAuthenticated={(u) => setCurrentUser(u)} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#334155] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl border border-[#E6ECEA] shadow-[0_8px_32px_rgba(42,111,104,0.06)] p-8 sm:p-10 text-center space-y-6">
        <div className="flex justify-center">
          <IijimeLogo compact />
        </div>

        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-[#EDF5F4] text-[#2A6F68] text-xs font-bold">
            <Gift className="w-3.5 h-3.5" />
            見守りメモのバトン（{preview.record_count}件）
          </div>
          <h1 className="text-lg sm:text-xl font-bold text-[#334155] pt-1">
            目撃メモの引き継ぎが届いています
          </h1>
          {preview.message && (
            <div className="mt-2 rounded-2xl bg-[#FAF8F4] border border-[#EFECE4] p-4 text-sm text-[#334155] leading-relaxed">
              「{preview.message}」
            </div>
          )}
        </div>

        <p className="text-xs text-slate-500 leading-relaxed">
          現在ログイン中の <strong>{currentUser.name}</strong> さんのノートに「友人保護者からの引き継ぎ証言」として安全に合流します（1回限りの受け取りです）。
        </p>

        {errorMsg && (
          <div className="rounded-2xl bg-[#FDF2F0] px-4 py-3 text-xs text-[#9E473B]">
            {errorMsg}
          </div>
        )}

        <button
          type="button"
          disabled={claiming}
          onClick={handleClaim}
          data-testid="handoff-claim-btn"
          className="w-full py-4 px-6 rounded-2xl bg-[#2A6F68] hover:bg-[#215B55] disabled:opacity-60 text-white text-base font-bold shadow-sm transition"
        >
          {claiming ? "取り込んでいます…" : "自分の記録に取り込む"}
        </button>

        <p className="text-xs text-slate-400 flex items-center justify-center gap-1.5">
          <Lock className="w-3.5 h-3.5 text-[#2A6F68]" />
          取り込み後は他の人がこのリンクを開くことはできません
        </p>
      </div>
    </div>
  );
}
