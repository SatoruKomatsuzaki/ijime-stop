import json
import os
import re
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from typing import Optional

JST = timezone(timedelta(hours=9))

SCHOOL_LOCATIONS = [
    ("トイレ", ["トイレ", "便所", "個室", "手洗い"]),
    ("教室", ["教室", "クラス", "自分の席", "机", "黒板", "帰りの会", "朝の会", "授業中"]),
    ("廊下", ["廊下", "ロッカー", "階段", "渡り廊下"]),
    ("体育館", ["体育館", "更衣室", "校庭", "運動場", "プール", "体育"]),
    ("下駄箱", ["下駄箱", "昇降口", "靴箱", "玄関"]),
    ("登下校", ["登校", "下校", "通学路", "帰り道", "校門", "バス", "電車"]),
    ("保健室", ["保健室", "相談室", "別室"]),
]

WORKPLACE_LOCATIONS = [
    ("会議室", ["会議室", "ミーティング", "面談", "1on1", "ブース"]),
    ("チャット・メール", ["チャット", "Slack", "Teams", "メール", "LINE", "グループ", "スレッド"]),
    ("オンライン会議", ["Zoom", "Meet", "オンライン", "Web会議", "リモート会議"]),
    ("休憩室", ["休憩室", "給湯室", "食堂", "倉庫", "ロッカー"]),
    ("移動・外出先", ["営業車", "車内", "出張", "取引先", "会食", "飲み会", "外出"]),
    ("オフィス", ["オフィス", "執務室", "デスク", "社内", "職場", "フロア", "朝礼"]),
]

EMOTION_KEYWORDS = [
    "怖かった",
    "こわかった",
    "怖い",
    "こわい",
    "恐怖",
    "悲しかった",
    "悲しい",
    "かなしい",
    "つらかった",
    "つらい",
    "辛かった",
    "辛い",
    "嫌だった",
    "いやだった",
    "イヤだった",
    "ショック",
    "不安",
    "泣いた",
    "泣いて",
    "涙",
    "震え",
    "お腹が痛",
    "腹痛",
    "頭が痛",
    "頭痛",
    "吐き気",
    "気持ち悪",
    "過呼吸",
    "動悸",
    "眠れな",
    "行きたくない",
    "行くのが怖",
    "苦しい",
]


def _parse_base_datetime(client_now_iso: Optional[str]) -> datetime:
    if client_now_iso:
        try:
            dt = datetime.fromisoformat(client_now_iso)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=JST)
            return dt.astimezone(JST)
        except ValueError:
            pass
    return datetime.now(JST)


def _infer_occurred_at(text: str, base_dt: datetime) -> str:
    target = base_dt

    # Relative date detection
    if any(w in text for w in ("一昨日", "おととい")):
        target = target - timedelta(days=2)
    elif any(w in text for w in ("昨日", "きのう")):
        target = target - timedelta(days=1)
    elif "先週" in text:
        target = target - timedelta(days=7)
    else:
        m_date = re.search(r"(\d{1,2})月\s*(\d{1,2})日", text)
        if m_date:
            month, day = int(m_date.group(1)), int(m_date.group(2))
            try:
                target = target.replace(month=month, day=day)
            except ValueError:
                pass

    # Explicit clock time vs school period / time-of-day
    m_time = re.search(r"(\d{1,2})時(?:\s*(\d{1,2})分|(半))?", text)
    # Avoid matching "2時間目" as 2 o'clock!
    is_period_word = bool(re.search(r"\d{1,2}\s*時間目|\d{1,2}\s*校時", text))

    hour, minute = target.hour, target.minute

    if m_time and not is_period_word:
        h = int(m_time.group(1))
        if "午後" in text and h < 12:
            h += 12
        if 0 <= h <= 23:
            hour = h
            if m_time.group(2):
                minute = min(59, int(m_time.group(2)))
            elif m_time.group(3):
                minute = 30
            else:
                minute = 0
    elif "2時間目の休み" in text or "２時間目の休み" in text or "中休み" in text or "業間" in text:
        hour, minute = 10, 25
    elif "1時間目" in text or "１時間目" in text or "1校時" in text:
        hour, minute = 9, 10
    elif "2時間目" in text or "２時間目" in text or "2校時" in text:
        hour, minute = 9, 55
    elif "3時間目" in text or "３時間目" in text or "3校時" in text:
        hour, minute = 11, 0
    elif "4時間目" in text or "４時間目" in text or "4校時" in text:
        hour, minute = 11, 55
    elif any(w in text for w in ("昼休み", "給食", "お昼")):
        hour, minute = 12, 50
    elif "5時間目" in text or "５時間目" in text or "5校時" in text:
        hour, minute = 13, 55
    elif "6時間目" in text or "６時間目" in text or "6校時" in text:
        hour, minute = 14, 45
    elif any(w in text for w in ("帰りの会", "放課後", "下校", "帰り道")):
        hour, minute = 15, 20
    elif any(w in text for w in ("今朝", "朝自習", "朝の会", "登校時", "朝礼")):
        hour, minute = 8, 25
    elif "夕方" in text:
        hour, minute = 17, 0
    elif "夜" in text:
        hour, minute = 20, 0

    target = target.replace(hour=hour, minute=minute, second=0, microsecond=0)
    return target.strftime("%Y-%m-%dT%H:%M")


def _infer_location(text: str, domain_mode: str) -> str:
    table = SCHOOL_LOCATIONS if domain_mode == "school" else WORKPLACE_LOCATIONS

    # Check primary locations first (excluding 保健室 if another incident place is present)
    for label, keywords in table:
        if label == "保健室":
            continue
        if any(kw in text for kw in keywords):
            return label

    if domain_mode == "school" and any(kw in text for kw in ("保健室", "相談室", "別室")):
        return "保健室"

    return table[0][0] if not text.strip() else "その他"


def _infer_attendance(text: str) -> str:
    if any(
        kw in text
        for kw in (
            "休んだ",
            "休みました",
            "お休み",
            "欠席",
            "行けなかった",
            "登校できな",
            "休職",
            "欠勤",
            "早退",
        )
    ):
        return "absent"
    if any(
        kw in text
        for kw in (
            "保健室に行",
            "保健室へ",
            "保健室で",
            "保健室登校",
            "別室",
            "相談室で過ご",
            "在宅に切り替",
        )
    ):
        return "separate_room"
    return "normal"


def _infer_reporter_and_parties(text: str, domain_mode: str) -> tuple[str, str]:
    role = "guardian" if domain_mode == "school" else "victim"
    if any(w in text for w in ("友達が", "友人が", "隣の席の", "同僚の", "見かけた", "目撃")):
        role = "witness_peer"
    elif any(w in text for w in ("子どもが", "娘が", "息子が", "うちの子", "本人から聞")):
        role = "guardian"
    elif any(w in text for w in ("私が", "ぼくが", "わたしが", "自分だけ", "覗かれて", "言われて")):
        role = "victim"

    parties = []
    for m in re.finditer(
        r"([A-ZＡ-Ｚ]さん|[A-ZＡ-Ｚ]くん|[A-ZＡ-Ｚ]ちゃん|児童[A-ZＡ-Ｚ]|[A-ZＡ-Ｚ]課長|[A-ZＡ-Ｚ]部長|課長|部長|主任|担任)",
        text,
    ):
        val = m.group(1)
        if val not in parties:
            parties.append(val)

    return role, "、".join(parties)


def _split_fact_and_feeling(text: str) -> tuple[str, str]:
    cleaned = re.sub(r"\s+", " ", text.strip())
    if not cleaned:
        return "", ""

    # Split into natural segments by sentence/comma boundaries
    raw_clauses = [
        c.strip()
        for c in re.split(r"[。！？\n]+|、(?=そのあと|その後|保健室|怖|こわ|悲|つら|泣|お腹|休)", cleaned)
        if c.strip()
    ]

    fact_parts: list[str] = []
    feeling_parts: list[str] = []

    # Pattern where a passive/causal action is immediately followed by an emotional predicate:
    # e.g. "トイレを上から覗かれて怖かった" -> action="トイレを上から覗かれた", feeling="怖かった"
    combo_re = re.compile(
        r"^(.+?(?:れて|られて|されて|われて|叩かれて|蹴られて|押されて|隠されて|外されて|捨てられて|落とされて|睨まれて|怒鳴られて|無視されて))"
        r"(?:すごく|とても|本当に|すごく|めっちゃ|かなり)?\s*"
        r"((?:怖|こわ|悲|かな|つら|辛|嫌|いや|イヤ|ショック|不安|苦し|泣|涙|震え|お腹が痛|腹痛|頭が痛|吐き気|過呼吸|動悸).*)$"
    )

    for clause in raw_clauses:
        m_combo = combo_re.match(clause)
        if m_combo:
            action_part = m_combo.group(1)
            emotion_part = m_combo.group(2).strip()
            # Convert trailing "〜て" to clean past tense "〜た"
            if action_part.endswith("て"):
                action_part = action_part[:-1] + "た"
            fact_parts.append(action_part)
            feeling_parts.append(emotion_part)
            continue

        has_emotion = any(ekw in clause for ekw in EMOTION_KEYWORDS)
        has_concrete_action = any(
            akw in clause
            for akw in (
                "言われ",
                "された",
                "覗かれ",
                "叩かれ",
                "取られ",
                "隠され",
                "外され",
                "捨てられ",
                "落とされ",
                "怒鳴られ",
                "無視され",
                "保健室に行",
                "保健室へ",
                "休んだ",
                "欠席",
                "早退",
                "「",
            )
        )

        if has_emotion and not has_concrete_action:
            feeling_parts.append(clause)
        elif has_emotion and has_concrete_action:
            # Keep concrete fact and also record emotional impact
            fact_parts.append(clause)
            for ekw in EMOTION_KEYWORDS:
                if ekw in clause:
                    feeling_parts.append(clause)
                    break
        else:
            fact_parts.append(clause)

    if not fact_parts:
        fact_parts.append(cleaned)

    # Polish objective_fact into calm report-ready Japanese sentences
    polished_facts = []
    for fp in fact_parts:
        s = fp.strip("、。 ")
        if not s:
            continue
        # Remove leading conversational fillers
        s = re.sub(r"^(えっと|あの|なんか|実は)\s*", "", s)
        if not s.endswith(("。", "」")):
            s += "。"
        polished_facts.append(s)

    objective_fact = "".join(polished_facts)

    polished_feelings = []
    for ep in feeling_parts:
        e = ep.strip("、。 ")
        if e and e not in polished_feelings:
            polished_feelings.append(e)

    subjective_note = "。".join(polished_feelings)
    if subjective_note and not subjective_note.endswith("。"):
        subjective_note += "。"

    return objective_fact, subjective_note


def structure_with_rules(
    text: str, domain_mode: str = "school", client_now_iso: Optional[str] = None
) -> dict:
    base_dt = _parse_base_datetime(client_now_iso)
    occurred_at = _infer_occurred_at(text, base_dt)
    location = _infer_location(text, domain_mode)
    attendance_status = _infer_attendance(text)
    reporter_role, involved_parties = _infer_reporter_and_parties(text, domain_mode)
    objective_fact, subjective_note = _split_fact_and_feeling(text)

    return {
        "occurred_at": occurred_at,
        "location": location,
        "reporter_role": reporter_role,
        "involved_parties": involved_parties,
        "objective_fact": objective_fact,
        "subjective_note": subjective_note,
        "attendance_status": attendance_status,
        "engine_used": "rule_based",
    }


def _call_gemini_structure(
    text: str,
    domain_mode: str,
    base_dt: datetime,
    api_key: str,
) -> Optional[dict]:
    allowed_locations = (
        ["教室", "トイレ", "廊下", "保健室", "体育館", "下駄箱", "登下校", "その他"]
        if domain_mode == "school"
        else ["オフィス", "会議室", "休憩室", "チャット・メール", "オンライン会議", "移動・外出先", "その他"]
    )

    system_prompt = (
        "あなたは、いじめやハラスメントに悩む本人・家族の話し言葉を、"
        "公的機関（学校長・教育委員会・労働基準監督署・弁護士）へ提出できる正確で落ち着いた記録へ整理する支援AIです。\n"
        f"現在基準日時（JST）: {base_dt.strftime('%Y-%m-%dT%H:%M')}\n"
        f"対象モード: {'学校（いじめ記録）' if domain_mode == 'school' else '職場（ハラスメント記録）'}\n"
        "以下のルールを厳守してJSONのみを出力してください：\n"
        "1. occurred_at: 基準日時をもとに「今日」「きのう」「2時間目の休み時間(10:25頃)」等を反映した YYYY-MM-DDTHH:MM 形式。\n"
        f"2. location: 事案が発生した主な場所を {allowed_locations} の中から最も適切な1つで返す（事案後に保健室へ避難した場合は事案発生場所を優先）。\n"
        "3. objective_fact: 作り話や誇張を一切加えず、入力された出来事・発言・行動を客観的で簡潔な事実文（〜された。〜へ移動した。等）に整える。\n"
        "4. subjective_note: 本人の恐怖・悲しみ・不安・腹痛などの気持ちや体調変化を抽出して優しく簡潔にまとめる（該当がなければ空文字）。\n"
        "5. attendance_status: 欠席・休職なら 'absent'、保健室・別室・在宅退避なら 'separate_room'、それ以外は 'normal'。\n"
        "6. reporter_role: 'victim', 'guardian', 'witness_peer', 'staff_witness' のいずれか。\n"
        "7. involved_parties: 登場した相手の呼称やイニシャル（特定できなければ空文字）。\n"
        "8. persons: テキスト内に登場した具体的な人物名（例：田中くん、山田先生）の配列。各要素は real_name と role ('target'|'friend'|'teacher'|'other')。"
    )

    payload = {
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": [{"role": "user", "parts": [{"text": text}]}],
        "generationConfig": {
            "temperature": 0.1,
            "responseMimeType": "application/json",
            "responseSchema": {
                "type": "OBJECT",
                "properties": {
                    "occurred_at": {"type": "STRING"},
                    "location": {"type": "STRING"},
                    "reporter_role": {
                        "type": "STRING",
                        "enum": ["victim", "guardian", "witness_peer", "staff_witness"],
                    },
                    "involved_parties": {"type": "STRING"},
                    "objective_fact": {"type": "STRING"},
                    "subjective_note": {"type": "STRING"},
                    "attendance_status": {
                        "type": "STRING",
                        "enum": ["normal", "separate_room", "absent"],
                    },
                    "persons": {
                        "type": "ARRAY",
                        "items": {
                            "type": "OBJECT",
                            "properties": {
                                "real_name": {"type": "STRING"},
                                "role": {
                                    "type": "STRING",
                                    "enum": ["target", "friend", "teacher", "other"],
                                },
                            },
                            "required": ["real_name", "role"],
                        },
                    },
                },
                "required": [
                    "occurred_at",
                    "location",
                    "reporter_role",
                    "involved_parties",
                    "objective_fact",
                    "subjective_note",
                    "attendance_status",
                ],
            },
        },
    }

    model_name = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent"

    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "x-goog-api-key": api_key,
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            body = json.loads(resp.read().decode("utf-8"))
        raw_text = (
            body.get("candidates", [{}])[0]
            .get("content", {})
            .get("parts", [{}])[0]
            .get("text", "")
        )
        parsed = json.loads(raw_text)
        if not parsed.get("objective_fact"):
            return None
        parsed["engine_used"] = "gemini"
        return parsed
    except Exception:
        return None


def structure_free_text(
    text: str, domain_mode: str = "school", client_now_iso: Optional[str] = None
) -> dict:
    """
    Structure free-form Japanese input using Gemini API when GEMINI_API_KEY is configured,
    seamlessly falling back to the deterministic local Japanese rule-based parser otherwise.
    """
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    base_dt = _parse_base_datetime(client_now_iso)

    if api_key:
        gemini_res = _call_gemini_structure(text, domain_mode, base_dt, api_key)
        if gemini_res is not None:
            return gemini_res

    return structure_with_rules(text, domain_mode=domain_mode, client_now_iso=client_now_iso)
