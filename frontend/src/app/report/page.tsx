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
  OrganizationReport,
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

  const loadAll = useCallback(async () => {
    const [ev, rep, risk, chain] = await Promise.all([
      fetchEvidence(mode),
      fetchOrgReports(mode),
      fetchRiskSummary(mode),
      verifyEvidenceChain(mode),
    ]);
    setRecords(ev);
    setReports(rep);
    setRiskSummary(risk);
    setChainVerification(chain);
  }, [mode]);

  useEffect(() => {
    loadAll().catch(() => {});
  }, [loadAll]);

  return (
    <div className="min-h-screen bg-[#FAF9F6] pb-12">
      <header className="no-print bg-white border-b border-[#E6ECEA]">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
          <IijimeLogo compact />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#F2F6F5] hover:bg-[#E4ECEA] text-[#334155] text-xs font-bold"
          >
            <ArrowLeft className="w-4 h-4" />
            記録画面へもどる
          </Link>
        </div>
      </header>
      <main className="max-w-4xl mx-auto px-4 pt-6">
        <EscalationReport
          mode={mode}
          records={records}
          reports={reports}
          riskSummary={riskSummary}
          chainVerification={chainVerification}
        />
      </main>
    </div>
  );
}

export default function ReportPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-slate-500">読み込み中...</div>}>
      <StandaloneReportContent />
    </Suspense>
  );
}
