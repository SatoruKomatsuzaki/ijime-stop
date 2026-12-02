import io
import os
import shutil
import tempfile
import unittest
from unittest.mock import patch

# Isolate test SQLite DB & storage from live backend server
_TEST_TMP_DIR = tempfile.mkdtemp(prefix="iijime_auth_test_")
os.environ["IIJIME_DATA_DIR"] = _TEST_TMP_DIR
os.environ["ENVIRONMENT"] = "development"
os.environ.pop("GOOGLE_CLIENT_ID", None)

from fastapi.testclient import TestClient  # noqa: E402
from main import app  # noqa: E402
from security import strip_jpeg_exif  # noqa: E402
from seed import _generate_demo_notebook_png, _generate_demo_sentry_wav  # noqa: E402


class MultiUserIsolationAndSecurityTest(unittest.TestCase):
    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(_TEST_TMP_DIR, ignore_errors=True)

    def test_auth_and_strict_multi_user_isolation(self):
        with TestClient(app) as client:
            # 1. Public health works, protected endpoints reject unauthenticated requests (401)
            self.assertEqual(client.get("/health").status_code, 200)
            self.assertEqual(client.get("/api/health").status_code, 200)
            self.assertEqual(client.get("/api/evidence").status_code, 401)
            self.assertEqual(client.get("/api/org-reports").status_code, 401)
            self.assertEqual(client.get("/api/analytics/risk").status_code, 401)
            self.assertEqual(client.post("/api/demo/seed").status_code, 401)

            # 2. Create User A and User B via local dev-login
            res_a = client.post(
                "/api/auth/dev-login",
                json={"email": "mother_a@example.local", "name": "保護者A"},
            )
            self.assertEqual(res_a.status_code, 200)
            token_a = res_a.json()["access_token"]
            headers_a = {"Authorization": f"Bearer {token_a}"}

            res_b = client.post(
                "/api/auth/dev-login",
                json={"email": "mother_b@example.local", "name": "保護者B"},
            )
            self.assertEqual(res_b.status_code, 200)
            token_b = res_b.json()["access_token"]
            headers_b = {"Authorization": f"Bearer {token_b}"}

            self.assertNotEqual(res_a.json()["user"]["id"], res_b.json()["user"]["id"])

            # Verify /api/auth/me returns exact logged-in user
            me_a = client.get("/api/auth/me", headers=headers_a)
            self.assertEqual(me_a.status_code, 200)
            self.assertEqual(me_a.json()["email"], "mother_a@example.local")

            # 3. User A uploads a confidential record + PNG photo attachment
            png_bytes = _generate_demo_notebook_png()
            create_a = client.post(
                "/api/evidence",
                headers=headers_a,
                data={
                    "domain_mode": "school",
                    "source_type": "vault_log",
                    "occurred_at": "2026-12-02T10:25",
                    "location": "トイレ",
                    "reporter_role": "guardian",
                    "involved_parties": "児童X",
                    "objective_fact": "保護者Aの極秘連絡帳メモ。",
                    "subjective_note": "強い不安。",
                    "attendance_status": "separate_room",
                },
                files={"attachment": ("secret_a.png", io.BytesIO(png_bytes), "image/png")},
            )
            self.assertEqual(create_a.status_code, 200)
            rec_a = create_a.json()
            rec_a_id = rec_a["id"]
            stored_file_a = rec_a["attachment_stored_name"]
            self.assertIsNotNone(stored_file_a)

            # User A also logs a school consultation report and share token
            rep_a = client.post(
                "/api/org-reports",
                headers=headers_a,
                json={
                    "domain_mode": "school",
                    "reported_at_iso": "2026-11-20T09:00:00+09:00",
                    "reported_to": "担任A先生",
                    "report_method": "電話",
                    "report_summary": "A家の相談内容",
                    "response_status": "monitoring",
                    "response_note": "様子見",
                },
            )
            self.assertEqual(rep_a.status_code, 200)
            rep_a_id = rep_a.json()["id"]

            share_a = client.post(
                "/api/shares",
                headers=headers_a,
                json={
                    "domain_mode": "school",
                    "recipient_label": "教育委員会A担当",
                    "expires_hours": 72,
                },
            )
            self.assertEqual(share_a.status_code, 200)
            share_a_id = share_a.json()["id"]
            share_a_token = share_a.json()["token"]

            # 4. STRICT DATA ISOLATION CHECKS: User B CANNOT see or touch User A's data!
            ev_list_b = client.get("/api/evidence?mode=school", headers=headers_b)
            self.assertEqual(ev_list_b.status_code, 200)
            self.assertEqual(len(ev_list_b.json()), 0)

            rep_list_b = client.get("/api/org-reports?mode=school", headers=headers_b)
            self.assertEqual(len(rep_list_b.json()), 0)

            shares_b = client.get("/api/shares?mode=school", headers=headers_b)
            self.assertEqual(len(shares_b.json()), 0)

            # User B trying to download User A's attachment -> 403 Forbidden!
            steal_file_b = client.get(f"/api/files/{stored_file_a}", headers=headers_b)
            self.assertEqual(steal_file_b.status_code, 403)

            # Unauthenticated request for User A's attachment -> 401 Unauthorized!
            unauth_file = client.get(f"/api/files/{stored_file_a}")
            self.assertEqual(unauth_file.status_code, 401)

            # User A downloading own attachment -> 200 OK!
            own_file_a = client.get(f"/api/files/{stored_file_a}", headers=headers_a)
            self.assertEqual(own_file_a.status_code, 200)

            # User B trying to delete User A's evidence -> 403 Forbidden!
            del_by_b = client.delete(f"/api/evidence/{rec_a_id}", headers=headers_b)
            self.assertEqual(del_by_b.status_code, 403)

            # User B trying to modify User A's org report -> 403 Forbidden!
            patch_by_b = client.patch(
                f"/api/org-reports/{rep_a_id}",
                headers=headers_b,
                json={"response_status": "resolved", "response_note": "勝手に解決"},
            )
            self.assertEqual(patch_by_b.status_code, 403)

            # User B trying to revoke User A's share link -> 403 Forbidden!
            revoke_by_b = client.post(f"/api/shares/{share_a_id}/revoke", headers=headers_b)
            self.assertEqual(revoke_by_b.status_code, 403)

            # 5. Independent SHA-256 Hash Chains & Demo Seeding Isolation
            # User B seeds demo data in User B's account -> must NOT alter User A's single record!
            seed_b = client.post("/api/demo/seed", headers=headers_b)
            self.assertEqual(seed_b.status_code, 200)
            self.assertEqual(len(client.get("/api/evidence?mode=school", headers=headers_b).json()), 4)
            self.assertEqual(len(client.get("/api/evidence?mode=school", headers=headers_a).json()), 1)

            chain_a = client.get("/api/evidence/verify-chain?mode=school", headers=headers_a).json()
            chain_b = client.get("/api/evidence/verify-chain?mode=school", headers=headers_b).json()
            self.assertTrue(chain_a["valid"])
            self.assertTrue(chain_b["valid"])
            self.assertEqual(chain_a["total_records"], 1)
            self.assertEqual(chain_b["total_records"], 4)

            # 6. Token-gated public share endpoint works ONLY for the shared owner's bundle & file
            pub_share = client.get(f"/api/share/{share_a_token}")
            self.assertEqual(pub_share.status_code, 200)
            self.assertEqual(len(pub_share.json()["evidence_records"]), 1)

            pub_file = client.get(f"/api/share/{share_a_token}/files/{stored_file_a}")
            self.assertEqual(pub_file.status_code, 200)

            # 7. Google ID Token login mock verification + Production dev-login block
            with patch.dict(
                os.environ,
                {
                    "ENVIRONMENT": "production",
                    "GOOGLE_CLIENT_ID": "test-google-client-id.apps.googleusercontent.com",
                    "JWT_SECRET_KEY": "super-strong-production-jwt-secret-key-for-test",
                },
            ):
                # In production, dev-login MUST return 403
                prod_dev = client.post("/api/auth/dev-login", json={})
                self.assertEqual(prod_dev.status_code, 403)

                # Mock verified Google ID token
                with patch(
                    "auth.google_id_token.verify_oauth2_token",
                    return_value={
                        "iss": "https://accounts.google.com",
                        "sub": "google-uid-99999",
                        "email": "parent.google@example.com",
                        "name": "Google保護者",
                        "picture": "https://example.com/avatar.png",
                    },
                ):
                    g_res = client.post(
                        "/api/auth/google",
                        json={"credential": "mock.google.id.token.jwt"},
                    )
                    self.assertEqual(g_res.status_code, 200)
                    self.assertEqual(g_res.json()["user"]["email"], "parent.google@example.com")

            # 8. AI structuring & EXIF stripping still work cleanly
            ai_res = client.post(
                "/api/ai/structure",
                headers=headers_a,
                json={
                    "text": "今日2時間目の休み時間にトイレを上から覗かれて怖かった、保健室に行った",
                    "domain_mode": "school",
                    "client_now_iso": "2026-12-02T13:05:00+09:00",
                },
            )
            self.assertEqual(ai_res.status_code, 200)
            self.assertEqual(ai_res.json()["location"], "トイレ")

            wav_bytes = _generate_demo_sentry_wav(1.0)
            self.assertTrue(wav_bytes.startswith(b"RIFF"))
            fake_jpeg = (
                b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00"
                b"\xff\xe1\x00\x16Exif\x00\x00GPS_HOME_SECRET!"
                b"\xff\xda\x00\x08\x01\x01\x00\x00\x3f\x00\xaa\xbb\xff\xd9"
            )
            cleaned, stripped = strip_jpeg_exif(fake_jpeg)
            self.assertTrue(stripped)
            self.assertNotIn(b"GPS_HOME_SECRET", cleaned)


if __name__ == "__main__":
    unittest.main()
