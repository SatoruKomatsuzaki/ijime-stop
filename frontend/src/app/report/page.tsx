"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import EscalationReport from "@/components/EscalationReport";
import IijimeLogo from "@/components/IijimeLogo";
import {
  ChainVerification,
  EvidenceRecord,
  fetchEvidence,
  fetchOrgReports,
  fetchRiskSummary,
  fetchShareTokens,
  OrganizationReport,
  ShareToken,
  StatutoryRiskSummary,
  verifyEvidenceChain,
} from "@/lib/api";
import { DomainMode } from "@/lib/domainConfig";

function StandaloneReportContent() {
  const searchParams = useSearchParams();
  const rawMode = searchParams.get("mode");
  const mode: DomainMode = rawMode === "workplace" ? "workplace" : "school";

  const [records, setRecords] = useState<EvidenceRecord[]>([]);
  const [reports, setReports] = useState<OrganizationReport[]>([]);
  const [riskSummary, setRiskSummary] = useState<StatutoryRiskSummary | null>(null);
  const [chainVerification, setChainVerification] = useState<ChainVerification | null>(null);
  const [shareTokens, setShareTokens] = useState<ShareToken[]>([]);

  const loadAll = useCallback(async () => {
    const [ev, rep, risk, chain, shares] = await Promise.all([
      fetchEvidence(mode),
      fetchOrgReports(mode),
      fetchRiskSummary(mode),
      verifyEvidenceChain(mode),
      fetchShareTokens(mode),
    ]);
    setRecords(ev);
    setReports(rep);
    setRiskSummary(risk);
    setChainVerification(chain);
    setShareTokens(shares);
  }, [mode]);

  useEffect(() => {
    loadAll().catch(() => {});
  }, [loadAll]);

  return (
    <div className="min-h-screen bg-slate-100 pb-12">
      <header className="no-print bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between">
          <IijimeLogo compact />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold"
          >
            <ArrowLeft className="w-4 h-4" />
            ダッシュボードへ戻る
          </Link>
        </div>
      </header>
      <main className="max-w-5xl mx-auto px-4 pt-6">
        <EscalationReport
          mode={mode}
          records={records}
          reports={reports}
          riskSummary={riskSummary}
          chainVerification={chainVerification}
          shareTokens={shareTokens}
          onSharesUpdated={() => fetchShareTokens(mode).then(setShareTokens)}
        />
      </main>
    </div>
  );
}

export default function ReportPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm">報告書を読み込み中...</div>}>
      <StandaloneReportContent />
    </Suspense>
  );
}
