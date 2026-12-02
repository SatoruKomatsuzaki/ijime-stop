import hashlib
import os
import secrets
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import List, Optional

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from ai_structurer import structure_free_text
from database import Base, SessionLocal, engine, get_db
from models import CertifiedOrganization, EvidenceRecord, OrganizationReport, ShareToken
from schemas import (
    AIStructureRequest,
    AIStructureResponse,
    CertifiedOrganizationOut,
    ChainBlockCheck,
    ChainVerificationOut,
    EvidenceRecordOut,
    OrganizationReportCreate,
    OrganizationReportOut,
    OrganizationReportStatusUpdate,
    SharedBundleOut,
    ShareTokenCreate,
    ShareTokenOut,
    StatutoryRiskSummary,
)
from security import (
    ALLOWED_EXTENSIONS,
    GENESIS_HASH,
    compute_evidence_hash,
    compute_org_report_hash,
    resolve_safe_storage_file,
    validate_and_store_upload,
)
from seed import seed_demo_data

JST = timezone(timedelta(hours=9))

# Ensure SQLite tables exist immediately on import as well as during lifespan
Base.metadata.create_all(bind=engine)


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        if db.query(EvidenceRecord).count() == 0:
            seed_demo_data(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="iijime (SafeNote Sentry) API",
    description=(
        "構造的ないじめ・ハラスメント撲滅のための改ざん防止証拠保全・説明責任レポート基盤 API "
        "（私刑・一般晒し機能を排除し、公的機関・管理職への客観証跡提出に特化）"
    ),
    version="1.0.0",
    lifespan=lifespan,
)

# Explicit CORS policy allowing Frontend on Port 3001 + Cloud Run origins via CORS_ORIGINS
_extra_origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "").split(",") if o.strip()]
ALLOWED_CORS_ORIGINS = list(
    dict.fromkeys(
        [
            "http://localhost:3001",
            "http://127.0.0.1:3001",
            *_extra_origins,
        ]
    )
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _verify_chain_internal(db: Session, mode: str) -> ChainVerificationOut:
    records = (
        db.query(EvidenceRecord)
        .filter(EvidenceRecord.domain_mode == mode)
        .order_by(EvidenceRecord.sequence_no.asc(), EvidenceRecord.id.asc())
        .all()
    )
    now_iso = datetime.now(JST).isoformat()
    expected_prev = GENESIS_HASH
    all_valid = True
    blocks: List[ChainBlockCheck] = []

    for rec in records:
        prev_ok = rec.prev_hash == expected_prev

        file_ok = True
        if rec.attachment_stored_name or rec.file_sha256:
            try:
                fpath = resolve_safe_storage_file(rec.attachment_stored_name or "")
                disk_sha = hashlib.sha256(fpath.read_bytes()).hexdigest()
                file_ok = disk_sha == rec.file_sha256
            except Exception:
                file_ok = False

        recalculated = compute_evidence_hash(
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

    head_hash = records[-1].current_hash if records else GENESIS_HASH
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
        genesis_hash=GENESIS_HASH,
        head_hash=head_hash,
        blocks=blocks,
    )


def _compute_risk_summary_internal(db: Session, mode: str) -> StatutoryRiskSummary:
    records = (
        db.query(EvidenceRecord)
        .filter(EvidenceRecord.domain_mode == mode)
        .order_by(EvidenceRecord.sequence_no.asc())
        .all()
    )
    reports = (
        db.query(OrganizationReport)
        .filter(OrganizationReport.domain_mode == mode)
        .order_by(OrganizationReport.reported_at_iso.asc())
        .all()
    )

    total_ev = len(records)
    witness_ev = sum(1 for r in records if r.reporter_role in ("witness_peer", "staff_witness"))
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
                f"登校困難シグナル：保健室・別室登校記録 {sep_count}件、欠席記録 {abs_count}件が累積しており、"
                "法第28条第1項第1号（心身の苦痛・重大な被害）および第2号（相当期間の欠席に至る前段階）の重大事態リスクに該当。"
            )
        if inaction_days >= 2.0 and len(unresolved) > 0:
            reasons.append(
                f"組織的不作為：初回相談・報告から {inaction_days:.1f}日間（48時間基準を大幅超過）にわたり「未対応・様子見」が継続。"
                "法第23条第2項が禁じる『担任個人の抱え込み』および組織的対応義務違反の疑い。"
            )
        if total_ev >= 2:
            reasons.append(
                f"反復性・客観証跡：当事者記録に加え第三者（友人等）証言 {witness_ev}件・音声証跡 {audio_ev}件を含む計 {total_ev}件がハッシュ保全済。"
            )

        if (sep_count + abs_count >= 1 and inaction_days >= 3.0) or (abs_count >= 1 and total_ev >= 3):
            risk_level = "critical"
            headline = "【重大警告】いじめ防止対策推進法 第28条『重大事態』該当リスク ＆ 第23条 組織対応義務違反の恐れ"
        elif sep_count + abs_count >= 1 or inaction_days >= 2.0 or total_ev >= 2:
            risk_level = "high"
            headline = "【警戒】いじめ防止対策推進法 第22条・第23条に基づく『学校いじめ対策組織』即時招集要請レベル"
        elif total_ev >= 1:
            risk_level = "moderate"
            headline = "【初期保全中】48時間以内の学校側初期対応・安全確保措置を確認してください"
        else:
            risk_level = "low"
            headline = "記録待機中（事案発生時は5W1H客観ログまたはSentry録音で保全してください）"

        actions = [
            "担任個人宛ての口頭相談を終了し、本システムの『客観エスカレーション報告書（A4/PDF）』を校長・教頭へ書面提出（回答期限7日以内を明記）",
            "いじめ防止対策推進法第22条に基づく『学校いじめ対策組織』での検討結果および安全確保計画の書面開示を要請",
            "改善または組織招集が確認できない場合、トークン付き限定検証リンクを市区町村『教育委員会 指導課』または法務局『子どもの人権110番』へ提出",
        ]
    else:
        primary_law = "労働施策総合推進法 第30条の2（パワハラ防止措置義務）・労働契約法 第5条（安全配慮義務）"
        if sep_count > 0 or abs_count > 0:
            reasons.append(
                f"就業困難・健康被害：別室/在宅退避 {sep_count}件、休職・欠勤 {abs_count}件が発生しており、"
                "労働契約法第5条（安全配慮義務違反）および労災認定基準上の強い心理的負荷に該当するリスク。"
            )
        if inaction_days >= 2.0 and len(unresolved) > 0:
            reasons.append(
                f"相談窓口の不作為：初回通報から {inaction_days:.1f}日間、具体的な事実調査・ライン分離措置が未実施（労働施策総合推進法第30条の2違反リスク）。"
            )
        if total_ev >= 2:
            reasons.append(
                f"客観証跡の確立：同僚証言 {witness_ev}件・音声証跡 {audio_ev}件を含む計 {total_ev}件がSHA-256チェーンで改ざん不能化済。"
            )

        if (sep_count + abs_count >= 1 and inaction_days >= 3.0) or (abs_count >= 1 and total_ev >= 2):
            risk_level = "critical"
            headline = "【重大警告】労働施策総合推進法（措置義務違反）＆ 労働契約法第5条『安全配慮義務違反』該当リスク"
        elif sep_count + abs_count >= 1 or inaction_days >= 2.0 or total_ev >= 2:
            risk_level = "high"
            headline = "【警戒】人事責任者・監査役への即時エスカレーションおよび就業環境分離要請レベル"
        elif total_ev >= 1:
            risk_level = "moderate"
            headline = "【初期保全中】相談窓口からの48時間以内一次対応・調査開始を確認してください"
        else:
            risk_level = "low"
            headline = "記録待機中（ハラスメント発生時は客観事実ログまたはSentry録音で保全してください）"

        actions = [
            "『客観エスカレーション報告書（A4/PDF）』を人事労務責任者・コンプライアンス統括部門へ提出し、調査開始と暫定ライン分離を要請",
            "相談を理由とする不利益取扱い禁止（労働施策総合推進法第30条の2第2項）を書面上で明示通告",
            "社内対応が停滞する場合、都道府県労働局『総合労働相談コーナー』・労働基準監督署・代理人弁護士へ限定検証リンクを共有",
        ]

    if not reasons:
        reasons.append("現在登録されている重大放置アラート要因はありません。")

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


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "service": "iijime SafeNote Sentry API",
        "port": 8001,
        "anti_vigilante_policy": "enabled_no_public_doxxing",
    }


@app.post("/api/ai/structure", response_model=AIStructureResponse)
def ai_structure_memo(payload: AIStructureRequest):
    clean_text = payload.text.strip()
    if not clean_text:
        raise HTTPException(status_code=400, detail="整理するテキストを入力してください。")
    structured = structure_free_text(
        text=clean_text,
        domain_mode=payload.domain_mode,
        client_now_iso=payload.client_now_iso,
    )
    return structured


@app.post("/api/demo/seed")
def reset_and_seed_demo(db: Session = Depends(get_db)):
    result = seed_demo_data(db)
    return {
        "message": "リアル検証用サンプル事案データを投入・ハッシュチェーン再構築しました。",
        **result,
    }


@app.get("/api/evidence", response_model=List[EvidenceRecordOut])
def list_evidence(
    mode: str = Query(default="school", pattern="^(school|workplace)$"),
    db: Session = Depends(get_db),
):
    return (
        db.query(EvidenceRecord)
        .filter(EvidenceRecord.domain_mode == mode)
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
        raise HTTPException(status_code=400, detail="発生場所と客観的事実は必須項目です。")

    upload_meta = None
    if attachment is not None and attachment.filename:
        upload_meta = await validate_and_store_upload(attachment)

    last_record = (
        db.query(EvidenceRecord)
        .filter(EvidenceRecord.domain_mode == domain_mode)
        .order_by(EvidenceRecord.sequence_no.desc(), EvidenceRecord.id.desc())
        .first()
    )
    prev_hash = last_record.current_hash if last_record else GENESIS_HASH
    next_seq = (last_record.sequence_no + 1) if last_record else 1

    recorded_at_iso = datetime.now(JST).replace(microsecond=0).isoformat()
    clean_parties = involved_parties.strip()
    clean_subj = subjective_note.strip()
    file_sha256 = upload_meta["file_sha256"] if upload_meta else None

    current_hash = compute_evidence_hash(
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
    return new_rec


@app.get("/api/evidence/verify-chain", response_model=ChainVerificationOut)
def verify_evidence_chain(
    mode: str = Query(default="school", pattern="^(school|workplace)$"),
    db: Session = Depends(get_db),
):
    return _verify_chain_internal(db, mode)


@app.get("/api/files/{stored_name}")
def get_evidence_file(stored_name: str):
    fpath = resolve_safe_storage_file(stored_name)
    ext = fpath.suffix.lower()
    media_type = ALLOWED_EXTENSIONS.get(ext, "application/octet-stream")
    return FileResponse(
        path=fpath,
        media_type=media_type,
        headers={
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, max-age=3600",
        },
    )


@app.get("/api/org-reports", response_model=List[OrganizationReportOut])
def list_org_reports(
    mode: str = Query(default="school", pattern="^(school|workplace)$"),
    db: Session = Depends(get_db),
):
    return (
        db.query(OrganizationReport)
        .filter(OrganizationReport.domain_mode == mode)
        .order_by(OrganizationReport.reported_at_iso.asc(), OrganizationReport.id.asc())
        .all()
    )


@app.post("/api/org-reports", response_model=OrganizationReportOut)
def create_org_report(payload: OrganizationReportCreate, db: Session = Depends(get_db)):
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
    r_hash = compute_org_report_hash(
        domain_mode=payload.domain_mode,
        reported_at_iso=normalized_iso,
        reported_to=payload.reported_to.strip(),
        report_method=payload.report_method.strip(),
        report_summary=payload.report_summary.strip(),
        response_status=payload.response_status,
        response_note=payload.response_note.strip(),
    )
    rep = OrganizationReport(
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
    return rep


@app.patch("/api/org-reports/{report_id}", response_model=OrganizationReportOut)
def update_org_report_status(
    report_id: int,
    payload: OrganizationReportStatusUpdate,
    db: Session = Depends(get_db),
):
    rep = db.query(OrganizationReport).filter(OrganizationReport.id == report_id).first()
    if not rep:
        raise HTTPException(status_code=404, detail="対象の学校・組織報告履歴が見つかりません。")

    rep.response_status = payload.response_status
    rep.response_note = payload.response_note.strip()
    if payload.response_status in ("guided", "escalated", "resolved"):
        rep.responded_at_iso = datetime.now(JST).replace(microsecond=0).isoformat()
    else:
        rep.responded_at_iso = None

    rep.record_hash = compute_org_report_hash(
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
    return rep


@app.get("/api/analytics/risk", response_model=StatutoryRiskSummary)
def get_statutory_risk(
    mode: str = Query(default="school", pattern="^(school|workplace)$"),
    db: Session = Depends(get_db),
):
    return _compute_risk_summary_internal(db, mode)


@app.get("/api/shares", response_model=List[ShareTokenOut])
def list_share_tokens(
    mode: str = Query(default="school", pattern="^(school|workplace)$"),
    db: Session = Depends(get_db),
):
    return (
        db.query(ShareToken)
        .filter(ShareToken.domain_mode == mode)
        .order_by(ShareToken.id.desc())
        .all()
    )


@app.post("/api/shares", response_model=ShareTokenOut)
def create_share_token(payload: ShareTokenCreate, db: Session = Depends(get_db)):
    now = datetime.now(JST).replace(microsecond=0)
    expires = now + timedelta(hours=payload.expires_hours)
    token_str = f"vfy_{secrets.token_urlsafe(20)}"
    share = ShareToken(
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
def revoke_share_token(share_id: int, db: Session = Depends(get_db)):
    share = db.query(ShareToken).filter(ShareToken.id == share_id).first()
    if not share:
        raise HTTPException(status_code=404, detail="共有トークンが見つかりません。")
    share.is_revoked = True
    db.commit()
    db.refresh(share)
    return share


@app.get("/api/public/share/{token}", response_model=SharedBundleOut)
def get_shared_verification_bundle(token: str, db: Session = Depends(get_db)):
    share = db.query(ShareToken).filter(ShareToken.token == token).first()
    if not share:
        raise HTTPException(status_code=404, detail="無効または存在しない検証トークンです。")
    if share.is_revoked:
        raise HTTPException(status_code=403, detail="この限定共有トークンは発行者により失効されています。")

    now = datetime.now(JST)
    try:
        exp_dt = datetime.fromisoformat(share.expires_at_iso)
        if exp_dt.tzinfo is None:
            exp_dt = exp_dt.replace(tzinfo=JST)
        if now > exp_dt:
            raise HTTPException(status_code=403, detail="この限定共有トークンは有効期限が切れています。")
    except ValueError:
        pass

    share.access_count += 1
    db.commit()
    db.refresh(share)

    mode = share.domain_mode
    evidence_records = (
        db.query(EvidenceRecord)
        .filter(EvidenceRecord.domain_mode == mode)
        .order_by(EvidenceRecord.sequence_no.asc())
        .all()
    )
    org_reports = (
        db.query(OrganizationReport)
        .filter(OrganizationReport.domain_mode == mode)
        .order_by(OrganizationReport.reported_at_iso.asc())
        .all()
    )
    chain_check = _verify_chain_internal(db, mode)
    risk_summary = _compute_risk_summary_internal(db, mode)

    return SharedBundleOut(
        share_info=share,
        chain_verification=chain_check,
        risk_summary=risk_summary,
        evidence_records=evidence_records,
        organization_reports=org_reports,
    )


@app.get("/api/safe-index", response_model=List[CertifiedOrganizationOut])
def list_safe_index_organizations(
    mode: str = Query(default="school", pattern="^(school|workplace)$"),
    db: Session = Depends(get_db),
):
    return (
        db.query(CertifiedOrganization)
        .filter(CertifiedOrganization.domain_mode == mode)
        .order_by(CertifiedOrganization.avg_initial_response_hours.asc())
        .all()
    )


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8001"))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=False)
