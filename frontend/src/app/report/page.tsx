"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import EscalationReport from "@/components/EscalationReport";
import IijimeLogo from "@/components/IijimeLogo";
import {
  ChainVerification,
  EvidenceRecord,
  fetchCurrentUser,
  fetchEvidence,
  fetchOrgReports,
  fetchRiskSummary,
  getStoredToken,
  OrganizationReport,
  StatutoryRiskSummary,
  verifyEvidenceChain,
} from "@/lib/api";
import { DomainMode } from "@/lib/domainConfig";

function StandaloneReportContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawMode = searchParams.get("mode");
  const mode: DomainMode = rawMode === "workplace" ? "workplace" : "school";

  const [authorized, setAuthorized] = useState<boolean>(false);
  const [records, setRecords] = useState<EvidenceRecord[]>([]);
  const [reports, setReports] = useState<OrganizationReport[]>([]);
  const [riskSummary, setRiskSummary] = useState<StatutoryRiskSummary | null>(null);
  const [chainVerification, setChainVerification] = useState<ChainVerification | null>(null);

  const loadAll = useCallback(async () => {
    if (!getStoredToken()) {
      router.replace("/");
      return;
    }
    try {
      await fetchCurrentUser();
      setAuthorized(true);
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
    } catch {
      router.replace("/");
    }
  }, [mode, router]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  if (!authorized) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF9F6] text-sm text-slate-500">
        読み込み中…
      </div>
    );
  }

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
