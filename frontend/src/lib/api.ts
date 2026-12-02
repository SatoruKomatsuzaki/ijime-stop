import { DomainMode } from "./domainConfig";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8001";

export interface EvidenceRecord {
  id: number;
  sequence_no: number;
  domain_mode: DomainMode;
  source_type: "vault_log" | "sentry_manual" | "sentry_decibel";
  recorded_at_iso: string;
  occurred_at: string;
  location: string;
  reporter_role: "victim" | "witness_peer" | "staff_witness" | "guardian";
  involved_parties: string;
  objective_fact: string;
  subjective_note: string;
  attendance_status: "normal" | "separate_room" | "absent";
  peak_decibel: number | null;
  buffer_seconds: number | null;
  attachment_original_name: string | null;
  attachment_stored_name: string | null;
  attachment_mime: string | null;
  attachment_size: number | null;
  file_sha256: string | null;
  exif_stripped: boolean;
  prev_hash: string;
  current_hash: string;
}

export interface ChainBlockCheck {
  sequence_no: number;
  record_id: number;
  occurred_at: string;
  prev_hash_ok: boolean;
  content_hash_ok: boolean;
  file_hash_ok: boolean;
  expected_hash: string;
  actual_hash: string;
}

export interface ChainVerification {
  domain_mode: DomainMode;
  valid: boolean;
  status_label: string;
  total_records: number;
  verified_at_iso: string;
  genesis_hash: string;
  head_hash: string;
  blocks: ChainBlockCheck[];
}

export interface OrganizationReport {
  id: number;
  domain_mode: DomainMode;
  reported_at_iso: string;
  reported_to: string;
  report_method: string;
  report_summary: string;
  response_status: "unaddressed" | "monitoring" | "guided" | "escalated" | "resolved";
  response_note: string;
  responded_at_iso: string | null;
  record_hash: string;
}

export interface StatutoryRiskSummary {
  domain_mode: DomainMode;
  total_evidence_count: number;
  witness_evidence_count: number;
  audio_evidence_count: number;
  separate_room_count: number;
  absent_count: number;
  unresolved_report_count: number;
  oldest_unresolved_reported_at: string | null;
  inaction_seconds: number;
  inaction_days_float: number;
  risk_level: "critical" | "high" | "moderate" | "low";
  primary_law_title: string;
  statutory_alert_headline: string;
  statutory_reasons: string[];
  recommended_actions: string[];
}

export interface ShareToken {
  id: number;
  token: string;
  domain_mode: DomainMode;
  recipient_label: string;
  purpose: string;
  created_at_iso: string;
  expires_at_iso: string;
  is_revoked: boolean;
  access_count: number;
}

export interface SharedBundle {
  share_info: ShareToken;
  chain_verification: ChainVerification;
  risk_summary: StatutoryRiskSummary;
  evidence_records: EvidenceRecord[];
  organization_reports: OrganizationReport[];
}

export interface CertifiedOrganization {
  id: number;
  domain_mode: DomainMode;
  org_code: string;
  org_name: string;
  region: string;
  avg_initial_response_hours: number;
  within_48h_rate: number;
  team_escalation_rate: number;
  certification_tier: "Platinum" | "Gold" | "Verified" | string;
  public_pledge: string;
  verified_at_iso: string;
}

export interface AIStructuredDraft {
  occurred_at: string;
  location: string;
  reporter_role: "victim" | "witness_peer" | "staff_witness" | "guardian";
  involved_parties: string;
  objective_fact: string;
  subjective_note: string;
  attendance_status: "normal" | "separate_room" | "absent";
  engine_used: "gemini" | "rule_based";
}

async function handleJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let errText = `API Error (${res.status})`;
    try {
      const body = await res.json();
      if (body?.detail) {
        errText = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
      }
    } catch {
      // ignore json parse error
    }
    throw new Error(errText);
  }
  return res.json() as Promise<T>;
}

export function getEvidenceFileUrl(storedName: string): string {
  return `${API_BASE_URL}/api/files/${encodeURIComponent(storedName)}`;
}

export async function seedDemoData(): Promise<{
  message: string;
  seeded: boolean;
  school_evidence_count: number;
  workplace_evidence_count: number;
  demo_share_token: string;
}> {
  const res = await fetch(`${API_BASE_URL}/api/demo/seed`, {
    method: "POST",
  });
  return handleJson(res);
}

export async function fetchEvidence(mode: DomainMode): Promise<EvidenceRecord[]> {
  const res = await fetch(`${API_BASE_URL}/api/evidence?mode=${mode}`, {
    cache: "no-store",
  });
  return handleJson(res);
}

export async function createEvidence(formData: FormData): Promise<EvidenceRecord> {
  const res = await fetch(`${API_BASE_URL}/api/evidence`, {
    method: "POST",
    body: formData,
  });
  return handleJson(res);
}

export async function verifyEvidenceChain(mode: DomainMode): Promise<ChainVerification> {
  const res = await fetch(`${API_BASE_URL}/api/evidence/verify-chain?mode=${mode}`, {
    cache: "no-store",
  });
  return handleJson(res);
}

export async function fetchOrgReports(mode: DomainMode): Promise<OrganizationReport[]> {
  const res = await fetch(`${API_BASE_URL}/api/org-reports?mode=${mode}`, {
    cache: "no-store",
  });
  return handleJson(res);
}

export async function createOrgReport(payload: {
  domain_mode: DomainMode;
  reported_at_iso: string;
  reported_to: string;
  report_method: string;
  report_summary: string;
  response_status: string;
  response_note: string;
}): Promise<OrganizationReport> {
  const res = await fetch(`${API_BASE_URL}/api/org-reports`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function updateOrgReportStatus(
  reportId: number,
  payload: { response_status: string; response_note: string }
): Promise<OrganizationReport> {
  const res = await fetch(`${API_BASE_URL}/api/org-reports/${reportId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function fetchRiskSummary(mode: DomainMode): Promise<StatutoryRiskSummary> {
  const res = await fetch(`${API_BASE_URL}/api/analytics/risk?mode=${mode}`, {
    cache: "no-store",
  });
  return handleJson(res);
}

export async function fetchShareTokens(mode: DomainMode): Promise<ShareToken[]> {
  const res = await fetch(`${API_BASE_URL}/api/shares?mode=${mode}`, {
    cache: "no-store",
  });
  return handleJson(res);
}

export async function createShareToken(payload: {
  domain_mode: DomainMode;
  recipient_label: string;
  purpose: string;
  expires_hours: number;
}): Promise<ShareToken> {
  const res = await fetch(`${API_BASE_URL}/api/shares`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function revokeShareToken(shareId: number): Promise<ShareToken> {
  const res = await fetch(`${API_BASE_URL}/api/shares/${shareId}/revoke`, {
    method: "POST",
  });
  return handleJson(res);
}

export async function fetchPublicShareBundle(token: string): Promise<SharedBundle> {
  const res = await fetch(`${API_BASE_URL}/api/public/share/${encodeURIComponent(token)}`, {
    cache: "no-store",
  });
  return handleJson(res);
}

export async function fetchSafeIndex(mode: DomainMode): Promise<CertifiedOrganization[]> {
  const res = await fetch(`${API_BASE_URL}/api/safe-index?mode=${mode}`, {
    cache: "no-store",
  });
  return handleJson(res);
}

export async function structureMemoWithAI(payload: {
  text: string;
  domain_mode: DomainMode;
  client_now_iso?: string;
}): Promise<AIStructuredDraft> {
  const res = await fetch(`${API_BASE_URL}/api/ai/structure`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}
