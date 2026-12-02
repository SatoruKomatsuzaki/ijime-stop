"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Briefcase,
  Building2,
  Check,
  EyeOff,
  FileText,
  GraduationCap,
  LogOut,
  Mic,
  MoreHorizontal,
  PenLine,
  Settings,
  Trash2,
  Users,
  X,
} from "lucide-react";
import CamouflageStudyApp from "@/components/CamouflageStudyApp";
import EvidenceVault from "@/components/EvidenceVault";
import IijimeLogo from "@/components/IijimeLogo";
import InactionTracker from "@/components/InactionTracker";
import LoginScreen from "@/components/LoginScreen";
import PersonAliasModal from "@/components/PersonAliasModal";
import SampleShowcaseView from "@/components/SampleShowcaseView";
import SchoolSettingsModal from "@/components/SchoolSettingsModal";
import SentryEngine from "@/components/SentryEngine";
import {
  AuthUser,
  CertifiedOrganization,
  ChainVerification,
  clearAllMyRecords,
  clearStoredToken,
  EvidenceRecord,
  fetchCurrentUser,
  fetchEvidence,
  fetchOrgReports,
  fetchPersonAliases,
  fetchRiskSummary,
  fetchSafeIndex,
  fetchShareTokens,
  getStoredToken,
  OrganizationReport,
  PersonAliasItem,
  ShareToken,
  StatutoryRiskSummary,
  verifyEvidenceChain,
} from "@/lib/api";
import { DomainMode } from "@/lib/domainConfig";

type MainTab = "record" | "voice" | "consult";

export default function HomePage() {
  const [authChecking, setAuthChecking] = useState<boolean>(true);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);

  const [mode, setMode] = useState<DomainMode>("school");
  const [activeTab, setActiveTab] = useState<MainTab>("record");
  const [camouflageActive, setCamouflageActive] = useState<boolean>(false);
  const [sentryRunning, setSentryRunning] = useState<boolean>(false);
  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState<boolean>(false);
  const [aliasModalOpen, setAliasModalOpen] = useState<boolean>(false);

  const [records, setRecords] = useState<EvidenceRecord[]>([]);
  const [orgReports, setOrgReports] = useState<OrganizationReport[]>([]);
  const [riskSummary, setRiskSummary] = useState<StatutoryRiskSummary | null>(null);
  const [chainVerification, setChainVerification] = useState<ChainVerification | null>(null);
  const [shareTokens, setShareTokens] = useState<ShareToken[]>([]);
  const [safeOrgs, setSafeOrgs] = useState<CertifiedOrganization[]>([]);
  const [personAliases, setPersonAliases] = useState<PersonAliasItem[]>([]);

  const [sampleGuideOpen, setSampleGuideOpen] = useState<boolean>(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState<boolean>(false);
  const [clearingAll, setClearingAll] = useState<boolean>(false);
  const [jumpTarget, setJumpTarget] = useState<{
    recordId: number;
    seq: number;
  } | null>(null);
  const [gentleToast, setGentleToast] = useState<string | null>(null);

  const menuRef = useRef<HTMLDivElement | null>(null);

  const resetUserSessionState = useCallback(() => {
    setCurrentUser(null);
    setRecords([]);
    setOrgReports([]);
    setRiskSummary(null);
    setChainVerification(null);
    setShareTokens([]);
    setSafeOrgs([]);
    setPersonAliases([]);
    setSampleGuideOpen(false);
    setClearConfirmOpen(false);
    setMenuOpen(false);
  }, []);

  // Verify existing JWT session on initial load & subscribe to 401 unauthorized events
  useEffect(() => {
    const onUnauthorized = () => {
      resetUserSessionState();
    };
    window.addEventListener("iijime-unauthorized", onUnauthorized);

    const token = getStoredToken();
    if (!token) {
      setAuthChecking(false);
    } else {
      fetchCurrentUser()
        .then((user) => {
          setCurrentUser(user);
        })
        .catch(() => {
          clearStoredToken();
          setCurrentUser(null);
        })
        .finally(() => {
          setAuthChecking(false);
        });
    }

    return () => {
      window.removeEventListener("iijime-unauthorized", onUnauthorized);
    };
  }, [resetUserSessionState]);

  const showToast = (msg: string) => {
    setGentleToast(msg);
    window.setTimeout(() => {
      setGentleToast((curr) => (curr === msg ? null : curr));
    }, 3500);
  };

  const refreshAllData = useCallback(async (targetMode: DomainMode) => {
    try {
      const [ev, reps, risk, chain, shares, orgs, aliases] = await Promise.all([
        fetchEvidence(targetMode),
        fetchOrgReports(targetMode),
        fetchRiskSummary(targetMode),
        verifyEvidenceChain(targetMode),
        fetchShareTokens(targetMode),
        fetchSafeIndex(targetMode),
        fetchPersonAliases(),
      ]);
      setRecords(ev);
      setOrgReports(reps);
      setRiskSummary(risk);
      setChainVerification(chain);
      setShareTokens(shares);
      setSafeOrgs(orgs);
      setPersonAliases(aliases);
    } catch {
      // Handled via 401 listener if session expired
    }
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    refreshAllData(mode);
  }, [currentUser, mode, refreshAllData]);

  // Escape key shortcut for instant Camouflage Mode toggle
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && currentUser) {
        setCamouflageActive((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentUser]);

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

  const handleConfirmClearAll = async () => {
    setClearingAll(true);
    try {
      await clearAllMyRecords();
      setRecords([]);
      setOrgReports([]);
      setPersonAliases([]);
      setShareTokens([]);
      setSampleGuideOpen(false);
      setClearConfirmOpen(false);
      await refreshAllData(mode);
      showToast("記録をすべて消して、空のノートに戻しました");
    } finally {
      setClearingAll(false);
    }
  };

  const toggleDomainMode = (nextMode: DomainMode) => {
    setMode(nextMode);
    setMenuOpen(false);
    showToast(nextMode === "school" ? "学校モードに切り替えました" : "職場モードに切り替えました");
  };

  const handleLogout = () => {
    clearStoredToken();
    resetUserSessionState();
  };

  if (authChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF9F6] text-sm text-slate-400">
        読み込み中…
      </div>
    );
  }

  if (!currentUser) {
    return <LoginScreen onAuthenticated={(user) => setCurrentUser(user)} />;
  }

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

      {/* Optional School Affiliation & Anonymous Telemetry Opt-in Modal */}
      {settingsModalOpen && (
        <SchoolSettingsModal
          user={currentUser}
          onClose={() => setSettingsModalOpen(false)}
          onUpdated={(u) => {
            setCurrentUser(u);
            showToast("学校・匿名協力の設定を更新しました");
          }}
        />
      )}

      {/* Owner-Only Person Alias Privacy Manager Modal */}
      {aliasModalOpen && (
        <PersonAliasModal
          aliases={personAliases}
          onClose={() => setAliasModalOpen(false)}
          onChanged={() => fetchPersonAliases().then(setPersonAliases)}
        />
      )}

      {/* Clear-All Production Notebook Confirmation Dialog */}
      {clearConfirmOpen && (
        <div
          data-testid="clear-all-confirm-modal"
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-md rounded-3xl bg-white border border-[#E2EAE8] shadow-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-base sm:text-lg font-bold text-[#334155]">
                自分の記録をすべて空にしますか？
              </h2>
              <button
                type="button"
                onClick={() => setClearConfirmOpen(false)}
                aria-label="とじる"
                className="p-1 text-slate-400 hover:text-slate-600 rounded-full"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-slate-600 leading-relaxed">
              現在保存されている記録・相談メモ・登場人物の仮名リスト・共有リンクをすべて消去して、0件の初期状態に戻します。
              <span className="block mt-1.5 text-xs font-semibold text-[#9E473B]">
                ※消去したデータは元に戻せません。
              </span>
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={clearingAll}
                onClick={() => setClearConfirmOpen(false)}
                className="px-4 py-2.5 rounded-full bg-[#F2F6F5] hover:bg-[#E4EEEC] text-sm font-bold text-slate-600 transition"
              >
                キャンセル
              </button>
              <button
                type="button"
                disabled={clearingAll}
                onClick={handleConfirmClearAll}
                data-testid="confirm-clear-all-btn"
                className="px-5 py-2.5 rounded-full bg-[#9E473B] hover:bg-[#85392F] disabled:opacity-60 text-white text-sm font-bold shadow-xs transition"
              >
                {clearingAll ? "消去しています…" : "すべて消して空にする"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clean Minimal Header: Logo + Hide Button + Menu */}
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

            {/* Clean Menu Dropdown (Account Info + Mode Switch + Demo Data + Logout) */}
            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                data-testid="header-menu-btn"
                aria-label="メニュー"
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white border border-[#DCE5E3] hover:bg-slate-50 text-sm font-medium text-[#334155] transition"
              >
                <span className="w-6 h-6 rounded-full bg-[#2A6F68] text-white text-xs font-bold flex items-center justify-center">
                  {currentUser.name.slice(0, 1).toUpperCase()}
                </span>
                <MoreHorizontal className="w-4 h-4" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl bg-white border border-[#E2EAE8] shadow-lg p-2.5 z-50 space-y-1">
                  {/* Logged-in Account Info */}
                  <div className="px-3 py-2.5 rounded-xl bg-[#F8FAF9] border border-[#EAF0EE] mb-1">
                    <div className="text-xs font-bold text-[#334155] truncate">
                      {currentUser.name}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {currentUser.email}
                    </div>
                  </div>

                  <div className="px-3 pt-1.5 pb-0.5 text-[11px] font-semibold text-slate-400">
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

                  <Link
                    href="/schools"
                    onClick={() => setMenuOpen(false)}
                    data-testid="menu-schools-link"
                    className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-[#2A6F68] hover:bg-[#EDF5F4] transition"
                  >
                    <Building2 className="w-3.5 h-3.5" />
                    <span>安心できる学校インデックス</span>
                  </Link>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setAliasModalOpen(true);
                    }}
                    data-testid="menu-person-aliases-btn"
                    className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-50 transition"
                  >
                    <Users className="w-3.5 h-3.5 text-[#2A6F68]" />
                    <span>
                      登場人物の仮名リスト（{personAliases.length}名）
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setSettingsModalOpen(true);
                    }}
                    data-testid="menu-school-settings-btn"
                    className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-50 transition"
                  >
                    <Settings className="w-3.5 h-3.5 text-slate-400" />
                    <span>
                      学校・匿名統計の設定
                      {currentUser.telemetry_opt_in ? "（協力オン）" : ""}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setSampleGuideOpen(true);
                    }}
                    data-testid="menu-open-sample-btn"
                    className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-[#2A6F68] hover:bg-[#EDF5F4] transition"
                  >
                    <BookOpen className="w-3.5 h-3.5 shrink-0" />
                    <span>📖 書き方のサンプルを見る</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setClearConfirmOpen(true);
                    }}
                    data-testid="menu-clear-all-btn"
                    className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-medium text-slate-600 hover:bg-[#FDF2F0] hover:text-[#9E473B] transition"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span>自分の記録をすべて空にする</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleLogout}
                    data-testid="logout-btn"
                    className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold text-[#9E473B] hover:bg-[#FDF2F0] transition"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>ログアウト</span>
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

      {sampleGuideOpen ? (
        <main className="flex-1 w-full px-4 py-6 pb-16">
          <SampleShowcaseView
            mode={mode}
            onClose={() => setSampleGuideOpen(false)}
          />
        </main>
      ) : (
        <>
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

            {/* Subtle Amber Elapsed Days Pill above Record/Voice tabs */}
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
                personAliases={personAliases}
                onRecordCreated={() => refreshAllData(mode)}
                onAliasesChanged={() => fetchPersonAliases().then(setPersonAliases)}
                onOpenSampleGuide={() => setSampleGuideOpen(true)}
                jumpTarget={jumpTarget}
                onJumpComplete={() => setJumpTarget(null)}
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
                onJumpToRecord={(recordId) => {
                  setActiveTab("record");
                  setJumpTarget((prev) => ({
                    recordId,
                    seq: (prev?.seq ?? 0) + 1,
                  }));
                }}
              />
            )}
          </main>
        </>
      )}
    </div>
  );
}
