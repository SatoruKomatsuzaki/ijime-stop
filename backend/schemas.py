from typing import List, Optional
from pydantic import BaseModel, Field


class UserOut(BaseModel):
    id: int
    email: str
    name: str
    picture: Optional[str] = None
    created_at: str

    model_config = {"from_attributes": True}


class GoogleLoginRequest(BaseModel):
    credential: str = Field(..., min_length=10)


class DevLoginRequest(BaseModel):
    email: str = Field(default="demo@momy-and.local", max_length=255)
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


class AIStructureRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=6000)
    domain_mode: str = Field(default="school", pattern="^(school|workplace)$")
    client_now_iso: Optional[str] = None


class AIStructureResponse(BaseModel):
    occurred_at: str
    location: str
    reporter_role: str
    involved_parties: str
    objective_fact: str
    subjective_note: str
    attendance_status: str
    engine_used: str
