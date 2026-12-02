"use client";

import React, { useState } from "react";
import {
  Check,
  FileText,
  LogOut,
  ShieldCheck,
  X,
} from "lucide-react";
import IijimeLogo from "./IijimeLogo";
import { acceptTermsAndPrivacy, AuthUser } from "@/lib/api";

export type LegalTab = "terms" | "privacy";

export function TermsAndDisclaimerContent() {
  return (
    <div className="space-y-5 text-xs sm:text-sm text-[#334155] leading-relaxed">
      <section className="space-y-2">
        <h3 className="font-bold text-sm sm:text-base text-[#2A6F68]">
          1. サービスの目的と免責事項（必ずお読みください）
        </h3>
        <ul className="list-disc list-inside space-y-1.5 text-slate-600 pl-1">
          <li>
            本アプリ（<strong>&amp; you｜安心のきろくノート</strong>）は、ご自身やご家族が日々の出来事・気持ちを整理し、学校・職場・専門窓口へ相談するための準備を支援する個人向け記録ツールです。
          </li>
          <li>
            <strong>
              本アプリは、記録された内容の真実性・正確性・事実認定・法的効力、ならびに裁判や行政手続における証拠能力を保証するものではありません。
            </strong>
          </li>
          <li>
            法的判断や具体的な問題解決にあたっては、弁護士・法務局・教育委員会・労働基準監督署などの専門機関へご相談ください。
          </li>
          <li>
            身の危険や差し迫った緊急事態がある場合は、記録よりも安全確保を最優先し、迷わず警察（110番）や救急（119番）へご連絡ください。
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h3 className="font-bold text-sm sm:text-base text-[#9E473B]">
          2. 禁止事項（違法・不適切コンテンツの厳禁）
        </h3>
        <p className="text-slate-600">
          安心・安全な運用のため、以下のデータやファイルの入力・アップロードを固く禁止します。違反が確認された場合、事前の通知なくアカウント停止やデータ削除を行うことがあります。
        </p>
        <ul className="list-disc list-inside space-y-1.5 text-slate-600 pl-1">
          <li>
            <strong>
              児童ポルノ・児童の性的搾取に関する画像やデータ、わいせつ・性的な画像・映像・音声
            </strong>
          </li>
          <li>
            <strong>
              過度な暴力的・残虐な画像、自傷・他害を助長する表現、その他法令または公序良俗に違反するコンテンツ
            </strong>
          </li>
          <li>
            虚偽の記録やなりすましによる第三者への誹謗中傷・脅迫・業務妨害を目的とした利用
          </li>
          <li>
            他者のアカウントや共有リンクへの不正アクセス、システムに過度な負荷を与える行為
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h3 className="font-bold text-sm sm:text-base text-[#2A6F68]">
          3. 利用環境・保存容量・AI利用上限について
        </h3>
        <ul className="list-disc list-inside space-y-1.5 text-slate-600 pl-1">
          <li>
            安定した無料提供を維持するため、1アカウントあたりの添付ファイル保存上限（原則100MBまで）およびAI自動整理の1日あたり利用回数上限（原則1日20回まで）を設けています。
          </li>
          <li>
            大切な記録は、定期的に「まとめる・相談」タブのA4印刷／PDF保存機能でお手元にも控えを保管してください。
          </li>
        </ul>
      </section>
    </div>
  );
}

export function PrivacyPolicyContent() {
  return (
    <div className="space-y-5 text-xs sm:text-sm text-[#334155] leading-relaxed">
      <section className="space-y-2">
        <h3 className="font-bold text-sm sm:text-base text-[#2A6F68]">
          1. 収集・お預かりする情報
        </h3>
        <ul className="list-disc list-inside space-y-1.5 text-slate-600 pl-1">
          <li>
            <strong>アカウント基本情報</strong>：Googleログイン時に提供される識別子（sub）、メールアドレス、表示名、プロフィール画像URL。
          </li>
          <li>
            <strong>記録データ</strong>：ご自身が入力・録音・添付された出来事メモ、気持ち・体調メモ、相談履歴、登場人物の仮名設定、添付画像・音声・PDFファイル。
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h3 className="font-bold text-sm sm:text-base text-[#2A6F68]">
          2. データの暗号化保管と位置情報（EXIF）の自動削除
        </h3>
        <ul className="list-disc list-inside space-y-1.5 text-slate-600 pl-1">
          <li>
            <strong>アカウント単位の完全分離</strong>：すべての記録・添付ファイルはログイン中のご本人のみに紐づけて厳格に分離保管され、他のユーザーからは一切閲覧できません。
          </li>
          <li>
            <strong>本名データの暗号化保管</strong>：登場人物リストに登録された本名データ（<code className="text-xs bg-slate-100 px-1 rounded">real_name</code>）は、対称暗号化（Fernet / AES）により暗号化した状態でデータベースに保存され、ご本人の閲覧時のみ復号されます。
          </li>
          <li>
            <strong>写真のEXIF位置情報の自動削除</strong>：アップロードされた写真（JPEG / PNG / WebP）からは、自宅や学校が特定される原因となるGPS位置情報・端末メタデータ（EXIF）を自動削除してから保存します。
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h3 className="font-bold text-sm sm:text-base text-[#2A6F68]">
          3. 第三者提供の禁止
        </h3>
        <p className="text-slate-600">
          お預かりした個人情報および記録データを、広告目的や外部事業者へ販売・提供することは一切ありません。法令に基づく正当な開示手続きがある場合、またはご自身が共有リンクを発行して相手に渡した場合を除き、外部に開示されることはありません。
        </p>
      </section>

      <section className="space-y-2">
        <h3 className="font-bold text-sm sm:text-base text-[#2A6F68]">
          4. いつでも完全削除できる権利（忘れられる権利）
        </h3>
        <p className="text-slate-600">
          右上のアカウントメニューにある<strong>「すべての記録とアカウントを削除」</strong>から、いつでもご自身の操作で、すべての記録・相談履歴・暗号化された仮名リスト・アップロード済みの写真や音声ファイル・アカウント情報をサーバーおよびディスクから完全に物理削除できます。
        </p>
      </section>
    </div>
  );
}

interface LegalDocsModalProps {
  initialTab?: LegalTab;
  onClose: () => void;
}

export default function LegalDocsModal({
  initialTab = "terms",
  onClose,
}: LegalDocsModalProps) {
  const [tab, setTab] = useState<LegalTab>(initialTab);

  return (
    <div
      data-testid="legal-docs-modal"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4"
    >
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-3xl bg-white border border-[#DCE7E5] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E6ECEA] flex items-center justify-between gap-3 bg-[#FAF9F6]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#2A6F68]" />
            <h2 className="text-base font-bold text-[#334155]">
              ご利用にあたってのお約束・プライバシー保護
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="とじる"
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="px-6 pt-3 pb-2 bg-[#FAF9F6] border-b border-[#EEF3F2]">
          <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#EAEFED]">
            <button
              type="button"
              data-testid="legal-tab-terms"
              onClick={() => setTab("terms")}
              className={`py-2 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition ${
                tab === "terms"
                  ? "bg-white text-[#2A6F68] shadow-xs"
                  : "text-slate-600 hover:text-[#334155]"
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>利用規約・免責事項</span>
            </button>
            <button
              type="button"
              data-testid="legal-tab-privacy"
              onClick={() => setTab("privacy")}
              className={`py-2 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition ${
                tab === "privacy"
                  ? "bg-white text-[#2A6F68] shadow-xs"
                  : "text-slate-600 hover:text-[#334155]"
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>プライバシーポリシー</span>
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="p-6 overflow-y-auto flex-1">
          {tab === "terms" ? (
            <TermsAndDisclaimerContent />
          ) : (
            <PrivacyPolicyContent />
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[#EEF3F2] bg-[#FAF9F6] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-6 py-2.5 rounded-full bg-[#2A6F68] hover:bg-[#215B55] text-white text-xs sm:text-sm font-bold transition"
          >
            とじる
          </button>
        </div>
      </div>
    </div>
  );
}

interface TermsConsentGateProps {
  user: AuthUser;
  onAccepted: (updatedUser: AuthUser) => void;
  onLogout: () => void;
}

/**
 * Mandatory first-login consent guard shown when `user.terms_accepted_at` is null.
 * Recording features cannot be accessed until the user checks consent and clicks accept.
 */
export function TermsConsentGate({
  user,
  onAccepted,
  onLogout,
}: TermsConsentGateProps) {
  const [checked, setChecked] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [openDocTab, setOpenDocTab] = useState<LegalTab | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checked) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const updated = await acceptTermsAndPrivacy();
      onAccepted(updated);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "同意の保存に失敗しました。もう一度お試しください。"
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#334155] flex flex-col items-center justify-center px-4 py-10">
      {openDocTab && (
        <LegalDocsModal
          initialTab={openDocTab}
          onClose={() => setOpenDocTab(null)}
        />
      )}

      <div
        data-testid="terms-consent-gate"
        className="w-full max-w-xl bg-white rounded-3xl border border-[#DCE7E5] shadow-[0_8px_36px_rgba(42,111,104,0.07)] p-6 sm:p-9 space-y-6"
      >
        <div className="flex items-center justify-between gap-2">
          <IijimeLogo compact />
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-slate-600"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>別のアカウントに切替</span>
          </button>
        </div>

        <div className="space-y-1.5">
          <h1 className="text-lg sm:text-xl font-bold text-[#334155]">
            はじめる前に、大切な3つのお約束をご確認ください
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            {user.name} さんの記録を安全にお守りするため、初回のみご確認をお願いしています。
          </p>
        </div>

        {/* Summary Highlights */}
        <div className="rounded-2xl bg-[#F8FAF9] border border-[#E2ECEA] p-4 sm:p-5 space-y-3.5 text-xs sm:text-sm leading-relaxed">
          <div>
            <div className="font-bold text-[#2A6F68]">
              1. プライバシーの保護と完全削除
            </div>
            <p className="text-slate-600 mt-0.5">
              記録はご本人のアカウント専用に分離保管されます。登場人物の本名は暗号化保管され、写真のGPS位置情報（EXIF）は自動削除されます。第三者提供は行わず、いつでも全データ・アカウントを完全削除できます。
            </p>
          </div>

          <div className="pt-2.5 border-t border-[#E6EFED]">
            <div className="font-bold text-[#9E473B]">
              2. 禁止事項（不適切な画像・違法データの禁止）
            </div>
            <p className="text-slate-600 mt-0.5">
              児童ポルノ・性的な画像、過度な暴力的画像、虚偽の誹謗中傷、その他法令に違反するコンテンツのアップロードは固く禁止されています。
            </p>
          </div>

          <div className="pt-2.5 border-t border-[#E6EFED]">
            <div className="font-bold text-[#334155]">
              3. 免責事項（記録整理の補助ツールです）
            </div>
            <p className="text-slate-600 mt-0.5">
              本アプリは個人の記録整理・相談準備を支援するものであり、記録内容の真実性・事実認定・法的効力を保証するものではありません。
            </p>
          </div>

          <div className="pt-2 flex flex-wrap gap-3 text-xs font-bold text-[#2A6F68]">
            <button
              type="button"
              onClick={() => setOpenDocTab("terms")}
              className="underline underline-offset-2 hover:text-[#1D534D]"
            >
              利用規約・免責事項の全文を読む
            </button>
            <button
              type="button"
              onClick={() => setOpenDocTab("privacy")}
              className="underline underline-offset-2 hover:text-[#1D534D]"
            >
              プライバシーポリシーの全文を読む
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="flex items-start gap-3 p-3.5 rounded-2xl border border-[#CFE0DD] bg-[#FAFDFC] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
              data-testid="terms-consent-checkbox"
              className="mt-0.5 w-4 h-4 accent-[#2A6F68] rounded shrink-0"
            />
            <span className="text-xs sm:text-sm font-bold text-[#334155] leading-relaxed">
              「利用規約・免責事項」および「プライバシーポリシー」の内容を確認し、同意します
            </span>
          </label>

          {errorMsg && (
            <div className="rounded-2xl bg-[#FDF2F0] px-4 py-2.5 text-xs text-[#9E473B] text-center">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={!checked || submitting}
            data-testid="accept-terms-submit-btn"
            className="w-full py-4 px-6 rounded-full bg-[#2A6F68] hover:bg-[#215B55] disabled:opacity-45 text-white text-sm sm:text-base font-bold shadow-sm flex items-center justify-center gap-2 transition"
          >
            <Check className="w-4 h-4" />
            <span>{submitting ? "設定しています…" : "同意してはじめる"}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
