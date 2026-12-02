from typing import List, Optional
from pydantic import BaseModel, Field


class UserOut(BaseModel):
    id: int
    email: str
    name: str
    picture: Optional[str] = None
    created_at: str
    school_code: Optional[str] = None
    telemetry_opt_in: bool = False
    terms_accepted_at: Optional[str] = None

    model_config = {"from_attributes": True}


class AcceptTermsRequest(BaseModel):
    accepted: bool = Field(...)


class UserSettingsUpdate(BaseModel):
    school_code: Optional[str] = Field(default=None, max_length=20)
    telemetry_opt_in: bool = False


class GoogleLoginRequest(BaseModel):
    credential: str = Field(..., min_length=10)


class DevLoginRequest(BaseModel):
    email: str = Field(default="demo@and-you.local", max_length=255)
    name: str = Field(default="ローカル確認用アカウント", max_length=200)


class AuthTokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class AuthConfigOut(BaseModel):
    google_client_id_configured: bool
    dev_login_enabled: bool
    environment: str


class EvidenceRecordOut(BaseModel):
    id: int
    user_id: int
    sequence_no: int
    domain_mode: str
    source_type: str
    record_type: str = "通常記録"
    recorded_at_iso: str
    occurred_at: str
    location: str
    reporter_role: str
    involved_parties: str
    objective_fact: str
    subjective_note: str
    attendance_status: str
    peak_decibel: Optional[float] = None
    buffer_seconds: Optional[int] = None
    attachment_original_name: Optional[str] = None
    attachment_stored_name: Optional[str] = None
    attachment_mime: Optional[str] = None
    attachment_size: Optional[int] = None
    file_sha256: Optional[str] = None
    exif_stripped: bool = False
    prev_hash: str
    current_hash: str

    model_config = {"from_attributes": True}


class ChainBlockCheck(BaseModel):
    sequence_no: int
    record_id: int
    occurred_at: str
    prev_hash_ok: bool
    content_hash_ok: bool
    file_hash_ok: bool
    expected_hash: str
    actual_hash: str


class ChainVerificationOut(BaseModel):
    domain_mode: str
    valid: bool
    status_label: str
    total_records: int
    verified_at_iso: str
    genesis_hash: str
    head_hash: str
    blocks: List[ChainBlockCheck]


class OrganizationReportCreate(BaseModel):
    domain_mode: str = Field(default="school", pattern="^(school|workplace)$")
    reported_at_iso: str
    reported_to: str = Field(..., min_length=1, max_length=200)
    report_method: str = Field(default="連絡帳・電話", max_length=80)
    report_summary: str = Field(..., min_length=1, max_length=4000)
    response_status: str = Field(
        default="unaddressed",
        pattern="^(unaddressed|monitoring|guided|escalated|resolved)$",
    )
    response_note: str = Field(default="", max_length=4000)


class OrganizationReportStatusUpdate(BaseModel):
    response_status: str = Field(
        ...,
        pattern="^(unaddressed|monitoring|guided|escalated|resolved)$",
    )
    response_note: str = Field(default="", max_length=4000)


class OrganizationReportOut(BaseModel):
    id: int
    user_id: int
    domain_mode: str
    reported_at_iso: str
    reported_to: str
    report_method: str
    report_summary: str
    response_status: str
    response_note: str
    responded_at_iso: Optional[str] = None
    record_hash: str

    model_config = {"from_attributes": True}


class StatutoryRiskSummary(BaseModel):
    domain_mode: str
    total_evidence_count: int
    witness_evidence_count: int
    audio_evidence_count: int
    separate_room_count: int
    absent_count: int
    unresolved_report_count: int
    oldest_unresolved_reported_at: Optional[str] = None
    inaction_seconds: int
    inaction_days_float: float
    risk_level: str
    primary_law_title: str
    statutory_alert_headline: str
    statutory_reasons: List[str]
    recommended_actions: List[str]


class ShareTokenCreate(BaseModel):
    domain_mode: str = Field(default="school", pattern="^(school|workplace)$")
    recipient_label: str = Field(..., min_length=1, max_length=200)
    purpose: str = Field(default="公的機関・管理職向け事実経過およびハッシュ検証", max_length=200)
    expires_hours: int = Field(default=168, ge=1, le=720)


class ShareTokenOut(BaseModel):
    id: int
    user_id: int
    token: str
    domain_mode: str
    recipient_label: str
    purpose: str
    created_at_iso: str
    expires_at_iso: str
    is_revoked: bool
    access_count: int

    model_config = {"from_attributes": True}


class SharedBundleOut(BaseModel):
    share_info: ShareTokenOut
    chain_verification: ChainVerificationOut
    risk_summary: StatutoryRiskSummary
    evidence_records: List[EvidenceRecordOut]
    organization_reports: List[OrganizationReportOut]


class CertifiedOrganizationOut(BaseModel):
    id: int
    domain_mode: str
    org_code: str
    org_name: str
    region: str
    avg_initial_response_hours: float
    within_48h_rate: float
    team_escalation_rate: float
    certification_tier: str
    public_pledge: str
    verified_at_iso: str

    model_config = {"from_attributes": True}


class PersonOverrideIn(BaseModel):
    real_name: str = Field(..., min_length=1, max_length=120)
    alias_label: Optional[str] = Field(default=None, max_length=80)
    role: Optional[str] = Field(
        default=None, pattern="^(target|friend|teacher|other)$"
    )
    protect: bool = True


class AIStructureRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=6000)
    domain_mode: str = Field(default="school", pattern="^(school|workplace)$")
    client_now_iso: Optional[str] = None
    person_overrides: Optional[List[PersonOverrideIn]] = None


class PersonAliasCreate(BaseModel):
    real_name: str = Field(..., min_length=1, max_length=120)
    alias_label: str = Field(default="", max_length=80)
    role: str = Field(default="target", pattern="^(target|friend|teacher|other)$")


class PersonAliasUpdate(BaseModel):
    real_name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    alias_label: Optional[str] = Field(default=None, min_length=1, max_length=80)
    role: Optional[str] = Field(default=None, pattern="^(target|friend|teacher|other)$")


class PersonAliasOut(BaseModel):
    id: int
    user_id: int
    real_name: str
    alias_label: str
    role: str
    created_at: str

    model_config = {"from_attributes": True}


class DetectedPersonOut(BaseModel):
    id: int
    alias_label: str
    role: str

    model_config = {"from_attributes": True}


class AIStructureResponse(BaseModel):
    occurred_at: str
    location: str
    reporter_role: str
    involved_parties: str
    objective_fact: str
    subjective_note: str
    attendance_status: str
    engine_used: str
    detected_persons: List[DetectedPersonOut] = []


# ==============================================================================
# School Transparency Index & Bridging Community Notes Schemas
# ==============================================================================
class SchoolBaseOut(BaseModel):
    school_code: str
    name: str
    prefecture: str
    municipality: str
    school_type: str
    official_bullying_cases: int
    official_resolution_rate: float
    official_truancy_rate: float

    model_config = {"from_attributes": True}


class SchoolTelemetrySummaryOut(BaseModel):
    is_locked: bool
    k_threshold: int
    lock_message: Optional[str] = None
    household_count: Optional[int] = None
    median_lead_time_hours: Optional[float] = None
    within_48h_rate: Optional[float] = None
    separate_or_absent_rate: Optional[float] = None
    safe_campus_tier: str
    safe_campus_label: str


class SchoolListItemOut(BaseModel):
    school: SchoolBaseOut
    telemetry: SchoolTelemetrySummaryOut
    official_action_count: int
    published_note_count: int


class SchoolOfficialActionCreate(BaseModel):
    title: str = Field(..., min_length=4, max_length=200)
    action_body: str = Field(..., min_length=10, max_length=2000)
    department_name: str = Field(default="学校いじめ対策委員会", max_length=120)


class SchoolOfficialActionOut(BaseModel):
    id: int
    school_code: str
    title: str
    action_body: str
    department_name: str
    published_at_iso: str
    is_verified: bool

    model_config = {"from_attributes": True}


class CommunityNoteCreate(BaseModel):
    author_stance: str = Field(
        default="parent", pattern="^(parent|educator_or_third_party)$"
    )
    note_body: str = Field(..., min_length=10, max_length=1200)


class CommunityNoteVoteRequest(BaseModel):
    vote: str = Field(..., pattern="^(helpful|not_helpful)$")
    stance: str = Field(..., pattern="^(parent|educator_or_third_party)$")


class CommunityNoteOut(BaseModel):
    id: int
    school_code: str
    author_stance: str
    note_body: str
    status: str
    bridging_score: float
    parent_helpful_count: int
    educator_helpful_count: int
    not_helpful_count: int
    created_at_iso: str

    model_config = {"from_attributes": True}


class SchoolDetailOut(BaseModel):
    school: SchoolBaseOut
    telemetry: SchoolTelemetrySummaryOut
    official_actions: List[SchoolOfficialActionOut]
    published_notes: List[CommunityNoteOut]


# ==============================================================================
# Pattern A (Witness Invite) & Pattern B (Record Handoff Baton) Schemas
# ==============================================================================
class WitnessInviteCreate(BaseModel):
    domain_mode: str = Field(default="school", pattern="^(school|workplace)$")
    label: str = Field(..., min_length=1, max_length=200)
    expires_hours: int = Field(default=168, ge=1, le=720)


class WitnessInviteOut(BaseModel):
    id: int
    token: str
    domain_mode: str
    label: str
    expires_at: str
    is_used: bool
    used_at: Optional[str] = None
    created_at: str

    model_config = {"from_attributes": True}


class WitnessInvitePublicInfoOut(BaseModel):
    is_valid: bool
    is_used: bool
    is_expired: bool
    domain_mode: str
    label: str
    gentle_message: str


class WitnessInviteSubmitRequest(BaseModel):
    occurred_at: str = Field(..., min_length=4, max_length=40)
    location: str = Field(..., min_length=1, max_length=200)
    fact_text: str = Field(..., min_length=2, max_length=4000)
    witness_name: str = Field(default="", max_length=120)


class HandoffCreateRequest(BaseModel):
    domain_mode: str = Field(default="school", pattern="^(school|workplace)$")
    record_ids: List[int] = Field(..., min_length=1, max_length=50)
    message: str = Field(default="", max_length=500)
    expires_hours: int = Field(default=168, ge=1, le=720)


class HandoffTokenOut(BaseModel):
    id: int
    token: str
    domain_mode: str
    record_count: int
    message: str
    expires_at: str
    is_claimed: bool
    claimed_at: Optional[str] = None
    created_at: str


class HandoffPublicPreviewOut(BaseModel):
    is_valid: bool
    is_claimed: bool
    is_expired: bool
    domain_mode: str
    record_count: int
    message: str
    expires_at: str


class HandoffClaimResultOut(BaseModel):
    claimed: bool
    imported_count: int
    message: str


