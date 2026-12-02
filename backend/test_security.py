import io
import os
import shutil
import sqlite3
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

from cryptography.fernet import Fernet
from PIL import Image

# Isolate security test SQLite DB & storage from live backend server
_SEC_TMP_DIR = tempfile.mkdtemp(prefix="and_you_security_audit_")
os.environ["IIJIME_DATA_DIR"] = _SEC_TMP_DIR
os.environ["APP_ENV"] = "development"
os.environ["ENVIRONMENT"] = "development"
os.environ["DATA_ENCRYPTION_KEY"] = Fernet.generate_key().decode("ascii")
os.environ.pop("GOOGLE_CLIENT_ID", None)

from fastapi.testclient import TestClient  # noqa: E402
from database import DB_PATH, SessionLocal  # noqa: E402
from main import app  # noqa: E402
from models import WitnessInviteToken  # noqa: E402
import security  # noqa: E402
from seed import _generate_demo_notebook_png, _generate_demo_sentry_wav  # noqa: E402

JST = timezone(timedelta(hours=9))


class ComprehensiveSecurityAuditTest(unittest.TestCase):
    def setUp(self):
        security.reset_rate_limits()

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(_SEC_TMP_DIR, ignore_errors=True)

    # ==========================================================================
    # 1. IDOR & Direct File Access Prevention Across All Endpoints
    # ==========================================================================
    def test_1_idor_and_direct_file_access_blocked(self):
        with TestClient(app) as client:
            victim_res = client.post(
                "/api/auth/dev-login",
                json={"email": "victim_sec@example.local", "name": "被害保護者"},
            )
            attacker_res = client.post(
                "/api/auth/dev-login",
                json={"email": "attacker_sec@example.local", "name": "第三者攻撃者"},
            )
            victim_h = {"Authorization": f"Bearer {victim_res.json()['access_token']}"}
            attacker_h = {
                "Authorization": f"Bearer {attacker_res.json()['access_token']}"
            }

            # Victim uploads both PNG photo and WAV audio evidence
            png_bytes = _generate_demo_notebook_png()
            wav_bytes = _generate_demo_sentry_wav(0.5)

            ev_photo = client.post(
                "/api/evidence",
                headers=victim_h,
                data={
                    "domain_mode": "school",
                    "source_type": "vault_log",
                    "occurred_at": "2026-12-02T10:00",
                    "location": "教室",
                    "reporter_role": "guardian",
                    "objective_fact": "被害保護者の非公開メモ",
                },
                files={"attachment": ("note.png", io.BytesIO(png_bytes), "image/png")},
            ).json()

            ev_audio = client.post(
                "/api/evidence",
                headers=victim_h,
                data={
                    "domain_mode": "school",
                    "source_type": "sentry_decibel",
                    "occurred_at": "2026-12-02T10:30",
                    "location": "廊下",
                    "reporter_role": "victim",
                    "objective_fact": "被害児童の非公開音声メモ",
                },
                files={"attachment": ("voice.wav", io.BytesIO(wav_bytes), "audio/wav")},
            ).json()

            alias_v = client.post(
                "/api/persons",
                headers=victim_h,
                json={"real_name": "極秘実名太郎", "alias_label": "児童A", "role": "target"},
            ).json()

            report_v = client.post(
                "/api/org-reports",
                headers=victim_h,
                json={
                    "domain_mode": "school",
                    "reported_at_iso": "2026-12-01T09:00:00+09:00",
                    "reported_to": "担任",
                    "report_method": "電話",
                    "report_summary": "非公開相談",
                    "response_status": "unaddressed",
                    "response_note": "",
                },
            ).json()

            share_v = client.post(
                "/api/shares",
                headers=victim_h,
                json={
                    "domain_mode": "school",
                    "recipient_label": "弁護士先生",
                    "expires_hours": 24,
                },
            ).json()

            share_attacker = client.post(
                "/api/shares",
                headers=attacker_h,
                json={
                    "domain_mode": "school",
                    "recipient_label": "攻撃者用",
                    "expires_hours": 24,
                },
            ).json()

            photo_stored = ev_photo["attachment_stored_name"]
            audio_stored = ev_audio["attachment_stored_name"]

            # Direct static path probing (/uploads, /storage) MUST NOT exist (404)
            self.assertEqual(client.get(f"/uploads/{photo_stored}").status_code, 404)
            self.assertEqual(client.get(f"/storage/{photo_stored}").status_code, 404)
            self.assertEqual(client.get(f"/uploads/{audio_stored}").status_code, 404)

            # Unauthenticated access to /api/files/* -> 401
            self.assertEqual(client.get(f"/api/files/{photo_stored}").status_code, 401)
            self.assertEqual(client.get(f"/api/files/{audio_stored}").status_code, 401)

            # Attacker JWT trying to fetch Victim's photo/audio -> 403 Forbidden
            self.assertEqual(
                client.get(f"/api/files/{photo_stored}", headers=attacker_h).status_code,
                403,
            )
            self.assertEqual(
                client.get(f"/api/files/{audio_stored}", headers=attacker_h).status_code,
                403,
            )

            # Attacker using own share token to fetch Victim's file -> 404
            self.assertEqual(
                client.get(
                    f"/api/share/{share_attacker['token']}/files/{photo_stored}"
                ).status_code,
                404,
            )

            # Attacker IDOR against Victim's records, aliases, org-reports, shares, handoff -> 403
            self.assertEqual(
                client.delete(
                    f"/api/evidence/{ev_photo['id']}", headers=attacker_h
                ).status_code,
                403,
            )
            self.assertEqual(
                client.patch(
                    f"/api/persons/{alias_v['id']}",
                    headers=attacker_h,
                    json={"alias_label": "改ざん"},
                ).status_code,
                403,
            )
            self.assertEqual(
                client.delete(
                    f"/api/persons/{alias_v['id']}", headers=attacker_h
                ).status_code,
                403,
            )
            self.assertEqual(
                client.patch(
                    f"/api/org-reports/{report_v['id']}",
                    headers=attacker_h,
                    json={"response_status": "resolved", "response_note": "勝手に解決"},
                ).status_code,
                403,
            )
            self.assertEqual(
                client.post(
                    f"/api/shares/{share_v['id']}/revoke", headers=attacker_h
                ).status_code,
                403,
            )
            self.assertEqual(
                client.post(
                    "/api/handoff/create",
                    headers=attacker_h,
                    json={"domain_mode": "school", "record_ids": [ev_photo["id"]]},
                ).status_code,
                403,
            )

            # Attacker list endpoints see 0 items from Victim
            self.assertEqual(
                len(client.get("/api/evidence?mode=school", headers=attacker_h).json()),
                0,
            )
            self.assertEqual(
                len(client.get("/api/persons", headers=attacker_h).json()),
                0,
            )

            # Revoking Victim's share link immediately blocks file access via that share token (403)
            client.post(f"/api/shares/{share_v['id']}/revoke", headers=victim_h)
            self.assertEqual(
                client.get(
                    f"/api/share/{share_v['token']}/files/{photo_stored}"
                ).status_code,
                403,
            )

    # ==========================================================================
    # 2. APP_ENV=production Lockdown (Dev-Login, OpenAPI Docs, Security Headers, CORS)
    # ==========================================================================
    def test_2_production_mode_blocks_dev_login_docs_and_enforces_headers(self):
        with patch.dict(
            os.environ,
            {
                "APP_ENV": "production",
                "JWT_SECRET_KEY": "prod-test-strong-jwt-secret-key-0123456789abcdef",
                "DATA_ENCRYPTION_KEY": Fernet.generate_key().decode("ascii"),
                "CORS_ORIGINS": "https://and-you-web.a.run.app",
            },
        ):
            with TestClient(app) as client:
                # 1) Local dev-login MUST be completely disabled (403) even if GOOGLE_CLIENT_ID is empty
                dev_default = client.post("/api/auth/dev-login", json={})
                self.assertEqual(dev_default.status_code, 403)

                dev_custom = client.post(
                    "/api/auth/dev-login",
                    json={"email": "demo@and-you.local", "name": "Demo"},
                )
                self.assertEqual(dev_custom.status_code, 403)

                cfg = client.get("/api/auth/config")
                self.assertEqual(cfg.status_code, 200)
                self.assertFalse(cfg.json()["dev_login_enabled"])
                self.assertEqual(cfg.json()["environment"], "production")

                # 2) Swagger UI / ReDoc / OpenAPI JSON MUST be disabled (404)
                self.assertEqual(client.get("/docs").status_code, 404)
                self.assertEqual(client.get("/redoc").status_code, 404)
                self.assertEqual(client.get("/openapi.json").status_code, 404)

                # 3) Security headers MUST be present on responses
                health = client.get("/api/health")
                self.assertEqual(
                    health.headers.get("x-content-type-options"), "nosniff"
                )
                self.assertEqual(health.headers.get("x-frame-options"), "DENY")
                self.assertEqual(
                    health.headers.get("referrer-policy"),
                    "strict-origin-when-cross-origin",
                )

                # 4) Production CORS blocks unauthorized localhost origin
                bad_cors = client.get(
                    "/api/health", headers={"Origin": "http://localhost:3001"}
                )
                self.assertIsNone(bad_cors.headers.get("access-control-allow-origin"))

    # ==========================================================================
    # 3. Path Traversal, Spoofed Magic Bytes, Size Caps & Pillow EXIF GPS Stripping
    # ==========================================================================
    def test_3_path_traversal_spoofed_files_and_pillow_exif_stripping(self):
        with TestClient(app) as client:
            tok = client.post(
                "/api/auth/dev-login",
                json={"email": "upload_sec@example.local", "name": "検証ユーザー"},
            ).json()["access_token"]
            headers = {"Authorization": f"Bearer {tok}"}

            png_bytes = _generate_demo_notebook_png()
            base_form = {
                "domain_mode": "school",
                "source_type": "vault_log",
                "occurred_at": "2026-12-02T12:00",
                "location": "教室",
                "reporter_role": "guardian",
                "objective_fact": "ファイル検証テスト",
            }

            # 1) Path traversal filenames MUST be rejected (400)
            for malicious_name in (
                "../../etc/passwd",
                "../../etc/passwd.png",
                "..\\..\\Windows\\win.ini.jpg",
                "sub/evil.png",
            ):
                r_trav = client.post(
                    "/api/evidence",
                    headers=headers,
                    data=base_form,
                    files={
                        "attachment": (malicious_name, io.BytesIO(png_bytes), "image/png")
                    },
                )
                self.assertEqual(
                    r_trav.status_code,
                    400,
                    f"Path traversal filename {malicious_name!r} should be rejected",
                )

            # Path traversal on file download route -> rejected (400 / 404)
            dl_trav = client.get("/api/files/../../etc/passwd", headers=headers)
            self.assertIn(dl_trav.status_code, (400, 404))
            dl_enc = client.get("/api/files/..%2f..%2fmain.py", headers=headers)
            self.assertEqual(dl_enc.status_code, 400)

            # 2) Spoofed file content (text/script disguised as .jpg or .wav) MUST be rejected (400)
            r_spoof_jpg = client.post(
                "/api/evidence",
                headers=headers,
                data=base_form,
                files={
                    "attachment": (
                        "disguised.jpg",
                        io.BytesIO(b"<html><script>alert('xss')</script></html>"),
                        "image/jpeg",
                    )
                },
            )
            self.assertEqual(r_spoof_jpg.status_code, 400)

            # Polyglot fake JPEG header + garbage payload -> rejected by Pillow verification (400)
            r_polyglot = client.post(
                "/api/evidence",
                headers=headers,
                data=base_form,
                files={
                    "attachment": (
                        "polyglot.jpg",
                        io.BytesIO(b"\xff\xd8\xff\xe0NOT_A_VALID_JPEG_STREAM"),
                        "image/jpeg",
                    )
                },
            )
            self.assertEqual(r_polyglot.status_code, 400)

            # Oversized image (>10MB) -> 413 Payload Too Large
            r_huge = client.post(
                "/api/evidence",
                headers=headers,
                data=base_form,
                files={
                    "attachment": (
                        "huge.png",
                        io.BytesIO(b"\x89PNG\r\n\x1a\n" + b"0" * (10 * 1024 * 1024 + 1024)),
                        "image/png",
                    )
                },
            )
            self.assertEqual(r_huge.status_code, 413)

            # 3) Real JPEG with GPS & device EXIF tags -> EXIF completely stripped by Pillow on save
            img = Image.new("RGB", (64, 64), color=(42, 111, 104))
            exif = Image.Exif()
            exif[0x010F] = "SecretCameraMaker"  # Make
            exif[0x0110] = "HomePhoneModelX"    # Model
            exif[0x010E] = "GPS:35.6895,139.6917_HOME_ADDRESS"  # ImageDescription
            jpg_buf = io.BytesIO()
            img.save(jpg_buf, format="JPEG", exif=exif.tobytes())
            raw_jpg_with_exif = jpg_buf.getvalue()
            self.assertIn(b"SecretCameraMaker", raw_jpg_with_exif)

            r_valid_jpg = client.post(
                "/api/evidence",
                headers=headers,
                data=base_form,
                files={
                    "attachment": (
                        "camera_photo.jpg",
                        io.BytesIO(raw_jpg_with_exif),
                        "image/jpeg",
                    )
                },
            )
            self.assertEqual(r_valid_jpg.status_code, 200)
            saved_meta = r_valid_jpg.json()
            self.assertTrue(saved_meta["exif_stripped"])

            disk_bytes = (
                Path(security.STORAGE_DIR) / saved_meta["attachment_stored_name"]
            ).read_bytes()
            self.assertNotIn(b"SecretCameraMaker", disk_bytes)
            self.assertNotIn(b"HomePhoneModelX", disk_bytes)
            self.assertNotIn(b"35.6895", disk_bytes)
            with Image.open(io.BytesIO(disk_bytes)) as saved_img:
                self.assertEqual(len(saved_img.getexif()), 0)

    # ==========================================================================
    # 4. At-Rest Fernet Encryption of person_aliases.real_name in SQLite
    # ==========================================================================
    def test_4_person_alias_real_name_encrypted_in_database(self):
        with TestClient(app) as client:
            tok = client.post(
                "/api/auth/dev-login",
                json={"email": "crypto_owner@example.local", "name": "暗号検証保護者"},
            ).json()["access_token"]
            headers = {"Authorization": f"Bearer {tok}"}

            # Register via POST /api/persons AND via POST /api/ai/structure
            p1 = client.post(
                "/api/persons",
                headers=headers,
                json={"real_name": "藤井フミヤ", "alias_label": "児童A", "role": "target"},
            )
            self.assertEqual(p1.status_code, 200)
            self.assertEqual(p1.json()["real_name"], "藤井フミヤ")

            ai_res = client.post(
                "/api/ai/structure",
                headers=headers,
                json={
                    "text": "今日佐藤タロウくんと高橋先生に廊下で話した。",
                    "domain_mode": "school",
                },
            )
            self.assertEqual(ai_res.status_code, 200)

            # Inspect raw SQLite bytes directly: plaintext names MUST NOT exist in person_aliases!
            conn = sqlite3.connect(str(DB_PATH))
            try:
                rows = conn.execute(
                    "SELECT real_name, alias_label FROM person_aliases"
                ).fetchall()
                self.assertGreaterEqual(len(rows), 3)
                for raw_db_val, _lbl in rows:
                    self.assertTrue(
                        raw_db_val.startswith("enc:v1:gAAAAAB"),
                        f"Expected Fernet ciphertext in DB, got: {raw_db_val!r}",
                    )
                    for secret_name in ("藤井", "フミヤ", "佐藤", "タロウ", "高橋"):
                        self.assertNotIn(secret_name, raw_db_val)
            finally:
                conn.close()

            # Authenticated owner (and ONLY owner) receives decrypted real_name via API
            owner_list = client.get("/api/persons", headers=headers).json()
            decrypted_names = {item["real_name"] for item in owner_list}
            self.assertIn("藤井フミヤ", decrypted_names)
            self.assertIn("佐藤タロウ", decrypted_names)

    # ==========================================================================
    # 5. Witness Invite Token Entropy, Invalid/Expired Zero-Leakage & Rate Limit
    # ==========================================================================
    def test_5_witness_token_invalid_expired_no_leak_and_rate_limit(self):
        with TestClient(app) as client:
            tok = client.post(
                "/api/auth/dev-login",
                json={"email": "witness_sec@example.local", "name": "見守り検証"},
            ).json()["access_token"]
            headers = {"Authorization": f"Bearer {tok}"}

            # 1) Create Witness Invite & Share Token -> verify >= 32-byte urlsafe entropy
            inv = client.post(
                "/api/witness/invites",
                headers=headers,
                json={
                    "domain_mode": "school",
                    "label": "3年2組 極秘・山田さんのお母様",
                    "expires_hours": 24,
                },
            ).json()
            self.assertGreaterEqual(len(inv["token"]), 46)  # "wit_" + 43 chars

            sh = client.post(
                "/api/shares",
                headers=headers,
                json={
                    "domain_mode": "school",
                    "recipient_label": "教育委員会",
                    "expires_hours": 24,
                },
            ).json()
            self.assertGreaterEqual(len(sh["token"]), 46)  # "vfy_" + 43 chars

            # 2) Invalid / SQLi-like / traversal tokens return 404 with zero info leaked
            for bad_tok in (
                "wit_nonexistent_token_value",
                "' OR 1=1 --",
                "../../etc/passwd",
            ):
                res_bad = client.get(f"/api/witness/invites/{bad_tok}")
                self.assertEqual(res_bad.status_code, 404)
                self.assertNotIn("山田", res_bad.text)

            # 3) Force-expire the witness invite in DB and verify ZERO label/context leakage!
            db = SessionLocal()
            try:
                row = (
                    db.query(WitnessInviteToken)
                    .filter(WitnessInviteToken.token == inv["token"])
                    .first()
                )
                row.expires_at = (datetime.now(JST) - timedelta(hours=2)).isoformat()
                db.commit()
            finally:
                db.close()

            exp_info = client.get(f"/api/witness/invites/{inv['token']}")
            self.assertEqual(exp_info.status_code, 200)
            exp_json = exp_info.json()
            self.assertFalse(exp_json["is_valid"])
            self.assertTrue(exp_json["is_expired"])
            self.assertEqual(exp_json["label"], "")
            self.assertEqual(exp_json["gentle_message"], "")
            self.assertNotIn("山田", exp_info.text)
            self.assertNotIn("3年2組", exp_info.text)

            exp_submit = client.post(
                f"/api/witness/invites/{inv['token']}/submit",
                json={
                    "occurred_at": "2026-12-02T10:00",
                    "location": "教室",
                    "fact_text": "期限切れ送信テスト",
                },
            )
            self.assertEqual(exp_submit.status_code, 403)

            # 4) Rate limit blocks brute-force flooding (429 Too Many Requests)
            security.reset_rate_limits()
            hit_429 = False
            for i in range(35):
                r = client.get(f"/api/witness/invites/probe_token_{i}")
                if r.status_code == 429:
                    hit_429 = True
                    break
            self.assertTrue(hit_429, "Expected 429 rate limit on rapid public token probing")

    # ==========================================================================
    # 6. Per-User Storage Quota (MAX_USER_STORAGE_MB) & Daily AI Limit (DAILY_AI_LIMIT)
    # ==========================================================================
    def test_6_storage_and_daily_ai_quotas_enforced(self):
        with TestClient(app) as client:
            u1 = client.post(
                "/api/auth/dev-login",
                json={"email": "quota_u1@example.local", "name": "クォータ検証1"},
            ).json()
            u2 = client.post(
                "/api/auth/dev-login",
                json={"email": "quota_u2@example.local", "name": "クォータ検証2"},
            ).json()
            h1 = {"Authorization": f"Bearer {u1['access_token']}"}
            h2 = {"Authorization": f"Bearer {u2['access_token']}"}

            # 1) Storage Quota: set MAX_USER_STORAGE_MB = 0.02 (~20.9 KB)
            # _generate_demo_sentry_wav(0.5) is ~16 KB -> 1st succeeds, 2nd exceeds 20.9 KB -> 413!
            wav_16kb = _generate_demo_sentry_wav(0.5)
            with patch.dict(os.environ, {"MAX_USER_STORAGE_MB": "0.02"}):
                ok_up = client.post(
                    "/api/evidence",
                    headers=h1,
                    data={
                        "domain_mode": "school",
                        "source_type": "sentry_decibel",
                        "occurred_at": "2026-12-02T09:00",
                        "location": "廊下",
                        "reporter_role": "victim",
                        "objective_fact": "1件目の音声（上限内）",
                    },
                    files={"attachment": ("clip1.wav", io.BytesIO(wav_16kb), "audio/wav")},
                )
                self.assertEqual(ok_up.status_code, 200)

                over_up = client.post(
                    "/api/evidence",
                    headers=h1,
                    data={
                        "domain_mode": "school",
                        "source_type": "sentry_decibel",
                        "occurred_at": "2026-12-02T09:05",
                        "location": "廊下",
                        "reporter_role": "victim",
                        "objective_fact": "2件目の音声（容量超過）",
                    },
                    files={"attachment": ("clip2.wav", io.BytesIO(wav_16kb), "audio/wav")},
                )
                self.assertEqual(over_up.status_code, 413)
                self.assertIn("保存容量上限", over_up.json()["detail"])

                # User 2 has an independent storage bucket -> succeeds!
                u2_up = client.post(
                    "/api/evidence",
                    headers=h2,
                    data={
                        "domain_mode": "school",
                        "source_type": "sentry_decibel",
                        "occurred_at": "2026-12-02T09:10",
                        "location": "教室",
                        "reporter_role": "victim",
                        "objective_fact": "別ユーザーの音声",
                    },
                    files={"attachment": ("u2.wav", io.BytesIO(wav_16kb), "audio/wav")},
                )
                self.assertEqual(u2_up.status_code, 200)

            # 2) Daily AI Structuring Quota: set DAILY_AI_LIMIT = 3 -> 4th call returns 429!
            with patch.dict(os.environ, {"DAILY_AI_LIMIT": "3"}):
                for idx in range(3):
                    r_ok = client.post(
                        "/api/ai/structure",
                        headers=h1,
                        json={
                            "text": f"{idx + 1}回目のAI整理テスト。教室で悪口を言われた。",
                            "domain_mode": "school",
                        },
                    )
                    self.assertEqual(r_ok.status_code, 200)

                r_limit = client.post(
                    "/api/ai/structure",
                    headers=h1,
                    json={
                        "text": "4回目のAI整理テスト（上限超過）。",
                        "domain_mode": "school",
                    },
                )
                self.assertEqual(r_limit.status_code, 429)
                self.assertIn("1日3回まで", r_limit.json()["detail"])

                # User 2 is unaffected by User 1's daily AI quota
                r_u2 = client.post(
                    "/api/ai/structure",
                    headers=h2,
                    json={
                        "text": "別ユーザーのAI整理テスト。",
                        "domain_mode": "school",
                    },
                )
                self.assertEqual(r_u2.status_code, 200)

    # ==========================================================================
    # 7. Terms Consent Lifecycle & Complete Account / File Physical Erasure
    # ==========================================================================
    def test_7_terms_consent_and_complete_account_physical_deletion(self):
        with TestClient(app) as client:
            login_res = client.post(
                "/api/auth/dev-login",
                json={"email": "delete_me@example.local", "name": "退会検証ユーザー"},
            )
            self.assertEqual(login_res.status_code, 200)
            user_data = login_res.json()["user"]
            del_uid = user_data["id"]
            self.assertIsNone(user_data["terms_accepted_at"])
            del_h = {"Authorization": f"Bearer {login_res.json()['access_token']}"}

            # Rejects unaccepted terms payload (400), accepts True and persists timestamp
            bad_terms = client.post(
                "/api/auth/accept-terms",
                headers=del_h,
                json={"accepted": False},
            )
            self.assertEqual(bad_terms.status_code, 400)

            ok_terms = client.post(
                "/api/auth/accept-terms",
                headers=del_h,
                json={"accepted": True},
            )
            self.assertEqual(ok_terms.status_code, 200)
            self.assertIsNotNone(ok_terms.json()["terms_accepted_at"])

            # Neighbor user whose records & files MUST survive untouched
            keep_login = client.post(
                "/api/auth/dev-login",
                json={"email": "neighbor_keep@example.local", "name": "残存ユーザー"},
            ).json()
            keep_h = {"Authorization": f"Bearer {keep_login['access_token']}"}

            png_bytes = _generate_demo_notebook_png()
            wav_bytes = _generate_demo_sentry_wav(0.4)

            ev_photo = client.post(
                "/api/evidence",
                headers=del_h,
                data={
                    "domain_mode": "school",
                    "source_type": "vault_log",
                    "occurred_at": "2026-12-02T13:00",
                    "location": "教室",
                    "reporter_role": "guardian",
                    "objective_fact": "削除対象の写真付き記録",
                },
                files={"attachment": ("del_photo.png", io.BytesIO(png_bytes), "image/png")},
            ).json()

            ev_audio = client.post(
                "/api/evidence",
                headers=del_h,
                data={
                    "domain_mode": "school",
                    "source_type": "sentry_decibel",
                    "occurred_at": "2026-12-02T13:15",
                    "location": "廊下",
                    "reporter_role": "victim",
                    "objective_fact": "削除対象の音声付き記録",
                },
                files={"attachment": ("del_voice.wav", io.BytesIO(wav_bytes), "audio/wav")},
            ).json()

            keep_ev = client.post(
                "/api/evidence",
                headers=keep_h,
                data={
                    "domain_mode": "school",
                    "source_type": "vault_log",
                    "occurred_at": "2026-12-02T13:20",
                    "location": "体育館",
                    "reporter_role": "guardian",
                    "objective_fact": "別ユーザーの消えてはいけない記録",
                },
                files={"attachment": ("keep.png", io.BytesIO(png_bytes), "image/png")},
            ).json()

            client.post(
                "/api/org-reports",
                headers=del_h,
                json={
                    "domain_mode": "school",
                    "reported_at_iso": "2026-12-01T10:00:00+09:00",
                    "reported_to": "担任",
                    "report_method": "電話",
                    "report_summary": "削除対象の相談",
                    "response_status": "monitoring",
                    "response_note": "",
                },
            )
            client.post(
                "/api/persons",
                headers=del_h,
                json={"real_name": "消去対象実名", "alias_label": "児童X", "role": "target"},
            )
            share_tok = client.post(
                "/api/shares",
                headers=del_h,
                json={"domain_mode": "school", "recipient_label": "相談先", "expires_hours": 24},
            ).json()["token"]
            wit_tok = client.post(
                "/api/witness/invites",
                headers=del_h,
                json={"domain_mode": "school", "label": "協力者", "expires_hours": 24},
            ).json()["token"]

            del_photo_path = Path(security.STORAGE_DIR) / ev_photo["attachment_stored_name"]
            del_audio_path = Path(security.STORAGE_DIR) / ev_audio["attachment_stored_name"]
            keep_photo_path = Path(security.STORAGE_DIR) / keep_ev["attachment_stored_name"]
            self.assertTrue(del_photo_path.is_file())
            self.assertTrue(del_audio_path.is_file())
            self.assertTrue(keep_photo_path.is_file())

            # Unauthenticated account deletion is rejected (401)
            self.assertEqual(client.delete("/api/auth/account").status_code, 401)

            # Execute complete account & data physical deletion
            del_res = client.delete("/api/auth/account", headers=del_h)
            self.assertEqual(del_res.status_code, 200)
            self.assertTrue(del_res.json()["deleted"])

            # 1) Old JWT is immediately invalid (401) because User row no longer exists
            self.assertEqual(client.get("/api/auth/me", headers=del_h).status_code, 401)
            self.assertEqual(client.get("/api/evidence", headers=del_h).status_code, 401)

            # 2) Uploaded photo & audio files are physically purged from disk
            self.assertFalse(del_photo_path.exists())
            self.assertFalse(del_audio_path.exists())

            # 3) Share & witness links no longer exist (404)
            self.assertEqual(client.get(f"/api/share/{share_tok}").status_code, 404)
            self.assertEqual(client.get(f"/api/witness/invites/{wit_tok}").status_code, 404)

            # 4) Direct SQLite verification: ZERO rows remain for deleted user across all tables
            conn = sqlite3.connect(str(DB_PATH))
            try:
                self.assertEqual(
                    conn.execute("SELECT COUNT(*) FROM users WHERE id = ?", (del_uid,)).fetchone()[0],
                    0,
                )
                for tbl in (
                    "evidence_records",
                    "organization_reports",
                    "person_aliases",
                    "share_tokens",
                ):
                    cnt = conn.execute(
                        f"SELECT COUNT(*) FROM {tbl} WHERE user_id = ?", (del_uid,)
                    ).fetchone()[0]
                    self.assertEqual(cnt, 0, f"Expected 0 rows in {tbl} after account deletion")
                self.assertEqual(
                    conn.execute(
                        "SELECT COUNT(*) FROM witness_invite_tokens WHERE owner_user_id = ?",
                        (del_uid,),
                    ).fetchone()[0],
                    0,
                )
            finally:
                conn.close()

            # 5) Neighbor user's record and disk file are 100% intact
            self.assertTrue(keep_photo_path.is_file())
            self.assertEqual(
                len(client.get("/api/evidence?mode=school", headers=keep_h).json()),
                1,
            )


if __name__ == "__main__":
    unittest.main()
