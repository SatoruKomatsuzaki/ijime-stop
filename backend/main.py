import hashlib
import json
import os
import secrets
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import List, Optional

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from ai_structurer import structure_free_text
from auth import (
    create_access_token,
    get_current_user,
    get_environment,
    get_google_client_id,
    get_or_create_user,
    is_dev_login_allowed,
    is_production,
    verify_google_credential,
)
from database import SessionLocal, ensure_schema_up_to_date, get_db
from models import (
    CertifiedOrganization,
    CommunityNote,
    EvidenceRecord,
    NoteVote,
    OrganizationReport,
    PersonAlias,
    RecordHandoffToken,
    School,
    SchoolOfficialAction,
    ShareToken,
    User,
    WitnessInviteToken,
)
from person_protector import (
    generate_next_alias_label,
    mask_known_aliases_in_manual_entry,
    resolve_and_pseudonymize_for_user,
)
from schemas import (
    AcceptTermsRequest,
    AIStructureRequest,
    AIStructureResponse,
    AuthConfigOut,
    AuthTokenOut,
    CertifiedOrganizationOut,
    ChainBlockCheck,
    ChainVerificationOut,
    CommunityNoteCreate,
    CommunityNoteOut,
    CommunityNoteVoteRequest,
    DetectedPersonOut,
    DevLoginRequest,
    EvidenceRecordOut,
    GoogleLoginRequest,
    HandoffClaimResultOut,
    HandoffCreateRequest,
    HandoffPublicPreviewOut,
    HandoffTokenOut,
    OrganizationReportCreate,
    OrganizationReportOut,
    OrganizationReportStatusUpdate,
    PersonAliasCreate,
    PersonAliasOut,
    PersonAliasUpdate,
    SchoolBaseOut,
    SchoolDetailOut,
    SchoolListItemOut,
    SchoolOfficialActionCreate,
    SchoolOfficialActionOut,
    SchoolTelemetrySummaryOut,
    SharedBundleOut,
    ShareTokenCreate,
    ShareTokenOut,
    StatutoryRiskSummary,
    UserOut,
    UserSettingsUpdate,
    WitnessInviteCreate,
    WitnessInviteOut,
    WitnessInvitePublicInfoOut,
    WitnessInviteSubmitRequest,
)
from school_transparency import (
    aggregate_school_telemetry,
    recompute_note_bridging_status,
    seed_schools_and_transparency_if_empty,
    sync_user_school_telemetry,
    validate_community_note_body,
)
import security
from seed import (
    build_readonly_sample_showcase,
    clear_all_records_for_user,
    permanently_delete_user_and_all_data,
    seed_certified_organizations_if_empty,
    seed_demo_data_for_user,
)

JST = timezone(timedelta(hours=9))

ensure_schema_up_to_date()


@asynccontextmanager
async def lifespan(app: FastAPI):
    ensure_schema_up_to_date()
    db = SessionLocal()
    try:
        seed_certified_organizations_if_empty(db)
        seed_schools_and_transparency_if_empty(db)
    finally:
        db.close()
    yield


def _get_configured_cors_origins() -> List[str]:
    return [
        o.strip()
        for o in os.getenv("CORS_ORIGINS", "").split(",")
        if o.strip() and o.strip() != "*"
    ]


_HIDE_DOCS = is_production()

app = FastAPI(
    title="& you API",
    description="Google OAuth + JWT認証によるユーザー別完全分離型・あんしん記録保全API",
    version="2.0.0",
    lifespan=lifespan,
    docs_url=None if _HIDE_DOCS else "/docs",
    redoc_url=None if _HIDE_DOCS else "/redoc",
    openapi_url=None if _HIDE_DOCS else "/openapi.json",
)

_extra_origins = _get_configured_cors_origins()
ALLOWED_CORS_ORIGINS = (
    list(dict.fromkeys(_extra_origins))
    if _HIDE_DOCS
    else list(
        dict.fromkeys(
            [
                "http://localhost:3001",
                "http://127.0.0.1:3001",
                *_extra_origins,
            ]
        )
    )
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept"],
)


@app.middleware("http")
async def security_hardening_middleware(request: Request, call_next):
    # Dynamically block OpenAPI / Swagger / ReDoc endpoints whenever APP_ENV=production
    if is_production() and request.url.path in (
        "/docs",
        "/docs/oauth2-redirect",
        "/redoc",
        "/openapi.json",
    ):
        resp = JSONResponse(status_code=404, content={"detail": "Not Found"})
    else:
        resp = await call_next(request)

    # Enforce strict production CORS even if APP_ENV is switched dynamically
    if is_production():
        origin = request.headers.get("origin", "").strip()
        allowed_prod = set(_get_configured_cors_origins())
        if origin and origin not in allowed_prod:
            for hdr in (
                "access-control-allow-origin",
                "access-control-allow-credentials",
                "access-control-allow-methods",
                "access-control-allow-headers",
            ):
                if hdr in resp.headers:
                    del resp.headers[hdr]

    # Attach strict security headers on every response
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["X-Frame-Options"] = "DENY"
    resp.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    resp.headers["X-Permitted-Cross-Domain-Policies"] = "none"
    return resp


def _verify_chain_for_user(db: Session, user_id: int, mode: str) -> ChainVerificationOut:
    records = (
        db.query(EvidenceRecord)
        .filter(EvidenceRecord.user_id == user_id, EvidenceRecord.domain_mode == mode)
        .order_by(EvidenceRecord.sequence_no.asc(), EvidenceRecord.id.asc())
        .all()
    )
    now_iso = datetime.now(JST).isoformat()
    expected_prev = security.GENESIS_HASH
    all_valid = True
    blocks: List[ChainBlockCheck] = []

    for rec in records:
        prev_ok = rec.prev_hash == expected_prev

        file_ok = True
        if rec.attachment_stored_name or rec.file_sha256:
            try:
                fpath = security.resolve_safe_storage_file(rec.attachment_stored_name or "")
                disk_sha = hashlib.sha256(fpath.read_bytes()).hexdigest()
                file_ok = disk_sha == rec.file_sha256
            except Exception:
                file_ok = False

        recalculated = security.compute_evidence_hash(
            user_id=rec.user_id,
            prev_hash=rec.prev_hash,
            recorded_at_iso=rec.recorded_at_iso,
            domain_mode=rec.domain_mode,
            occurred_at=rec.occurred_at,
            location=rec.location,
            reporter_role=rec.reporter_role,
            involved_parties=rec.involved_parties,
            objective_fact=rec.objective_fact,
            subjective_note=rec.subjective_note,
            attendance_status=rec.attendance_status,
            source_type=rec.source_type,
            file_sha256=rec.file_sha256,
            record_type=rec.record_type,
        )
        content_ok = recalculated == rec.current_hash

        if not (prev_ok and content_ok and file_ok):
            all_valid = False

        blocks.append(
            ChainBlockCheck(
                sequence_no=rec.sequence_no,
                record_id=rec.id,
                occurred_at=rec.occurred_at,
                prev_hash_ok=prev_ok,
                content_hash_ok=content_ok,
                file_hash_ok=file_ok,
                expected_hash=recalculated,
                actual_hash=rec.current_hash,
            )
        )
        expected_prev = rec.current_hash

    head_hash = records[-1].current_hash if records else security.GENESIS_HASH
    status_label = (
        "Tamper-Check Passed（全ブロック・添付証跡のSHA-256整合性確認済）"
        if all_valid
        else "Tamper Alert（ハッシュ不整合・改ざん検知）"
    )
    return ChainVerificationOut(
        domain_mode=mode,
        valid=all_valid,
        status_label=status_label,
        total_records=len(records),
        verified_at_iso=now_iso,
        genesis_hash=security.GENESIS_HASH,
        head_hash=head_hash,
        blocks=blocks,
    )


def _compute_risk_for_user(db: Session, user_id: int, mode: str) -> StatutoryRiskSummary:
    records = (
        db.query(EvidenceRecord)
        .filter(EvidenceRecord.user_id == user_id, EvidenceRecord.domain_mode == mode)
        .order_by(EvidenceRecord.sequence_no.asc())
        .all()
    )
    reports = (
        db.query(OrganizationReport)
        .filter(OrganizationReport.user_id == user_id, OrganizationReport.domain_mode == mode)
        .order_by(OrganizationReport.reported_at_iso.asc())
        .all()
    )

    total_ev = len(records)
    witness_ev = sum(
        1
        for r in records
        if r.reporter_role in ("witness_peer", "staff_witness")
        or (r.record_type and r.record_type != "通常記録")
    )
    audio_ev = sum(1 for r in records if r.source_type in ("sentry_manual", "sentry_decibel"))
    sep_count = sum(1 for r in records if r.attendance_status == "separate_room")
    abs_count = sum(1 for r in records if r.attendance_status == "absent")

    unresolved = [r for r in reports if r.response_status in ("unaddressed", "monitoring")]
    oldest_iso: Optional[str] = unresolved[0].reported_at_iso if unresolved else None

    now = datetime.now(JST)
    inaction_seconds = 0
    if oldest_iso:
        try:
            rep_dt = datetime.fromisoformat(oldest_iso)
            if rep_dt.tzinfo is None:
                rep_dt = rep_dt.replace(tzinfo=JST)
            inaction_seconds = max(0, int((now - rep_dt).total_seconds()))
        except ValueError:
            inaction_seconds = 0

    inaction_days = round(inaction_seconds / 86400.0, 2)
    reasons: List[str] = []
    actions: List[str] = []

    if mode == "school":
        primary_law = "いじめ防止対策推進法 第23条（通報・組織対応義務）・第28条第1項（重大事態）"
        if sep_count > 0 or abs_count > 0:
            reasons.append(
                f"登校困難シグナル：保健室・別室記録 {sep_count}件、欠席記録 {abs_count}件が確認されており、"
                "法第28条第1項第1号（心身の苦痛・重大な被害）および第2号（相当期間の欠席に至るリスク）への配慮が必要。"
            )
        if inaction_days >= 2.0 and len(unresolved) > 0:
            reasons.append(
                f"初期対応経過：初回相談から {inaction_days:.1f}日間が経過しており、法第22条・第23条に基づく学校いじめ対策組織での組織的対応が求められます。"
            )
        if total_ev >= 2:
            reasons.append(
                f"継続記録：第三者証言 {witness_ev}件・音声証跡 {audio_ev}件を含む計 {total_ev}件の記録が時系列で保全済。"
            )

        if (sep_count + abs_count >= 1 and inaction_days >= 3.0) or (abs_count >= 1 and total_ev >= 3):
            risk_level = "critical"
            headline = "いじめ防止対策推進法 第28条『重大事態』該当リスクおよび第23条（組織的対応義務）に関する要請"
        elif sep_count + abs_count >= 1 or inaction_days >= 2.0 or total_ev >= 2:
            risk_level = "high"
            headline = "いじめ防止対策推進法 第22条・第23条に基づく学校いじめ対策組織での対応要請"
        elif total_ev >= 1:
            risk_level = "moderate"
            headline = "初期記録保全済（48時間以内の安全確保措置確認）"
        else:
            risk_level = "low"
            headline = "記録待機中"

        actions = [
            "本書面を学校長・教頭へ提出し、法第22条『学校いじめ対策組織』での事実確認および安全確保策の回答を依頼",
            "改善が確認できない場合、市区町村の教育委員会または法務局へ限定共有リンクを開示",
        ]
    else:
        primary_law = "労働施策総合推進法 第30条の2（雇用管理上の措置義務）・労働契約法 第5条（安全配慮義務）"
        if sep_count > 0 or abs_count > 0:
            reasons.append(
                f"就業への影響：退避勤務 {sep_count}件、休職・欠勤 {abs_count}件が発生しており、安全配慮義務上の速やかな環境調整が必要。"
            )
        if inaction_days >= 2.0 and len(unresolved) > 0:
            reasons.append(
                f"相談後経過：初回相談から {inaction_days:.1f}日間、具体的な事実調査・ライン分離措置が未完了。"
            )
        if total_ev >= 2:
            reasons.append(
                f"客観証跡：同僚証言 {witness_ev}件・音声証跡 {audio_ev}件を含む計 {total_ev}件がSHA-256保全済。"
            )

        if (sep_count + abs_count >= 1 and inaction_days >= 3.0) or (abs_count >= 1 and total_ev >= 2):
            risk_level = "critical"
            headline = "労働施策総合推進法 第30条の2および労働契約法 第5条（安全配慮義務）に基づく措置要請"
        elif sep_count + abs_count >= 1 or inaction_days >= 2.0 or total_ev >= 2:
            risk_level = "high"
            headline = "人事責任者・コンプライアンス窓口による事実調査および就業環境配慮要請"
        elif total_ev >= 1:
            risk_level = "moderate"
            headline = "初期記録保全済"
        else:
            risk_level = "low"
            headline = "記録待機中"

        actions = [
            "本書面を人事労務責任者へ提出し、事実確認および業務ライン分離を依頼",
            "対応が停滞する場合、都道府県労働局（総合労働相談コーナー）・労働基準監督署・弁護士へ相談",
        ]

    if not reasons:
        reasons.append("特記事項なし")

    return StatutoryRiskSummary(
        domain_mode=mode,
        total_evidence_count=total_ev,
        witness_evidence_count=witness_ev,
        audio_evidence_count=audio_ev,
        separate_room_count=sep_count,
        absent_count=abs_count,
        unresolved_report_count=len(unresolved),
        oldest_unresolved_reported_at=oldest_iso,
        inaction_seconds=inaction_seconds,
        inaction_days_float=inaction_days,
        risk_level=risk_level,
        primary_law_title=primary_law,
        statutory_alert_headline=headline,
        statutory_reasons=reasons,
        recommended_actions=actions,
    )


def _validate_token_param(raw_token: str) -> str:
    clean = raw_token.strip()
    if (
        not clean
        or len(clean) > 200
        or "\x00" in clean
        or ".." in clean
        or "/" in clean
        or "\\" in clean
        or any(ch.isspace() for ch in clean)
    ):
        raise HTTPException(status_code=404, detail="無効または存在しないリンクです。")
    return clean


def _validate_active_share_token(db: Session, token: str) -> ShareToken:
    clean_tok = _validate_token_param(token)
    share = db.query(ShareToken).filter(ShareToken.token == clean_tok).first()
    if not share:
        raise HTTPException(status_code=404, detail="無効または存在しない共有リンクです。")
    if share.is_revoked:
        raise HTTPException(status_code=403, detail="この共有リンクは作成者により無効化されています。")

    now = datetime.now(JST)
    try:
        exp_dt = datetime.fromisoformat(share.expires_at_iso)
        if exp_dt.tzinfo is None:
            exp_dt = exp_dt.replace(tzinfo=JST)
        if now > exp_dt:
            raise HTTPException(status_code=403, detail="この共有リンクは有効期限が切れています。")
    except ValueError:
        pass
    return share


# ==============================================================================
# PUBLIC ENDPOINTS (/health, /api/health, /api/auth/*, /api/share/{token})
# ==============================================================================
@app.get("/health")
@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "service": "& you API",
        "port": 8001,
        "environment": get_environment(),
    }


@app.get("/api/auth/config", response_model=AuthConfigOut)
def get_auth_config():
    return AuthConfigOut(
        google_client_id_configured=bool(get_google_client_id()),
        dev_login_enabled=is_dev_login_allowed(),
        environment=get_environment(),
    )


@app.post("/api/auth/google", response_model=AuthTokenOut)
def login_with_google(
    payload: GoogleLoginRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    security.check_rate_limit(request, scope="auth_google", max_requests=20, window_seconds=60)
    id_info = verify_google_credential(payload.credential)
    user, _ = get_or_create_user(
        db,
        google_sub=str(id_info["sub"]),
        email=str(id_info["email"]),
        name=str(id_info.get("name") or id_info["email"].split("@")[0]),
        picture=id_info.get("picture"),
    )
    token = create_access_token(user_id=user.id, email=user.email)
    return AuthTokenOut(access_token=token, user=user)


@app.post("/api/auth/dev-login", response_model=AuthTokenOut)
def dev_login(
    request: Request,
    payload: DevLoginRequest = DevLoginRequest(),
    db: Session = Depends(get_db),
):
    if not is_dev_login_allowed():
        raise HTTPException(
            status_code=403,
            detail="本番環境または GOOGLE_CLIENT_ID 設定済環境ではローカル開発ログインは無効化されています。",
        )
    security.check_rate_limit(request, scope="auth_dev", max_requests=30, window_seconds=60)

    clean_email = payload.email.strip().lower() or "demo@and-you.local"
    clean_name = payload.name.strip() or "ローカル確認用アカウント"
    user, _ = get_or_create_user(
        db,
        google_sub=f"dev:{clean_email}",
        email=clean_email,
        name=clean_name,
        picture=None,
    )

    # New users ALWAYS start with an empty production notebook (0 records).
    token = create_access_token(user_id=user.id, email=user.email)
    return AuthTokenOut(access_token=token, user=user)


@app.get("/api/auth/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@app.patch("/api/auth/me/settings", response_model=UserOut)
def update_my_settings(
    payload: UserSettingsUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    seed_schools_and_transparency_if_empty(db)
    clean_code = (payload.school_code or "").strip() or None
    if clean_code is not None:
        school = db.query(School).filter(School.school_code == clean_code).first()
        if not school:
            raise HTTPException(status_code=404, detail="指定された学校コードが見つかりません。")

    current_user.school_code = clean_code
    current_user.telemetry_opt_in = bool(payload.telemetry_opt_in)
    db.commit()
    db.refresh(current_user)

    sync_user_school_telemetry(db, current_user)
    return current_user


@app.post("/api/auth/accept-terms", response_model=UserOut)
def accept_terms_and_privacy(
    payload: AcceptTermsRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not payload.accepted:
        raise HTTPException(
            status_code=400,
            detail="利用規約・免責事項およびプライバシーポリシーへの同意チェックが必要です。",
        )
    if not current_user.terms_accepted_at:
        current_user.terms_accepted_at = (
            datetime.now(JST).replace(microsecond=0).isoformat()
        )
        db.commit()
        db.refresh(current_user)
    return current_user


@app.delete("/api/auth/account")
def delete_my_account_and_all_data(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    result = permanently_delete_user_and_all_data(db, current_user)
    resp = JSONResponse(
        status_code=200,
        content={
            "message": "アカウントとすべての記録・添付ファイルを完全に削除しました。",
            **result,
        },
    )
    for cookie_name in ("access_token", "token", "session", "auth_token"):
        resp.delete_cookie(key=cookie_name, path="/")
    return resp


def _get_user_total_storage_bytes(db: Session, user_id: int) -> int:
    total = (
        db.query(func.coalesce(func.sum(EvidenceRecord.attachment_size), 0))
        .filter(EvidenceRecord.user_id == user_id)
        .scalar()
    )
    return int(total or 0)


# ==============================================================================
# AUTHENTICATED & STRICTLY USER-ISOLATED ENDPOINTS
# ==============================================================================
@app.post("/api/ai/structure", response_model=AIStructureResponse)
def ai_structure_memo(
    payload: AIStructureRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    security.check_rate_limit(
        request,
        scope="ai_structure",
        max_requests=30,
        window_seconds=60,
        subject=f"user:{current_user.id}",
    )
    clean_text = payload.text.strip()
    if not clean_text:
        raise HTTPException(status_code=400, detail="整理するテキストを入力してください。")

    # Enforce per-user daily AI structuring quota (DAILY_AI_LIMIT, default 20/day in JST)
    today_jst = datetime.now(JST).strftime("%Y-%m-%d")
    daily_limit = security.get_daily_ai_limit()
    if current_user.ai_usage_date != today_jst:
        current_user.ai_usage_date = today_jst
        current_user.ai_usage_count = 0

    if (current_user.ai_usage_count or 0) >= daily_limit:
        raise HTTPException(
            status_code=429,
            detail=(
                f"本日のAI自動整理のご利用上限（1日{daily_limit}回まで）に達しました。"
                "明日になると再びご利用いただけます。お急ぎの場合は下の『自分で項目ごとに書く』からそのまま記録を残せます。"
            ),
        )

    current_user.ai_usage_count = (current_user.ai_usage_count or 0) + 1
    db.commit()

    structured = structure_free_text(
        text=clean_text,
        domain_mode=payload.domain_mode,
        client_now_iso=payload.client_now_iso,
    )

    gemini_persons = structured.pop("persons", None)
    overrides_raw = (
        [ov.model_dump() for ov in payload.person_overrides]
        if payload.person_overrides
        else None
    )
    safe_fact, safe_subj, safe_parties, detected_models = resolve_and_pseudonymize_for_user(
        db,
        user_id=current_user.id,
        domain_mode=payload.domain_mode,
        raw_input_text=clean_text,
        objective_fact=structured.get("objective_fact", ""),
        subjective_note=structured.get("subjective_note", ""),
        involved_parties=structured.get("involved_parties", ""),
        gemini_person_candidates=gemini_persons if isinstance(gemini_persons, list) else None,
        person_overrides=overrides_raw,
    )

    structured["objective_fact"] = safe_fact
    structured["subjective_note"] = safe_subj
    structured["involved_parties"] = safe_parties
    structured["detected_persons"] = [
        DetectedPersonOut.model_validate(p) for p in detected_models
    ]
    return structured


# ==============================================================================
# PERSON ALIAS CRUD ENDPOINTS (STRICTLY USER-ISOLATED & FERNET-ENCRYPTED AT REST)
# ==============================================================================
def _serialize_person_alias_for_owner(pa: PersonAlias) -> PersonAliasOut:
    return PersonAliasOut(
        id=pa.id,
        user_id=pa.user_id,
        real_name=security.decrypt_real_name(pa.real_name),
        alias_label=pa.alias_label,
        role=pa.role,
        created_at=pa.created_at,
    )


@app.get("/api/persons", response_model=List[PersonAliasOut])
def list_person_aliases(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(PersonAlias)
        .filter(PersonAlias.user_id == current_user.id)
        .order_by(PersonAlias.id.asc())
        .all()
    )
    return [_serialize_person_alias_for_owner(r) for r in rows]


@app.post("/api/persons", response_model=PersonAliasOut)
def create_person_alias(
    payload: PersonAliasCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    clean_real = payload.real_name.strip()
    if not clean_real:
        raise HTTPException(status_code=400, detail="本名・呼び名を入力してください。")

    user_rows = (
        db.query(PersonAlias)
        .filter(PersonAlias.user_id == current_user.id)
        .order_by(PersonAlias.id.asc())
        .all()
    )
    existing = next(
        (r for r in user_rows if security.decrypt_real_name(r.real_name) == clean_real),
        None,
    )
    if existing:
        if payload.alias_label.strip():
            existing.alias_label = payload.alias_label.strip()
        existing.role = payload.role
        db.commit()
        db.refresh(existing)
        return _serialize_person_alias_for_owner(existing)

    used_labels = {r.alias_label for r in user_rows}
    final_label = payload.alias_label.strip() or generate_next_alias_label(
        used_labels, payload.role, "school"
    )
    now_iso = datetime.now(JST).replace(microsecond=0).isoformat()

    pa = PersonAlias(
        user_id=current_user.id,
        real_name=security.encrypt_real_name(clean_real),
        alias_label=final_label,
        role=payload.role,
        created_at=now_iso,
    )
    db.add(pa)
    db.commit()
    db.refresh(pa)
    return _serialize_person_alias_for_owner(pa)


@app.patch("/api/persons/{person_id}", response_model=PersonAliasOut)
def update_person_alias(
    person_id: int,
    payload: PersonAliasUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    pa = db.query(PersonAlias).filter(PersonAlias.id == person_id).first()
    if not pa:
        raise HTTPException(status_code=404, detail="対象の人物登録が見つかりません。")
    if pa.user_id != current_user.id:
        raise HTTPException(
            status_code=403,
            detail="他のユーザーの人物仮名リストにはアクセスできません。",
        )

    if payload.real_name is not None and payload.real_name.strip():
        pa.real_name = security.encrypt_real_name(payload.real_name.strip())
    if payload.alias_label is not None and payload.alias_label.strip():
        pa.alias_label = payload.alias_label.strip()
    if payload.role is not None:
        pa.role = payload.role

    db.commit()
    db.refresh(pa)
    return _serialize_person_alias_for_owner(pa)


@app.delete("/api/persons/{person_id}")
def delete_person_alias(
    person_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    pa = db.query(PersonAlias).filter(PersonAlias.id == person_id).first()
    if not pa:
        raise HTTPException(status_code=404, detail="対象の人物登録が見つかりません。")
    if pa.user_id != current_user.id:
        raise HTTPException(
            status_code=403,
            detail="他のユーザーの人物仮名リストにはアクセスできません。",
        )
    db.delete(pa)
    db.commit()
    return {"deleted": True, "id": person_id}


@app.get("/api/samples/showcase")
def get_readonly_sample_showcase(
    mode: str = Query(default="school", pattern="^(school|workplace)$"),
):
    """Read-only sample showcase data. Never writes to SQLite or mixes into any user's records."""
    return build_readonly_sample_showcase(mode)


@app.delete("/api/records/clear-all")
def clear_all_my_records(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Delete ONLY `current_user.id`'s production notebook records, reports, aliases, and links."""
    result = clear_all_records_for_user(db, current_user.id)
    sync_user_school_telemetry(db, current_user)
    return {
        "message": "あなたの記録・相談メモ・仮名リストをすべて空にしました。",
        **result,
    }


@app.post("/api/demo/seed")
def reset_and_seed_demo_for_current_user(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    result = seed_demo_data_for_user(db, current_user.id)
    sync_user_school_telemetry(db, current_user)
    return {
        "message": "あなたのアカウント領域にサンプルデータを読み込みました。",
        **result,
    }


@app.get("/api/evidence", response_model=List[EvidenceRecordOut])
def list_evidence(
    mode: str = Query(default="school", pattern="^(school|workplace)$"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(EvidenceRecord)
        .filter(
            EvidenceRecord.user_id == current_user.id,
            EvidenceRecord.domain_mode == mode,
        )
        .order_by(EvidenceRecord.sequence_no.asc(), EvidenceRecord.id.asc())
        .all()
    )


@app.post("/api/evidence", response_model=EvidenceRecordOut)
async def create_evidence(
    domain_mode: str = Form(default="school"),
    source_type: str = Form(default="vault_log"),
    occurred_at: str = Form(...),
    location: str = Form(...),
    reporter_role: str = Form(default="victim"),
    involved_parties: str = Form(default=""),
    objective_fact: str = Form(...),
    subjective_note: str = Form(default=""),
    attendance_status: str = Form(default="normal"),
    peak_decibel: Optional[float] = Form(default=None),
    buffer_seconds: Optional[int] = Form(default=None),
    attachment: Optional[UploadFile] = File(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if domain_mode not in ("school", "workplace"):
        raise HTTPException(status_code=400, detail="不正なモード指定です。")
    if source_type not in ("vault_log", "sentry_manual", "sentry_decibel"):
        raise HTTPException(status_code=400, detail="不正な記録ソース種別です。")
    if reporter_role not in ("victim", "witness_peer", "staff_witness", "guardian"):
        raise HTTPException(status_code=400, detail="不正な記録者区分です。")
    if attendance_status not in ("normal", "separate_room", "absent"):
        raise HTTPException(status_code=400, detail="不正な登校・出勤ステータスです。")

    clean_fact = objective_fact.strip()
    clean_loc = location.strip()
    if not clean_fact or not clean_loc:
        raise HTTPException(status_code=400, detail="発生場所と記録内容は必須項目です。")

    upload_meta = None
    if attachment is not None and attachment.filename:
        used_bytes = _get_user_total_storage_bytes(db, current_user.id)
        upload_meta = await security.validate_and_store_upload(
            attachment,
            current_user_used_bytes=used_bytes,
        )

    last_record = (
        db.query(EvidenceRecord)
        .filter(
            EvidenceRecord.user_id == current_user.id,
            EvidenceRecord.domain_mode == domain_mode,
        )
        .order_by(EvidenceRecord.sequence_no.desc(), EvidenceRecord.id.desc())
        .first()
    )
    prev_hash = last_record.current_hash if last_record else security.GENESIS_HASH
    next_seq = (last_record.sequence_no + 1) if last_record else 1

    recorded_at_iso = datetime.now(JST).replace(microsecond=0).isoformat()
    clean_fact, clean_subj, clean_parties = mask_known_aliases_in_manual_entry(
        db,
        user_id=current_user.id,
        objective_fact=clean_fact,
        subjective_note=subjective_note.strip(),
        involved_parties=involved_parties.strip(),
    )
    file_sha256 = upload_meta["file_sha256"] if upload_meta else None

    current_hash = security.compute_evidence_hash(
        user_id=current_user.id,
        prev_hash=prev_hash,
        recorded_at_iso=recorded_at_iso,
        domain_mode=domain_mode,
        occurred_at=occurred_at.strip(),
        location=clean_loc,
        reporter_role=reporter_role,
        involved_parties=clean_parties,
        objective_fact=clean_fact,
        subjective_note=clean_subj,
        attendance_status=attendance_status,
        source_type=source_type,
        file_sha256=file_sha256,
    )

    new_rec = EvidenceRecord(
        user_id=current_user.id,
        sequence_no=next_seq,
        domain_mode=domain_mode,
        source_type=source_type,
        recorded_at_iso=recorded_at_iso,
        occurred_at=occurred_at.strip(),
        location=clean_loc,
        reporter_role=reporter_role,
        involved_parties=clean_parties,
        objective_fact=clean_fact,
        subjective_note=clean_subj,
        attendance_status=attendance_status,
        peak_decibel=peak_decibel,
        buffer_seconds=buffer_seconds,
        attachment_original_name=upload_meta["original_name"] if upload_meta else None,
        attachment_stored_name=upload_meta["stored_name"] if upload_meta else None,
        attachment_mime=upload_meta["mime"] if upload_meta else None,
        attachment_size=upload_meta["size"] if upload_meta else None,
        file_sha256=file_sha256,
        exif_stripped=upload_meta["exif_stripped"] if upload_meta else False,
        prev_hash=prev_hash,
        current_hash=current_hash,
    )
    db.add(new_rec)
    db.commit()
    db.refresh(new_rec)
    sync_user_school_telemetry(db, current_user)
    return new_rec


@app.delete("/api/evidence/{record_id}")
def delete_evidence(
    record_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rec = db.query(EvidenceRecord).filter(EvidenceRecord.id == record_id).first()
    if not rec:
        raise HTTPException(status_code=404, detail="記録が見つかりません。")
    if rec.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="他のユーザーの記録にはアクセスできません。")

    target_mode = rec.domain_mode
    if rec.attachment_stored_name:
        try:
            fpath = security.resolve_safe_storage_file(rec.attachment_stored_name)
            fpath.unlink(missing_ok=True)
        except Exception:
            pass

    db.delete(rec)
    db.flush()

    # Re-sequence and re-link the user's independent hash chain cleanly
    remaining = (
        db.query(EvidenceRecord)
        .filter(
            EvidenceRecord.user_id == current_user.id,
            EvidenceRecord.domain_mode == target_mode,
        )
        .order_by(EvidenceRecord.sequence_no.asc(), EvidenceRecord.id.asc())
        .all()
    )
    prev_h = security.GENESIS_HASH
    for idx, item in enumerate(remaining, start=1):
        item.sequence_no = idx
        item.prev_hash = prev_h
        item.current_hash = security.compute_evidence_hash(
            user_id=item.user_id,
            prev_hash=prev_h,
            recorded_at_iso=item.recorded_at_iso,
            domain_mode=item.domain_mode,
            occurred_at=item.occurred_at,
            location=item.location,
            reporter_role=item.reporter_role,
            involved_parties=item.involved_parties,
            objective_fact=item.objective_fact,
            subjective_note=item.subjective_note,
            attendance_status=item.attendance_status,
            source_type=item.source_type,
            file_sha256=item.file_sha256,
            record_type=item.record_type,
        )
        prev_h = item.current_hash

    db.commit()
    return {"deleted": True, "id": record_id}


@app.get("/api/evidence/verify-chain", response_model=ChainVerificationOut)
def verify_evidence_chain(
    mode: str = Query(default="school", pattern="^(school|workplace)$"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _verify_chain_for_user(db, current_user.id, mode)


@app.get("/api/files/{stored_name:path}")
def get_evidence_file(
    stored_name: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    security.validate_stored_filename_format(stored_name)
    owner_rec = (
        db.query(EvidenceRecord)
        .filter(EvidenceRecord.attachment_stored_name == stored_name)
        .first()
    )
    if not owner_rec:
        raise HTTPException(status_code=404, detail="証跡ファイルが見つかりません。")
    if owner_rec.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="他のユーザーの証跡ファイルにはアクセスできません。")

    fpath = security.resolve_safe_storage_file(stored_name)
    ext = fpath.suffix.lower()
    media_type = security.ALLOWED_EXTENSIONS.get(ext, "application/octet-stream")
    return FileResponse(
        path=fpath,
        media_type=media_type,
        headers={
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        },
    )


@app.get("/api/org-reports", response_model=List[OrganizationReportOut])
def list_org_reports(
    mode: str = Query(default="school", pattern="^(school|workplace)$"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(OrganizationReport)
        .filter(
            OrganizationReport.user_id == current_user.id,
            OrganizationReport.domain_mode == mode,
        )
        .order_by(OrganizationReport.reported_at_iso.asc(), OrganizationReport.id.asc())
        .all()
    )


@app.post("/api/org-reports", response_model=OrganizationReportOut)
def create_org_report(
    payload: OrganizationReportCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        parsed_dt = datetime.fromisoformat(payload.reported_at_iso)
        if parsed_dt.tzinfo is None:
            parsed_dt = parsed_dt.replace(tzinfo=JST)
        normalized_iso = parsed_dt.isoformat()
    except ValueError:
        normalized_iso = datetime.now(JST).replace(microsecond=0).isoformat()

    responded_iso = (
        datetime.now(JST).replace(microsecond=0).isoformat()
        if payload.response_status in ("guided", "escalated", "resolved")
        else None
    )
    r_hash = security.compute_org_report_hash(
        domain_mode=payload.domain_mode,
        reported_at_iso=normalized_iso,
        reported_to=payload.reported_to.strip(),
        report_method=payload.report_method.strip(),
        report_summary=payload.report_summary.strip(),
        response_status=payload.response_status,
        response_note=payload.response_note.strip(),
    )
    rep = OrganizationReport(
        user_id=current_user.id,
        domain_mode=payload.domain_mode,
        reported_at_iso=normalized_iso,
        reported_to=payload.reported_to.strip(),
        report_method=payload.report_method.strip(),
        report_summary=payload.report_summary.strip(),
        response_status=payload.response_status,
        response_note=payload.response_note.strip(),
        responded_at_iso=responded_iso,
        record_hash=r_hash,
    )
    db.add(rep)
    db.commit()
    db.refresh(rep)
    sync_user_school_telemetry(db, current_user)
    return rep


@app.patch("/api/org-reports/{report_id}", response_model=OrganizationReportOut)
def update_org_report_status(
    report_id: int,
    payload: OrganizationReportStatusUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rep = db.query(OrganizationReport).filter(OrganizationReport.id == report_id).first()
    if not rep:
        raise HTTPException(status_code=404, detail="対象の相談履歴が見つかりません。")
    if rep.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="他のユーザーの相談履歴にはアクセスできません。")

    rep.response_status = payload.response_status
    rep.response_note = payload.response_note.strip()
    if payload.response_status in ("guided", "escalated", "resolved"):
        rep.responded_at_iso = datetime.now(JST).replace(microsecond=0).isoformat()
    else:
        rep.responded_at_iso = None

    rep.record_hash = security.compute_org_report_hash(
        domain_mode=rep.domain_mode,
        reported_at_iso=rep.reported_at_iso,
        reported_to=rep.reported_to,
        report_method=rep.report_method,
        report_summary=rep.report_summary,
        response_status=rep.response_status,
        response_note=rep.response_note,
    )
    db.commit()
    db.refresh(rep)
    sync_user_school_telemetry(db, current_user)
    return rep


@app.get("/api/analytics/risk", response_model=StatutoryRiskSummary)
def get_statutory_risk(
    mode: str = Query(default="school", pattern="^(school|workplace)$"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _compute_risk_for_user(db, current_user.id, mode)


@app.get("/api/shares", response_model=List[ShareTokenOut])
def list_share_tokens(
    mode: str = Query(default="school", pattern="^(school|workplace)$"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(ShareToken)
        .filter(
            ShareToken.user_id == current_user.id,
            ShareToken.domain_mode == mode,
        )
        .order_by(ShareToken.id.desc())
        .all()
    )


@app.post("/api/shares", response_model=ShareTokenOut)
def create_share_token(
    payload: ShareTokenCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    now = datetime.now(JST).replace(microsecond=0)
    expires = now + timedelta(hours=payload.expires_hours)
    token_str = f"vfy_{secrets.token_urlsafe(32)}"
    share = ShareToken(
        user_id=current_user.id,
        token=token_str,
        domain_mode=payload.domain_mode,
        recipient_label=payload.recipient_label.strip(),
        purpose=payload.purpose.strip(),
        created_at_iso=now.isoformat(),
        expires_at_iso=expires.isoformat(),
        is_revoked=False,
        access_count=0,
    )
    db.add(share)
    db.commit()
    db.refresh(share)
    return share


@app.post("/api/shares/{share_id}/revoke", response_model=ShareTokenOut)
def revoke_share_token(
    share_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    share = db.query(ShareToken).filter(ShareToken.id == share_id).first()
    if not share:
        raise HTTPException(status_code=404, detail="共有リンクが見つかりません。")
    if share.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="他のユーザーの共有リンクは操作できません。")
    share.is_revoked = True
    db.commit()
    db.refresh(share)
    return share


@app.get("/api/safe-index", response_model=List[CertifiedOrganizationOut])
def list_safe_index_organizations(
    mode: str = Query(default="school", pattern="^(school|workplace)$"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _ = current_user
    seed_certified_organizations_if_empty(db)
    return (
        db.query(CertifiedOrganization)
        .filter(CertifiedOrganization.domain_mode == mode)
        .order_by(CertifiedOrganization.avg_initial_response_hours.asc())
        .all()
    )


# ==============================================================================
# SCHOOL TRANSPARENCY INDEX & COMMUNITY NOTES BRIDGING AUDIT ENDPOINTS
# ==============================================================================
@app.get("/api/schools", response_model=List[SchoolListItemOut])
def search_schools(
    q: str = Query(default="", max_length=120),
    school_type: str = Query(default="", max_length=40),
    prefecture: str = Query(default="", max_length=40),
    db: Session = Depends(get_db),
):
    seed_schools_and_transparency_if_empty(db)
    query = db.query(School)

    clean_q = q.strip()
    if clean_q:
        like_pat = f"%{clean_q}%"
        query = query.filter(
            or_(
                School.name.like(like_pat),
                School.municipality.like(like_pat),
                School.prefecture.like(like_pat),
                School.school_code.like(like_pat),
            )
        )
    if school_type.strip():
        query = query.filter(School.school_type == school_type.strip())
    if prefecture.strip():
        query = query.filter(School.prefecture == prefecture.strip())

    schools = query.order_by(School.prefecture.asc(), School.school_code.asc()).all()
    results: List[SchoolListItemOut] = []

    for s in schools:
        telem = aggregate_school_telemetry(db, s.school_code)
        action_cnt = (
            db.query(SchoolOfficialAction)
            .filter(
                SchoolOfficialAction.school_code == s.school_code,
                SchoolOfficialAction.is_verified.is_(True),
            )
            .count()
        )
        pub_note_cnt = (
            db.query(CommunityNote)
            .filter(
                CommunityNote.school_code == s.school_code,
                CommunityNote.status == "published",
            )
            .count()
        )
        results.append(
            SchoolListItemOut(
                school=SchoolBaseOut.model_validate(s),
                telemetry=SchoolTelemetrySummaryOut(**telem),
                official_action_count=action_cnt,
                published_note_count=pub_note_cnt,
            )
        )
    return results


@app.get("/api/schools/{school_code}", response_model=SchoolDetailOut)
def get_school_transparency_detail(school_code: str, db: Session = Depends(get_db)):
    seed_schools_and_transparency_if_empty(db)
    school = db.query(School).filter(School.school_code == school_code.strip()).first()
    if not school:
        raise HTTPException(status_code=404, detail="指定された学校が見つかりません。")

    telem = aggregate_school_telemetry(db, school.school_code)
    official_actions = (
        db.query(SchoolOfficialAction)
        .filter(
            SchoolOfficialAction.school_code == school.school_code,
            SchoolOfficialAction.is_verified.is_(True),
        )
        .order_by(SchoolOfficialAction.published_at_iso.desc())
        .all()
    )
    published_notes = (
        db.query(CommunityNote)
        .filter(
            CommunityNote.school_code == school.school_code,
            CommunityNote.status == "published",
        )
        .order_by(CommunityNote.bridging_score.desc(), CommunityNote.id.desc())
        .all()
    )

    return SchoolDetailOut(
        school=SchoolBaseOut.model_validate(school),
        telemetry=SchoolTelemetrySummaryOut(**telem),
        official_actions=official_actions,
        published_notes=published_notes,
    )


@app.get("/api/schools/{school_code}/pending-notes", response_model=List[CommunityNoteOut])
def list_pending_community_notes(
    school_code: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _ = current_user
    school = db.query(School).filter(School.school_code == school_code.strip()).first()
    if not school:
        raise HTTPException(status_code=404, detail="指定された学校が見つかりません。")

    return (
        db.query(CommunityNote)
        .filter(
            CommunityNote.school_code == school.school_code,
            CommunityNote.status == "pending",
        )
        .order_by(CommunityNote.id.desc())
        .all()
    )


@app.post("/api/schools/{school_code}/notes", response_model=CommunityNoteOut)
def create_community_note(
    school_code: str,
    payload: CommunityNoteCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    school = db.query(School).filter(School.school_code == school_code.strip()).first()
    if not school:
        raise HTTPException(status_code=404, detail="指定された学校が見つかりません。")

    clean_body = validate_community_note_body(payload.note_body)
    now_iso = datetime.now(JST).replace(microsecond=0).isoformat()

    note = CommunityNote(
        school_code=school.school_code,
        author_user_id=current_user.id,
        author_stance=payload.author_stance,
        note_body=clean_body,
        status="pending",
        bridging_score=0.0,
        parent_helpful_count=0,
        educator_helpful_count=0,
        not_helpful_count=0,
        created_at_iso=now_iso,
    )
    db.add(note)
    db.commit()
    db.refresh(note)
    return note


@app.post(
    "/api/schools/{school_code}/notes/{note_id}/vote",
    response_model=CommunityNoteOut,
)
def vote_community_note(
    school_code: str,
    note_id: int,
    payload: CommunityNoteVoteRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    note = (
        db.query(CommunityNote)
        .filter(
            CommunityNote.id == note_id,
            CommunityNote.school_code == school_code.strip(),
        )
        .first()
    )
    if not note:
        raise HTTPException(status_code=404, detail="対象のコミュニティノートが見つかりません。")

    now_iso = datetime.now(JST).replace(microsecond=0).isoformat()
    existing_vote = (
        db.query(NoteVote)
        .filter(
            NoteVote.note_id == note.id,
            NoteVote.voter_user_id == current_user.id,
        )
        .first()
    )
    if existing_vote:
        existing_vote.vote = payload.vote
        existing_vote.stance = payload.stance
        existing_vote.created_at_iso = now_iso
    else:
        db.add(
            NoteVote(
                note_id=note.id,
                voter_user_id=current_user.id,
                stance=payload.stance,
                vote=payload.vote,
                created_at_iso=now_iso,
            )
        )
    db.flush()
    return recompute_note_bridging_status(db, note)


@app.post(
    "/api/schools/{school_code}/official-actions",
    response_model=SchoolOfficialActionOut,
)
def create_school_official_action(
    school_code: str,
    payload: SchoolOfficialActionCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _ = current_user
    school = db.query(School).filter(School.school_code == school_code.strip()).first()
    if not school:
        raise HTTPException(status_code=404, detail="指定された学校が見つかりません。")

    clean_body = validate_community_note_body(payload.action_body)
    now_iso = datetime.now(JST).replace(microsecond=0).isoformat()
    action = SchoolOfficialAction(
        school_code=school.school_code,
        title=payload.title.strip(),
        action_body=clean_body,
        department_name=payload.department_name.strip() or "学校いじめ対策委員会",
        published_at_iso=now_iso,
        is_verified=True,
    )
    db.add(action)
    db.commit()
    db.refresh(action)
    return action


# ==============================================================================
# PATTERN A: WITNESS INVITE LINK ENDPOINTS (当事者 -> 信頼できる保護者)
# ==============================================================================
def _is_iso_expired(expires_iso: str) -> bool:
    now = datetime.now(JST)
    try:
        exp_dt = datetime.fromisoformat(expires_iso)
        if exp_dt.tzinfo is None:
            exp_dt = exp_dt.replace(tzinfo=JST)
        return now > exp_dt
    except ValueError:
        return False


@app.get("/api/witness/invites", response_model=List[WitnessInviteOut])
def list_witness_invites(
    mode: str = Query(default="school", pattern="^(school|workplace)$"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(WitnessInviteToken)
        .filter(
            WitnessInviteToken.owner_user_id == current_user.id,
            WitnessInviteToken.domain_mode == mode,
        )
        .order_by(WitnessInviteToken.id.desc())
        .all()
    )


@app.post("/api/witness/invites", response_model=WitnessInviteOut)
def create_witness_invite(
    payload: WitnessInviteCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    now = datetime.now(JST).replace(microsecond=0)
    expires = now + timedelta(hours=payload.expires_hours)
    token_str = f"wit_{secrets.token_urlsafe(32)}"
    inv = WitnessInviteToken(
        token=token_str,
        owner_user_id=current_user.id,
        domain_mode=payload.domain_mode,
        label=payload.label.strip(),
        expires_at=expires.isoformat(),
        is_used=False,
        used_at=None,
        created_at=now.isoformat(),
    )
    db.add(inv)
    db.commit()
    db.refresh(inv)
    return inv


@app.get("/api/witness/invites/{token}", response_model=WitnessInvitePublicInfoOut)
def get_witness_invite_public_info(
    token: str,
    request: Request,
    db: Session = Depends(get_db),
):
    security.check_rate_limit(
        request, scope="witness_invite_info", max_requests=30, window_seconds=60
    )
    clean_tok = _validate_token_param(token)
    inv = (
        db.query(WitnessInviteToken)
        .filter(WitnessInviteToken.token == clean_tok)
        .first()
    )
    if not inv:
        raise HTTPException(status_code=404, detail="このリンクは見つかりません。")

    expired = _is_iso_expired(inv.expires_at)
    is_valid = (not inv.is_used) and (not expired)
    if not is_valid:
        # Strict privacy: NEVER leak recipient label or context on expired or already-used tokens
        return WitnessInvitePublicInfoOut(
            is_valid=False,
            is_used=inv.is_used,
            is_expired=expired,
            domain_mode="school",
            label="",
            gentle_message="",
        )

    return WitnessInvitePublicInfoOut(
        is_valid=True,
        is_used=False,
        is_expired=False,
        domain_mode=inv.domain_mode,
        label=inv.label,
        gentle_message=(
            "お子さまから聞いたことや見かけた出来事があれば、わかる範囲でそっと教えてください。"
            "送信された内容は、依頼されたご家庭の非公開ノートにだけ安全に届きます。"
        ),
    )


@app.post("/api/witness/invites/{token}/submit")
def submit_witness_invite_memo(
    token: str,
    payload: WitnessInviteSubmitRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    security.check_rate_limit(
        request, scope="witness_invite_submit", max_requests=12, window_seconds=60
    )
    clean_tok = _validate_token_param(token)
    inv = (
        db.query(WitnessInviteToken)
        .filter(WitnessInviteToken.token == clean_tok)
        .first()
    )
    if not inv:
        raise HTTPException(status_code=404, detail="このリンクは見つかりません。")
    if inv.is_used:
        raise HTTPException(
            status_code=403,
            detail="この目撃メモリンクはすでに送信済みのため使用できません。",
        )
    if _is_iso_expired(inv.expires_at):
        raise HTTPException(status_code=403, detail="このリンクの有効期限が切れています。")

    clean_fact = payload.fact_text.strip()
    clean_loc = payload.location.strip()
    if not clean_fact or not clean_loc:
        raise HTTPException(status_code=400, detail="場所と出来事のメモを入力してください。")

    witness_display = payload.witness_name.strip() or inv.label
    parties_str = f"目撃協力：{witness_display}"
    rec_type = "第三者証言（目撃フォロー）"

    last_rec = (
        db.query(EvidenceRecord)
        .filter(
            EvidenceRecord.user_id == inv.owner_user_id,
            EvidenceRecord.domain_mode == inv.domain_mode,
        )
        .order_by(EvidenceRecord.sequence_no.desc(), EvidenceRecord.id.desc())
        .first()
    )
    prev_hash = last_rec.current_hash if last_rec else security.GENESIS_HASH
    next_seq = (last_rec.sequence_no + 1) if last_rec else 1
    now_iso = datetime.now(JST).replace(microsecond=0).isoformat()

    curr_hash = security.compute_evidence_hash(
        user_id=inv.owner_user_id,
        prev_hash=prev_hash,
        recorded_at_iso=now_iso,
        domain_mode=inv.domain_mode,
        occurred_at=payload.occurred_at.strip(),
        location=clean_loc,
        reporter_role="witness_peer",
        involved_parties=parties_str,
        objective_fact=clean_fact,
        subjective_note="",
        attendance_status="normal",
        source_type="vault_log",
        file_sha256=None,
        record_type=rec_type,
    )

    new_rec = EvidenceRecord(
        user_id=inv.owner_user_id,
        sequence_no=next_seq,
        domain_mode=inv.domain_mode,
        source_type="vault_log",
        record_type=rec_type,
        recorded_at_iso=now_iso,
        occurred_at=payload.occurred_at.strip(),
        location=clean_loc,
        reporter_role="witness_peer",
        involved_parties=parties_str,
        objective_fact=clean_fact,
        subjective_note="",
        attendance_status="normal",
        prev_hash=prev_hash,
        current_hash=curr_hash,
    )
    inv.is_used = True
    inv.used_at = now_iso
    db.add(new_rec)
    db.commit()

    return {
        "submitted": True,
        "message": "あたたかいご協力ありがとうございます。記録は安全に届きました",
    }


# ==============================================================================
# PATTERN B: RECORD HANDOFF BATON LINK ENDPOINTS (友達の親 -> 当事者の親)
# ==============================================================================
def _serialize_handoff_token(h: RecordHandoffToken) -> HandoffTokenOut:
    try:
        ids = json.loads(h.record_ids_json)
        cnt = len(ids) if isinstance(ids, list) else 0
    except Exception:
        cnt = 0
    return HandoffTokenOut(
        id=h.id,
        token=h.token,
        domain_mode=h.domain_mode,
        record_count=cnt,
        message=h.message,
        expires_at=h.expires_at,
        is_claimed=h.claimed_by_user_id is not None,
        claimed_at=h.claimed_at,
        created_at=h.created_at,
    )


@app.get("/api/handoff", response_model=List[HandoffTokenOut])
def list_my_handoff_tokens(
    mode: str = Query(default="school", pattern="^(school|workplace)$"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(RecordHandoffToken)
        .filter(
            RecordHandoffToken.source_user_id == current_user.id,
            RecordHandoffToken.domain_mode == mode,
        )
        .order_by(RecordHandoffToken.id.desc())
        .all()
    )
    return [_serialize_handoff_token(r) for r in rows]


@app.post("/api/handoff/create", response_model=HandoffTokenOut)
def create_record_handoff(
    payload: HandoffCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    unique_ids = list(dict.fromkeys(payload.record_ids))
    owned_records = (
        db.query(EvidenceRecord)
        .filter(EvidenceRecord.id.in_(unique_ids))
        .all()
    )
    if len(owned_records) != len(unique_ids):
        raise HTTPException(status_code=404, detail="指定された記録の一部が見つかりません。")
    for rec in owned_records:
        if rec.user_id != current_user.id:
            raise HTTPException(status_code=403, detail="他のユーザーの記録は引き継ぎリンクに含められません。")

    now = datetime.now(JST).replace(microsecond=0)
    expires = now + timedelta(hours=payload.expires_hours)
    token_str = f"baton_{secrets.token_urlsafe(32)}"

    handoff = RecordHandoffToken(
        token=token_str,
        source_user_id=current_user.id,
        domain_mode=payload.domain_mode,
        record_ids_json=json.dumps(unique_ids),
        message=payload.message.strip(),
        expires_at=expires.isoformat(),
        claimed_by_user_id=None,
        claimed_at=None,
        created_at=now.isoformat(),
    )
    db.add(handoff)
    db.commit()
    db.refresh(handoff)
    return _serialize_handoff_token(handoff)


@app.get("/api/handoff/{token}", response_model=HandoffPublicPreviewOut)
def get_handoff_public_preview(
    token: str,
    request: Request,
    db: Session = Depends(get_db),
):
    security.check_rate_limit(
        request, scope="handoff_preview", max_requests=30, window_seconds=60
    )
    clean_tok = _validate_token_param(token)
    handoff = (
        db.query(RecordHandoffToken)
        .filter(RecordHandoffToken.token == clean_tok)
        .first()
    )
    if not handoff:
        raise HTTPException(status_code=404, detail="この引き継ぎリンクは見つかりません。")

    expired = _is_iso_expired(handoff.expires_at)
    claimed = handoff.claimed_by_user_id is not None
    is_valid = (not claimed) and (not expired)
    if not is_valid:
        return HandoffPublicPreviewOut(
            is_valid=False,
            is_claimed=claimed,
            is_expired=expired,
            domain_mode="school",
            record_count=0,
            message="",
            expires_at="",
        )

    try:
        ids = json.loads(handoff.record_ids_json)
        cnt = len(ids) if isinstance(ids, list) else 0
    except Exception:
        cnt = 0

    return HandoffPublicPreviewOut(
        is_valid=True,
        is_claimed=False,
        is_expired=False,
        domain_mode=handoff.domain_mode,
        record_count=cnt,
        message=handoff.message,
        expires_at=handoff.expires_at,
    )


@app.post("/api/handoff/{token}/claim", response_model=HandoffClaimResultOut)
def claim_record_handoff(
    token: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    clean_tok = _validate_token_param(token)
    handoff = (
        db.query(RecordHandoffToken)
        .filter(RecordHandoffToken.token == clean_tok)
        .first()
    )
    if not handoff:
        raise HTTPException(status_code=404, detail="この引き継ぎリンクは見つかりません。")
    if handoff.claimed_by_user_id is not None:
        raise HTTPException(
            status_code=403,
            detail="このバトンリンクはすでに取り込み済みのため使用できません。",
        )
    if _is_iso_expired(handoff.expires_at):
        raise HTTPException(status_code=403, detail="このバトンリンクの有効期限が切れています。")
    if handoff.source_user_id == current_user.id:
        raise HTTPException(
            status_code=400,
            detail="ご自身が作成したバトンリンクです。受け取るご家族のアカウントでログインして開いてください。",
        )

    try:
        rec_ids = json.loads(handoff.record_ids_json)
    except Exception as exc:
        raise HTTPException(status_code=400, detail="引き継ぎデータが不正です。") from exc

    source_records = (
        db.query(EvidenceRecord)
        .filter(
            EvidenceRecord.id.in_(rec_ids),
            EvidenceRecord.user_id == handoff.source_user_id,
        )
        .order_by(EvidenceRecord.sequence_no.asc(), EvidenceRecord.id.asc())
        .all()
    )
    if not source_records:
        raise HTTPException(status_code=404, detail="引き継ぎ元の記録が見つかりませんでした。")

    incoming_attachment_bytes = sum(
        int(sr.attachment_size or 0)
        for sr in source_records
        if sr.attachment_stored_name
    )
    if incoming_attachment_bytes > 0:
        used_bytes = _get_user_total_storage_bytes(db, current_user.id)
        max_user_bytes, max_user_mb = security.get_max_user_storage_bytes()
        if used_bytes + incoming_attachment_bytes > max_user_bytes:
            max_disp = (
                f"{int(max_user_mb)}"
                if max_user_mb.is_integer()
                else f"{max_user_mb:.1f}"
            )
            raise HTTPException(
                status_code=413,
                detail=(
                    f"1アカウントあたりの保存容量上限（合計 {max_disp}MB まで）を超えるため、"
                    "添付ファイル付きのバトンを取り込めません。不要な記録を削除してからお試しください。"
                ),
            )

    last_rec = (
        db.query(EvidenceRecord)
        .filter(
            EvidenceRecord.user_id == current_user.id,
            EvidenceRecord.domain_mode == handoff.domain_mode,
        )
        .order_by(EvidenceRecord.sequence_no.desc(), EvidenceRecord.id.desc())
        .first()
    )
    prev_hash = last_rec.current_hash if last_rec else security.GENESIS_HASH
    next_seq = (last_rec.sequence_no + 1) if last_rec else 1
    now_iso = datetime.now(JST).replace(microsecond=0).isoformat()
    rec_type = "友人保護者からの引き継ぎ証言"

    for src in source_records:
        copied_stored_name: Optional[str] = None
        if src.attachment_stored_name:
            try:
                orig_path = security.resolve_safe_storage_file(src.attachment_stored_name)
                ext = Path(src.attachment_stored_name).suffix.lower()
                copied_stored_name = f"{uuid.uuid4().hex}{ext}"
                (security.STORAGE_DIR / copied_stored_name).write_bytes(orig_path.read_bytes())
            except Exception:
                copied_stored_name = None

        note_parts = []
        if src.subjective_note:
            note_parts.append(src.subjective_note)
        if handoff.message:
            note_parts.append(f"バトンメッセージ：{handoff.message}")
        combined_subj = " ／ ".join(note_parts)

        curr_hash = security.compute_evidence_hash(
            user_id=current_user.id,
            prev_hash=prev_hash,
            recorded_at_iso=now_iso,
            domain_mode=handoff.domain_mode,
            occurred_at=src.occurred_at,
            location=src.location,
            reporter_role="witness_peer",
            involved_parties=src.involved_parties or "友人保護者の目撃記録",
            objective_fact=src.objective_fact,
            subjective_note=combined_subj,
            attendance_status="normal",
            source_type=src.source_type,
            file_sha256=src.file_sha256 if copied_stored_name else None,
            record_type=rec_type,
        )

        cloned = EvidenceRecord(
            user_id=current_user.id,
            sequence_no=next_seq,
            domain_mode=handoff.domain_mode,
            source_type=src.source_type,
            record_type=rec_type,
            recorded_at_iso=now_iso,
            occurred_at=src.occurred_at,
            location=src.location,
            reporter_role="witness_peer",
            involved_parties=src.involved_parties or "友人保護者の目撃記録",
            objective_fact=src.objective_fact,
            subjective_note=combined_subj,
            attendance_status="normal",
            peak_decibel=src.peak_decibel,
            buffer_seconds=src.buffer_seconds,
            attachment_original_name=src.attachment_original_name if copied_stored_name else None,
            attachment_stored_name=copied_stored_name,
            attachment_mime=src.attachment_mime if copied_stored_name else None,
            attachment_size=src.attachment_size if copied_stored_name else None,
            file_sha256=src.file_sha256 if copied_stored_name else None,
            exif_stripped=src.exif_stripped if copied_stored_name else False,
            prev_hash=prev_hash,
            current_hash=curr_hash,
        )
        db.add(cloned)
        prev_hash = curr_hash
        next_seq += 1

    handoff.claimed_by_user_id = current_user.id
    handoff.claimed_at = now_iso
    db.commit()

    return HandoffClaimResultOut(
        claimed=True,
        imported_count=len(source_records),
        message=f"{len(source_records)}件の目撃メモをあなたの記録ノートへ安全に取り込みました。",
    )


# ==============================================================================
# TOKEN-GATED READ-ONLY PUBLIC SHARE VIEW ENDPOINTS
# ==============================================================================
@app.get("/api/share/{token}", response_model=SharedBundleOut)
@app.get("/api/public/share/{token}", response_model=SharedBundleOut)
def get_shared_verification_bundle(
    token: str,
    request: Request,
    db: Session = Depends(get_db),
):
    security.check_rate_limit(
        request, scope="public_share_bundle", max_requests=45, window_seconds=60
    )
    share = _validate_active_share_token(db, token)
    share.access_count += 1
    db.commit()
    db.refresh(share)

    owner_id = share.user_id
    mode = share.domain_mode
    evidence_records = (
        db.query(EvidenceRecord)
        .filter(
            EvidenceRecord.user_id == owner_id,
            EvidenceRecord.domain_mode == mode,
        )
        .order_by(EvidenceRecord.sequence_no.asc())
        .all()
    )
    org_reports = (
        db.query(OrganizationReport)
        .filter(
            OrganizationReport.user_id == owner_id,
            OrganizationReport.domain_mode == mode,
        )
        .order_by(OrganizationReport.reported_at_iso.asc())
        .all()
    )
    chain_check = _verify_chain_for_user(db, owner_id, mode)
    risk_summary = _compute_risk_for_user(db, owner_id, mode)

    return SharedBundleOut(
        share_info=share,
        chain_verification=chain_check,
        risk_summary=risk_summary,
        evidence_records=evidence_records,
        organization_reports=org_reports,
    )


@app.get("/api/share/{token}/files/{stored_name:path}")
def get_shared_evidence_file(
    token: str,
    stored_name: str,
    request: Request,
    db: Session = Depends(get_db),
):
    security.check_rate_limit(
        request, scope="public_share_file", max_requests=60, window_seconds=60
    )
    security.validate_stored_filename_format(stored_name)
    share = _validate_active_share_token(db, token)
    rec = (
        db.query(EvidenceRecord)
        .filter(
            EvidenceRecord.user_id == share.user_id,
            EvidenceRecord.domain_mode == share.domain_mode,
            EvidenceRecord.attachment_stored_name == stored_name,
        )
        .first()
    )
    if not rec:
        raise HTTPException(status_code=404, detail="共有対象のファイルが見つかりません。")

    fpath = security.resolve_safe_storage_file(stored_name)
    ext = fpath.suffix.lower()
    media_type = security.ALLOWED_EXTENSIONS.get(ext, "application/octet-stream")
    return FileResponse(
        path=fpath,
        media_type=media_type,
        headers={
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        },
    )


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8001"))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=False)
