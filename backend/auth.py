import base64
import hashlib
import hmac
import json
import os
import time
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token
from sqlalchemy.orm import Session

from database import get_db
from models import User

try:
    import jwt as pyjwt  # type: ignore
except ImportError:
    pyjwt = None

JST = timezone(timedelta(hours=9))
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_SECONDS = int(os.getenv("JWT_EXPIRE_SECONDS", str(7 * 24 * 3600)))  # 7 days

bearer_scheme = HTTPBearer(auto_error=False)


def get_environment() -> str:
    raw = os.getenv("APP_ENV") or os.getenv("ENVIRONMENT") or "development"
    return raw.strip().lower()


def is_production() -> bool:
    return get_environment() == "production"


def get_google_client_id() -> str:
    return os.getenv("GOOGLE_CLIENT_ID", "").strip()


def is_dev_login_allowed() -> bool:
    """Dev login is strictly permitted ONLY outside production when GOOGLE_CLIENT_ID is unset."""
    return (not is_production()) and (get_google_client_id() == "")


def _get_jwt_secret() -> str:
    secret = os.getenv("JWT_SECRET_KEY", "").strip()
    if secret:
        return secret
    if is_production():
        raise HTTPException(
            status_code=500,
            detail="本番環境では環境変数 JWT_SECRET_KEY の設定が必須です。",
        )
    return "iijime-local-dev-only-jwt-secret-key-do-not-use-in-prod-2026"


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(seg: str) -> bytes:
    pad = "=" * (-len(seg) % 4)
    return base64.urlsafe_b64decode(seg + pad)


def create_access_token(*, user_id: int, email: str) -> str:
    now_ts = int(time.time())
    payload = {
        "sub": str(user_id),
        "email": email,
        "iat": now_ts,
        "exp": now_ts + JWT_EXPIRE_SECONDS,
    }
    secret = _get_jwt_secret()

    if pyjwt is not None:
        token = pyjwt.encode(payload, secret, algorithm=JWT_ALGORITHM)
        return token if isinstance(token, str) else token.decode("utf-8")

    header_b64 = _b64url_encode(
        json.dumps({"alg": JWT_ALGORITHM, "typ": "JWT"}, separators=(",", ":")).encode("utf-8")
    )
    payload_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    sig = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{header_b64}.{payload_b64}.{_b64url_encode(sig)}"


def decode_access_token(token: str) -> dict:
    secret = _get_jwt_secret()

    if pyjwt is not None:
        try:
            return pyjwt.decode(token, secret, algorithms=[JWT_ALGORITHM])
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="認証トークンが無効または期限切れです。再度ログインしてください。",
            ) from exc

    parts = token.split(".")
    if len(parts) != 3:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="不正なトークン形式です。")
    signing_input = f"{parts[0]}.{parts[1]}".encode("ascii")
    expected_sig = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    actual_sig = _b64url_decode(parts[2])
    if not hmac.compare_digest(expected_sig, actual_sig):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="トークン署名が一致しません。")
    payload = json.loads(_b64url_decode(parts[1]).decode("utf-8"))
    if int(payload.get("exp", 0)) < int(time.time()):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="認証セッションの有効期限が切れました。")
    return payload


def verify_google_credential(credential: str) -> dict:
    client_id = get_google_client_id()
    if not client_id:
        raise HTTPException(
            status_code=400,
            detail="サーバー側に GOOGLE_CLIENT_ID が設定されていません。",
        )
    try:
        id_info = google_id_token.verify_oauth2_token(
            credential,
            google_requests.Request(),
            client_id,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google IDトークンの検証に失敗しました。",
        ) from exc

    if id_info.get("iss") not in ("accounts.google.com", "https://accounts.google.com"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="不正なトークン発行元です。",
        )
    if not id_info.get("sub") or not id_info.get("email"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Googleアカウント情報（sub / email）を取得できませんでした。",
        )
    return id_info


def get_or_create_user(
    db: Session,
    *,
    google_sub: str,
    email: str,
    name: str,
    picture: Optional[str] = None,
) -> tuple[User, bool]:
    existing = db.query(User).filter(User.google_sub == google_sub).first()
    if existing:
        existing.email = email
        existing.name = name or existing.name
        if picture:
            existing.picture = picture
        db.commit()
        db.refresh(existing)
        return existing, False

    now_iso = datetime.now(JST).replace(microsecond=0).isoformat()
    user = User(
        google_sub=google_sub,
        email=email,
        name=name or email.split("@")[0],
        picture=picture,
        created_at=now_iso,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user, True


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="ログインが必要です。",
            headers={"WWW-Authenticate": "Bearer"},
        )

    payload = decode_access_token(credentials.credentials)
    sub = payload.get("sub")
    if not sub:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="無効な認証情報です。",
        )

    try:
        uid = int(sub)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="無効なユーザーIDです。") from exc

    user = db.query(User).filter(User.id == uid).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="ユーザーアカウントが見つかりません。再度ログインしてください。",
        )
    return user
