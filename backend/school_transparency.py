import hashlib
import os
import re
import statistics
from datetime import datetime, timedelta, timezone
from typing import List, Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from models import (
    CommunityNote,
    EvidenceRecord,
    NoteVote,
    OrganizationReport,
    School,
    SchoolOfficialAction,
    SchoolTelemetry,
    User,
)

JST = timezone(timedelta(hours=9))
K_ANONYMITY_MIN_HOUSEHOLDS = 3
BRIDGING_PUBLISH_THRESHOLD = 1.0

_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
_PHONE_RE = re.compile(r"\b0\d{1,4}-\d{1,4}-\d{3,4}\b|\b0[789]0\d{8}\b")
_SLANDER_WORDS = ("死ね", "殺す", "クズ", "ゴミ人間", "バカ教師", "無能", "晒す")


def compute_user_telemetry_hash(user_id: int) -> str:
    """One-way salted SHA-256 hash so telemetry cannot be reversed back to user_id."""
    salt = os.getenv("JWT_SECRET_KEY", "momy-and-telemetry-default-salt-2026")
    return hashlib.sha256(f"{salt}|school_telemetry_user:{user_id}".encode("utf-8")).hexdigest()


def sync_user_school_telemetry(db: Session, user: User) -> None:
    """
    Sync anonymized numeric-only metrics for `user` into `school_telemetry`
    ONLY when `user.telemetry_opt_in` is True and `user.school_code` is set.
    Contains zero PII and zero free-text.
    """
    u_hash = compute_user_telemetry_hash(user.id)

    if not user.telemetry_opt_in or not user.school_code:
        db.query(SchoolTelemetry).filter(SchoolTelemetry.user_hash == u_hash).delete()
        db.commit()
        return

    school = db.query(School).filter(School.school_code == user.school_code).first()
    if not school:
        return

    # Remove telemetry on any previously selected school if user changed schools
    db.query(SchoolTelemetry).filter(
        SchoolTelemetry.user_hash == u_hash,
        SchoolTelemetry.school_code != user.school_code,
    ).delete()

    reports = (
        db.query(OrganizationReport)
        .filter(
            OrganizationReport.user_id == user.id,
            OrganizationReport.domain_mode == "school",
        )
        .order_by(OrganizationReport.reported_at_iso.asc())
        .all()
    )
    if not reports:
        db.commit()
        return

    first_rep = reports[0]
    now = datetime.now(JST)

    try:
        rep_dt = datetime.fromisoformat(first_rep.reported_at_iso)
        if rep_dt.tzinfo is None:
            rep_dt = rep_dt.replace(tzinfo=JST)
    except ValueError:
        rep_dt = now - timedelta(hours=12)

    if first_rep.response_status in ("guided", "escalated", "resolved"):
        if first_rep.responded_at_iso:
            try:
                ans_dt = datetime.fromisoformat(first_rep.responded_at_iso)
                if ans_dt.tzinfo is None:
                    ans_dt = ans_dt.replace(tzinfo=JST)
                lead_hours = max(0.5, (ans_dt - rep_dt).total_seconds() / 3600.0)
            except ValueError:
                lead_hours = 24.0
        else:
            lead_hours = 24.0
        within_48h = lead_hours <= 48.0
    else:
        lead_hours = max(0.5, (now - rep_dt).total_seconds() / 3600.0)
        within_48h = False

    records = (
        db.query(EvidenceRecord)
        .filter(
            EvidenceRecord.user_id == user.id,
            EvidenceRecord.domain_mode == "school",
        )
        .all()
    )
    statuses = {r.attendance_status for r in records}
    if "absent" in statuses:
        att_signal = "absent"
    elif "separate_room" in statuses:
        att_signal = "separate_room"
    else:
        att_signal = "normal"

    existing = (
        db.query(SchoolTelemetry)
        .filter(
            SchoolTelemetry.school_code == user.school_code,
            SchoolTelemetry.user_hash == u_hash,
        )
        .first()
    )
    now_iso = now.replace(microsecond=0).isoformat()
    if existing:
        existing.lead_time_hours = round(lead_hours, 2)
        existing.responded_within_48h = within_48h
        existing.attendance_signal = att_signal
        existing.updated_at_iso = now_iso
    else:
        db.add(
            SchoolTelemetry(
                school_code=user.school_code,
                user_hash=u_hash,
                lead_time_hours=round(lead_hours, 2),
                responded_within_48h=within_48h,
                attendance_signal=att_signal,
                updated_at_iso=now_iso,
            )
        )
    db.commit()


def aggregate_school_telemetry(db: Session, school_code: str) -> dict:
    """
    Aggregate numeric telemetry for a school with strict k-anonymity enforcement (k >= 3).
    If fewer than 3 distinct `user_hash` rows exist, all detailed metrics are masked.
    """
    rows = (
        db.query(SchoolTelemetry)
        .filter(SchoolTelemetry.school_code == school_code)
        .all()
    )
    distinct_hashes = {r.user_hash for r in rows}
    count = len(distinct_hashes)

    if count < K_ANONYMITY_MIN_HOUSEHOLDS:
        return {
            "is_locked": True,
            "k_threshold": K_ANONYMITY_MIN_HOUSEHOLDS,
            "lock_message": "データ収集中：3世帯以上の独立した記録で公開",
            "household_count": None,
            "median_lead_time_hours": None,
            "within_48h_rate": None,
            "separate_or_absent_rate": None,
            "safe_campus_tier": "Locked",
            "safe_campus_label": "データ収集中（3世帯以上で公開）",
        }

    lead_times = [r.lead_time_hours for r in rows]
    median_hours = round(float(statistics.median(lead_times)), 1)
    within_48h_pct = round(
        100.0 * sum(1 for r in rows if r.responded_within_48h) / len(rows), 1
    )
    sep_abs_pct = round(
        100.0
        * sum(1 for r in rows if r.attendance_signal in ("separate_room", "absent"))
        / len(rows),
        1,
    )

    if within_48h_pct >= 80.0 and median_hours <= 24.0:
        tier = "Platinum"
        label = "Safe Campus プラチナ認証（24時間以内迅速対応）"
    elif within_48h_pct >= 65.0 and median_hours <= 48.0:
        tier = "Gold"
        label = "Safe Campus ゴールド認証（48時間以内誠実対応）"
    elif within_48h_pct >= 50.0:
        tier = "Verified"
        label = "Safe Campus 確認済（標準対応）"
    else:
        tier = "NeedsImprovement"
        label = "初期対応スピード改善確認中"

    return {
        "is_locked": False,
        "k_threshold": K_ANONYMITY_MIN_HOUSEHOLDS,
        "lock_message": None,
        "household_count": count,
        "median_lead_time_hours": median_hours,
        "within_48h_rate": within_48h_pct,
        "separate_or_absent_rate": sep_abs_pct,
        "safe_campus_tier": tier,
        "safe_campus_label": label,
    }


def validate_community_note_body(body: str) -> str:
    clean = body.strip()
    if len(clean) < 10:
        raise HTTPException(
            status_code=400,
            detail="補足ノートは10文字以上で具体的な制度・対応状況をお書きください。",
        )
    if len(clean) > 1200:
        raise HTTPException(status_code=400, detail="補足ノートは1200文字以内で入力してください。")
    if _EMAIL_RE.search(clean) or _PHONE_RE.search(clean):
        raise HTTPException(
            status_code=400,
            detail="個人情報保護のため、電話番号やメールアドレスは記載できません。",
        )
    if any(w in clean for w in _SLANDER_WORDS):
        raise HTTPException(
            status_code=400,
            detail="誹謗中傷や攻撃的な表現が含まれているため投稿できません。客観的な対応手順や事実のみをご記載ください。",
        )
    return clean


def recompute_note_bridging_status(db: Session, note: CommunityNote) -> CommunityNote:
    """
    Community Notes Bridging Consensus Algorithm:
    A note is published ONLY when BOTH `parent` AND `educator_or_third_party` perspectives
    give net positive `helpful` ratings and the harmonic bridging score >= 1.0.
    One-sided partisan voting from a single stance group NEVER publishes a note.
    """
    votes: List[NoteVote] = (
        db.query(NoteVote).filter(NoteVote.note_id == note.id).all()
    )

    p_help = sum(1 for v in votes if v.stance == "parent" and v.vote == "helpful")
    p_not = sum(1 for v in votes if v.stance == "parent" and v.vote == "not_helpful")
    e_help = sum(
        1 for v in votes if v.stance == "educator_or_third_party" and v.vote == "helpful"
    )
    e_not = sum(
        1 for v in votes if v.stance == "educator_or_third_party" and v.vote == "not_helpful"
    )

    net_parent = p_help - (1.5 * p_not)
    net_educator = e_help - (1.5 * e_not)

    if p_help >= 1 and e_help >= 1 and net_parent > 0 and net_educator > 0:
        bridging_score = round(
            (2.0 * net_parent * net_educator) / (net_parent + net_educator), 2
        )
    else:
        bridging_score = 0.0

    note.parent_helpful_count = p_help
    note.educator_helpful_count = e_help
    note.not_helpful_count = p_not + e_not
    note.bridging_score = bridging_score
    note.status = (
        "published" if bridging_score >= BRIDGING_PUBLISH_THRESHOLD else "pending"
    )

    db.commit()
    db.refresh(note)
    return note


def seed_schools_and_transparency_if_empty(db: Session) -> None:
    """
    Seed 6 realistic schools with MEXT baseline stats, k-anonymous telemetry samples
    (rapid-response schools, delayed-response school, and <3 household locked schools),
    verified school official actions, and Bridging-verified community notes.
    """
    if db.query(School).count() > 0:
        return

    now = datetime.now(JST).replace(microsecond=0)

    # Create system seed reviewer accounts for initial community note consensus examples
    seed_parent_user = db.query(User).filter(User.google_sub == "system:seed_parent").first()
    if not seed_parent_user:
        seed_parent_user = User(
            google_sub="system:seed_parent",
            email="seed-parent@momy-and.local",
            name="地域保護者サポーター",
            created_at=now.isoformat(),
        )
        db.add(seed_parent_user)

    seed_edu_user = db.query(User).filter(User.google_sub == "system:seed_educator").first()
    if not seed_edu_user:
        seed_edu_user = User(
            google_sub="system:seed_educator",
            email="seed-educator@momy-and.local",
            name="スクールカウンセラー・第三者評価員",
            created_at=now.isoformat(),
        )
        db.add(seed_edu_user)
    db.flush()

    schools_data = [
        School(
            school_code="1311201000142",
            name="世田谷区立わかば未来小学校",
            prefecture="東京都",
            municipality="世田谷区",
            school_type="小学校",
            official_bullying_cases=48,
            official_resolution_rate=96.0,
            official_truancy_rate=1.8,
        ),
        School(
            school_code="1410302000218",
            name="横浜市立あおぞら中学校",
            prefecture="神奈川県",
            municipality="横浜市",
            school_type="中学校",
            official_bullying_cases=34,
            official_resolution_rate=91.5,
            official_truancy_rate=3.4,
        ),
        School(
            school_code="1312001000305",
            name="練馬区立ひまわり東小学校",
            prefecture="東京都",
            municipality="練馬区",
            school_type="小学校",
            official_bullying_cases=6,
            official_resolution_rate=68.0,
            official_truancy_rate=3.9,
        ),
        School(
            school_code="2710001000411",
            name="大阪市立さくら南小学校",
            prefecture="大阪府",
            municipality="大阪市",
            school_type="小学校",
            official_bullying_cases=22,
            official_resolution_rate=85.0,
            official_truancy_rate=2.5,
        ),
        School(
            school_code="2310002000519",
            name="名古屋市立みどり台中学校",
            prefecture="愛知県",
            municipality="名古屋市",
            school_type="中学校",
            official_bullying_cases=19,
            official_resolution_rate=82.0,
            official_truancy_rate=4.1,
        ),
        School(
            school_code="2020201000608",
            name="松本市立アルプス北小学校",
            prefecture="長野県",
            municipality="松本市",
            school_type="小学校",
            official_bullying_cases=31,
            official_resolution_rate=94.2,
            official_truancy_rate=1.9,
        ),
    ]
    for s in schools_data:
        db.add(s)
    db.flush()

    def add_synth_telemetry(
        code: str, samples: List[tuple[float, bool, str]]
    ) -> None:
        for idx, (hours, within48, att) in enumerate(samples, start=1):
            h = hashlib.sha256(f"seed:{code}:hh:{idx}".encode("utf-8")).hexdigest()
            db.add(
                SchoolTelemetry(
                    school_code=code,
                    user_hash=h,
                    lead_time_hours=hours,
                    responded_within_48h=within48,
                    attendance_signal=att,
                    updated_at_iso=(now - timedelta(days=idx * 2)).isoformat(),
                )
            )

    # 1. わかば未来小: 6 households, rapid response (Platinum)
    add_synth_telemetry(
        "1311201000142",
        [
            (5.5, True, "normal"),
            (8.0, True, "normal"),
            (6.5, True, "separate_room"),
            (12.0, True, "normal"),
            (7.0, True, "normal"),
            (16.0, True, "normal"),
        ],
    )

    # 2. あおぞら中: 4 households, solid response (Gold)
    add_synth_telemetry(
        "1410302000218",
        [
            (18.0, True, "normal"),
            (26.0, True, "separate_room"),
            (32.0, True, "normal"),
            (54.0, False, "separate_room"),
        ],
    )

    # 3. ひまわり東小: 5 households, slow initial response tendency (NeedsImprovement)
    add_synth_telemetry(
        "1312001000305",
        [
            (168.0, False, "separate_room"),
            (240.0, False, "absent"),
            (144.0, False, "separate_room"),
            (36.0, True, "normal"),
            (192.0, False, "absent"),
        ],
    )

    # 4. さくら南小: ONLY 2 households (< 3 -> k-Anonymity LOCKED!)
    add_synth_telemetry(
        "2710001000411",
        [
            (14.0, True, "normal"),
            (28.0, True, "normal"),
        ],
    )

    # 5. みどり台中: ONLY 1 household (< 3 -> k-Anonymity LOCKED!)
    add_synth_telemetry(
        "2310002000519",
        [
            (40.0, True, "separate_room"),
        ],
    )

    # 6. アルプス北小: 3 households (exact k=3 threshold -> UNLOCKED!)
    add_synth_telemetry(
        "2020201000608",
        [
            (10.0, True, "normal"),
            (19.5, True, "normal"),
            (22.0, True, "separate_room"),
        ],
    )

    # Official School Actions
    official_actions = [
        SchoolOfficialAction(
            school_code="1311201000142",
            title="相談受付から24時間以内の「複数教員・SCチーム面談」ルール運用中",
            action_body=(
                "連絡帳・電話・タブレット相談フォームのいずれから寄せられたご相談も、"
                "担任1人で抱え込まず当日中に生活指導主任・養護教諭・管理職へ共有し、"
                "翌登校日までに安全確保プランをご家庭へお返しする体制を徹底しています。"
            ),
            department_name="校長室・学校いじめ対策委員会",
            published_at_iso=(now - timedelta(days=14)).isoformat(),
            is_verified=True,
        ),
        SchoolOfficialAction(
            school_code="1311201000142",
            title="別室「ほっとルーム」からのオンライン授業同時配信と出席扱いガイド",
            action_body=(
                "教室に入りづらい日は朝から予約なしで別室『ほっとルーム』を利用でき、"
                "希望に応じて授業配信視聴・プリント学習を出席扱いとして柔軟にサポートしています。"
            ),
            department_name="養護教諭・学習支援チーム",
            published_at_iso=(now - timedelta(days=30)).isoformat(),
            is_verified=True,
        ),
        SchoolOfficialAction(
            school_code="1410302000218",
            title="生徒タブレットからの匿名SOSスタンプ＆週2回のSC予約枠拡充",
            action_body=(
                "今年度よりスクールカウンセラーの来校日を週1日から週2日へ拡充し、"
                "保護者の方もWebフォームから直接面談予約ができるようになりました。"
            ),
            department_name="生徒指導部・教育相談担当",
            published_at_iso=(now - timedelta(days=20)).isoformat(),
            is_verified=True,
        ),
        SchoolOfficialAction(
            school_code="2020201000608",
            title="アンケート年6回実施および全相談への48時間以内一次回答の取り組み",
            action_body="小さな違和感の段階から拾い上げるため隔月で生活アンケートを実施し、認知件数の積極的把握と早期解消に努めています。",
            department_name="学校いじめ対策委員会",
            published_at_iso=(now - timedelta(days=18)).isoformat(),
            is_verified=True,
        ),
    ]
    for oa in official_actions:
        db.add(oa)

    # Seed Community Notes (Both Published via Bridging Consensus & Pending for Review)
    note1 = CommunityNote(
        school_code="1311201000142",
        author_user_id=seed_parent_user.id,
        author_stance="parent",
        note_body=(
            "年間認知件数は48件と多めに見えますが、ちょっとした言葉のトラブルやからかいも"
            "隠さずアンケートで1件としてカウントし、その日のうちに双方の家庭へ丁寧に連絡をくれるため安心感があります。"
        ),
        status="published",
        bridging_score=2.4,
        parent_helpful_count=3,
        educator_helpful_count=2,
        not_helpful_count=0,
        created_at_iso=(now - timedelta(days=10)).isoformat(),
    )
    note2 = CommunityNote(
        school_code="1312001000305",
        author_user_id=seed_parent_user.id,
        author_stance="parent",
        note_body=(
            "連絡帳や口頭での相談だけだと『しばらく様子を見ましょう』となり対応まで1週間以上かかるケースがありましたが、"
            "時系列をまとめたA4書面を副校長先生宛てに提出したところ、3日以内に対策会議と別室対応が組まれました。書面での相談が有効です。"
        ),
        status="published",
        bridging_score=2.0,
        parent_helpful_count=2,
        educator_helpful_count=2,
        not_helpful_count=0,
        created_at_iso=(now - timedelta(days=8)).isoformat(),
    )
    note3_pending = CommunityNote(
        school_code="1312001000305",
        author_user_id=seed_parent_user.id,
        author_stance="parent",
        note_body=(
            "今年度2学期から水曜午後にスクールカウンセラー直通の電話予約枠（教頭先生窓口）が新設されたとのことです。"
        ),
        status="pending",
        bridging_score=0.0,
        parent_helpful_count=1,
        educator_helpful_count=0,
        not_helpful_count=0,
        created_at_iso=(now - timedelta(days=2)).isoformat(),
    )
    db.add_all([note1, note2, note3_pending])
    db.flush()

    # Record underlying seed votes for note3_pending (1 parent vote only -> still pending!)
    db.add(
        NoteVote(
            note_id=note3_pending.id,
            voter_user_id=seed_parent_user.id,
            stance="parent",
            vote="helpful",
            created_at_iso=now.isoformat(),
        )
    )

    db.commit()
