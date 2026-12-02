"use client";

import React, { useEffect, useRef, useState } from "react";
import Script from "next/script";
import { Lock } from "lucide-react";
import IijimeLogo from "./IijimeLogo";
import LegalDocsModal, { LegalTab } from "./LegalDocsModal";
import {
  AuthConfig,
  AuthUser,
  fetchAuthConfig,
  loginWithDevAccount,
  loginWithGoogleCredential,
} from "@/lib/api";

interface LoginScreenProps {
  onAuthenticated: (user: AuthUser) => void;
}

interface GoogleAccountsId {
  initialize: (config: {
    client_id: string;
    callback: (response: { credential?: string }) => void;
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      theme?: string;
      size?: string;
      shape?: string;
      text?: string;
      width?: number;
      locale?: string;
    }
  ) => void;
}

export default function LoginScreen({ onAuthenticated }: LoginScreenProps) {
  const googleClientId = (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "").trim();

  const [authConfig, setAuthConfig] = useState<AuthConfig | null>(null);
  const [gsiReady, setGsiReady] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [legalModalTab, setLegalModalTab] = useState<LegalTab | null>(null);

  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetchAuthConfig()
      .then(setAuthConfig)
      .catch(() => {
        setAuthConfig({
          google_client_id_configured: Boolean(googleClientId),
          dev_login_enabled: !googleClientId,
          environment: "development",
        });
      });
  }, [googleClientId]);

  useEffect(() => {
    if (!googleClientId || !gsiReady || !googleBtnRef.current) return;

    const w = window as unknown as {
      google?: { accounts?: { id?: GoogleAccountsId } };
    };
    const gId = w.google?.accounts?.id;
    if (!gId) return;

    gId.initialize({
      client_id: googleClientId,
      callback: async (response) => {
        if (!response.credential) return;
        setSubmitting(true);
        setErrorMsg(null);
        try {
          const res = await loginWithGoogleCredential(response.credential);
          onAuthenticated(res.user);
        } catch (err: unknown) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : "Googleログインに失敗しました。もう一度お試しください。"
          );
        } finally {
          setSubmitting(false);
        }
      },
    });

    googleBtnRef.current.innerHTML = "";
    gId.renderButton(googleBtnRef.current, {
      theme: "outline",
      size: "large",
      shape: "pill",
      text: "signin_with",
      width: 300,
      locale: "ja",
    });
  }, [googleClientId, gsiReady, onAuthenticated]);

  const handleDevLogin = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await loginWithDevAccount();
      onAuthenticated(res.user);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "ログインできませんでした。サーバーの起動状態をご確認ください。"
      );
    } finally {
      setSubmitting(false);
    }
  };

  const showDevFallback =
    !googleClientId && (authConfig === null || authConfig.dev_login_enabled);

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#334155] flex flex-col items-center justify-center px-4 py-12">
      {legalModalTab && (
        <LegalDocsModal
          initialTab={legalModalTab}
          onClose={() => setLegalModalTab(null)}
        />
      )}

      {googleClientId && (
        <Script
          src="https://accounts.google.com/gsi/client"
          strategy="afterInteractive"
          onLoad={() => setGsiReady(true)}
        />
      )}

      <div
        data-testid="login-card"
        className="w-full max-w-md bg-white rounded-3xl border border-[#E4ECEA] shadow-[0_8px_36px_rgba(42,111,104,0.07)] p-8 sm:p-10 text-center space-y-8"
      >
        {/* Brand Logo */}
        <div className="flex justify-center pt-1">
          <IijimeLogo />
        </div>

        {/* Gentle Reassuring Copy */}
        <div className="space-y-2.5">
          <h1 className="text-xl sm:text-2xl font-bold text-[#334155] leading-snug">
            あなたの記録は、
            <br />
            あなただけが見られます
          </h1>
          <p className="text-sm text-slate-500 leading-relaxed">
            Googleアカウントで安全にはじめる
          </p>
        </div>

        {/* Google Login Button or Local Dev Fallback */}
        <div className="space-y-4 pt-1">
          {googleClientId ? (
            <div className="flex flex-col items-center justify-center min-h-[48px]">
              <div ref={googleBtnRef} data-testid="google-signin-container" />
              {submitting && (
                <p className="text-xs text-[#2A6F68] mt-3">確認しています…</p>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {/* Calm informative placeholder for Google button when Client ID is unset */}
              <div className="w-full py-3.5 px-5 rounded-full border border-[#E2EAE8] bg-[#F8FAF9] text-xs font-medium text-slate-400 flex items-center justify-center gap-2 select-none">
                <svg className="w-4 h-4 opacity-60" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                  />
                </svg>
                <span>Googleでログイン（本番用・Client ID未設定）</span>
              </div>

              {showDevFallback && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleDevLogin}
                  data-testid="dev-login-btn"
                  className="w-full py-4 px-6 rounded-full bg-[#2A6F68] hover:bg-[#215B55] disabled:opacity-60 text-white text-sm sm:text-base font-bold shadow-sm transition"
                >
                  {submitting
                    ? "ログインしています…"
                    : "ローカル動作確認用アカウントではじめる"}
                </button>
              )}
            </div>
          )}

          {errorMsg && (
            <div className="rounded-2xl bg-[#FDF2F0] px-4 py-3 text-xs sm:text-sm text-[#9E473B]">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Quiet Privacy & Legal Footer */}
        <div className="pt-4 border-t border-[#EEF3F2] space-y-2.5">
          <p className="text-xs text-slate-400 leading-relaxed flex items-center justify-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-[#2A6F68] shrink-0" />
            <span>記録や写真はアカウントごとに完全に保護されます</span>
          </p>
          <div className="flex items-center justify-center gap-4 text-[11px] text-slate-500">
            <button
              type="button"
              onClick={() => setLegalModalTab("terms")}
              className="hover:text-[#2A6F68] underline underline-offset-2"
            >
              利用規約・免責事項
            </button>
            <button
              type="button"
              onClick={() => setLegalModalTab("privacy")}
              className="hover:text-[#2A6F68] underline underline-offset-2"
            >
              プライバシーポリシー
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
