import { DomainMode } from "./domainConfig";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8001";

const TOKEN_STORAGE_KEY = "iijime_access_token";

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  picture: string | null;
  created_at: string;
  school_code: string | null;
  telemetry_opt_in: boolean;
  terms_accepted_at?: string | null;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  user: AuthUser;
}

export interface AuthConfig {
  google_client_id_configured: boolean;
  dev_login_enabled: boolean;
  environment: string;
}

export interface EvidenceRecord {
  id: number;
  user_id: number;
  sequence_no: number;
  domain_mode: DomainMode;
  source_type: "vault_log" | "sentry_manual" | "sentry_decibel";
  record_type?: string;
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
  user_id: number;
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
  user_id: number;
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

export type PersonRole = "target" | "friend" | "teacher" | "other";

export interface DetectedPerson {
  id: number;
  alias_label: string;
  role: PersonRole;
}

export interface PersonAliasItem {
  id: number;
  user_id: number;
  real_name: string;
  alias_label: string;
  role: PersonRole;
  created_at: string;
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
  detected_persons?: DetectedPerson[];
}

// =====================================================================
// JWT Storage & Authenticated Fetch Helpers
// =====================================================================
export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
}

export function clearStoredToken(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(TOKEN_STORAGE_KEY);
}

function notifyUnauthorized(): void {
  clearStoredToken();
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("iijime-unauthorized"));
  }
}

async function authFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = getStoredToken();
  const headers = new Headers(init.headers || {});
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  const res = await fetch(url, {
    ...init,
    headers,
  });
  if (res.status === 401) {
    notifyUnauthorized();
  }
  return res;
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

// =====================================================================
// Authentication APIs
// =====================================================================
export async function fetchAuthConfig(): Promise<AuthConfig> {
  const res = await fetch(`${API_BASE_URL}/api/auth/config`, { cache: "no-store" });
  return handleJson(res);
}

export async function loginWithGoogleCredential(credential: string): Promise<AuthTokenResponse> {
  const res = await fetch(`${API_BASE_URL}/api/auth/google`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ credential }),
  });
  const data = await handleJson<AuthTokenResponse>(res);
  setStoredToken(data.access_token);
  return data;
}

export async function loginWithDevAccount(): Promise<AuthTokenResponse> {
  const res = await fetch(`${API_BASE_URL}/api/auth/dev-login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  const data = await handleJson<AuthTokenResponse>(res);
  setStoredToken(data.access_token);
  return data;
}

export async function fetchCurrentUser(): Promise<AuthUser> {
  const res = await authFetch(`${API_BASE_URL}/api/auth/me`, { cache: "no-store" });
  return handleJson(res);
}

export async function updateMySettings(payload: {
  school_code: string | null;
  telemetry_opt_in: boolean;
}): Promise<AuthUser> {
  const res = await authFetch(`${API_BASE_URL}/api/auth/me/settings`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

// =====================================================================
// Protected Attachment Blob Loader & Public Share File URL
// =====================================================================
export async function fetchProtectedFileBlobUrl(storedName: string): Promise<string> {
  const res = await authFetch(
    `${API_BASE_URL}/api/files/${encodeURIComponent(storedName)}`,
    { cache: "no-store" }
  );
  if (!res.ok) {
    throw new Error("ファイルを読み込めませんでした。");
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export function getSharedEvidenceFileUrl(shareToken: string, storedName: string): string {
  return `${API_BASE_URL}/api/share/${encodeURIComponent(shareToken)}/files/${encodeURIComponent(
    storedName
  )}`;
}

// =====================================================================
// Protected Domain APIs (Auto-inject Authorization: Bearer <token>)
// =====================================================================
export async function seedDemoData(): Promise<{
  message: string;
  seeded: boolean;
  school_evidence_count: number;
  workplace_evidence_count: number;
  demo_share_token: string;
}> {
  const res = await authFetch(`${API_BASE_URL}/api/demo/seed`, {
    method: "POST",
  });
  return handleJson(res);
}

export async function fetchEvidence(mode: DomainMode): Promise<EvidenceRecord[]> {
  const res = await authFetch(`${API_BASE_URL}/api/evidence?mode=${mode}`, {
    cache: "no-store",
  });
  return handleJson(res);
}

export async function createEvidence(formData: FormData): Promise<EvidenceRecord> {
  const res = await authFetch(`${API_BASE_URL}/api/evidence`, {
    method: "POST",
    body: formData,
  });
  return handleJson(res);
}

export async function deleteEvidence(recordId: number): Promise<{ deleted: boolean; id: number }> {
  const res = await authFetch(`${API_BASE_URL}/api/evidence/${recordId}`, {
    method: "DELETE",
  });
  return handleJson(res);
}

export async function verifyEvidenceChain(mode: DomainMode): Promise<ChainVerification> {
  const res = await authFetch(`${API_BASE_URL}/api/evidence/verify-chain?mode=${mode}`, {
    cache: "no-store",
  });
  return handleJson(res);
}

export async function fetchOrgReports(mode: DomainMode): Promise<OrganizationReport[]> {
  const res = await authFetch(`${API_BASE_URL}/api/org-reports?mode=${mode}`, {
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
  const res = await authFetch(`${API_BASE_URL}/api/org-reports`, {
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
  const res = await authFetch(`${API_BASE_URL}/api/org-reports/${reportId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function fetchRiskSummary(mode: DomainMode): Promise<StatutoryRiskSummary> {
  const res = await authFetch(`${API_BASE_URL}/api/analytics/risk?mode=${mode}`, {
    cache: "no-store",
  });
  return handleJson(res);
}

export async function fetchShareTokens(mode: DomainMode): Promise<ShareToken[]> {
  const res = await authFetch(`${API_BASE_URL}/api/shares?mode=${mode}`, {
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
  const res = await authFetch(`${API_BASE_URL}/api/shares`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function revokeShareToken(shareId: number): Promise<ShareToken> {
  const res = await authFetch(`${API_BASE_URL}/api/shares/${shareId}/revoke`, {
    method: "POST",
  });
  return handleJson(res);
}

export async function fetchPublicShareBundle(token: string): Promise<SharedBundle> {
  const res = await fetch(`${API_BASE_URL}/api/share/${encodeURIComponent(token)}`, {
    cache: "no-store",
  });
  return handleJson(res);
}

export async function fetchSafeIndex(mode: DomainMode): Promise<CertifiedOrganization[]> {
  const res = await authFetch(`${API_BASE_URL}/api/safe-index?mode=${mode}`, {
    cache: "no-store",
  });
  return handleJson(res);
}

export interface PersonOverridePayload {
  real_name: string;
  alias_label?: string;
  role?: PersonRole;
  protect: boolean;
}

export async function structureMemoWithAI(payload: {
  text: string;
  domain_mode: DomainMode;
  client_now_iso?: string;
  person_overrides?: PersonOverridePayload[];
}): Promise<AIStructuredDraft> {
  const res = await authFetch(`${API_BASE_URL}/api/ai/structure`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

// =====================================================================
// School Transparency Index & Bridging Community Notes APIs
// =====================================================================
export interface SchoolBase {
  school_code: string;
  name: string;
  prefecture: string;
  municipality: string;
  school_type: string;
  official_bullying_cases: number;
  official_resolution_rate: number;
  official_truancy_rate: number;
}

export interface SchoolTelemetrySummary {
  is_locked: boolean;
  k_threshold: number;
  lock_message: string | null;
  household_count: number | null;
  median_lead_time_hours: number | null;
  within_48h_rate: number | null;
  separate_or_absent_rate: number | null;
  safe_campus_tier: "Platinum" | "Gold" | "Verified" | "NeedsImprovement" | "Locked" | string;
  safe_campus_label: string;
}

export interface SchoolListItem {
  school: SchoolBase;
  telemetry: SchoolTelemetrySummary;
  official_action_count: number;
  published_note_count: number;
}

export interface SchoolOfficialAction {
  id: number;
  school_code: string;
  title: string;
  action_body: string;
  department_name: string;
  published_at_iso: string;
  is_verified: boolean;
}

export interface CommunityNote {
  id: number;
  school_code: string;
  author_stance: "parent" | "educator_or_third_party";
  note_body: string;
  status: "pending" | "published";
  bridging_score: number;
  parent_helpful_count: number;
  educator_helpful_count: number;
  not_helpful_count: number;
  created_at_iso: string;
}

export interface SchoolDetail {
  school: SchoolBase;
  telemetry: SchoolTelemetrySummary;
  official_actions: SchoolOfficialAction[];
  published_notes: CommunityNote[];
}

export async function searchSchools(params?: {
  q?: string;
  school_type?: string;
  prefecture?: string;
}): Promise<SchoolListItem[]> {
  const sp = new URLSearchParams();
  if (params?.q) sp.set("q", params.q);
  if (params?.school_type) sp.set("school_type", params.school_type);
  if (params?.prefecture) sp.set("prefecture", params.prefecture);
  const qs = sp.toString();
  const res = await fetch(`${API_BASE_URL}/api/schools${qs ? `?${qs}` : ""}`, {
    cache: "no-store",
  });
  return handleJson(res);
}

export async function fetchSchoolDetail(schoolCode: string): Promise<SchoolDetail> {
  const res = await fetch(
    `${API_BASE_URL}/api/schools/${encodeURIComponent(schoolCode)}`,
    { cache: "no-store" }
  );
  return handleJson(res);
}

export async function fetchPendingNotes(schoolCode: string): Promise<CommunityNote[]> {
  const res = await authFetch(
    `${API_BASE_URL}/api/schools/${encodeURIComponent(schoolCode)}/pending-notes`,
    { cache: "no-store" }
  );
  return handleJson(res);
}

export async function createCommunityNote(
  schoolCode: string,
  payload: { author_stance: "parent" | "educator_or_third_party"; note_body: string }
): Promise<CommunityNote> {
  const res = await authFetch(
    `${API_BASE_URL}/api/schools/${encodeURIComponent(schoolCode)}/notes`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  return handleJson(res);
}

export async function voteCommunityNote(
  schoolCode: string,
  noteId: number,
  payload: { vote: "helpful" | "not_helpful"; stance: "parent" | "educator_or_third_party" }
): Promise<CommunityNote> {
  const res = await authFetch(
    `${API_BASE_URL}/api/schools/${encodeURIComponent(schoolCode)}/notes/${noteId}/vote`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  return handleJson(res);
}

// =====================================================================
// Pattern A (Witness Invite) & Pattern B (Record Handoff Baton) APIs
// =====================================================================
export interface WitnessInvite {
  id: number;
  token: string;
  domain_mode: DomainMode;
  label: string;
  expires_at: string;
  is_used: boolean;
  used_at: string | null;
  created_at: string;
}

export interface WitnessInvitePublicInfo {
  is_valid: boolean;
  is_used: boolean;
  is_expired: boolean;
  domain_mode: DomainMode;
  label: string;
  gentle_message: string;
}

export interface HandoffTokenItem {
  id: number;
  token: string;
  domain_mode: DomainMode;
  record_count: number;
  message: string;
  expires_at: string;
  is_claimed: boolean;
  claimed_at: string | null;
  created_at: string;
}

export interface HandoffPublicPreview {
  is_valid: boolean;
  is_claimed: boolean;
  is_expired: boolean;
  domain_mode: DomainMode;
  record_count: number;
  message: string;
  expires_at: string;
}

export async function fetchWitnessInvites(mode: DomainMode): Promise<WitnessInvite[]> {
  const res = await authFetch(`${API_BASE_URL}/api/witness/invites?mode=${mode}`, {
    cache: "no-store",
  });
  return handleJson(res);
}

export async function createWitnessInvite(payload: {
  domain_mode: DomainMode;
  label: string;
  expires_hours?: number;
}): Promise<WitnessInvite> {
  const res = await authFetch(`${API_BASE_URL}/api/witness/invites`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function fetchWitnessInvitePublic(
  token: string
): Promise<WitnessInvitePublicInfo> {
  const res = await fetch(
    `${API_BASE_URL}/api/witness/invites/${encodeURIComponent(token)}`,
    { cache: "no-store" }
  );
  return handleJson(res);
}

export async function submitWitnessInviteMemo(
  token: string,
  payload: {
    occurred_at: string;
    location: string;
    fact_text: string;
    witness_name: string;
  }
): Promise<{ submitted: boolean; message: string }> {
  const res = await fetch(
    `${API_BASE_URL}/api/witness/invites/${encodeURIComponent(token)}/submit`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  return handleJson(res);
}

export async function fetchMyHandoffs(mode: DomainMode): Promise<HandoffTokenItem[]> {
  const res = await authFetch(`${API_BASE_URL}/api/handoff?mode=${mode}`, {
    cache: "no-store",
  });
  return handleJson(res);
}

export async function createRecordHandoff(payload: {
  domain_mode: DomainMode;
  record_ids: number[];
  message: string;
  expires_hours?: number;
}): Promise<HandoffTokenItem> {
  const res = await authFetch(`${API_BASE_URL}/api/handoff/create`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function fetchHandoffPublicPreview(
  token: string
): Promise<HandoffPublicPreview> {
  const res = await fetch(`${API_BASE_URL}/api/handoff/${encodeURIComponent(token)}`, {
    cache: "no-store",
  });
  return handleJson(res);
}

export async function claimRecordHandoff(
  token: string
): Promise<{ claimed: boolean; imported_count: number; message: string }> {
  const res = await authFetch(
    `${API_BASE_URL}/api/handoff/${encodeURIComponent(token)}/claim`,
    { method: "POST" }
  );
  return handleJson(res);
}

// =====================================================================
// Person Alias Privacy Mapping APIs (Owner-Only)
// =====================================================================
export async function fetchPersonAliases(): Promise<PersonAliasItem[]> {
  const res = await authFetch(`${API_BASE_URL}/api/persons`, {
    cache: "no-store",
  });
  return handleJson(res);
}

export async function createPersonAlias(payload: {
  real_name: string;
  alias_label?: string;
  role: PersonRole;
}): Promise<PersonAliasItem> {
  const res = await authFetch(`${API_BASE_URL}/api/persons`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function updatePersonAlias(
  personId: number,
  payload: {
    real_name?: string;
    alias_label?: string;
    role?: PersonRole;
  }
): Promise<PersonAliasItem> {
  const res = await authFetch(`${API_BASE_URL}/api/persons/${personId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return handleJson(res);
}

export async function deletePersonAlias(
  personId: number
): Promise<{ deleted: boolean; id: number }> {
  const res = await authFetch(`${API_BASE_URL}/api/persons/${personId}`, {
    method: "DELETE",
  });
  return handleJson(res);
}

// =====================================================================
// Read-Only Sample Showcase & Clear-All Production Notebook APIs
// =====================================================================
export interface SampleShowcaseBundle {
  is_sample: boolean;
  domain_mode: DomainMode;
  person_aliases: PersonAliasItem[];
  evidence_records: EvidenceRecord[];
  organization_reports: OrganizationReport[];
  risk_summary: StatutoryRiskSummary;
  chain_verification: ChainVerification;
}

export async function fetchSampleShowcase(
  mode: DomainMode
): Promise<SampleShowcaseBundle> {
  const res = await fetch(`${API_BASE_URL}/api/samples/showcase?mode=${mode}`, {
    cache: "no-store",
  });
  return handleJson(res);
}

export async function clearAllMyRecords(): Promise<{
  cleared: boolean;
  message: string;
  deleted_evidence_count: number;
  deleted_report_count: number;
  deleted_alias_count: number;
}> {
  const res = await authFetch(`${API_BASE_URL}/api/records/clear-all`, {
    method: "DELETE",
  });
  return handleJson(res);
}

export async function acceptTermsAndPrivacy(): Promise<AuthUser> {
  const res = await authFetch(`${API_BASE_URL}/api/auth/accept-terms`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ accepted: true }),
  });
  return handleJson(res);
}

export async function deleteMyAccount(): Promise<{
  deleted: boolean;
  message: string;
}> {
  const res = await authFetch(`${API_BASE_URL}/api/auth/account`, {
    method: "DELETE",
  });
  const data = await handleJson<{ deleted: boolean; message: string }>(res);
  clearStoredToken();
  return data;
}
