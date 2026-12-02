"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Briefcase,
  Check,
  EyeOff,
  FileText,
  GraduationCap,
  Mic,
  MoreHorizontal,
  PenLine,
  RotateCcw,
} from "lucide-react";
import CamouflageStudyApp from "@/components/CamouflageStudyApp";
import EvidenceVault from "@/components/EvidenceVault";
import IijimeLogo from "@/components/IijimeLogo";
import InactionTracker from "@/components/InactionTracker";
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
import { DomainMode } from "@/lib/domainConfig";

type MainTab = "record" | "voice" | "consult";

export default function HomePage() {
  const [mode, setMode] = useState<DomainMode>("school");
  // Default initial screen is immediately Tab 1: 【記録する】
  const [activeTab, setActiveTab] = useState<MainTab>("record");
  const [camouflageActive, setCamouflageActive] = useState<boolean>(false);
  const [sentryRunning, setSentryRunning] = useState<boolean>(false);
  const [menuOpen, setMenuOpen] = useState<boolean>(false);

  const [records, setRecords] = useState<EvidenceRecord[]>([]);
  const [orgReports, setOrgReports] = useState<OrganizationReport[]>([]);
  const [riskSummary, setRiskSummary] = useState<StatutoryRiskSummary | null>(null);
  const [chainVerification, setChainVerification] = useState<ChainVerification | null>(null);
  const [shareTokens, setShareTokens] = useState<ShareToken[]>([]);
  const [safeOrgs, setSafeOrgs] = useState<CertifiedOrganization[]>([]);

  const [seeding, setSeeding] = useState<boolean>(false);
  const [gentleToast, setGentleToast] = useState<string | null>(null);

  const menuRef = useRef<HTMLDivElement | null>(null);

  const showToast = (msg: string) => {
    setGentleToast(msg);
    window.setTimeout(() => {
      setGentleToast((curr) => (curr === msg ? null : curr));
    }, 3500);
  };

  const refreshAllData = useCallback(async (targetMode: DomainMode) => {
    try {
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
    } catch {
      // Keep UI calm if offline momentarily
    }
  }, []);

  useEffect(() => {
    refreshAllData(mode);
  }, [mode, refreshAllData]);

  // Escape key shortcut for instant Camouflage Mode toggle
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setCamouflageActive((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Close dropdown menu when clicking outside
  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  const handleSeedDemo = async () => {
    setSeeding(true);
    setMenuOpen(false);
    try {
      await seedDemoData();
      await refreshAllData(mode);
      showToast("サンプルの記録データを読み込みました");
    } finally {
      setSeeding(false);
    }
  };

  const toggleDomainMode = (nextMode: DomainMode) => {
    setMode(nextMode);
    setMenuOpen(false);
    showToast(nextMode === "school" ? "学校モードに切り替えました" : "職場モードに切り替えました");
  };

  const unresolvedDays =
    (riskSummary?.unresolved_report_count ?? 0) > 0
      ? Math.max(0, Math.floor(riskSummary?.inaction_days_float ?? 0))
      : null;

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F6] text-[#334155]">
      {/* Stealth Camouflage Mode (StudyNote) */}
      {camouflageActive && (
        <CamouflageStudyApp
          onExitCamouflage={() => setCamouflageActive(false)}
          sentryActiveInBackground={sentryRunning}
        />
      )}

      {/* Clean Minimal Header: Logo + Hide Button + Menu ONLY */}
      <header
        onDoubleClick={() => setCamouflageActive(true)}
        className="no-print sticky top-0 z-30 bg-[#FAF9F6]/95 backdrop-blur border-b border-[#E6ECEA]"
      >
        <div className="max-w-3xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <IijimeLogo />
            {mode === "workplace" && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#EDF5F4] text-[#2A6F68]">
                職場モード
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Stealth Hide Button */}
            <button
              type="button"
              onClick={() => setCamouflageActive(true)}
              data-testid="camouflage-toggle-btn"
              title="勉強タイマー画面にすぐ切り替えます（Escキーでも切替できます）"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#EDF5F4] hover:bg-[#DFECEA] text-[#2A6F68] text-sm font-bold transition"
            >
              <EyeOff className="w-4 h-4" />
              <span>かくす</span>
            </button>

            {/* Clean Menu Dropdown (Mode Switch + Demo Data) */}
            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                data-testid="header-menu-btn"
                aria-label="メニュー"
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-full bg-white border border-[#DCE5E3] hover:bg-slate-50 text-sm font-medium text-[#334155] transition"
              >
                <MoreHorizontal className="w-4 h-4" />
                <span className="hidden sm:inline text-xs font-semibold">メニュー</span>
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-2xl bg-white border border-[#E2EAE8] shadow-lg p-2 z-50 space-y-1">
                  <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-400">
                    モード切り替え
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleDomainMode("school")}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                      mode === "school"
                        ? "bg-[#EDF5F4] text-[#2A6F68] font-bold"
                        : "text-[#334155] hover:bg-slate-50"
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <GraduationCap className="w-4 h-4" />
                      学校モード（いじめ記録）
                    </span>
                    {mode === "school" && <Check className="w-4 h-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleDomainMode("workplace")}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                      mode === "workplace"
                        ? "bg-[#EDF5F4] text-[#2A6F68] font-bold"
                        : "text-[#334155] hover:bg-slate-50"
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Briefcase className="w-4 h-4" />
                      職場モード（ハラスメント）
                    </span>
                    {mode === "workplace" && <Check className="w-4 h-4" />}
                  </button>

                  <div className="my-1 border-t border-[#EEF2F1]" />

                  <button
                    type="button"
                    onClick={handleSeedDemo}
                    disabled={seeding}
                    data-testid="seed-demo-btn"
                    className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-50 transition"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
                    <span>{seeding ? "読み込み中..." : "サンプルデータを読み込む"}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Gentle Toast */}
      {gentleToast && (
        <div className="no-print max-w-2xl mx-auto w-full px-4 pt-4">
          <div className="rounded-2xl bg-[#EDF5F4] border border-[#CFE3E0] text-[#2A6F68] px-4 py-2.5 text-sm font-semibold text-center">
            {gentleToast}
          </div>
        </div>
      )}

      {/* Clean 3-Tab Navigation */}
      <div className="no-print max-w-2xl mx-auto w-full px-4 pt-6 pb-2">
        <nav
          aria-label="メインメニュー"
          className="grid grid-cols-3 gap-2 p-1.5 rounded-2xl bg-[#EEF3F2]"
        >
          <button
            type="button"
            data-testid="tab-record"
            onClick={() => setActiveTab("record")}
            className={`py-3 px-2 rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 transition ${
              activeTab === "record"
                ? "bg-white text-[#2A6F68] shadow-sm"
                : "text-slate-600 hover:text-[#334155]"
            }`}
          >
            <PenLine className="w-4 h-4 shrink-0" />
            <span>記録する</span>
          </button>

          <button
            type="button"
            data-testid="tab-voice"
            onClick={() => setActiveTab("voice")}
            className={`py-3 px-2 rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 transition ${
              activeTab === "voice"
                ? "bg-white text-[#2A6F68] shadow-sm"
                : "text-slate-600 hover:text-[#334155]"
            }`}
          >
            <Mic className="w-4 h-4 shrink-0" />
            <span>音声で守る</span>
            {sentryRunning && (
              <span className="w-2 h-2 rounded-full bg-[#2A6F68] animate-pulse" />
            )}
          </button>

          <button
            type="button"
            data-testid="tab-consult"
            onClick={() => setActiveTab("consult")}
            className={`py-3 px-2 rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 transition ${
              activeTab === "consult"
                ? "bg-white text-[#2A6F68] shadow-sm"
                : "text-slate-600 hover:text-[#334155]"
            }`}
          >
            <FileText className="w-4 h-4 shrink-0" />
            <span>まとめる・相談</span>
          </button>
        </nav>

        {/* Subtle Amber Elapsed Days Pill above Record/Voice tabs (non-intimidating, clickable) */}
        {unresolvedDays !== null && unresolvedDays > 0 && activeTab !== "consult" && (
          <div className="mt-4 flex justify-center">
            <button
              type="button"
              onClick={() => setActiveTab("consult")}
              className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#FEF7EA] border border-[#F3DEC0] text-[#9A6700] text-xs font-semibold hover:bg-[#FDF0D5] transition"
            >
              <span>
                {mode === "school" ? "学校" : "窓口"}へ相談してから {unresolvedDays}日 経っています
              </span>
              <span className="underline">レポートにまとめる →</span>
            </button>
          </div>
        )}
      </div>

      {/* Main Single-Column Spacious Content */}
      <main className="flex-1 w-full px-4 py-5 pb-16">
        {/* Keep Voice Guard mounted so 1-minute memory loop continues across tabs & stealth mode */}
        <div className={activeTab === "voice" ? "block" : "hidden"}>
          <SentryEngine
            mode={mode}
            onRunningChange={setSentryRunning}
            onEvidenceLocked={async () => {
              await refreshAllData(mode);
            }}
          />
        </div>

        {activeTab === "record" && (
          <EvidenceVault
            mode={mode}
            records={records}
            onRecordCreated={() => refreshAllData(mode)}
          />
        )}

        {activeTab === "consult" && (
          <InactionTracker
            mode={mode}
            records={records}
            reports={orgReports}
            riskSummary={riskSummary}
            chainVerification={chainVerification}
            shareTokens={shareTokens}
            safeOrgs={safeOrgs}
            onChanged={() => refreshAllData(mode)}
            onSharesUpdated={() => fetchShareTokens(mode).then(setShareTokens)}
          />
        )}
      </main>
    </div>
  );
}
