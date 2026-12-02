import hashlib
import math
import secrets
import struct
import uuid
import zlib
from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session

from models import CertifiedOrganization, EvidenceRecord, OrganizationReport, ShareToken
from security import (
    GENESIS_HASH,
    STORAGE_DIR,
    compute_evidence_hash,
    compute_org_report_hash,
)

JST = timezone(timedelta(hours=9))


def _generate_demo_notebook_png() -> bytes:
    """
    Generate a clean, valid RGB PNG representing a scanned handwritten contact-book note
    (lined cream notebook sheet with margin & ruled lines) in pure Python.
    """
    width, height = 360, 220
    rows = []
    for y in range(height):
        row = bytearray([0])  # Filter type 0 (None)
        for x in range(width):
            # Cream notebook background
            r, g, b = 253, 250, 241
            # Left red/rose margin line
            if x in (44, 45):
                r, g, b = 228, 140, 140
            # Horizontal ruled lines every 26px
            elif y > 24 and y % 26 == 0:
                r, g, b = 195, 213, 232
            # Simulated dark pencil stroke bars on lines 2..5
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
    """
    Generate a valid playable 16-bit mono RIFF WAVE audio clip representing an
    acoustic loud-impact / raised-voice spike captured by the 60s RAM Ring Buffer.
    """
    num_samples = int(duration_sec * sample_rate)
    samples = bytearray()
    for i in range(num_samples):
        t = i / sample_rate
        # Subtle ambient room floor + 2 distinct impact/alert bursts around 0.6s and 1.3s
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
    block_align = 2
    header = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        36 + len(data_bytes),
        b"WAVE",
        b"fmt ",
        16,
        1,  # PCM
        1,  # Mono
        sample_rate,
        byte_rate,
        block_align,
        16,  # Bits per sample
        b"data",
        len(data_bytes),
    )
    return header + data_bytes


def _save_seed_file(content: bytes, ext: str) -> tuple[str, str, int]:
    STORAGE_DIR.mkdir(parents=True, exist_ok=True)
    stored_name = f"{uuid.uuid4().hex}{ext}"
    file_sha = hashlib.sha256(content).hexdigest()
    (STORAGE_DIR / stored_name).write_bytes(content)
    return stored_name, file_sha, len(content)


def seed_demo_data(db: Session) -> dict:
    """
    Reset database and populate realistic School & Workplace demonstration data,
    including verifiable PNG/WAV attachments, SHA-256 hash chains, org inaction history,
    a ready-to-test read-only share token, and Safe Campus / Workplace Index benchmarks.
    """
    # Clean old demo files in storage
    if STORAGE_DIR.exists():
        for f in STORAGE_DIR.iterdir():
            if f.is_file():
                try:
                    f.unlink()
                except OSError:
                    pass

    db.query(EvidenceRecord).delete()
    db.query(OrganizationReport).delete()
    db.query(ShareToken).delete()
    db.query(CertifiedOrganization).delete()
    db.commit()

    now = datetime.now(JST)

    png_bytes = _generate_demo_notebook_png()
    wav_bytes = _generate_demo_sentry_wav()

    note_stored, note_sha, note_size = _save_seed_file(png_bytes, ".png")
    wav_school_stored, wav_school_sha, wav_school_size = _save_seed_file(wav_bytes, ".wav")
    wav_work_stored, wav_work_sha, wav_work_size = _save_seed_file(wav_bytes, ".wav")

    # ==========================================
    # 1. SCHOOL MODE DEMO EVIDENCE (小3女子事案)
    # ==========================================
    school_items = [
        {
            "days_ago": 16,
            "hour": 19,
            "minute": 40,
            "occurred_offset_hours": -9,
            "source_type": "vault_log",
            "location": "東校舎3階 女子トイレ（奥から2番目の個室）",
            "reporter_role": "guardian",
            "involved_parties": "児童A（3年2組）、児童B（3年2組） ※仮名・イニシャル管理",
            "objective_fact": (
                "2時間目終了後の休み時間（10:25頃）、本人が東校舎3階女子トイレ個室を使用中、"
                "児童Aおよび児童Bが隣の便器・仕切り上部から顔を出し個室内を覗き込んだ。"
                "さらに扉を外側から平手で5〜6回強く叩き、「入ってるー！」「早く出てこいよ」と笑って立ち去った。"
                "帰宅後18:30に本人が経緯を話し、保護者が連絡帳下書きメモを撮影・保全。"
            ),
            "subjective_note": (
                "本人は「またトイレで覗かれるのが怖くて学校で水分を我慢したい」と涙ぐんで訴えている。"
                "夜間になかなか寝付けない様子が見られた。"
            ),
            "attendance_status": "normal",
            "peak_decibel": None,
            "buffer_seconds": None,
            "attachment": ("連絡帳_下書き手書きメモ_撮影.png", note_stored, "image/png", note_size, note_sha),
        },
        {
            "days_ago": 10,
            "hour": 18,
            "minute": 15,
            "occurred_offset_hours": -3,
            "source_type": "vault_log",
            "location": "3年2組 教室（帰りの会・プリント配布時）",
            "reporter_role": "witness_peer",
            "involved_parties": "児童A（配布係）、目撃サポート：児童C（隣の席の友人・保護者同席記録）",
            "objective_fact": (
                "帰りの会（14:50頃）の算数宿題プリントおよび学年だより配布時、列の配り係だった児童Aが"
                "被害児童の机の上だけプリントを置かずに通過し、余った1部を被害児童のランドセル横の床に"
                "くしゃくしゃに丸めて落とした。隣の席の児童Cがその場を目撃し、床から拾って本人に手渡した事実を"
                "帰宅後に児童Cから児童C保護者経由で共有。"
            ),
            "subjective_note": (
                "目撃した児童Cも「前にも同じようにプリントを抜かしているのを見た、かわいそうだった」と証言。"
            ),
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
            "location": "3年2組 廊下ロッカー前",
            "reporter_role": "victim",
            "involved_parties": "児童A、児童B",
            "objective_fact": (
                "朝自習前の廊下ロッカー整理中（08:21頃）、児童A・児童Bが近づき「なんで先生にチクったの」"
                "「ウザいんだけど、教室来んなよ」と発言し、直後に金属製ロッカー扉を強く叩く大きな物音（ピーク84.6dB）が発生。"
                "端末メモリ内60秒リングバッファの異常音量トリガーが作動し直近音声を自動ロック保存。"
                "同日3時間目より腹痛・過呼吸気味となり、保健室にて別室待機（保健室登校へ移行）。"
            ),
            "subjective_note": (
                "担任へ相談したことが相手児童に伝わっており、報復への強い恐怖から教室の扉の前で足が震える状態。"
            ),
            "attendance_status": "separate_room",
            "peak_decibel": 84.6,
            "buffer_seconds": 60,
            "attachment": ("sentry_ringbuffer_84dB_corridor.wav", wav_school_stored, "audio/wav", wav_school_size, wav_school_sha),
        },
        {
            "days_ago": 2,
            "hour": 9,
            "minute": 10,
            "occurred_offset_hours": -1,
            "source_type": "vault_log",
            "location": "自宅玄関〜学校昇降口前（登校困難による欠席）",
            "reporter_role": "guardian",
            "involved_parties": "被害児童本人・保護者",
            "objective_fact": (
                "午前08:05に保護者付き添いで昇降口前まで向かったが、校舎を見ると腹痛と涙が止まらず歩行困難となったため、"
                "学校へ連絡のうえ終日欠席とした（先週より保健室登校3日・欠席2日が継続）。"
                "同日午前に小児科を受診し「環境ストレスに伴う心因性腹痛・登校回避反応」との所見記録あり。"
            ),
            "subjective_note": (
                "学習意欲自体はあり自宅では漢字ドリルに取り組めているが、教室・トイレ付近での再被害を極度に恐れている。"
            ),
            "attendance_status": "absent",
            "peak_decibel": None,
            "buffer_seconds": None,
            "attachment": None,
        },
    ]

    prev_hash = GENESIS_HASH
    for idx, item in enumerate(school_items, start=1):
        rec_dt = (now - timedelta(days=item["days_ago"])).replace(
            hour=item["hour"], minute=item["minute"], second=12, microsecond=0
        )
        occ_dt = rec_dt + timedelta(hours=item["occurred_offset_hours"])
        recorded_at_iso = rec_dt.isoformat()
        occurred_at = occ_dt.strftime("%Y-%m-%dT%H:%M")

        att = item["attachment"]
        file_sha = att[4] if att else None

        curr_hash = compute_evidence_hash(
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

        record = EvidenceRecord(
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
        db.add(record)
        prev_hash = curr_hash

    # School Organization Reports (15 days ago & 6 days ago -> Inaction Counter!)
    school_reports = [
        {
            "days_ago": 15,
            "hour": 8,
            "minute": 10,
            "reported_to": "3年2組 担任 T教諭",
            "report_method": "連絡帳および電話連絡",
            "report_summary": (
                "東校舎3階女子トイレ個室での覗き込み・扉叩き事案を報告。"
                "関係児童への事実確認、休み時間のトイレ付近見守り、本人への安心確保措置を要請。"
            ),
            "response_status": "monitoring",
            "response_note": (
                "「低学年〜中学年によくある悪気のない遊びの延長かもしれないので、しばらくクラスの様子を見ます」"
                "との口頭回答のみ。いじめ対策組織（法第22条）への共有や具体的な再発防止措置の連絡なし。"
            ),
        },
        {
            "days_ago": 6,
            "hour": 15,
            "minute": 30,
            "reported_to": "3年2組 担任 T教諭（学年主任・教頭への共有要請）",
            "report_method": "電話連絡（14分間）",
            "report_summary": (
                "友人目撃によるプリント外し、および朝廊下での「なんで先生にチクったの」等の報復的言動により"
                "本人が保健室登校となった事実を報告。担任抱え込みではなく学年主任・教頭への即時エスカレーションを要請。"
            ),
            "response_status": "unaddressed",
            "response_note": (
                "「来月の席替えで配慮を検討します。本人が少し過敏になっている面もあるので様子を見ましょう」と回答。"
                "管理職へのエスカレーションおよび安全確保計画の提示はいまだ未実施。"
            ),
        },
    ]

    for rep in school_reports:
        rep_dt = (now - timedelta(days=rep["days_ago"])).replace(
            hour=rep["hour"], minute=rep["minute"], second=0, microsecond=0
        )
        rep_iso = rep_dt.isoformat()
        r_hash = compute_org_report_hash(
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

    # ==========================================
    # 2. WORKPLACE MODE DEMO EVIDENCE (職場パワハラ事案)
    # ==========================================
    work_items = [
        {
            "days_ago": 18,
            "hour": 11,
            "minute": 15,
            "source_type": "sentry_decibel",
            "location": "本社4F 営業第一課 ミーティングブースB",
            "reporter_role": "victim",
            "involved_parties": "M課長（直属上長） ※仮名管理",
            "objective_fact": (
                "週次進捗確認中（11:10頃）、他メンバー5名が在席するオープンスペース隣接ブースにて、"
                "M課長がバインダーで机を強く叩き（ピーク87.2dB）、「小学生以下の頭だな、今すぐ辞表書いてこい」と"
                "約18分間にわたり大声で叱責。60秒リングバッファの音量閾値トリガーにより音声証跡を自動ロック保存。"
            ),
            "subjective_note": "動悸と手の震えが止まらず、周囲の視線もあり強い屈辱感と恐怖を感じた。",
            "attendance_status": "normal",
            "peak_decibel": 87.2,
            "buffer_seconds": 60,
            "attachment": ("sentry_meeting_87dB_lock.wav", wav_work_stored, "audio/wav", wav_work_size, wav_work_sha),
        },
        {
            "days_ago": 11,
            "hour": 17,
            "minute": 45,
            "source_type": "vault_log",
            "location": "社内チャット（Teams）および定例案件会議",
            "reporter_role": "witness_peer",
            "involved_parties": "M課長、目撃同僚：主任K",
            "objective_fact": (
                "主要顧客案件の仕様変更連絡スレッドおよび木曜定例会議の招待から相談者のみが外されており、"
                "翌日の朝会で「なぜ仕様変更を反映していないのか」とM課長が再度叱責した事実を同席していた主任Kが確認・証言。"
            ),
            "subjective_note": "業務遂行に必要な情報を遮断したうえでの叱責であり、意図的な孤立化が疑われる。",
            "attendance_status": "separate_room",
            "peak_decibel": None,
            "buffer_seconds": None,
            "attachment": None,
        },
        {
            "days_ago": 4,
            "hour": 14,
            "minute": 0,
            "source_type": "vault_log",
            "location": "心療内科クリニック受診 → 自宅療養（休職申出）",
            "reporter_role": "victim",
            "involved_parties": "相談者本人・産業医面談予約",
            "objective_fact": (
                "不眠・嘔気・出勤時の過呼吸症状が悪化し心療内科を受診。「職場での持続的心理的負荷による適応障害（1ヶ月の休養を要する）」"
                "との診断書が発行され、同日人事に診断書写しを提出し休職・欠勤へ移行。"
            ),
            "subjective_note": "早期の部署異動または安全配慮措置が講じられれば復職を希望している。",
            "attendance_status": "absent",
            "peak_decibel": None,
            "buffer_seconds": None,
            "attachment": None,
        },
    ]

    prev_w_hash = GENESIS_HASH
    for idx, item in enumerate(work_items, start=1):
        rec_dt = (now - timedelta(days=item["days_ago"])).replace(
            hour=item["hour"], minute=item["minute"], second=30, microsecond=0
        )
        recorded_at_iso = rec_dt.isoformat()
        occurred_at = rec_dt.strftime("%Y-%m-%dT%H:%M")
        att = item["attachment"]
        file_sha = att[4] if att else None

        curr_hash = compute_evidence_hash(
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
    w_summary = "M課長による衆人環視での机叩き・退職強要発言を報告し、事実調査および業務ライン分離（安全配慮措置）を要請。"
    w_note = "「繁忙期で課長も熱が入っているだけと思われるため、まずは当事者間でコミュニケーションを工夫し様子を見てください」と回答、ヒアリング未実施。"
    db.add(
        OrganizationReport(
            domain_mode="workplace",
            reported_at_iso=w_rep_iso,
            reported_to="人事労務部 コンプライアンス相談窓口",
            report_method="社内ハラスメント相談フォーム",
            report_summary=w_summary,
            response_status="monitoring",
            response_note=w_note,
            responded_at_iso=None,
            record_hash=compute_org_report_hash(
                domain_mode="workplace",
                reported_at_iso=w_rep_iso,
                reported_to="人事労務部 コンプライアンス相談窓口",
                report_method="社内ハラスメント相談フォーム",
                report_summary=w_summary,
                response_status="monitoring",
                response_note=w_note,
            ),
        )
    )

    # ==========================================
    # 3. INITIAL DEMO SHARE TOKEN
    # ==========================================
    demo_token = f"vfy_{secrets.token_urlsafe(18)}"
    db.add(
        ShareToken(
            token=demo_token,
            domain_mode="school",
            recipient_label="〇〇市教育委員会 学校教育部 指導課 担当官様（検証用デモ共有）",
            purpose="いじめ防止対策推進法第28条に基づく時系列事実経過・SHA-256証跡確認",
            created_at_iso=now.isoformat(),
            expires_at_iso=(now + timedelta(days=14)).isoformat(),
            is_revoked=False,
            access_count=1,
        )
    )

    # ==========================================
    # 4. SAFE CAMPUS / SAFE WORKPLACE INDEX DATA
    # ==========================================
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
            domain_mode="school",
            org_code="SC-JP-0308",
            org_name="町立ひかり北小学校",
            region="長野県・松本地域",
            avg_initial_response_hours=21.8,
            within_48h_rate=94.0,
            team_escalation_rate=92.5,
            certification_tier="Verified",
            public_pledge="保護者・友人からの匿名サポート証言を48時間以内に複数教員で事実確認し、書面で初期対応方針を回答。",
            verified_at_iso=(now - timedelta(days=20)).isoformat(),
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
        CertifiedOrganization(
            domain_mode="workplace",
            org_code="SW-JP-1109",
            org_name="医療法人社団 仁和メディカルケア",
            region="大阪府・大阪市（医療・福祉）",
            avg_initial_response_hours=18.0,
            within_48h_rate=96.4,
            team_escalation_rate=95.0,
            certification_tier="Gold",
            public_pledge="全相談に対して48時間以内の書面一次回答を義務化し、報復人事・不利益取扱いの監査を四半期ごとに公開。",
            verified_at_iso=(now - timedelta(days=15)).isoformat(),
        ),
    ]
    for org in certified_orgs:
        db.add(org)

    db.commit()
    return {
        "seeded": True,
        "school_evidence_count": len(school_items),
        "workplace_evidence_count": len(work_items),
        "demo_share_token": demo_token,
    }
