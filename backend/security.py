import hashlib
import json
import os
import re
import uuid
from pathlib import Path
from typing import Optional, Tuple

from fastapi import HTTPException, UploadFile

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = Path(os.getenv("IIJIME_DATA_DIR", str(BASE_DIR))).resolve()
STORAGE_DIR = Path(os.getenv("IIJIME_STORAGE_DIR", str(DATA_DIR / "storage"))).resolve()
STORAGE_DIR.mkdir(parents=True, exist_ok=True)

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB strict limit
GENESIS_HASH = "0" * 64

SAFE_STORED_NAME_RE = re.compile(r"^[a-f0-9]{32}\.(png|jpg|jpeg|webp|pdf|wav|webm|ogg)$")

ALLOWED_EXTENSIONS = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".pdf": "application/pdf",
    ".wav": "audio/wav",
    ".webm": "audio/webm",
    ".ogg": "audio/ogg",
}


def detect_mime_from_magic_bytes(data: bytes) -> Optional[str]:
    """Inspect file header magic bytes to reject spoofed file extensions."""
    if len(data) < 8:
        return None
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data.startswith(b"%PDF-"):
        return "application/pdf"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WAVE":
        return "audio/wav"
    if data.startswith(b"\x1a\x45\xdf\xa3"):
        return "audio/webm"
    if data.startswith(b"OggS"):
        return "audio/ogg"
    return None


def strip_jpeg_exif(data: bytes) -> Tuple[bytes, bool]:
    """
    Strip APP1 (EXIF/XMP GPS/camera metadata, 0xFFE1) and COM (0xFFFE) segments
    from JPEG images in pure Python while keeping image bitstream lossless.
    """
    if len(data) < 4 or data[:2] != b"\xff\xd8":
        return data, False

    out = bytearray(b"\xff\xd8")
    pos = 2
    stripped = False
    length = len(data)

    while pos < length:
        if data[pos] != 0xFF:
            # Unexpected non-marker byte; fall back safely to remaining bytes
            out.extend(data[pos:])
            break

        # Skip padding 0xFF bytes
        while pos < length and data[pos] == 0xFF:
            pos += 1
        if pos >= length:
            break

        marker = data[pos]
        pos += 1

        # Standalone markers without length
        if marker == 0xD9:  # EOI
            out.extend(b"\xff\xd9")
            break
        if marker == 0xD8 or (0xD0 <= marker <= 0xD7) or marker == 0x01:
            out.extend(bytes([0xFF, marker]))
            continue

        if pos + 2 > length:
            return data, False

        seg_len = int.from_bytes(data[pos : pos + 2], "big")
        if seg_len < 2 or pos + seg_len > length:
            return data, False

        if marker == 0xDA:  # SOS: copy SOS header + remaining compressed scan data
            out.extend(bytes([0xFF, marker]))
            out.extend(data[pos:])
            break

        # Strip APP1 (0xE1: EXIF/GPS/XMP), APP2-APP15 metadata, and COM (0xFE)
        if marker in (0xE1, 0xEC, 0xED, 0xFE):
            stripped = True
        else:
            out.extend(bytes([0xFF, marker]))
            out.extend(data[pos : pos + seg_len])

        pos += seg_len

    return bytes(out), stripped


async def validate_and_store_upload(upload: UploadFile) -> dict:
    """
    Validate extension, size limit, magic bytes, strip JPEG EXIF if applicable,
    compute SHA-256, and save safely using a randomized UUID filename.
    """
    raw_filename = upload.filename or "evidence.bin"
    # Strip any path components to prevent traversal via filename
    clean_original_name = Path(raw_filename).name[:200]
    ext = Path(clean_original_name).suffix.lower()

    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"許可されていないファイル拡張子です ({ext})。対応形式: PNG, JPG, WEBP, PDF, WAV, WEBM, OGG",
        )

    chunks = []
    total_bytes = 0
    while True:
        chunk = await upload.read(64 * 1024)
        if not chunk:
            break
        total_bytes += len(chunk)
        if total_bytes > MAX_UPLOAD_BYTES:
            raise HTTPException(
                status_code=413,
                detail="ファイルサイズ上限（10MB）を超えています。",
            )
        chunks.append(chunk)

    if total_bytes == 0:
        raise HTTPException(status_code=400, detail="空のファイルはアップロードできません。")

    raw_bytes = b"".join(chunks)
    detected_mime = detect_mime_from_magic_bytes(raw_bytes)
    expected_mime = ALLOWED_EXTENSIONS[ext]

    if detected_mime is None or detected_mime != expected_mime:
        raise HTTPException(
            status_code=400,
            detail="ファイルのマジックバイト（実データ形式）が拡張子と一致しません。偽装ファイルの可能性があるため拒否しました。",
        )

    exif_stripped = False
    final_bytes = raw_bytes
    if detected_mime == "image/jpeg":
        final_bytes, exif_stripped = strip_jpeg_exif(raw_bytes)

    file_sha256 = hashlib.sha256(final_bytes).hexdigest()
    stored_name = f"{uuid.uuid4().hex}{ext}"
    target_path = (STORAGE_DIR / stored_name).resolve()

    if not target_path.is_relative_to(STORAGE_DIR.resolve()):
        raise HTTPException(status_code=400, detail="不正なファイル保存パスが検出されました。")

    target_path.write_bytes(final_bytes)

    return {
        "original_name": clean_original_name,
        "stored_name": stored_name,
        "mime": detected_mime,
        "size": len(final_bytes),
        "file_sha256": file_sha256,
        "exif_stripped": exif_stripped,
    }


def resolve_safe_storage_file(stored_name: str) -> Path:
    """Resolve stored file strictly within STORAGE_DIR to prevent path traversal."""
    if not SAFE_STORED_NAME_RE.match(stored_name):
        raise HTTPException(status_code=400, detail="無効なファイル識別子です。")
    candidate = (STORAGE_DIR / stored_name).resolve()
    if not candidate.is_relative_to(STORAGE_DIR.resolve()) or not candidate.is_file():
        raise HTTPException(status_code=404, detail="証跡ファイルが見つかりません。")
    return candidate


def compute_evidence_hash(
    *,
    user_id: int,
    prev_hash: str,
    recorded_at_iso: str,
    domain_mode: str,
    occurred_at: str,
    location: str,
    reporter_role: str,
    involved_parties: str,
    objective_fact: str,
    subjective_note: str,
    attendance_status: str,
    source_type: str,
    file_sha256: Optional[str],
    record_type: str = "通常記録",
) -> str:
    """Compute deterministic per-user SHA-256 hash chain digest for an EvidenceRecord."""
    payload_dict = {
        "user_id": user_id,
        "prev_hash": prev_hash,
        "recorded_at_iso": recorded_at_iso,
        "domain_mode": domain_mode,
        "occurred_at": occurred_at,
        "location": location,
        "reporter_role": reporter_role,
        "involved_parties": involved_parties,
        "objective_fact": objective_fact,
        "subjective_note": subjective_note,
        "attendance_status": attendance_status,
        "source_type": source_type,
        "file_sha256": file_sha256 or "NONE",
    }
    if record_type and record_type != "通常記録":
        payload_dict["record_type"] = record_type
    canonical = json.dumps(
        payload_dict,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def compute_org_report_hash(
    *,
    domain_mode: str,
    reported_at_iso: str,
    reported_to: str,
    report_method: str,
    report_summary: str,
    response_status: str,
    response_note: str,
) -> str:
    canonical = json.dumps(
        {
            "domain_mode": domain_mode,
            "reported_at_iso": reported_at_iso,
            "reported_to": reported_to,
            "report_method": report_method,
            "report_summary": report_summary,
            "response_status": response_status,
            "response_note": response_note,
        },
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()
