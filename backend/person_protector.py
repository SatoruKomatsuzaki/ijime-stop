import re
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from models import PersonAlias
import security

JST = timezone(timedelta(hours=9))

VALID_PERSON_ROLES = ("target", "friend", "teacher", "other")

# Generic nouns / pronouns / polite expressions that end with honorific-like characters
_NON_NAME_STEMS = {
    "お母",
    "お父",
    "母",
    "父",
    "親",
    "皆",
    "みな",
    "お兄",
    "お姉",
    "おにい",
    "おねえ",
    "おじ",
    "おば",
    "おじい",
    "おばあ",
    "あか",
    "赤",
    "先生",
    "担任",
    "教頭",
    "校長",
    "副校長",
    "主任",
    "養護",
    "保健室",
    "担当者",
    "担当",
    "保護者",
    "お巡り",
    "警察",
    "弁護士",
    "児童",
    "生徒",
    "友人",
    "友達",
    "同僚",
    "上司",
    "課長",
    "部長",
    "係長",
    "社長",
    "相手",
    "誰",
    "だれ",
    "何",
    "なに",
    "たく",  # たくさん
    "いち",
    "ごちそう",
    "お疲れ",
    "おつかれ",
    "ご苦労",
    "ごくろう",
    "お互い",
    "おたがい",
    "神",
    "王",
    "お姫",
    "お客",
    "奥",
    "旦那",
}

# Temporal, location, and relational words that may immediately precede a name without a comma (e.g. "今日藤井フミヤ君が")
_LEADING_CONTEXT_PREFIXES = (
    "一昨日",
    "おととい",
    "昨日",
    "きのう",
    "今日",
    "きょう",
    "今朝",
    "今週",
    "先週",
    "先月",
    "今月",
    "毎日",
    "さっき",
    "放課後",
    "昼休み",
    "中休み",
    "業間休み",
    "休み時間",
    "朝自習",
    "帰りの会",
    "朝の会",
    "授業中",
    "給食中",
    "登校時",
    "下校時",
    "体育館",
    "保健室",
    "下駄箱",
    "昇降口",
    "会議室",
    "執務室",
    "休憩室",
    "給湯室",
    "同級生",
    "クラスメイト",
    "教室",
    "廊下",
    "校庭",
    "職場",
    "学校",
    "友達",
    "友人",
    "同僚",
    "上司",
    "先輩",
    "後輩",
    "担任",
)

_UNIT_PREFIXES = ("組", "年", "課", "部", "室", "班")

_TEACHER_SUFFIXES = (
    "先生",
    "教諭",
    "担任",
    "教頭",
    "校長",
    "副校長",
    "主任",
    "課長",
    "部長",
    "係長",
    "社長",
    "上司",
)
_PEER_SUFFIXES = ("くん", "君", "ちゃん", "さん", "様", "さま", "氏", "先輩")
_ALL_HONORIFIC_SUFFIXES = (*_PEER_SUFFIXES, *_TEACHER_SUFFIXES)

_SUFFIX_GROUP = "|".join(sorted(_ALL_HONORIFIC_SUFFIXES, key=len, reverse=True))

# Supports:
# - Kanji + Katakana mixed full names (e.g., 藤井フミヤ君, 佐藤タロウくん, 滝沢カレンさん)
# - Katakana + Kanji mixed full names (e.g., トリンドル玲奈さん)
# - Pure Kanji surnames / full names (e.g., 田中くん, 山田太郎君, 高橋先生, 鈴木担任, 佐藤氏)
# - Pure Katakana names (e.g., マイケル君, ケンタくん)
# - Kanji surname + short Hiragana given name before explicit honorific (e.g., 山田はなちゃん, 佐藤さくらさん)
_MIXED_FULLNAME_RE = re.compile(
    rf"("
    rf"[一-龠々ヶ]{{1,5}}[\s　]*[ァ-ヶー]{{1,8}}"
    rf"|[ァ-ヶー]{{2,8}}[\s　]*[一-龠々ヶ]{{1,5}}"
    rf"|[一-龠々ヶ]{{1,5}}[\s　]+[一-龠々ヶ]{{1,5}}"
    rf"|[一-龠々ヶ]{{1,8}}"
    rf"|[ァ-ヶー]{{2,10}}"
    rf"|[一-龠々ヶ]{{1,4}}[ぁ-ん]{{2,4}}"
    rf")({_SUFFIX_GROUP})"
)

# Pure Hiragana childhood nickname preceded by clear boundary/particle + くん/ちゃん/君/先生
_HIRAGANA_NAME_RE = re.compile(
    r"(?:^|[、。！？\s「『（(はがをにとでのもや])([ぁ-ん]{2,5})(くん|君|ちゃん|先生)"
)

_FRIEND_CONTEXT_WORDS = (
    "友達の",
    "友人の",
    "助けて",
    "拾って",
    "教えてくれ",
    "心配して",
    "一緒に探",
    "守って",
    "味方",
    "かばって",
    "目撃した",
)


def _clean_extracted_stem(raw_stem: str) -> str:
    """
    Strip leading temporal/location/unit words (e.g. '今日藤井フミヤ' -> '藤井フミヤ', '2組田中' -> '田中')
    and normalize internal whitespace.
    """
    stem = raw_stem.strip()
    changed = True
    while changed and stem:
        changed = False
        for pref in _LEADING_CONTEXT_PREFIXES:
            if stem.startswith(pref) and len(stem) > len(pref):
                stem = stem[len(pref) :].lstrip()
                changed = True
                break
        for upref in _UNIT_PREFIXES:
            if stem.startswith(upref) and len(stem) > len(upref):
                stem = stem[len(upref) :].lstrip()
                changed = True
                break

    # If Kanji+Hiragana pattern accidentally captured a particle like '今日田中はな' or 'トイレでさちこ',
    # strip up to particle 'は/が/を/に/と/で/の/も/から' when Kanji precedes Hiragana particle + name
    m_part = re.match(r"^[一-龠々ヶァ-ヶー]{1,6}[はがをにとでのもや]([一-龠々ヶァ-ヶー].+)$", stem)
    if m_part:
        stem = m_part.group(1).strip()

    return re.sub(r"[\s　]+", "", stem)


def _is_valid_person_stem(stem: str) -> bool:
    if not stem or stem in _NON_NAME_STEMS:
        return False
    if stem in _LEADING_CONTEXT_PREFIXES:
        return False
    # Skip already-pseudonymized labels like 児童A / 担任T / 友人C
    if re.match(r"^(児童|生徒|友人|担任|先生|社員|同僚|上司|関係者)[A-ZＡ-Ｚ0-9]*$", stem):
        return False
    # Reject verb-like stems accidentally ending before 様/さん (e.g. お疲れ, 見た, した)
    if re.search(r"(した|して|され|られ|いた|いて|った|って|ない|ます|です)$", stem):
        return False
    return True


def _infer_role_from_context(full_text: str, stem: str, suffix: str) -> str:
    if suffix in _TEACHER_SUFFIXES:
        return "teacher"

    mention = f"{stem}{suffix}"
    for sentence in re.split(r"[。！？\n]+", full_text):
        if stem in sentence or mention in sentence:
            if any(fw in sentence for fw in _FRIEND_CONTEXT_WORDS):
                return "friend"
            break

    return "target"


def generate_next_alias_label(
    existing_labels: set[str],
    role: str,
    domain_mode: str = "school",
) -> str:
    if domain_mode == "workplace":
        prefix_map = {
            "target": "社員",
            "friend": "同僚",
            "teacher": "上司",
            "other": "関係者",
        }
    else:
        prefix_map = {
            "target": "児童",
            "friend": "友人",
            "teacher": "担任",
            "other": "関係者",
        }
    prefix = prefix_map.get(role, "児童")

    used_letters: set[str] = set()
    for lbl in existing_labels:
        m = re.search(r"([A-Z])$", lbl)
        if m:
            used_letters.add(m.group(1))

    for ch in "ABCDEFGHIJKLMNOPQRSTUVWXYZ":
        candidate = f"{prefix}{ch}"
        if ch not in used_letters and candidate not in existing_labels:
            return candidate

    for n in range(1, 500):
        candidate = f"{prefix}{n}"
        if candidate not in existing_labels:
            return candidate
    return f"{prefix}X"


def extract_candidate_mentions(
    text: str,
    gemini_candidates: Optional[List[dict]] = None,
) -> List[dict]:
    """
    Extract person mentions from `text` supporting Kanji+Katakana+Hiragana full names
    and Japanese honorifics (`くん`, `君`, `ちゃん`, `さん`, `様`, `氏`, `先生`, `担任`, etc.).
    """
    found: Dict[str, dict] = {}

    if gemini_candidates:
        for item in gemini_candidates:
            raw = str(item.get("real_name") or "").strip()
            role = str(item.get("role") or "target").strip()
            if role not in VALID_PERSON_ROLES:
                role = "target"
            if not raw:
                continue

            m_s = _MIXED_FULLNAME_RE.fullmatch(raw)
            if m_s:
                stem = _clean_extracted_stem(m_s.group(1))
                suf = m_s.group(2)
                if not _is_valid_person_stem(stem):
                    continue
                canonical = f"{stem}{suf}" if suf in _TEACHER_SUFFIXES else stem
                surfaces = [raw, f"{stem}{suf}"]
                if suf not in _TEACHER_SUFFIXES and len(stem) >= 2:
                    surfaces.append(stem)
            else:
                stem = _clean_extracted_stem(raw)
                if not _is_valid_person_stem(stem):
                    continue
                canonical = stem
                surfaces = [raw, stem]

            if canonical not in found:
                found[canonical] = {
                    "canonical_real_name": canonical,
                    "surface_forms": list(dict.fromkeys(surfaces)),
                    "role": role,
                }

    # Deterministic Mixed-Script / Kanji / Katakana Honorific Scanner
    for m in _MIXED_FULLNAME_RE.finditer(text):
        raw_stem = m.group(1)
        suf = m.group(2)
        stem = _clean_extracted_stem(raw_stem)
        if not _is_valid_person_stem(stem):
            continue

        surface_compact = f"{stem}{suf}"
        surface_spaced = f"{raw_stem.strip()}{suf}"
        canonical = f"{stem}{suf}" if suf in _TEACHER_SUFFIXES else stem
        inferred_role = _infer_role_from_context(text, stem, suf)

        surfaces = [surface_compact]
        if surface_spaced != surface_compact and stem in surface_spaced:
            # Avoid adding '今日藤井フミヤ君' as a surface; only add spaced variant of the clean name itself
            m_sp = re.search(
                rf"{re.escape(stem[:1])}[\s　一-龠々ヶァ-ヶーぁ-ん]*{re.escape(suf)}",
                surface_spaced,
            )
            if m_sp:
                surfaces.append(m_sp.group(0))
        if suf not in _TEACHER_SUFFIXES and len(stem) >= 2:
            surfaces.append(stem)

        if canonical not in found:
            found[canonical] = {
                "canonical_real_name": canonical,
                "surface_forms": list(dict.fromkeys(surfaces)),
                "role": inferred_role,
            }
        else:
            for sf in surfaces:
                if sf not in found[canonical]["surface_forms"]:
                    found[canonical]["surface_forms"].insert(0, sf)

    # Deterministic Hiragana Nickname Scanner
    for m in _HIRAGANA_NAME_RE.finditer(text):
        stem = _clean_extracted_stem(m.group(1))
        suf = m.group(2)
        if not _is_valid_person_stem(stem):
            continue
        surface = f"{stem}{suf}"
        canonical = f"{stem}{suf}" if suf in _TEACHER_SUFFIXES else stem
        inferred_role = _infer_role_from_context(text, stem, suf)
        if canonical not in found:
            found[canonical] = {
                "canonical_real_name": canonical,
                "surface_forms": [surface],
                "role": inferred_role,
            }
        elif surface not in found[canonical]["surface_forms"]:
            found[canonical]["surface_forms"].insert(0, surface)

    return list(found.values())


def resolve_and_pseudonymize_for_user(
    db: Session,
    *,
    user_id: int,
    domain_mode: str,
    raw_input_text: str,
    objective_fact: str,
    subjective_note: str,
    involved_parties: str,
    gemini_person_candidates: Optional[List[dict]] = None,
    person_overrides: Optional[List[dict]] = None,
) -> Tuple[str, str, str, List[PersonAlias]]:
    """
    Resolve and pseudonymize person names strictly within `user_id`'s private alias map,
    respecting any real-time `person_overrides` (`protect=False` to leave untouched, or custom role/label).
    """
    existing_aliases: List[PersonAlias] = (
        db.query(PersonAlias)
        .filter(PersonAlias.user_id == user_id)
        .order_by(PersonAlias.id.asc())
        .all()
    )
    decrypted_by_id: Dict[int, str] = {
        p.id: security.decrypt_real_name(p.real_name) for p in existing_aliases
    }
    by_real: Dict[str, PersonAlias] = {
        decrypted_by_id[p.id]: p for p in existing_aliases if decrypted_by_id.get(p.id)
    }
    used_labels: set[str] = {p.alias_label for p in existing_aliases}

    # Build override lookup keyed by cleaned real_name
    override_map: Dict[str, dict] = {}
    skip_names: set[str] = set()
    if person_overrides:
        for ov in person_overrides:
            rn = _clean_extracted_stem(str(ov.get("real_name") or ""))
            if not rn:
                continue
            override_map[rn] = ov
            if ov.get("protect") is False:
                skip_names.add(rn)

    combined_scan = f"{raw_input_text}\n{objective_fact}\n{subjective_note}"
    candidates = extract_candidate_mentions(combined_scan, gemini_person_candidates)

    detected_models: List[PersonAlias] = []
    replacement_pairs: List[Tuple[str, str]] = []
    now_iso = datetime.now(JST).replace(microsecond=0).isoformat()

    # Apply pre-registered aliases unless explicitly opted out via skip_names
    for pa in existing_aliases:
        rn = decrypted_by_id.get(pa.id, "")
        if not rn or rn in skip_names:
            continue
        ov = override_map.get(rn)
        if ov:
            if ov.get("role") in VALID_PERSON_ROLES:
                pa.role = ov["role"]
            if ov.get("alias_label", "").strip():
                pa.alias_label = ov["alias_label"].strip()
                used_labels.add(pa.alias_label)

        matched_in_text = rn in combined_scan
        for suf in _ALL_HONORIFIC_SUFFIXES:
            if f"{rn}{suf}" in combined_scan:
                matched_in_text = True
                replacement_pairs.append((f"{rn}{suf}", pa.alias_label))
        if f"@{pa.alias_label}" in combined_scan or f"＠{pa.alias_label}" in combined_scan:
            matched_in_text = True
            replacement_pairs.append((f"@{pa.alias_label}", pa.alias_label))
            replacement_pairs.append((f"＠{pa.alias_label}", pa.alias_label))
        elif pa.alias_label in combined_scan:
            matched_in_text = True
        if matched_in_text:
            replacement_pairs.append((rn, pa.alias_label))
            if pa not in detected_models:
                detected_models.append(pa)

    # Resolve newly extracted candidates
    for cand in candidates:
        canonical = cand["canonical_real_name"]
        if canonical in skip_names:
            continue

        ov = override_map.get(canonical)
        role = (
            ov["role"]
            if (ov and ov.get("role") in VALID_PERSON_ROLES)
            else cand["role"]
        )
        custom_lbl = (ov.get("alias_label") or "").strip() if ov else ""

        pa = by_real.get(canonical)
        plain_rn = canonical
        if pa is None:
            for suf in _ALL_HONORIFIC_SUFFIXES:
                if f"{canonical}{suf}" in by_real:
                    pa = by_real[f"{canonical}{suf}"]
                    plain_rn = f"{canonical}{suf}"
                    break
        else:
            plain_rn = decrypted_by_id.get(pa.id, canonical)

        if pa is None:
            new_label = custom_lbl or generate_next_alias_label(
                used_labels, role, domain_mode
            )
            used_labels.add(new_label)
            pa = PersonAlias(
                user_id=user_id,
                real_name=security.encrypt_real_name(canonical),
                alias_label=new_label,
                role=role,
                created_at=now_iso,
            )
            db.add(pa)
            db.flush()
            decrypted_by_id[pa.id] = canonical
            by_real[canonical] = pa
            plain_rn = canonical
        else:
            if ov:
                pa.role = role
                if custom_lbl:
                    pa.alias_label = custom_lbl
                    used_labels.add(custom_lbl)

        if pa not in detected_models:
            detected_models.append(pa)

        for sf in cand["surface_forms"]:
            replacement_pairs.append((sf, pa.alias_label))
        for suf in _PEER_SUFFIXES:
            replacement_pairs.append((f"{plain_rn}{suf}", pa.alias_label))
        replacement_pairs.append((plain_rn, pa.alias_label))

    db.commit()
    for dm in detected_models:
        db.refresh(dm)

    unique_pairs: Dict[str, str] = {}
    for src_str, target_lbl in replacement_pairs:
        if src_str and src_str != target_lbl and src_str not in unique_pairs:
            unique_pairs[src_str] = target_lbl

    sorted_srcs = sorted(unique_pairs.keys(), key=len, reverse=True)

    def apply_mask(val: str) -> str:
        out = val
        for s_key in sorted_srcs:
            lbl = unique_pairs[s_key]
            out = out.replace(s_key, lbl)
            for suf in _PEER_SUFFIXES:
                out = out.replace(f"{lbl}{suf}", lbl)
        return out

    safe_fact = apply_mask(objective_fact)
    safe_subj = apply_mask(subjective_note)

    if detected_models:
        safe_parties = "、".join(dict.fromkeys(d.alias_label for d in detected_models))
    else:
        safe_parties = apply_mask(involved_parties)

    return safe_fact, safe_subj, safe_parties, detected_models


def mask_known_aliases_in_manual_entry(
    db: Session,
    *,
    user_id: int,
    objective_fact: str,
    subjective_note: str,
    involved_parties: str,
) -> Tuple[str, str, str]:
    aliases: List[PersonAlias] = (
        db.query(PersonAlias).filter(PersonAlias.user_id == user_id).all()
    )
    if not aliases:
        return objective_fact, subjective_note, involved_parties

    pairs: Dict[str, str] = {}
    for pa in aliases:
        plain_rn = security.decrypt_real_name(pa.real_name)
        if not plain_rn:
            continue
        for suf in _ALL_HONORIFIC_SUFFIXES:
            pairs[f"{plain_rn}{suf}"] = pa.alias_label
        pairs[plain_rn] = pa.alias_label

    sorted_keys = sorted(pairs.keys(), key=len, reverse=True)

    def mask(s: str) -> str:
        res = s
        for k in sorted_keys:
            res = res.replace(k, pairs[k])
        return res

    return mask(objective_fact), mask(subjective_note), mask(involved_parties)
