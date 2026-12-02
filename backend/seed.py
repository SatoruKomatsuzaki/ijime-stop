import hashlib
import math
import secrets
import struct
import uuid
import zlib
from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session

from models import (
    CertifiedOrganization,
    CommunityNote,
    EvidenceRecord,
    NoteVote,
    OrganizationReport,
    PersonAlias,
    RecordHandoffToken,
    SchoolTelemetry,
    ShareToken,
    User,
    WitnessInviteToken,
)
from school_transparency import (
    compute_user_telemetry_hash,
    recompute_note_bridging_status,
)
import security

JST = timezone(timedelta(hours=9))


def _generate_demo_notebook_png() -> bytes:
    width, height = 360, 220
    rows = []
    for y in range(height):
        row = bytearray([0])
        for x in range(width):
            r, g, b = 253, 250, 241
            if x in (44, 45):
                r, g, b = 228, 140, 140
            elif y > 24 and y % 26 == 0:
                r, g, b = 195, 213, 232
            elif (
                (51 <= y <= 53 and 60 <= x <= 290 and (x % 17 != 0))
                or (77 <= y <= 79 and 60 <= x <= 315 and (x % 13 != 0))
                or (103 <= y <= 105 and 60 <= x <= 265 and (x % 19 != 0))
                or (129 <= y <= 131 and 60 <= x <= 220 and (x % 11 != 0))
            ):
                r, g, b = 65, 72, 86
            row.extend((r, g, b))
        rows.append(bytes(row))

    raw_data = b"".join(rows)

    def png_chunk(chunk_type: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(chunk_type + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + chunk_type + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    idat = zlib.compress(raw_data, level=6)
    return (
        b"\x89PNG\r\n\x1a\n"
        + png_chunk(b"IHDR", ihdr)
        + png_chunk(b"IDAT", idat)
        + png_chunk(b"IEND", b"")
    )


def _generate_demo_sentry_wav(duration_sec: float = 2.5, sample_rate: int = 16000) -> bytes:
    num_samples = int(duration_sec * sample_rate)
    samples = bytearray()
    for i in range(num_samples):
        t = i / sample_rate
        env1 = math.exp(-((t - 0.65) ** 2) / 0.008)
        env2 = math.exp(-((t - 1.35) ** 2) / 0.012)
        signal = (
            0.03 * math.sin(2 * math.pi * 180 * t)
            + 0.45 * env1 * math.sin(2 * math.pi * 420 * t)
            + 0.55 * env2 * (0.6 * math.sin(2 * math.pi * 340 * t) + 0.4 * math.sin(2 * math.pi * 680 * t))
        )
        clamped = max(-0.95, min(0.95, signal))
        pcm_val = int(clamped * 32767)
        samples.extend(struct.pack("<h", pcm_val))

    data_bytes = bytes(samples)
    byte_rate = sample_rate * 2
    header = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        36 + len(data_bytes),
        b"WAVE",
        b"fmt ",
        16,
        1,
        1,
        sample_rate,
        byte_rate,
        2,
        16,
        b"data",
        len(data_bytes),
    )
    return header + data_bytes


def _save_seed_file(content: bytes, ext: str) -> tuple[str, str, int]:
    security.STORAGE_DIR.mkdir(parents=True, exist_ok=True)
    stored_name = f"{uuid.uuid4().hex}{ext}"
    file_sha = hashlib.sha256(content).hexdigest()
    (security.STORAGE_DIR / stored_name).write_bytes(content)
    return stored_name, file_sha, len(content)


def seed_certified_organizations_if_empty(db: Session) -> None:
    if db.query(CertifiedOrganization).count() > 0:
        return

    now = datetime.now(JST)
    certified_orgs = [
        CertifiedOrganization(
            domain_mode="school",
            org_code="SC-JP-0104",
            org_name="市立わかば未来小学校（モデル校）",
            region="東京都・多摩地区",
            avg_initial_response_hours=6.4,
            within_48h_rate=100.0,
            team_escalation_rate=100.0,
            certification_tier="Platinum",
            public_pledge="相談受付から24時間以内に校長・SC・学年主任を含む『いじめ対策委員会』を自動招集し、担任個人の抱え込みゼロを保証。",
            verified_at_iso=(now - timedelta(days=5)).isoformat(),
        ),
        CertifiedOrganization(
            domain_mode="school",
            org_code="SC-JP-0219",
            org_name="学校法人 蒼風学園 中等部",
            region="神奈川県・横浜市",
            avg_initial_response_hours=14.2,
            within_48h_rate=98.5,
            team_escalation_rate=96.0,
            certification_tier="Gold",
            public_pledge="別室・オンライン授業への即時切替権利を保障し、全相談履歴を改ざん不能な監査ログで第三者委員へ月次開示。",
            verified_at_iso=(now - timedelta(days=12)).isoformat(),
        ),
        CertifiedOrganization(
            domain_mode="workplace",
            org_code="SW-JP-1042",
            org_name="株式会社ソラリス・テクノロジーズ",
            region="東京都・千代田区（IT・通信）",
            avg_initial_response_hours=8.5,
            within_48h_rate=100.0,
            team_escalation_rate=100.0,
            certification_tier="Platinum",
            public_pledge="ハラスメント通報から24時間以内に外部弁護士・産業医を含む独立調査チームが介入し、通報者の即時ライン分離選択権を保障。",
            verified_at_iso=(now - timedelta(days=7)).isoformat(),
        ),
    ]
    for org in certified_orgs:
        db.add(org)
    db.commit()


def seed_demo_data_for_user(db: Session, user_id: int) -> dict:
    """
    Reset and populate demo data strictly inside `user_id`'s isolated account scope.
    Never modifies or deletes any other user's records or files.
    """
    seed_certified_organizations_if_empty(db)

    # Remove only attachment files belonging to this specific user
    old_records = (
        db.query(EvidenceRecord)
        .filter(EvidenceRecord.user_id == user_id)
        .all()
    )
    for old_rec in old_records:
        if old_rec.attachment_stored_name:
            try:
                old_file = security.STORAGE_DIR / old_rec.attachment_stored_name
                if old_file.is_file():
                    old_file.unlink()
            except OSError:
                pass

    db.query(EvidenceRecord).filter(EvidenceRecord.user_id == user_id).delete()
    db.query(OrganizationReport).filter(OrganizationReport.user_id == user_id).delete()
    db.query(ShareToken).filter(ShareToken.user_id == user_id).delete()
    db.query(PersonAlias).filter(PersonAlias.user_id == user_id).delete()
    db.commit()

    now = datetime.now(JST)
    now_iso = now.replace(microsecond=0).isoformat()

    # Seed private person alias table for this user's demo scenario (Fernet-encrypted at rest)
    demo_aliases = [
        PersonAlias(
            user_id=user_id,
            real_name=security.encrypt_real_name("田中"),
            alias_label="児童A",
            role="target",
            created_at=now_iso,
        ),
        PersonAlias(
            user_id=user_id,
            real_name=security.encrypt_real_name("鈴木"),
            alias_label="児童B",
            role="target",
            created_at=now_iso,
        ),
        PersonAlias(
            user_id=user_id,
            real_name=security.encrypt_real_name("佐藤"),
            alias_label="児童C",
            role="friend",
            created_at=now_iso,
        ),
        PersonAlias(
            user_id=user_id,
            real_name=security.encrypt_real_name("高橋先生"),
            alias_label="担任T",
            role="teacher",
            created_at=now_iso,
        ),
    ]
    db.add_all(demo_aliases)
    db.flush()

    png_bytes = _generate_demo_notebook_png()
    wav_bytes = _generate_demo_sentry_wav()

    note_stored, note_sha, note_size = _save_seed_file(png_bytes, ".png")
    wav_school_stored, wav_school_sha, wav_school_size = _save_seed_file(wav_bytes, ".wav")
    wav_work_stored, wav_work_sha, wav_work_size = _save_seed_file(wav_bytes, ".wav")

    school_items = [
        {
            "days_ago": 16,
            "hour": 19,
            "minute": 40,
            "occurred_offset_hours": -9,
            "source_type": "vault_log",
            "location": "トイレ",
            "reporter_role": "guardian",
            "involved_parties": "児童A、児童B",
            "objective_fact": (
                "2時間目終了後の休み時間（10:25頃）、東校舎3階女子トイレ個室を使用中、"
                "児童Aおよび児童Bが仕切り上部から覗き込み、扉を外側から5〜6回強く叩いて「入ってるー！」「早く出てこいよ」と笑って立ち去った。"
                "帰宅後に本人が経緯を話し、連絡帳下書きメモを撮影・保存。"
            ),
            "subjective_note": "「またトイレで覗かれるのが怖くて学校で水分を我慢したい」と涙ぐんで訴えている。",
            "attendance_status": "normal",
            "peak_decibel": None,
            "buffer_seconds": None,
            "attachment": ("連絡帳_手書きメモ.png", note_stored, "image/png", note_size, note_sha),
        },
        {
            "days_ago": 10,
            "hour": 18,
            "minute": 15,
            "occurred_offset_hours": -3,
            "source_type": "vault_log",
            "location": "教室",
            "reporter_role": "witness_peer",
            "involved_parties": "児童A（目撃サポート：隣の席の児童C）",
            "objective_fact": (
                "帰りの会の算数プリント配布時、配り係の児童Aが本人の机だけプリントを置かずに通過し、"
                "余った1部をランドセル横の床に丸めて落とした。隣の席の児童Cが目撃し、拾って手渡したことを児童C保護者経由で共有。"
            ),
            "subjective_note": "目撃した児童Cも「前にも同じようにプリントを抜かしているのを見た」と証言。",
            "attendance_status": "normal",
            "peak_decibel": None,
            "buffer_seconds": None,
            "attachment": None,
        },
        {
            "days_ago": 6,
            "hour": 8,
            "minute": 22,
            "occurred_offset_hours": 0,
            "source_type": "sentry_decibel",
            "location": "廊下",
            "reporter_role": "victim",
            "involved_parties": "児童A、児童B",
            "objective_fact": (
                "朝自習前の廊下ロッカー前で「なんで先生にチクったの」「教室来んなよ」と言われ、"
                "直後にロッカー扉を強く叩く大きな物音が発生し直前音声を自動記録。3時間目から腹痛のため保健室で過ごした。"
            ),
            "subjective_note": "担任へ相談したことが相手に伝わっており、教室に入るのが怖くて足が震える状態。",
            "attendance_status": "separate_room",
            "peak_decibel": 84.6,
            "buffer_seconds": 60,
            "attachment": ("voice_corridor.wav", wav_school_stored, "audio/wav", wav_school_size, wav_school_sha),
        },
        {
            "days_ago": 2,
            "hour": 9,
            "minute": 10,
            "occurred_offset_hours": -1,
            "source_type": "vault_log",
            "location": "登下校",
            "reporter_role": "guardian",
            "involved_parties": "",
            "objective_fact": (
                "朝8:05に付き添いで昇降口前まで向かったが、校舎を見ると腹痛と涙が止まらず歩けなくなったため学校へ連絡し欠席した。"
                "同日午前に小児科を受診し心因性腹痛との所見メモあり。"
            ),
            "subjective_note": "自宅では落ち着いて漢字ドリルに取り組めているが、教室やトイレ付近を強く怖がっている。",
            "attendance_status": "absent",
            "peak_decibel": None,
            "buffer_seconds": None,
            "attachment": None,
        },
    ]

    prev_hash = security.GENESIS_HASH
    for idx, item in enumerate(school_items, start=1):
        rec_dt = (now - timedelta(days=item["days_ago"])).replace(
            hour=item["hour"], minute=item["minute"], second=12, microsecond=0
        )
        occ_dt = rec_dt + timedelta(hours=item["occurred_offset_hours"])
        recorded_at_iso = rec_dt.isoformat()
        occurred_at = occ_dt.strftime("%Y-%m-%dT%H:%M")

        att = item["attachment"]
        file_sha = att[4] if att else None

        curr_hash = security.compute_evidence_hash(
            user_id=user_id,
            prev_hash=prev_hash,
            recorded_at_iso=recorded_at_iso,
            domain_mode="school",
            occurred_at=occurred_at,
            location=item["location"],
            reporter_role=item["reporter_role"],
            involved_parties=item["involved_parties"],
            objective_fact=item["objective_fact"],
            subjective_note=item["subjective_note"],
            attendance_status=item["attendance_status"],
            source_type=item["source_type"],
            file_sha256=file_sha,
        )

        db.add(
            EvidenceRecord(
                user_id=user_id,
                sequence_no=idx,
                domain_mode="school",
                source_type=item["source_type"],
                recorded_at_iso=recorded_at_iso,
                occurred_at=occurred_at,
                location=item["location"],
                reporter_role=item["reporter_role"],
                involved_parties=item["involved_parties"],
                objective_fact=item["objective_fact"],
                subjective_note=item["subjective_note"],
                attendance_status=item["attendance_status"],
                peak_decibel=item["peak_decibel"],
                buffer_seconds=item["buffer_seconds"],
                attachment_original_name=att[0] if att else None,
                attachment_stored_name=att[1] if att else None,
                attachment_mime=att[2] if att else None,
                attachment_size=att[3] if att else None,
                file_sha256=file_sha,
                exif_stripped=False,
                prev_hash=prev_hash,
                current_hash=curr_hash,
            )
        )
        prev_hash = curr_hash

    school_reports = [
        {
            "days_ago": 15,
            "hour": 8,
            "minute": 10,
            "reported_to": "3年2組 担任 T先生",
            "report_method": "連絡帳・電話",
            "report_summary": "女子トイレ個室での覗き込み・扉叩きを伝え、事実確認と休み時間の見守りをお願いした。",
            "response_status": "monitoring",
            "response_note": "「遊びの延長かもしれないので、しばらくクラスの様子を見ます」との返事のみ。",
        },
        {
            "days_ago": 6,
            "hour": 15,
            "minute": 30,
            "reported_to": "3年2組 担任 T先生（学年主任・教頭への共有依頼）",
            "report_method": "電話連絡",
            "report_summary": "プリント外しと廊下での発言により保健室登校となったことを伝え、学年主任・教頭先生への共有をお願いした。",
            "response_status": "unaddressed",
            "response_note": "「来月の席替えで検討します。様子を見ましょう」との回答で、管理職への共有はまだされていない。",
        },
    ]

    for rep in school_reports:
        rep_dt = (now - timedelta(days=rep["days_ago"])).replace(
            hour=rep["hour"], minute=rep["minute"], second=0, microsecond=0
        )
        rep_iso = rep_dt.isoformat()
        r_hash = security.compute_org_report_hash(
            domain_mode="school",
            reported_at_iso=rep_iso,
            reported_to=rep["reported_to"],
            report_method=rep["report_method"],
            report_summary=rep["report_summary"],
            response_status=rep["response_status"],
            response_note=rep["response_note"],
        )
        db.add(
            OrganizationReport(
                user_id=user_id,
                domain_mode="school",
                reported_at_iso=rep_iso,
                reported_to=rep["reported_to"],
                report_method=rep["report_method"],
                report_summary=rep["report_summary"],
                response_status=rep["response_status"],
                response_note=rep["response_note"],
                responded_at_iso=None,
                record_hash=r_hash,
            )
        )

    # Workplace demo records scoped to this user
    work_items = [
        {
            "days_ago": 18,
            "hour": 11,
            "minute": 15,
            "source_type": "sentry_decibel",
            "location": "会議室",
            "reporter_role": "victim",
            "involved_parties": "M課長",
            "objective_fact": "週次会議にて他社員5名の面前で机を強く叩かれ、「辞表書いてこい」と約18分間大声で叱責された。",
            "subjective_note": "動悸と手の震えが止まらず強い恐怖を感じた。",
            "attendance_status": "normal",
            "peak_decibel": 87.2,
            "buffer_seconds": 60,
            "attachment": ("voice_meeting.wav", wav_work_stored, "audio/wav", wav_work_size, wav_work_sha),
        },
        {
            "days_ago": 4,
            "hour": 14,
            "minute": 0,
            "source_type": "vault_log",
            "location": "オフィス",
            "reporter_role": "victim",
            "involved_parties": "",
            "objective_fact": "不眠と過呼吸が悪化し心療内科を受診。適応障害（1ヶ月の休養を要する）との診断書を人事に提出し休職へ移行。",
            "subjective_note": "部署異動などの安全配慮措置が取られれば復職したい。",
            "attendance_status": "absent",
            "peak_decibel": None,
            "buffer_seconds": None,
            "attachment": None,
        },
    ]

    prev_w_hash = security.GENESIS_HASH
    for idx, item in enumerate(work_items, start=1):
        rec_dt = (now - timedelta(days=item["days_ago"])).replace(
            hour=item["hour"], minute=item["minute"], second=30, microsecond=0
        )
        recorded_at_iso = rec_dt.isoformat()
        occurred_at = rec_dt.strftime("%Y-%m-%dT%H:%M")
        att = item["attachment"]
        file_sha = att[4] if att else None

        curr_hash = security.compute_evidence_hash(
            user_id=user_id,
            prev_hash=prev_w_hash,
            recorded_at_iso=recorded_at_iso,
            domain_mode="workplace",
            occurred_at=occurred_at,
            location=item["location"],
            reporter_role=item["reporter_role"],
            involved_parties=item["involved_parties"],
            objective_fact=item["objective_fact"],
            subjective_note=item["subjective_note"],
            attendance_status=item["attendance_status"],
            source_type=item["source_type"],
            file_sha256=file_sha,
        )

        db.add(
            EvidenceRecord(
                user_id=user_id,
                sequence_no=idx,
                domain_mode="workplace",
                source_type=item["source_type"],
                recorded_at_iso=recorded_at_iso,
                occurred_at=occurred_at,
                location=item["location"],
                reporter_role=item["reporter_role"],
                involved_parties=item["involved_parties"],
                objective_fact=item["objective_fact"],
                subjective_note=item["subjective_note"],
                attendance_status=item["attendance_status"],
                peak_decibel=item["peak_decibel"],
                buffer_seconds=item["buffer_seconds"],
                attachment_original_name=att[0] if att else None,
                attachment_stored_name=att[1] if att else None,
                attachment_mime=att[2] if att else None,
                attachment_size=att[3] if att else None,
                file_sha256=file_sha,
                exif_stripped=False,
                prev_hash=prev_w_hash,
                current_hash=curr_hash,
            )
        )
        prev_w_hash = curr_hash

    w_rep_dt = (now - timedelta(days=17)).replace(hour=9, minute=30, second=0, microsecond=0)
    w_rep_iso = w_rep_dt.isoformat()
    w_summary = "M課長による机叩き・退職強要発言を報告し、事実調査とライン分離をお願いした。"
    w_note = "「まずは当事者間で様子を見てください」との返事のみでヒアリング未実施。"
    db.add(
        OrganizationReport(
            user_id=user_id,
            domain_mode="workplace",
            reported_at_iso=w_rep_iso,
            reported_to="人事相談窓口",
            report_method="相談フォーム",
            report_summary=w_summary,
            response_status="monitoring",
            response_note=w_note,
            responded_at_iso=None,
            record_hash=security.compute_org_report_hash(
                domain_mode="workplace",
                reported_at_iso=w_rep_iso,
                reported_to="人事相談窓口",
                report_method="相談フォーム",
                report_summary=w_summary,
                response_status="monitoring",
                response_note=w_note,
            ),
        )
    )

    demo_token = f"vfy_{secrets.token_urlsafe(32)}"
    db.add(
        ShareToken(
            user_id=user_id,
            token=demo_token,
            domain_mode="school",
            recipient_label="〇〇市教育委員会 ご担当者様（確認用サンプル）",
            purpose="時系列事実経過・証跡確認",
            created_at_iso=now.isoformat(),
            expires_at_iso=(now + timedelta(days=14)).isoformat(),
            is_revoked=False,
            access_count=0,
        )
    )

    db.commit()
    return {
        "seeded": True,
        "school_evidence_count": len(school_items),
        "workplace_evidence_count": len(work_items),
        "demo_share_token": demo_token,
    }


def clear_all_records_for_user(db: Session, user_id: int) -> dict:
    """
    Completely empty ONLY `user_id`'s personal production notebook (records, attachments,
    organization reports, person aliases, share tokens, witness invites, handoff tokens).
    Never touches any other user's data.
    """
    old_records = (
        db.query(EvidenceRecord)
        .filter(EvidenceRecord.user_id == user_id)
        .all()
    )
    for old_rec in old_records:
        if old_rec.attachment_stored_name:
            try:
                old_file = security.STORAGE_DIR / old_rec.attachment_stored_name
                if old_file.is_file():
                    old_file.unlink()
            except OSError:
                pass

    del_ev = db.query(EvidenceRecord).filter(EvidenceRecord.user_id == user_id).delete()
    del_rep = (
        db.query(OrganizationReport)
        .filter(OrganizationReport.user_id == user_id)
        .delete()
    )
    del_alias = db.query(PersonAlias).filter(PersonAlias.user_id == user_id).delete()
    del_share = db.query(ShareToken).filter(ShareToken.user_id == user_id).delete()
    db.query(WitnessInviteToken).filter(
        WitnessInviteToken.owner_user_id == user_id
    ).delete()
    db.query(RecordHandoffToken).filter(
        RecordHandoffToken.source_user_id == user_id
    ).delete()
    db.commit()

    return {
        "cleared": True,
        "deleted_evidence_count": del_ev,
        "deleted_report_count": del_rep,
        "deleted_alias_count": del_alias,
        "deleted_share_count": del_share,
    }


def permanently_delete_user_and_all_data(db: Session, user: User) -> dict:
    """
    Right to Erasure (`DELETE /api/auth/account`):
    Physically purge ALL records, uploaded files on disk, consultation logs,
    encrypted person aliases, share/witness/handoff links, telemetry hashes,
    community notes/votes, and the User row itself.
    """
    uid = user.id

    # 1. Physically delete all uploaded attachment files on disk owned by `uid`
    user_records = (
        db.query(EvidenceRecord).filter(EvidenceRecord.user_id == uid).all()
    )
    deleted_files = 0
    for rec in user_records:
        if rec.attachment_stored_name:
            try:
                fpath = security.STORAGE_DIR / rec.attachment_stored_name
                if fpath.is_file():
                    fpath.unlink()
                    deleted_files += 1
            except OSError:
                pass

    # 2. Delete k-anonymous school telemetry entry derived from `uid`
    u_hash = compute_user_telemetry_hash(uid)
    db.query(SchoolTelemetry).filter(SchoolTelemetry.user_hash == u_hash).delete()

    # 3. Clean up community note votes & authored community notes
    voted_note_ids = [
        v.note_id
        for v in db.query(NoteVote).filter(NoteVote.voter_user_id == uid).all()
    ]
    db.query(NoteVote).filter(NoteVote.voter_user_id == uid).delete()
    db.flush()
    for nid in set(voted_note_ids):
        note_obj = db.query(CommunityNote).filter(CommunityNote.id == nid).first()
        if note_obj and note_obj.author_user_id != uid:
            recompute_note_bridging_status(db, note_obj)

    db.query(CommunityNote).filter(CommunityNote.author_user_id == uid).delete()

    # 4. Detach any claimed handoff references, then delete all user-owned rows
    db.query(RecordHandoffToken).filter(
        RecordHandoffToken.claimed_by_user_id == uid
    ).update({"claimed_by_user_id": None})

    del_handoff = (
        db.query(RecordHandoffToken)
        .filter(RecordHandoffToken.source_user_id == uid)
        .delete()
    )
    del_witness = (
        db.query(WitnessInviteToken)
        .filter(WitnessInviteToken.owner_user_id == uid)
        .delete()
    )
    del_share = db.query(ShareToken).filter(ShareToken.user_id == uid).delete()
    del_alias = db.query(PersonAlias).filter(PersonAlias.user_id == uid).delete()
    del_rep = (
        db.query(OrganizationReport)
        .filter(OrganizationReport.user_id == uid)
        .delete()
    )
    del_ev = db.query(EvidenceRecord).filter(EvidenceRecord.user_id == uid).delete()

    # 5. Physically delete the User record itself
    db.delete(user)
    db.commit()

    return {
        "deleted": True,
        "deleted_user_id": uid,
        "deleted_evidence_count": del_ev,
        "deleted_file_count": deleted_files,
        "deleted_report_count": del_rep,
        "deleted_alias_count": del_alias,
        "deleted_share_count": del_share,
        "deleted_witness_count": del_witness,
        "deleted_handoff_count": del_handoff,
    }


def build_readonly_sample_showcase(mode: str = "school") -> dict:
    """
    Generate a read-only sample showcase payload in memory (timeline examples,
    school/workplace consultation & elapsed days examples, and A4 report preview data)
    WITHOUT writing anything to SQLite or disk.
    """
    now = datetime.now(JST)
    now_iso = now.replace(microsecond=0).isoformat()

    if mode == "workplace":
        aliases = [
            {
                "id": 901,
                "real_name": "村田課長",
                "alias_label": "上司A",
                "role": "teacher",
                "created_at": now_iso,
            },
            {
                "id": 902,
                "real_name": "佐々木",
                "alias_label": "同僚B",
                "role": "friend",
                "created_at": now_iso,
            },
        ]
        raw_items = [
            {
                "days_ago": 17,
                "hour": 11,
                "minute": 15,
                "source_type": "sentry_decibel",
                "record_type": "通常記録",
                "location": "会議室",
                "reporter_role": "victim",
                "involved_parties": "上司A、同僚B",
                "objective_fact": (
                    "週次進捗会議にて同僚Bら5名の面前で、上司Aから机を強く叩かれ"
                    "「今日中に辞表を書いてこい」と約15分間にわたり大声で叱責された。直前60秒の音声メモを保存。"
                ),
                "subjective_note": "動悸と手の震えが止まらず、会議室に入るのが強い恐怖になっている。",
                "attendance_status": "normal",
                "peak_decibel": 87.2,
                "buffer_seconds": 60,
                "attachment_original_name": "voice_meeting_sample.wav",
                "attachment_mime": "audio/wav",
                "attachment_size": 80044,
            },
            {
                "days_ago": 5,
                "hour": 14,
                "minute": 0,
                "source_type": "vault_log",
                "record_type": "通常記録",
                "location": "執務室",
                "reporter_role": "victim",
                "involved_parties": "上司A",
                "objective_fact": (
                    "不眠と過呼吸が悪化し心療内科を受診。業務上の強い心理的負荷による適応障害（1ヶ月の休養を要する）"
                    "との診断書を取得し、休職および業務ライン分離を申請した。"
                ),
                "subjective_note": "部署異動など安全な就業環境が整えば復職を希望している。",
                "attendance_status": "absent",
                "peak_decibel": None,
                "buffer_seconds": None,
                "attachment_original_name": "診断書控え_サンプル.png",
                "attachment_mime": "image/png",
                "attachment_size": 24120,
            },
        ]
        raw_reports = [
            {
                "id": 801,
                "days_ago": 14,
                "hour": 9,
                "minute": 30,
                "reported_to": "人事労務・ハラスメント相談窓口",
                "report_method": "窓口相談・メール",
                "report_summary": "上司Aによる机叩き・退職強要発言を報告し、事実確認ヒアリングと業務ライン分離を要請した。",
                "response_status": "monitoring",
                "response_note": "「まずは部署内で様子を見てください」との返信のみで、第三者ヒアリングは未実施。",
            }
        ]
        inaction_days = 14.0
        primary_law = "労働施策総合推進法 第30条の2（雇用管理上の措置義務）・労働契約法 第5条（安全配慮義務）"
        headline = "労働施策総合推進法 第30条の2および労働契約法 第5条（安全配慮義務）に基づく措置要請"
        reasons = [
            "就業への影響：休職・欠勤 1件が発生しており、安全配慮義務上の速やかな環境調整が必要。",
            "相談後経過：初回相談から 14.0日間、具体的な事実調査・ライン分離措置が未完了。",
            "客観証跡：音声証跡 1件を含む計 2件がSHA-256保全済。",
        ]
        actions = [
            "本書面を人事労務責任者へ提出し、事実確認および業務ライン分離を依頼",
            "対応が停滞する場合、都道府県労働局（総合労働相談コーナー）・労働基準監督署・弁護士へ相談",
        ]
    else:
        aliases = [
            {
                "id": 901,
                "real_name": "田中",
                "alias_label": "児童A",
                "role": "target",
                "created_at": now_iso,
            },
            {
                "id": 902,
                "real_name": "鈴木",
                "alias_label": "児童B",
                "role": "target",
                "created_at": now_iso,
            },
            {
                "id": 903,
                "real_name": "佐藤",
                "alias_label": "友人C",
                "role": "friend",
                "created_at": now_iso,
            },
            {
                "id": 904,
                "real_name": "高橋先生",
                "alias_label": "担任T",
                "role": "teacher",
                "created_at": now_iso,
            },
        ]
        raw_items = [
            {
                "days_ago": 15,
                "hour": 19,
                "minute": 40,
                "source_type": "vault_log",
                "record_type": "通常記録",
                "location": "トイレ",
                "reporter_role": "guardian",
                "involved_parties": "児童A、児童B",
                "objective_fact": (
                    "2時間目終了後の休み時間（10:25頃）、東校舎3階トイレ個室を使用中、"
                    "児童Aと児童Bが上から覗き込み、扉を外側から5〜6回強く叩いて「早く出てこいよ」と笑って立ち去った。"
                    "帰宅後に本人が話し、連絡帳の下書きメモを写真で記録。"
                ),
                "subjective_note": "「また覗かれるのが怖くて学校で水分を我慢したい」と涙ぐんで話している。",
                "attendance_status": "normal",
                "peak_decibel": None,
                "buffer_seconds": None,
                "attachment_original_name": "連絡帳_手書きメモ例.png",
                "attachment_mime": "image/png",
                "attachment_size": 18420,
            },
            {
                "days_ago": 10,
                "hour": 18,
                "minute": 15,
                "source_type": "vault_log",
                "record_type": "第三者証言（目撃フォロー）",
                "location": "教室",
                "reporter_role": "witness_peer",
                "involved_parties": "児童A、友人C",
                "objective_fact": (
                    "帰りの会のプリント配布時、配り係の児童Aが本人の机だけプリントを置かずに通り過ぎ、"
                    "余った1部を床に丸めて落とした。隣の席の友人Cが目撃して拾い、友人Cの保護者様から目撃リンク経由で共有。"
                ),
                "subjective_note": "目撃した友人Cも「前にも同じようにプリントを抜かしているのを見た」と証言。",
                "attendance_status": "normal",
                "peak_decibel": None,
                "buffer_seconds": None,
                "attachment_original_name": None,
                "attachment_mime": None,
                "attachment_size": None,
            },
            {
                "days_ago": 6,
                "hour": 8,
                "minute": 22,
                "source_type": "sentry_decibel",
                "record_type": "通常記録",
                "location": "廊下",
                "reporter_role": "victim",
                "involved_parties": "児童A、児童B",
                "objective_fact": (
                    "朝自習前の廊下ロッカー前で児童A・児童Bから「なんで担任Tに言ったの」「教室来んなよ」と言われ、"
                    "直後にロッカー扉を強く叩く大きな物音が発生し直前60秒の音声メモを自動保存。3時間目から腹痛のため保健室で過ごした。"
                ),
                "subjective_note": "担任Tへ相談したことが相手に伝わっており、教室に入るのが怖くて足が震える状態。",
                "attendance_status": "separate_room",
                "peak_decibel": 84.6,
                "buffer_seconds": 60,
                "attachment_original_name": "voice_corridor_sample.wav",
                "attachment_mime": "audio/wav",
                "attachment_size": 80044,
            },
            {
                "days_ago": 2,
                "hour": 9,
                "minute": 10,
                "source_type": "vault_log",
                "record_type": "通常記録",
                "location": "登下校",
                "reporter_role": "guardian",
                "involved_parties": "",
                "objective_fact": (
                    "朝8:05に付き添いで昇降口前まで向かったが、校舎を見ると腹痛と涙が止まらず歩けなくなったため学校へ連絡し欠席した。"
                    "同日午前に小児科を受診し心因性腹痛との所見メモあり。"
                ),
                "subjective_note": "自宅では落ち着いてドリルに取り組めているが、教室やトイレ付近を強く怖がっている。",
                "attendance_status": "absent",
                "peak_decibel": None,
                "buffer_seconds": None,
                "attachment_original_name": None,
                "attachment_mime": None,
                "attachment_size": None,
            },
        ]
        raw_reports = [
            {
                "id": 701,
                "days_ago": 14,
                "hour": 8,
                "minute": 10,
                "reported_to": "3年2組 担任T先生",
                "report_method": "連絡帳・電話",
                "report_summary": "トイレ個室での覗き込み・扉叩きを伝え、事実確認と休み時間の見守りをお願いした。",
                "response_status": "monitoring",
                "response_note": "「遊びの延長かもしれないので、しばらくクラスの様子を見ます」との返事のみ。",
            },
            {
                "id": 702,
                "days_ago": 5,
                "hour": 15,
                "minute": 30,
                "reported_to": "3年2組 担任T先生（学年主任・教頭への共有依頼）",
                "report_method": "電話連絡",
                "report_summary": "プリント外しと廊下での発言により保健室登校となったことを伝え、学年主任・教頭先生への共有をお願いした。",
                "response_status": "unaddressed",
                "response_note": "「来月の席替えで検討します」との回答で、管理職や対策組織への共有はまだされていない。",
            },
        ]
        inaction_days = 14.0
        primary_law = "いじめ防止対策推進法 第23条（通報・組織対応義務）・第28条第1項（重大事態）"
        headline = "いじめ防止対策推進法 第28条『重大事態』該当リスクおよび第23条（組織的対応義務）に関する要請"
        reasons = [
            "登校困難シグナル：保健室・別室記録 1件、欠席記録 1件が確認されており、法第28条第1項第1号（心身の苦痛・重大な被害）および第2号（相当期間の欠席に至るリスク）への配慮が必要。",
            "初期対応経過：初回相談から 14.0日間が経過しており、法第22条・第23条に基づく学校いじめ対策組織での組織的対応が求められます。",
            "継続記録：第三者証言 1件・音声証跡 1件を含む計 4件の記録が時系列で保全済。",
        ]
        actions = [
            "本書面を学校長・教頭へ提出し、法第22条『学校いじめ対策組織』での事実確認および安全確保策の回答を依頼",
            "改善が確認できない場合、市区町村の教育委員会または法務局へ限定共有リンクを開示",
        ]

    evidence_out = []
    blocks_out = []
    prev_h = security.GENESIS_HASH

    for idx, item in enumerate(raw_items, start=1):
        rec_dt = (now - timedelta(days=item["days_ago"])).replace(
            hour=item["hour"], minute=item["minute"], second=0, microsecond=0
        )
        recorded_at_iso = rec_dt.isoformat()
        occurred_at = (rec_dt - timedelta(hours=2)).strftime("%Y-%m-%dT%H:%M")
        curr_h = security.compute_evidence_hash(
            user_id=0,
            prev_hash=prev_h,
            recorded_at_iso=recorded_at_iso,
            domain_mode=mode,
            occurred_at=occurred_at,
            location=item["location"],
            reporter_role=item["reporter_role"],
            involved_parties=item["involved_parties"],
            objective_fact=item["objective_fact"],
            subjective_note=item["subjective_note"],
            attendance_status=item["attendance_status"],
            source_type=item["source_type"],
            file_sha256=None,
            record_type=item["record_type"],
        )
        rec_id = 5000 + idx
        evidence_out.append(
            {
                "id": rec_id,
                "sequence_no": idx,
                "domain_mode": mode,
                "source_type": item["source_type"],
                "record_type": item["record_type"],
                "recorded_at_iso": recorded_at_iso,
                "occurred_at": occurred_at,
                "location": item["location"],
                "reporter_role": item["reporter_role"],
                "involved_parties": item["involved_parties"],
                "objective_fact": item["objective_fact"],
                "subjective_note": item["subjective_note"],
                "attendance_status": item["attendance_status"],
                "peak_decibel": item["peak_decibel"],
                "buffer_seconds": item["buffer_seconds"],
                "attachment_original_name": item["attachment_original_name"],
                "attachment_stored_name": None,
                "attachment_mime": item["attachment_mime"],
                "attachment_size": item["attachment_size"],
                "file_sha256": None,
                "exif_stripped": True if item["attachment_mime"] == "image/png" else False,
                "prev_hash": prev_h,
                "current_hash": curr_h,
            }
        )
        blocks_out.append(
            {
                "sequence_no": idx,
                "record_id": rec_id,
                "occurred_at": occurred_at,
                "prev_hash_ok": True,
                "content_hash_ok": True,
                "file_hash_ok": True,
                "expected_hash": curr_h,
                "actual_hash": curr_h,
            }
        )
        prev_h = curr_h

    reports_out = []
    for rep in raw_reports:
        rep_dt = (now - timedelta(days=rep["days_ago"])).replace(
            hour=rep["hour"], minute=rep["minute"], second=0, microsecond=0
        )
        rep_iso = rep_dt.isoformat()
        reports_out.append(
            {
                "id": rep["id"],
                "domain_mode": mode,
                "reported_at_iso": rep_iso,
                "reported_to": rep["reported_to"],
                "report_method": rep["report_method"],
                "report_summary": rep["report_summary"],
                "response_status": rep["response_status"],
                "response_note": rep["response_note"],
                "responded_at_iso": None,
                "record_hash": security.compute_org_report_hash(
                    domain_mode=mode,
                    reported_at_iso=rep_iso,
                    reported_to=rep["reported_to"],
                    report_method=rep["report_method"],
                    report_summary=rep["report_summary"],
                    response_status=rep["response_status"],
                    response_note=rep["response_note"],
                ),
            }
        )

    risk_summary = {
        "domain_mode": mode,
        "total_evidence_count": len(evidence_out),
        "witness_evidence_count": sum(
            1 for r in evidence_out if r["reporter_role"] == "witness_peer"
        ),
        "audio_evidence_count": sum(
            1 for r in evidence_out if r["source_type"] == "sentry_decibel"
        ),
        "separate_room_count": sum(
            1 for r in evidence_out if r["attendance_status"] == "separate_room"
        ),
        "absent_count": sum(
            1 for r in evidence_out if r["attendance_status"] == "absent"
        ),
        "unresolved_report_count": len(reports_out),
        "oldest_unresolved_reported_at": reports_out[0]["reported_at_iso"],
        "inaction_seconds": int(inaction_days * 86400),
        "inaction_days_float": inaction_days,
        "risk_level": "critical",
        "primary_law_title": primary_law,
        "statutory_alert_headline": headline,
        "statutory_reasons": reasons,
        "recommended_actions": actions,
    }

    chain_verification = {
        "domain_mode": mode,
        "valid": True,
        "status_label": "Tamper-Check Passed（お手本サンプル整合性確認済）",
        "total_records": len(evidence_out),
        "verified_at_iso": now_iso,
        "genesis_hash": security.GENESIS_HASH,
        "head_hash": prev_h,
        "blocks": blocks_out,
    }

    return {
        "is_sample": True,
        "domain_mode": mode,
        "person_aliases": aliases,
        "evidence_records": evidence_out,
        "organization_reports": reports_out,
        "risk_summary": risk_summary,
        "chain_verification": chain_verification,
    }
