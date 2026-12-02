from sqlalchemy import (
    Boolean,
    Column,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from database import Base


class School(Base):
    __tablename__ = "schools"

    school_code = Column(String(20), primary_key=True, index=True)  # MEXT 13-digit code
    name = Column(String(200), nullable=False, index=True)
    prefecture = Column(String(40), nullable=False, index=True)
    municipality = Column(String(80), nullable=False, index=True)
    school_type = Column(String(40), nullable=False, index=True)  # 小学校 | 中学校 | 高等学校 等
    official_bullying_cases = Column(Integer, nullable=False, default=0)
    official_resolution_rate = Column(Float, nullable=False, default=0.0)
    official_truancy_rate = Column(Float, nullable=False, default=0.0)

    telemetry_rows = relationship(
        "SchoolTelemetry", back_populates="school", cascade="all, delete-orphan"
    )
    official_actions = relationship(
        "SchoolOfficialAction", back_populates="school", cascade="all, delete-orphan"
    )
    community_notes = relationship(
        "CommunityNote", back_populates="school", cascade="all, delete-orphan"
    )


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    google_sub = Column(String(128), unique=True, nullable=False, index=True)
    email = Column(String(255), nullable=False, index=True)
    name = Column(String(200), nullable=False)
    picture = Column(String(500), nullable=True)
    created_at = Column(String(40), nullable=False)

    # Optional school affiliation & k-anonymous numeric telemetry opt-in
    school_code = Column(
        String(20), ForeignKey("schools.school_code", ondelete="SET NULL"), nullable=True, index=True
    )
    telemetry_opt_in = Column(Boolean, nullable=False, default=False)

    # Terms acceptance timestamp & daily AI structuring quota tracking
    terms_accepted_at = Column(String(40), nullable=True)
    ai_usage_date = Column(String(16), nullable=True)
    ai_usage_count = Column(Integer, nullable=False, default=0)

    evidence_records = relationship(
        "EvidenceRecord", back_populates="user", cascade="all, delete-orphan"
    )
    organization_reports = relationship(
        "OrganizationReport", back_populates="user", cascade="all, delete-orphan"
    )
    share_tokens = relationship(
        "ShareToken", back_populates="user", cascade="all, delete-orphan"
    )
    person_aliases = relationship(
        "PersonAlias", back_populates="user", cascade="all, delete-orphan"
    )


class SchoolTelemetry(Base):
    """
    Privacy-preserving numeric-only telemetry (1 row per distinct household per school).
    Contains zero PII and zero free-text. Protected by k >= 3 k-anonymity lock on read.
    """

    __tablename__ = "school_telemetry"
    __table_args__ = (
        UniqueConstraint("school_code", "user_hash", name="uq_school_user_telemetry"),
    )

    id = Column(Integer, primary_key=True, index=True)
    school_code = Column(
        String(20), ForeignKey("schools.school_code", ondelete="CASCADE"), nullable=False, index=True
    )
    user_hash = Column(String(64), nullable=False, index=True)
    lead_time_hours = Column(Float, nullable=False)
    responded_within_48h = Column(Boolean, nullable=False, default=False)
    attendance_signal = Column(String(30), nullable=False, default="normal")
    updated_at_iso = Column(String(40), nullable=False)

    school = relationship("School", back_populates="telemetry_rows")


class SchoolOfficialAction(Base):
    __tablename__ = "school_official_actions"

    id = Column(Integer, primary_key=True, index=True)
    school_code = Column(
        String(20), ForeignKey("schools.school_code", ondelete="CASCADE"), nullable=False, index=True
    )
    title = Column(String(200), nullable=False)
    action_body = Column(Text, nullable=False)
    department_name = Column(String(120), nullable=False, default="学校いじめ対策委員会")
    published_at_iso = Column(String(40), nullable=False)
    is_verified = Column(Boolean, nullable=False, default=True)

    school = relationship("School", back_populates="official_actions")


class CommunityNote(Base):
    __tablename__ = "community_notes"

    id = Column(Integer, primary_key=True, index=True)
    school_code = Column(
        String(20), ForeignKey("schools.school_code", ondelete="CASCADE"), nullable=False, index=True
    )
    author_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    author_stance = Column(
        String(40), nullable=False, default="parent"
    )  # parent | educator_or_third_party
    note_body = Column(Text, nullable=False)
    status = Column(String(20), nullable=False, default="pending", index=True)  # pending | published
    bridging_score = Column(Float, nullable=False, default=0.0)
    parent_helpful_count = Column(Integer, nullable=False, default=0)
    educator_helpful_count = Column(Integer, nullable=False, default=0)
    not_helpful_count = Column(Integer, nullable=False, default=0)
    created_at_iso = Column(String(40), nullable=False)

    school = relationship("School", back_populates="community_notes")
    votes = relationship(
        "NoteVote", back_populates="note", cascade="all, delete-orphan"
    )


class NoteVote(Base):
    __tablename__ = "note_votes"
    __table_args__ = (
        UniqueConstraint("note_id", "voter_user_id", name="uq_community_note_voter"),
    )

    id = Column(Integer, primary_key=True, index=True)
    note_id = Column(
        Integer, ForeignKey("community_notes.id", ondelete="CASCADE"), nullable=False, index=True
    )
    voter_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    stance = Column(
        String(40), nullable=False
    )  # parent | educator_or_third_party
    vote = Column(String(20), nullable=False)  # helpful | not_helpful
    created_at_iso = Column(String(40), nullable=False)

    note = relationship("CommunityNote", back_populates="votes")


class EvidenceRecord(Base):
    __tablename__ = "evidence_records"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    sequence_no = Column(Integer, nullable=False, index=True)
    domain_mode = Column(String(20), nullable=False, default="school", index=True)
    source_type = Column(String(30), nullable=False, default="vault_log")
    record_type = Column(String(80), nullable=False, default="通常記録")
    recorded_at_iso = Column(String(40), nullable=False)
    occurred_at = Column(String(40), nullable=False)
    location = Column(String(200), nullable=False)
    reporter_role = Column(String(40), nullable=False)
    involved_parties = Column(String(300), nullable=False, default="")
    objective_fact = Column(Text, nullable=False)
    subjective_note = Column(Text, nullable=False, default="")
    attendance_status = Column(String(30), nullable=False, default="normal")
    peak_decibel = Column(Float, nullable=True)
    buffer_seconds = Column(Integer, nullable=True)

    attachment_original_name = Column(String(255), nullable=True)
    attachment_stored_name = Column(String(120), nullable=True, index=True)
    attachment_mime = Column(String(80), nullable=True)
    attachment_size = Column(Integer, nullable=True)
    file_sha256 = Column(String(64), nullable=True)
    exif_stripped = Column(Boolean, nullable=False, default=False)

    prev_hash = Column(String(64), nullable=False)
    current_hash = Column(String(64), nullable=False, index=True)

    user = relationship("User", back_populates="evidence_records")


class OrganizationReport(Base):
    __tablename__ = "organization_reports"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    domain_mode = Column(String(20), nullable=False, default="school", index=True)
    reported_at_iso = Column(String(40), nullable=False)
    reported_to = Column(String(200), nullable=False)
    report_method = Column(String(80), nullable=False, default="連絡帳・電話")
    report_summary = Column(Text, nullable=False)
    response_status = Column(String(40), nullable=False, default="unaddressed")
    response_note = Column(Text, nullable=False, default="")
    responded_at_iso = Column(String(40), nullable=True)
    record_hash = Column(String(64), nullable=False)

    user = relationship("User", back_populates="organization_reports")


class ShareToken(Base):
    __tablename__ = "share_tokens"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token = Column(String(128), unique=True, nullable=False, index=True)
    domain_mode = Column(String(20), nullable=False, default="school")
    recipient_label = Column(String(200), nullable=False)
    purpose = Column(String(200), nullable=False, default="公的機関・管理職向け事実確認")
    created_at_iso = Column(String(40), nullable=False)
    expires_at_iso = Column(String(40), nullable=False)
    is_revoked = Column(Boolean, nullable=False, default=False)
    access_count = Column(Integer, nullable=False, default=0)

    user = relationship("User", back_populates="share_tokens")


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
    certification_tier = Column(String(40), nullable=False)
    public_pledge = Column(Text, nullable=False)
    verified_at_iso = Column(String(40), nullable=False)


class WitnessInviteToken(Base):
    """Pattern A: One-time witness request link issued by victim/parent to a trusted peer parent."""

    __tablename__ = "witness_invite_tokens"

    id = Column(Integer, primary_key=True, index=True)
    token = Column(String(128), unique=True, nullable=False, index=True)
    owner_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    domain_mode = Column(String(20), nullable=False, default="school")
    label = Column(String(200), nullable=False)  # e.g. "3年2組 〇〇さんのお母様"
    expires_at = Column(String(40), nullable=False)
    is_used = Column(Boolean, nullable=False, default=False)
    used_at = Column(String(40), nullable=True)
    created_at = Column(String(40), nullable=False)


class RecordHandoffToken(Base):
    """Pattern B: One-time baton link from a witness friend's parent to hand off memos to the victim's parent."""

    __tablename__ = "record_handoff_tokens"

    id = Column(Integer, primary_key=True, index=True)
    token = Column(String(128), unique=True, nullable=False, index=True)
    source_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    domain_mode = Column(String(20), nullable=False, default="school")
    record_ids_json = Column(Text, nullable=False)
    message = Column(String(500), nullable=False, default="")
    expires_at = Column(String(40), nullable=False)
    claimed_by_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    claimed_at = Column(String(40), nullable=True)
    created_at = Column(String(40), nullable=False)


class PersonAlias(Base):
    """
    Per-user private mapping between real spoken/typed names (Fernet-encrypted at rest in DB)
    and safe pseudonyms (e.g. 児童A, 担任T).
    """

    __tablename__ = "person_aliases"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    real_name = Column(String(512), nullable=False)
    alias_label = Column(String(80), nullable=False)
    role = Column(
        String(30), nullable=False, default="target"
    )  # target | friend | teacher | other
    created_at = Column(String(40), nullable=False)

    user = relationship("User", back_populates="person_aliases")


