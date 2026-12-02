import base64
from collections import defaultdict, deque
import hashlib
import io
import json
import os
from pathlib import Path
import re
import threading
import time
from typing import Deque, Dict, Optional, Tuple
import uuid

from cryptography.fernet import Fernet, InvalidToken
from fastapi import HTTPException, Request, UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError

Image.MAX_IMAGE_PIXELS = 25_000_000  # Block decompression bomb attacks

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = Path(os.getenv("IIJIME_DATA_DIR", str(BASE_DIR))).resolve()
STORAGE_DIR = Path(os.getenv("IIJIME_STORAGE_DIR", str(DATA_DIR / "storage"))).resolve()
STORAGE_DIR.mkdir(parents=True, exist_ok=True)

MAX_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB for images / PDF
MAX_AUDIO_UPLOAD_BYTES = 25 * 1024 * 1024  # 25 MB for audio
MAX_UPLOAD_BYTES = MAX_AUDIO_UPLOAD_BYTES
GENESIS_HASH = "0" * 64
ENC_PREFIX = "enc:v1:"

SAFE_STORED_NAME_RE = re.compile(
    r"^[a-f0-9]{32}\.(png|jpg|jpeg|webp|pdf|wav|webm|ogg)$"
)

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

AUDIO_MIMES = {"audio/wav", "audio/webm", "audio/ogg"}
IMAGE_MIMES = {"image/png", "image/jpeg", "image/webp"}


def _is_prod_env() -> bool:
    env = (os.getenv("APP_ENV") or os.getenv("ENVIRONMENT") or "development").strip().lower()
    return env == "production"


def get_max_user_storage_bytes() -> Tuple[int, float]:
    """Return `(max_bytes, max_mb)` from `MAX_USER_STORAGE_MB` (default 100 MB per user)."""
    try:
        max_mb = float(os.getenv("MAX_USER_STORAGE_MB", "100"))
        if max_mb <= 0:
            max_mb = 100.0
    except ValueError:
        max_mb = 100.0
    return int(max_mb * 1024 * 1024), max_mb


def get_daily_ai_limit() -> int:
    """Return per-user daily limit for `/api/ai/structure` from `DAILY_AI_LIMIT` (default 20)."""
    try:
        limit = int(os.getenv("DAILY_AI_LIMIT", "20"))
        return max(1, limit)
    except ValueError:
        return 20


# ==============================================================================
# 1. Symmetric Encryption (Fernet / AES-128-CBC + HMAC-SHA256) for Real Names
# ==============================================================================
_LOCAL_KEY_CACHE: Optional[bytes] = None
_KEY_LOCK = threading.Lock()


def _normalize_to_fernet_key(raw_key: str) -> bytes:
    candidate = raw_key.encode("utf-8")
    try:
        Fernet(candidate)
        return candidate
    except Exception:
        # Deterministically derive a valid 32-byte urlsafe-base64 Fernet key via SHA-256
        digest = hashlib.sha256(candidate).digest()
        return base64.urlsafe_b64encode(digest)


def _get_fernet() -> Fernet:
    global _LOCAL_KEY_CACHE
    env_key = os.getenv("DATA_ENCRYPTION_KEY", "").strip()
    if env_key:
        return Fernet(_normalize_to_fernet_key(env_key))

    if _is_prod_env():
        raise HTTPException(
            status_code=500,
            detail="本番環境では環境変数 DATA_ENCRYPTION_KEY の設定が必須です。",
        )

    with _KEY_LOCK:
        if _LOCAL_KEY_CACHE is None:
            DATA_DIR.mkdir(parents=True, exist_ok=True)
            key_file = DATA_DIR / ".local_fernet.key"
            if key_file.is_file():
                raw = key_file.read_text(encoding="utf-8").strip()
                _LOCAL_KEY_CACHE = _normalize_to_fernet_key(raw)
            else:
                generated = Fernet.generate_key()
                key_file.write_bytes(generated)
                try:
                    os.chmod(key_file, 0o600)
                except OSError:
                    pass
                _LOCAL_KEY_CACHE = generated
        return Fernet(_LOCAL_KEY_CACHE)


def is_encrypted_value(value: str) -> bool:
    return bool(value) and value.startswith(ENC_PREFIX)


def encrypt_real_name(plaintext: str) -> str:
    """Encrypt person real_name with Fernet before persisting to SQLite."""
    clean = plaintext.strip()
    if not clean:
        return ""
    if is_encrypted_value(clean):
        return clean
    token = _get_fernet().encrypt(clean.encode("utf-8")).decode("ascii")
    return f"{ENC_PREFIX}{token}"


def decrypt_real_name(stored_value: str) -> str:
    """Decrypt person real_name strictly in memory for the authenticated owner."""
    if not stored_value:
        return ""
    if not is_encrypted_value(stored_value):
        return stored_value
    ciphertext = stored_value[len(ENC_PREFIX) :]
    try:
        return _get_fernet().decrypt(ciphertext.encode("ascii")).decode("utf-8")
    except InvalidToken as exc:
        raise HTTPException(
            status_code=500,
            detail="暗号化データの復号に失敗しました（暗号鍵が一致しません）。",
        ) from exc


# ==============================================================================
# 2. Magic-Byte Verification & Complete EXIF / GPS Stripping (Pillow)
# ==============================================================================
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
    Low-level JPEG marker scrubber removing APP1 (0xFFE1: EXIF/GPS/XMP),
    APP12/APP13/APP14 metadata, and COM (0xFFFE) segments.
    """
    if len(data) < 4 or data[:2] != b"\xff\xd8":
        return data, False

    out = bytearray(b"\xff\xd8")
    pos = 2
    stripped = False
    length = len(data)

    while pos < length:
        if data[pos] != 0xFF:
            out.extend(data[pos:])
            break

        while pos < length and data[pos] == 0xFF:
            pos += 1
        if pos >= length:
            break

        marker = data[pos]
        pos += 1

        if marker == 0xD9:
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

        if marker == 0xDA:
            out.extend(bytes([0xFF, marker]))
            out.extend(data[pos:])
            break

        if marker in (0xE1, 0xE2, 0xEC, 0xED, 0xEE, 0xFE):
            stripped = True
        else:
            out.extend(bytes([0xFF, marker]))
            out.extend(data[pos : pos + seg_len])

        pos += seg_len

    return bytes(out), stripped


def strip_image_metadata_with_pillow(
    raw_bytes: bytes, detected_mime: str
) -> Tuple[bytes, bool]:
    """
    Decode image with Pillow, verify pixel stream integrity (blocking polyglot/fake images),
    apply EXIF orientation safely, and re-encode a clean pixel-only image with ALL EXIF,
    GPS coordinates, device serials, XMP, and text chunks completely stripped.
    """
    try:
        with Image.open(io.BytesIO(raw_bytes)) as src_img:
            src_img.load()
            had_exif = bool(src_img.getexif()) or any(
                k.lower() in ("exif", "gpsinfo", "xml:com.adobe.xmp", "comment")
                for k in src_img.info.keys()
            )
            oriented = ImageOps.exif_transpose(src_img)
            target_mode = oriented.mode
            if detected_mime == "image/jpeg" and target_mode not in ("RGB", "L"):
                oriented = oriented.convert("RGB")
                target_mode = "RGB"

            clean_img = Image.new(target_mode, oriented.size)
            if oriented.mode == "P" and oriented.palette is not None:
                oriented = oriented.convert("RGBA")
                clean_img = Image.new("RGBA", oriented.size)
            clean_img.paste(oriented)

            buf = io.BytesIO()
            if detected_mime == "image/jpeg":
                clean_img.save(buf, format="JPEG", quality=92, optimize=True)
                cleaned_bytes, marker_stripped = strip_jpeg_exif(buf.getvalue())
                return cleaned_bytes, True if (had_exif or marker_stripped or b"Exif" in raw_bytes) else True
            elif detected_mime == "image/png":
                clean_img.save(buf, format="PNG", optimize=True)
                return buf.getvalue(), True
            elif detected_mime == "image/webp":
                clean_img.save(buf, format="WEBP", quality=92)
                return buf.getvalue(), True
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError) as exc:
        raise HTTPException(
            status_code=400,
            detail="画像データが破損しているか偽装されたファイル形式のため拒否しました。",
        ) from exc

    return raw_bytes, False


# ==============================================================================
# 3. Hardened Upload Validator & Safe Storage Path Resolver
# ==============================================================================
async def validate_and_store_upload(
    upload: UploadFile,
    *,
    current_user_used_bytes: int = 0,
) -> dict:
    """
    1. Reject path traversal characters (`..`, `/`, `\\`, NUL) in filename.
    2. Enforce strict extension whitelist + per-category byte size cap (10MB image / 25MB audio)
       AND per-account cumulative storage cap (`MAX_USER_STORAGE_MB`, default 100MB).
    3. Verify real file header magic bytes match the declared extension.
    4. Strip EXIF/GPS/device metadata from all images via Pillow.
    5. Store under randomized UUID filename strictly inside `STORAGE_DIR`.
    """
    raw_filename = upload.filename or ""
    if not raw_filename:
        raise HTTPException(status_code=400, detail="ファイル名が指定されていません。")

    if (
        "\x00" in raw_filename
        or ".." in raw_filename
        or "/" in raw_filename
        or "\\" in raw_filename
    ):
        raise HTTPException(
            status_code=400,
            detail="不正なファイル名（パストラバーサル文字列）が含まれているため拒否しました。",
        )

    clean_original_name = Path(raw_filename).name[:200]
    ext = Path(clean_original_name).suffix.lower()

    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"許可されていないファイル拡張子です ({ext})。対応形式: PNG, JPG, WEBP, PDF, WAV, WEBM, OGG",
        )

    expected_mime = ALLOWED_EXTENSIONS[ext]
    max_allowed_bytes = (
        MAX_AUDIO_UPLOAD_BYTES
        if expected_mime in AUDIO_MIMES
        else MAX_IMAGE_UPLOAD_BYTES
    )
    max_mb_label = "25MB" if expected_mime in AUDIO_MIMES else "10MB"
    max_user_bytes, max_user_mb = get_max_user_storage_bytes()
    max_user_mb_disp = (
        f"{int(max_user_mb)}" if max_user_mb.is_integer() else f"{max_user_mb:.1f}"
    )

    chunks = []
    total_bytes = 0
    while True:
        chunk = await upload.read(64 * 1024)
        if not chunk:
            break
        total_bytes += len(chunk)
        if total_bytes > max_allowed_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"ファイルサイズ上限（{max_mb_label}）を超えています。",
            )
        if current_user_used_bytes + total_bytes > max_user_bytes:
            raise HTTPException(
                status_code=413,
                detail=(
                    f"1アカウントあたりの保存容量上限（合計 {max_user_mb_disp}MB まで）を超えているため、"
                    "これ以上ファイルを添付できません。不要な記録を削除してから再度お試しください。"
                ),
            )
        chunks.append(chunk)

    if total_bytes == 0:
        raise HTTPException(
            status_code=400, detail="空のファイルはアップロードできません。"
        )

    raw_bytes = b"".join(chunks)
    detected_mime = detect_mime_from_magic_bytes(raw_bytes)

    if detected_mime is None or detected_mime != expected_mime:
        raise HTTPException(
            status_code=400,
            detail="ファイルのマジックバイト（実データ形式）が拡張子と一致しません。偽装ファイルの可能性があるため拒否しました。",
        )

    exif_stripped = False
    final_bytes = raw_bytes
    if detected_mime in IMAGE_MIMES:
        final_bytes, exif_stripped = strip_image_metadata_with_pillow(
            raw_bytes, detected_mime
        )

    if current_user_used_bytes + len(final_bytes) > max_user_bytes:
        raise HTTPException(
            status_code=413,
            detail=(
                f"1アカウントあたりの保存容量上限（合計 {max_user_mb_disp}MB まで）を超えているため、"
                "これ以上ファイルを添付できません。不要な記録を削除してから再度お試しください。"
            ),
        )

    file_sha256 = hashlib.sha256(final_bytes).hexdigest()
    stored_name = f"{uuid.uuid4().hex}{ext}"
    STORAGE_DIR.mkdir(parents=True, exist_ok=True)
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


def validate_stored_filename_format(stored_name: str) -> None:
    """Reject path traversal or malformed stored file identifiers immediately."""
    if (
        not stored_name
        or "\x00" in stored_name
        or ".." in stored_name
        or "/" in stored_name
        or "\\" in stored_name
        or not SAFE_STORED_NAME_RE.match(stored_name)
    ):
        raise HTTPException(status_code=400, detail="無効なファイル識別子です。")


def resolve_safe_storage_file(stored_name: str) -> Path:
    """Resolve stored file strictly within STORAGE_DIR to prevent path traversal."""
    validate_stored_filename_format(stored_name)
    candidate = (STORAGE_DIR / stored_name).resolve()
    if not candidate.is_relative_to(STORAGE_DIR.resolve()) or not candidate.is_file():
        raise HTTPException(status_code=404, detail="証跡ファイルが見つかりません。")
    return candidate


# ==============================================================================
# 4. Thread-Safe Sliding-Window Rate Limiter
# ==============================================================================
_RATE_BUCKETS: Dict[str, Deque[float]] = defaultdict(deque)
_RATE_LOCK = threading.Lock()


def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "").strip()
    if forwarded:
        return forwarded.split(",")[0].strip()[:64]
    if request.client and request.client.host:
        return request.client.host[:64]
    return "unknown"


def check_rate_limit(
    request: Request,
    *,
    scope: str,
    max_requests: int,
    window_seconds: int = 60,
    subject: Optional[str] = None,
) -> None:
    key = f"{scope}:{subject or get_client_ip(request)}"
    now = time.monotonic()
    cutoff = now - window_seconds

    with _RATE_LOCK:
        dq = _RATE_BUCKETS[key]
        while dq and dq[0] < cutoff:
            dq.popleft()
        if len(dq) >= max_requests:
            raise HTTPException(
                status_code=429,
                detail="短時間にリクエストが集中したため一時的に制限しています。少し待ってから再度お試しください。",
                headers={"Retry-After": str(window_seconds)},
            )
        dq.append(now)


def reset_rate_limits() -> None:
    with _RATE_LOCK:
        _RATE_BUCKETS.clear()


# ==============================================================================
# 5. Deterministic SHA-256 Hash Chain Helpers
# ==============================================================================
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
