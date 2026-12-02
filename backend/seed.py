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
    EvidenceRecord,
    OrganizationReport,
    PersonAlias,
    ShareToken,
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

    # Seed private person alias table for this user's demo scenario
    demo_aliases = [
        PersonAlias(
            user_id=user_id,
            real_name="田中",
            alias_label="児童A",
            role="target",
            created_at=now_iso,
        ),
        PersonAlias(
            user_id=user_id,
            real_name="鈴木",
            alias_label="児童B",
            role="target",
            created_at=now_iso,
        ),
        PersonAlias(
            user_id=user_id,
            real_name="佐藤",
            alias_label="児童C",
            role="friend",
            created_at=now_iso,
        ),
        PersonAlias(
            user_id=user_id,
            real_name="高橋先生",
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

    demo_token = f"vfy_{secrets.token_urlsafe(18)}"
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
