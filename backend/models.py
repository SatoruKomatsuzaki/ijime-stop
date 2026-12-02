from sqlalchemy import Boolean, Column, Float, Integer, String, Text
from database import Base


class EvidenceRecord(Base):
    __tablename__ = "evidence_records"

    id = Column(Integer, primary_key=True, index=True)
    sequence_no = Column(Integer, nullable=False, index=True)
    domain_mode = Column(String(20), nullable=False, default="school", index=True)  # school | workplace
    source_type = Column(String(30), nullable=False, default="vault_log")  # vault_log | sentry_manual | sentry_decibel
    recorded_at_iso = Column(String(40), nullable=False)  # Server authoritative ISO-8601 timestamp
    occurred_at = Column(String(40), nullable=False)
    location = Column(String(200), nullable=False)
    reporter_role = Column(String(40), nullable=False)  # victim | witness_peer | staff_witness | guardian
    involved_parties = Column(String(300), nullable=False, default="")
    objective_fact = Column(Text, nullable=False)
    subjective_note = Column(Text, nullable=False, default="")
    attendance_status = Column(String(30), nullable=False, default="normal")  # normal | separate_room | absent
    peak_decibel = Column(Float, nullable=True)
    buffer_seconds = Column(Integer, nullable=True)

    # Attachment fields
    attachment_original_name = Column(String(255), nullable=True)
    attachment_stored_name = Column(String(120), nullable=True)
    attachment_mime = Column(String(80), nullable=True)
    attachment_size = Column(Integer, nullable=True)
    file_sha256 = Column(String(64), nullable=True)
    exif_stripped = Column(Boolean, nullable=False, default=False)

    # Hash chain fields
    prev_hash = Column(String(64), nullable=False)
    current_hash = Column(String(64), nullable=False, index=True)


class OrganizationReport(Base):
    __tablename__ = "organization_reports"

    id = Column(Integer, primary_key=True, index=True)
    domain_mode = Column(String(20), nullable=False, default="school", index=True)  # school | workplace
    reported_at_iso = Column(String(40), nullable=False)
    reported_to = Column(String(200), nullable=False)
    report_method = Column(String(80), nullable=False, default="口頭・連絡帳")
    report_summary = Column(Text, nullable=False)
    response_status = Column(
        String(40), nullable=False, default="unaddressed"
    )  # unaddressed | monitoring | guided | escalated | resolved
    response_note = Column(Text, nullable=False, default="")
    responded_at_iso = Column(String(40), nullable=True)
    record_hash = Column(String(64), nullable=False)


class ShareToken(Base):
    __tablename__ = "share_tokens"

    id = Column(Integer, primary_key=True, index=True)
    token = Column(String(128), unique=True, nullable=False, index=True)
    domain_mode = Column(String(20), nullable=False, default="school")
    recipient_label = Column(String(200), nullable=False)
    purpose = Column(String(200), nullable=False, default="公的機関・管理職向け事実確認")
    created_at_iso = Column(String(40), nullable=False)
    expires_at_iso = Column(String(40), nullable=False)
    is_revoked = Column(Boolean, nullable=False, default=False)
    access_count = Column(Integer, nullable=False, default=0)


class CertifiedOrganization(Base):
    __tablename__ = "certified_organizations"

    id = Column(Integer, primary_key=True, index=True)
    domain_mode = Column(String(20), nullable=False, default="school", index=True)
    org_code = Column(String(40), nullable=False)
    org_name = Column(String(200), nullable=False)
    region = Column(String(100), nullable=False)
    avg_initial_response_hours = Column(Float, nullable=False)
    within_48h_rate = Column(Float, nullable=False)
    team_escalation_rate = Column(Float, nullable=False)
    certification_tier = Column(String(40), nullable=False)  # Platinum | Gold | Verified
    public_pledge = Column(Text, nullable=False)
    verified_at_iso = Column(String(40), nullable=False)
