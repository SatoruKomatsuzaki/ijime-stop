"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Award,
  Briefcase,
  CheckCircle2,
  DatabaseBackup,
  EyeOff,
  FileSpreadsheet,
  GraduationCap,
  Mic,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import CamouflageStudyApp from "@/components/CamouflageStudyApp";
import EscalationReport from "@/components/EscalationReport";
import EvidenceVault from "@/components/EvidenceVault";
import IijimeLogo from "@/components/IijimeLogo";
import InactionTracker from "@/components/InactionTracker";
import SafeIndexView from "@/components/SafeIndexView";
import SentryEngine from "@/components/SentryEngine";
import {
  CertifiedOrganization,
  ChainVerification,
  EvidenceRecord,
  fetchEvidence,
  fetchOrgReports,
  fetchRiskSummary,
  fetchSafeIndex,
  fetchShareTokens,
  OrganizationReport,
  seedDemoData,
  ShareToken,
  StatutoryRiskSummary,
  verifyEvidenceChain,
} from "@/lib/api";
import { DOMAIN_CONFIG, DomainMode } from "@/lib/domainConfig";

type ActiveTab = "vault" | "sentry" | "inaction" | "report" | "safe-index";

export default function HomePage() {
  const [mode, setMode] = useState<DomainMode>("school");
  const [activeTab, setActiveTab] = useState<ActiveTab>("inaction");
  const [camouflageActive, setCamouflageActive] = useState<boolean>(false);
  const [sentryRunning, setSentryRunning] = useState<boolean>(false);

  const [records, setRecords] = useState<EvidenceRecord[]>([]);
  const [orgReports, setOrgReports] = useState<OrganizationReport[]>([]);
  const [riskSummary, setRiskSummary] = useState<StatutoryRiskSummary | null>(null);
  const [chainVerification, setChainVerification] = useState<ChainVerification | null>(null);
  const [shareTokens, setShareTokens] = useState<ShareToken[]>([]);
  const [safeOrgs, setSafeOrgs] = useState<CertifiedOrganization[]>([]);

  const [seeding, setSeeding] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 4500);
  };

  const refreshAllData = useCallback(async (targetMode: DomainMode) => {
    try {
      setApiError(null);
      const [ev, reps, risk, chain, shares, orgs] = await Promise.all([
        fetchEvidence(targetMode),
        fetchOrgReports(targetMode),
        fetchRiskSummary(targetMode),
        verifyEvidenceChain(targetMode),
        fetchShareTokens(targetMode),
        fetchSafeIndex(targetMode),
      ]);
      setRecords(ev);
      setOrgReports(reps);
      setRiskSummary(risk);
      setChainVerification(chain);
      setShareTokens(shares);
      setSafeOrgs(orgs);
    } catch (err: unknown) {
      setApiError(
        err instanceof Error
          ? err.message
          : "バックエンドAPI (http://localhost:8001) への接続に失敗しました。"
      );
    }
  }, []);

  useEffect(() => {
    refreshAllData(mode);
  }, [mode, refreshAllData]);

  // Global Escape key shortcut for instant School iPad Camouflage Mode toggle
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setCamouflageActive((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleSeedDemo = async () => {
    setSeeding(true);
    try {
      const res = await seedDemoData();
      await refreshAllData(mode);
      showToast(res.message);
    } catch (err: unknown) {
      setApiError(err instanceof Error ? err.message : "デモデータ投入に失敗しました。");
    } finally {
      setSeeding(false);
    }
  };

  const dict = DOMAIN_CONFIG[mode];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* School iPad Stealth Camouflage Overlay (StudyNote) */}
      {camouflageActive && (
        <CamouflageStudyApp
          onExitCamouflage={() => setCamouflageActive(false)}
          sentryActiveInBackground={sentryRunning}
        />
      )}

      {/* Main Sticky Header */}
      <header
        onDoubleClick={() => setCamouflageActive(true)}
        className="no-print sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 shadow-sm"
      >
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          {/* Custom SVG Brand Logo "iijime" */}
          <IijimeLogo />

          {/* Right Controls: Mode Switcher + Demo Seed + Stealth Camouflage */}
          <div className="flex flex-wrap items-center gap-2">
            {/* School / Workplace Mode Switcher */}
            <div
              role="group"
              aria-label="利用モード切替"
              className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200"
            >
              <button
                type="button"
                data-testid="mode-school-btn"
                onClick={() => setMode("school")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  mode === "school"
                    ? "bg-white text-teal-900 shadow-sm border border-teal-200"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <GraduationCap className="w-3.5 h-3.5 text-teal-600" />
                School いじめモード
              </button>
              <button
                type="button"
                data-testid="mode-workplace-btn"
                onClick={() => setMode("workplace")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                  mode === "workplace"
                    ? "bg-white text-indigo-900 shadow-sm border border-indigo-200"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Briefcase className="w-3.5 h-3.5 text-indigo-600" />
                Workplace 職場モード
              </button>
            </div>

            {/* One-Click Demo Data Seed / Reset */}
            <button
              type="button"
              onClick={handleSeedDemo}
              disabled={seeding}
              data-testid="seed-demo-btn"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-300 text-xs font-bold transition"
            >
              <DatabaseBackup className="w-3.5 h-3.5 text-amber-700" />
              {seeding ? "投入中..." : "サンプル事案データ投入／リセット"}
            </button>

            {/* School iPad Camouflage Mode Button */}
            <button
              type="button"
              onClick={() => setCamouflageActive(true)}
              data-testid="camouflage-toggle-btn"
              title="周囲に覗かれた際に一瞬で学習タイマー＆漢字ノートへ偽装します（Escキー / ヘッダー2回タップ対応）"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-extrabold shadow-sm transition"
            >
              <EyeOff className="w-3.5 h-3.5" />
              ステルス偽装 (Esc)
            </button>
          </div>
        </div>

        {/* Sub-banner: Anti-Vigilante Ethical Policy + Active Legal Context */}
        <div className="bg-slate-900 text-slate-200 text-[11px] py-1.5 px-4">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-teal-500/20 text-teal-300 font-bold border border-teal-500/30">
                {dict.badgeLabel}
              </span>
              <span className="text-slate-300 hidden md:inline">{dict.legalFrameworkSummary}</span>
            </div>
            <div className="text-amber-300 font-semibold">
              ※ SNS私刑・個人情報一般公開機能ゼロ ｜ 改ざん不能証拠と公的説明責任レポートに特化
            </div>
          </div>
        </div>
      </header>

      {/* Toast Notification */}
      {toastMessage && (
        <div
          data-testid="toast-banner"
          className="no-print max-w-7xl mx-auto w-full px-4 pt-3"
        >
          <div className="rounded-xl bg-emerald-900 text-white px-4 py-2.5 text-xs font-bold flex items-center gap-2 shadow">
            <Sparkles className="w-4 h-4 text-emerald-300 shrink-0" />
            <span>{toastMessage}</span>
          </div>
        </div>
      )}

      {/* Backend Connection Error */}
      {apiError && (
        <div className="no-print max-w-7xl mx-auto w-full px-4 pt-3">
          <div className="rounded-xl bg-rose-100 border border-rose-300 text-rose-900 px-4 py-3 text-xs font-bold">
            API通信エラー: {apiError}
          </div>
        </div>
      )}

      {/* Top Executive KPI Cards + Feature Navigation Tabs */}
      <div className="no-print max-w-7xl mx-auto w-full px-4 pt-5 space-y-4">
        {/* 4 Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setActiveTab("inaction")}
            className="text-left bg-white hover:bg-rose-50/40 rounded-2xl border border-rose-200 p-4 shadow-sm transition"
          >
            <div className="flex items-center justify-between text-xs font-bold text-rose-700">
              <span>組織の不作為（放置経過）</span>
              <AlertTriangle className="w-4 h-4 text-rose-600" />
            </div>
            <div className="text-2xl font-extrabold text-rose-700 mt-1 font-mono">
              {riskSummary ? `${riskSummary.inaction_days_float} 日間` : "—"}
            </div>
            <div className="text-[11px] text-slate-600 mt-0.5 truncate">
              未解決相談 {riskSummary?.unresolved_report_count ?? 0}件 ・ 別室/欠席{" "}
              {(riskSummary?.separate_room_count ?? 0) + (riskSummary?.absent_count ?? 0)}件
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("vault")}
            className="text-left bg-white hover:bg-teal-50/40 rounded-2xl border border-slate-200 p-4 shadow-sm transition"
          >
            <div className="flex items-center justify-between text-xs font-bold text-teal-800">
              <span>Evidence Vault ハッシュ鎖</span>
              <ShieldCheck className="w-4 h-4 text-teal-600" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">
              全 {records.length} ブロック
            </div>
            <div className="text-[11px] text-emerald-700 font-semibold mt-0.5 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {chainVerification?.valid !== false ? "Tamper-Check Passed" : "要検証"}（友人証言{" "}
              {riskSummary?.witness_evidence_count ?? 0}件）
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("sentry")}
            className="text-left bg-white hover:bg-sky-50/40 rounded-2xl border border-slate-200 p-4 shadow-sm transition"
          >
            <div className="flex items-center justify-between text-xs font-bold text-sky-800">
              <span>Sentry 60秒RAMリングバッファ</span>
              <Mic className="w-4 h-4 text-sky-600" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">
              {sentryRunning ? "ループ監視中" : "即時起動可能"}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              クラウド常時送信ゼロ・異常音量/SOSロック
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("report")}
            className="text-left bg-white hover:bg-indigo-50/40 rounded-2xl border border-slate-200 p-4 shadow-sm transition"
          >
            <div className="flex items-center justify-between text-xs font-bold text-indigo-800">
              <span>公的機関向けA4報告書・限定共有</span>
              <FileSpreadsheet className="w-4 h-4 text-indigo-600" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1">
              即時出力可能
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              発行済トークン {shareTokens.filter((s) => !s.is_revoked).length}件 ・ A4印刷最適化
            </div>
          </button>
        </div>

        {/* Navigation Tabs */}
        <nav
          aria-label="コア機能ナビゲーション"
          className="flex flex-wrap gap-2 border-b border-slate-200 pb-3"
        >
          <button
            type="button"
            data-testid="tab-inaction"
            onClick={() => setActiveTab("inaction")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition ${
              activeTab === "inaction"
                ? "bg-rose-600 text-white shadow-sm"
                : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"
            }`}
          >
            <AlertTriangle className="w-4 h-4" />
            1. 放置日数カウンター＆法的警告
          </button>

          <button
            type="button"
            data-testid="tab-sentry"
            onClick={() => setActiveTab("sentry")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition ${
              activeTab === "sentry"
                ? "bg-slate-900 text-white shadow-sm"
                : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"
            }`}
          >
            <Mic className="w-4 h-4 text-teal-400" />
            2. Sentry Engine（60秒RAM録音）
            {sentryRunning && (
              <span className="w-2 h-2 rounded-full bg-teal-400 animate-ping" />
            )}
          </button>

          <button
            type="button"
            data-testid="tab-vault"
            onClick={() => setActiveTab("vault")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition ${
              activeTab === "vault"
                ? "bg-teal-700 text-white shadow-sm"
                : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            3. Evidence Vault（5W1H＆ハッシュ検証）
          </button>

          <button
            type="button"
            data-testid="tab-report"
            onClick={() => setActiveTab("report")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition ${
              activeTab === "report"
                ? "bg-indigo-700 text-white shadow-sm"
                : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            4. 客観エスカレーション報告書（A4/共有）
          </button>

          <button
            type="button"
            data-testid="tab-safe-index"
            onClick={() => setActiveTab("safe-index")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition ${
              activeTab === "safe-index"
                ? "bg-emerald-700 text-white shadow-sm"
                : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"
            }`}
          >
            <Award className="w-4 h-4" />
            5. Safe Campus / Workplace 認証
          </button>
        </nav>
      </div>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 py-5">
        {/* Keep SentryEngine mounted so 60s RAM Ring Buffer persists across tabs & Camouflage Mode */}
        <div className={activeTab === "sentry" ? "block" : "hidden"}>
          <SentryEngine
            mode={mode}
            onRunningChange={setSentryRunning}
            onEvidenceLocked={async () => {
              await refreshAllData(mode);
              showToast("Sentry音声証跡をSHA-256ハッシュチェーンに永久ロック保存しました。");
            }}
          />
        </div>

        {activeTab === "inaction" && (
          <InactionTracker
            mode={mode}
            reports={orgReports}
            riskSummary={riskSummary}
            onChanged={() => refreshAllData(mode)}
            onJumpToReportTab={() => setActiveTab("report")}
          />
        )}

        {activeTab === "vault" && (
          <EvidenceVault
            mode={mode}
            records={records}
            onRecordCreated={() => refreshAllData(mode)}
          />
        )}

        {activeTab === "report" && (
          <EscalationReport
            mode={mode}
            records={records}
            reports={orgReports}
            riskSummary={riskSummary}
            chainVerification={chainVerification}
            shareTokens={shareTokens}
            onSharesUpdated={() => fetchShareTokens(mode).then(setShareTokens)}
          />
        )}

        {activeTab === "safe-index" && (
          <SafeIndexView
            mode={mode}
            organizations={safeOrgs}
            riskSummary={riskSummary}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="no-print bg-white border-t border-slate-200 py-4 px-4 mt-8">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <div>
            <strong>iijime (iijime Stop / SafeNote Sentry)</strong> — Open-Source Structural Anti-Bullying & Anti-Harassment Platform
          </div>
          <div>
            Frontend: Port 3001 ／ Backend API: Port 8001 ／ SHA-256 Tamper-Evident Vault
          </div>
        </div>
      </footer>
    </div>
  );
}
