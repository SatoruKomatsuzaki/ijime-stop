import io
import os
import shutil
import tempfile
import unittest

# Use an isolated temporary directory so running tests never touches live backend/iijime.db
_TEST_TMP_DIR = tempfile.mkdtemp(prefix="iijime_test_")
os.environ["IIJIME_DATA_DIR"] = _TEST_TMP_DIR

from fastapi.testclient import TestClient  # noqa: E402
from main import app  # noqa: E402
from security import strip_jpeg_exif  # noqa: E402
from seed import _generate_demo_sentry_wav  # noqa: E402


class BackendVerificationTest(unittest.TestCase):
    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(_TEST_TMP_DIR, ignore_errors=True)

    def test_full_backend_flow(self):
        with TestClient(app) as client:
            self._run_flow(client)

    def _run_flow(self, client: TestClient):
        res = client.get("/api/health")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["port"], 8001)

        seed_res = client.post("/api/demo/seed")
        self.assertEqual(seed_res.status_code, 200)
        seed_data = seed_res.json()
        self.assertEqual(seed_data["school_evidence_count"], 4)
        demo_token = seed_data["demo_share_token"]

        for mode in ("school", "workplace"):
            chain_res = client.get(f"/api/evidence/verify-chain?mode={mode}")
            self.assertEqual(chain_res.status_code, 200)
            self.assertTrue(chain_res.json()["valid"])

        bad_file = ("fake_note.png", io.BytesIO(b"MZ_FAKE_EXE_HEADER_DATA"), "image/png")
        bad_res = client.post(
            "/api/evidence",
            data={
                "domain_mode": "school",
                "source_type": "vault_log",
                "occurred_at": "2026-12-02T09:00",
                "location": "教室",
                "reporter_role": "victim",
                "objective_fact": "テスト記録",
            },
            files={"attachment": bad_file},
        )
        self.assertEqual(bad_res.status_code, 400)

        wav_bytes = _generate_demo_sentry_wav(1.0)
        good_wav = ("sentry_sos.wav", io.BytesIO(wav_bytes), "audio/wav")
        ok_res = client.post(
            "/api/evidence",
            data={
                "domain_mode": "school",
                "source_type": "sentry_manual",
                "occurred_at": "2026-12-02T10:00",
                "location": "体育館裏",
                "reporter_role": "victim",
                "involved_parties": "児童A",
                "objective_fact": "手動SOSロックにより直近60秒のメモリ内音声を保存。",
                "subjective_note": "強い恐怖を感じた。",
                "attendance_status": "separate_room",
                "peak_decibel": "81.5",
                "buffer_seconds": "60",
            },
            files={"attachment": good_wav},
        )
        self.assertEqual(ok_res.status_code, 200)
        self.assertEqual(ok_res.json()["sequence_no"], 5)

        chain_after = client.get("/api/evidence/verify-chain?mode=school")
        self.assertTrue(chain_after.json()["valid"])
        self.assertEqual(chain_after.json()["total_records"], 5)

        trav_res = client.get("/api/files/..%2Fmain.py")
        self.assertIn(trav_res.status_code, (400, 404))

        risk_res = client.get("/api/analytics/risk?mode=school")
        self.assertEqual(risk_res.status_code, 200)
        self.assertEqual(risk_res.json()["risk_level"], "critical")
        self.assertGreater(risk_res.json()["inaction_seconds"], 86400 * 10)

        share_res = client.get(f"/api/public/share/{demo_token}")
        self.assertEqual(share_res.status_code, 200)
        self.assertTrue(share_res.json()["chain_verification"]["valid"])

        fake_jpeg = (
            b"\xff\xd8"
            b"\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00"
            b"\xff\xe1\x00\x16Exif\x00\x00GPS_HOME_SECRET!"
            b"\xff\xda\x00\x08\x01\x01\x00\x00\x3f\x00\xaa\xbb\xff\xd9"
        )
        cleaned, was_stripped = strip_jpeg_exif(fake_jpeg)
        self.assertTrue(was_stripped)
        self.assertNotIn(b"GPS_HOME_SECRET", cleaned)
        self.assertTrue(cleaned.startswith(b"\xff\xd8"))

        # 9. AI Structuring Endpoint (Rule-based fallback without GEMINI_API_KEY)
        ai_res = client.post(
            "/api/ai/structure",
            json={
                "text": "今日2時間目の休み時間にトイレを上から覗かれて怖かった、保健室に行った",
                "domain_mode": "school",
                "client_now_iso": "2026-12-02T13:05:00+09:00",
            },
        )
        self.assertEqual(ai_res.status_code, 200)
        ai_data = ai_res.json()
        self.assertEqual(ai_data["occurred_at"], "2026-12-02T10:25")
        self.assertEqual(ai_data["location"], "トイレ")
        self.assertEqual(ai_data["attendance_status"], "separate_room")
        self.assertIn("覗かれた", ai_data["objective_fact"])
        self.assertIn("怖かった", ai_data["subjective_note"])


if __name__ == "__main__":
    unittest.main()
