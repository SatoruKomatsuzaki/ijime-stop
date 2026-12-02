import re
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from models import PersonAlias

JST = timezone(timedelta(hours=9))

VALID_PERSON_ROLES = ("target", "friend", "teacher", "other")

# Words followed by さん/ちゃん/先生 etc. that are generic nouns/pronouns, NOT personal names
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
}

_TEACHER_SUFFIXES = ("先生", "教諭", "教頭", "校長", "副校長", "主任", "課長", "部長", "係長", "上司")
_PEER_SUFFIXES = ("くん", "君", "ちゃん", "さん", "先輩", "氏")

# Matches Kanji / Katakana personal names with Japanese honorifics without absorbing preceding Hiragana particles
_KANJI_OR_KATA_NAME_RE = re.compile(
    r"([一-龠々ヶ]{1,5}|[ァ-ヶー]{2,8})(くん|君|ちゃん|さん|先生|教諭|教頭|校長|副校長|主任|課長|部長|係長|先輩|氏)"
)

# Matches Hiragana given names preceded by clear boundary/particle + くん/ちゃん
_HIRAGANA_NAME_RE = re.compile(
    r"(?:^|[、。！？\s「『（(はがをにとでのもや])([ぁ-ん]{2,4})(くん|ちゃん)"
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


def _strip_leading_unit_kanji(stem: str) -> str:
    """Strip accidental class/department unit prefixes like '組田中' -> '田中'."""
    for prefix in ("組", "年", "課", "部", "室", "班"):
        if stem.startswith(prefix) and len(stem) >= 2:
            return stem[len(prefix) :]
    return stem


def _infer_role_from_context(
    full_text: str, stem: str, suffix: str
) -> str:
    if suffix in _TEACHER_SUFFIXES:
        return "teacher"

    mention = f"{stem}{suffix}"
    for sentence in re.split(r"[。！？\n]+", full_text):
        if mention in sentence:
            if any(fw in sentence for fw in _FRIEND_CONTEXT_WORDS):
                return "friend"
            break

    return "target"


def generate_next_alias_label(
    existing_labels: set[str],
    role: str,
    domain_mode: str = "school",
) -> str:
    """
    Generate a clean, non-colliding alias label such as 児童A, 児童B, 友人C, 担任D
    (or 社員A, 同僚B, 上司C in workplace mode).
    """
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

    # Collect already-used trailing letters (A..Z) so every person gets a distinct letter
    used_letters: set[str] = set()
    for lbl in existing_labels:
        m = re.search(r"([A-Z])$", lbl)
        if m:
            used_letters.add(m.group(1))

    alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    for ch in alphabet:
        candidate = f"{prefix}{ch}"
        if ch not in used_letters and candidate not in existing_labels:
            return candidate

    # Fallback if >26 persons registered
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
    Extract person mentions from `text` combining optional Gemini candidates with
    deterministic Japanese honorific regex rules.
    Returns list of {"canonical_real_name": str, "surface_forms": list[str], "role": str}.
    """
    found: Dict[str, dict] = {}

    # 1. Incorporate Gemini-extracted person candidates if present
    if gemini_candidates:
        for item in gemini_candidates:
            raw = str(item.get("real_name") or "").strip()
            role = str(item.get("role") or "target").strip()
            if role not in VALID_PERSON_ROLES:
                role = "target"
            if not raw:
                continue
            # Normalize canonical key
            m_s = _KANJI_OR_KATA_NAME_RE.fullmatch(raw)
            if m_s:
                stem = _strip_leading_unit_kanji(m_s.group(1))
                suf = m_s.group(2)
                if stem in _NON_NAME_STEMS:
                    continue
                canonical = f"{stem}{suf}" if suf in _TEACHER_SUFFIXES else stem
                surfaces = [raw, stem] if suf not in _TEACHER_SUFFIXES else [raw]
            else:
                if raw in _NON_NAME_STEMS:
                    continue
                canonical = raw
                surfaces = [raw]

            if canonical not in found:
                found[canonical] = {
                    "canonical_real_name": canonical,
                    "surface_forms": list(dict.fromkeys(surfaces)),
                    "role": role,
                }

    # 2. Deterministic Kanji / Katakana honorific extraction
    for m in _KANJI_OR_KATA_NAME_RE.finditer(text):
        stem = _strip_leading_unit_kanji(m.group(1))
        suf = m.group(2)
        if not stem or stem in _NON_NAME_STEMS:
            continue
        # Skip already-pseudonymized tokens like 児童Aさん / 担任A先生
        if re.match(r"^(児童|生徒|友人|担任|先生|社員|同僚|上司|関係者)[A-Z0-9]*$", stem):
            continue

        surface = f"{stem}{suf}"
        canonical = f"{stem}{suf}" if suf in _TEACHER_SUFFIXES else stem
        inferred_role = _infer_role_from_context(text, stem, suf)

        if canonical not in found:
            surfaces = [surface]
            if suf not in _TEACHER_SUFFIXES and len(stem) >= 2:
                surfaces.append(stem)
            found[canonical] = {
                "canonical_real_name": canonical,
                "surface_forms": surfaces,
                "role": inferred_role,
            }
        else:
            if surface not in found[canonical]["surface_forms"]:
                found[canonical]["surface_forms"].insert(0, surface)

    # 3. Deterministic Hiragana nickname + くん/ちゃん extraction
    for m in _HIRAGANA_NAME_RE.finditer(text):
        stem = m.group(1)
        suf = m.group(2)
        if stem in _NON_NAME_STEMS:
            continue
        surface = f"{stem}{suf}"
        canonical = stem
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
) -> Tuple[str, str, str, List[PersonAlias]]:
    """
    1. Load all existing PersonAlias mappings strictly for `user_id`.
    2. Extract candidate names from `raw_input_text` (+ `objective_fact` / `subjective_note`).
    3. Reuse existing `alias_label` when `real_name` matches, or create & persist a new PersonAlias.
    4. Replace all occurrences of real names (both with honorifics like 田中くん and bare stems)
       across `objective_fact`, `subjective_note`, and `involved_parties` with safe `alias_label`s!
    """
    existing_aliases: List[PersonAlias] = (
        db.query(PersonAlias)
        .filter(PersonAlias.user_id == user_id)
        .order_by(PersonAlias.id.asc())
        .all()
    )
    by_real: Dict[str, PersonAlias] = {p.real_name: p for p in existing_aliases}
    used_labels: set[str] = {p.alias_label for p in existing_aliases}

    combined_scan = f"{raw_input_text}\n{objective_fact}\n{subjective_note}"
    candidates = extract_candidate_mentions(combined_scan, gemini_person_candidates)

    detected_models: List[PersonAlias] = []
    replacement_pairs: List[Tuple[str, str]] = []
    now_iso = datetime.now(JST).replace(microsecond=0).isoformat()

    # First, also match any pre-registered PersonAlias whose real_name appears directly in text
    for pa in existing_aliases:
        rn = pa.real_name
        if not rn:
            continue
        matched_in_text = rn in combined_scan
        for suf in (*_PEER_SUFFIXES, *_TEACHER_SUFFIXES):
            if f"{rn}{suf}" in combined_scan:
                matched_in_text = True
                replacement_pairs.append((f"{rn}{suf}", pa.alias_label))
        if matched_in_text:
            replacement_pairs.append((rn, pa.alias_label))
            if pa not in detected_models:
                detected_models.append(pa)

    # Second, resolve extracted candidates (reusing existing or creating new PersonAlias)
    for cand in candidates:
        canonical = cand["canonical_real_name"]
        role = cand["role"]

        # Check exact match or stem match in user's existing aliases
        pa = by_real.get(canonical)
        if pa is None:
            for suf in (*_PEER_SUFFIXES, *_TEACHER_SUFFIXES):
                if f"{canonical}{suf}" in by_real:
                    pa = by_real[f"{canonical}{suf}"]
                    break

        if pa is None:
            new_label = generate_next_alias_label(used_labels, role, domain_mode)
            used_labels.add(new_label)
            pa = PersonAlias(
                user_id=user_id,
                real_name=canonical,
                alias_label=new_label,
                role=role,
                created_at=now_iso,
            )
            db.add(pa)
            db.flush()
            by_real[canonical] = pa

        if pa not in detected_models:
            detected_models.append(pa)

        for sf in cand["surface_forms"]:
            replacement_pairs.append((sf, pa.alias_label))
        for suf in _PEER_SUFFIXES:
            replacement_pairs.append((f"{pa.real_name}{suf}", pa.alias_label))
        replacement_pairs.append((pa.real_name, pa.alias_label))

    db.commit()
    for dm in detected_models:
        db.refresh(dm)

    # Sort replacement patterns longest-first so "田中くん" is replaced as a whole before "田中"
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
            # Clean accidental double honorifics if Gemini already partially suffixed
            for suf in ("くん", "君", "ちゃん", "さん"):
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
    """
    Protect any real_name already registered in `user_id`'s `person_aliases`
    even when saving via the manual form.
    """
    aliases: List[PersonAlias] = (
        db.query(PersonAlias).filter(PersonAlias.user_id == user_id).all()
    )
    if not aliases:
        return objective_fact, subjective_note, involved_parties

    pairs: Dict[str, str] = {}
    for pa in aliases:
        if not pa.real_name:
            continue
        for suf in (*_PEER_SUFFIXES, *_TEACHER_SUFFIXES):
            pairs[f"{pa.real_name}{suf}"] = pa.alias_label
        pairs[pa.real_name] = pa.alias_label

    sorted_keys = sorted(pairs.keys(), key=len, reverse=True)

    def mask(s: str) -> str:
        res = s
        for k in sorted_keys:
            res = res.replace(k, pairs[k])
        return res

    return mask(objective_fact), mask(subjective_note), mask(involved_parties)
