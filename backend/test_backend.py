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

    def test_school_k_anonymity_and_bridging_notes(self):
        with TestClient(app) as client:
            # Public search works without authentication
            list_res = client.get("/api/schools?q=世田谷")
            self.assertEqual(list_res.status_code, 200)
            self.assertGreaterEqual(len(list_res.json()), 1)

            # ==================================================================
            # TEST 1: k-Anonymity Lock (<3 households locked, 3rd unlocks!)
            # School 2310002000519 starts with 1 seeded household -> locked
            # ==================================================================
            target_school = "2310002000519"
            d1 = client.get(f"/api/schools/{target_school}").json()
            self.assertTrue(d1["telemetry"]["is_locked"])
            self.assertIsNone(d1["telemetry"]["median_lead_time_hours"])

            # Household #2 opts in and records a school consultation -> total = 2 households (MUST STAY LOCKED!)
            h2_token = client.post(
                "/api/auth/dev-login",
                json={"email": "hh2@example.local", "name": "世帯2"},
            ).json()["access_token"]
            h2_headers = {"Authorization": f"Bearer {h2_token}"}

            opt2 = client.patch(
                "/api/auth/me/settings",
                headers=h2_headers,
                json={"school_code": target_school, "telemetry_opt_in": True},
            )
            self.assertEqual(opt2.status_code, 200)

            # Even if Household #2 submits 2 reports, it is still only 2 distinct households!
            for _ in range(2):
                client.post(
                    "/api/org-reports",
                    headers=h2_headers,
                    json={
                        "domain_mode": "school",
                        "reported_at_iso": "2026-12-01T09:00:00+09:00",
                        "reported_to": "担任",
                        "report_method": "電話",
                        "report_summary": "相談テスト",
                        "response_status": "guided",
                        "response_note": "当日面談実施",
                    },
                )

            d2 = client.get(f"/api/schools/{target_school}").json()
            self.assertTrue(d2["telemetry"]["is_locked"], "2 households must remain k-anonymity locked")
            self.assertIsNone(d2["telemetry"]["within_48h_rate"])

            # Household #3 opts in and records a school consultation -> 3rd independent household UNLOCKS!
            h3_token = client.post(
                "/api/auth/dev-login",
                json={"email": "hh3@example.local", "name": "世帯3"},
            ).json()["access_token"]
            h3_headers = {"Authorization": f"Bearer {h3_token}"}

            client.patch(
                "/api/auth/me/settings",
                headers=h3_headers,
                json={"school_code": target_school, "telemetry_opt_in": True},
            )
            client.post(
                "/api/org-reports",
                headers=h3_headers,
                json={
                    "domain_mode": "school",
                    "reported_at_iso": "2026-12-01T10:00:00+09:00",
                    "reported_to": "学年主任",
                    "report_method": "面談",
                    "report_summary": "相談テスト3",
                    "response_status": "escalated",
                    "response_note": "対策委員会共有",
                },
            )

            d3 = client.get(f"/api/schools/{target_school}").json()
            self.assertFalse(d3["telemetry"]["is_locked"], "3rd household must unlock telemetry")
            self.assertEqual(d3["telemetry"]["household_count"], 3)
            self.assertIsNotNone(d3["telemetry"]["median_lead_time_hours"])
            self.assertIsNotNone(d3["telemetry"]["within_48h_rate"])

            # ==================================================================
            # TEST 2: Bridging Consensus (One-sided votes stay pending; cross-stance publishes)
            # ==================================================================
            note_school = "1311201000142"

            # Reject slander or personal phone numbers
            bad_note = client.post(
                f"/api/schools/{note_school}/notes",
                headers=h2_headers,
                json={
                    "author_stance": "parent",
                    "note_body": "連絡先は 090-1234-5678 です。直接電話してください。",
                },
            )
            self.assertEqual(bad_note.status_code, 400)

            # Create valid institutional Community Note
            note_res = client.post(
                f"/api/schools/{note_school}/notes",
                headers=h2_headers,
                json={
                    "author_stance": "parent",
                    "note_body": "教頭先生宛てに書面で相談すると、翌営業日までにスクールカウンセラー同席の面談枠を設定してもらえました。",
                },
            )
            self.assertEqual(note_res.status_code, 200)
            note_id = note_res.json()["id"]
            self.assertEqual(note_res.json()["status"], "pending")

            # Three separate PARENT-stance users vote 'helpful' (one-sided!)
            for idx in range(1, 4):
                p_tok = client.post(
                    "/api/auth/dev-login",
                    json={"email": f"parent_voter_{idx}@example.local", "name": f"保護者投票{idx}"},
                ).json()["access_token"]
                v_res = client.post(
                    f"/api/schools/{note_school}/notes/{note_id}/vote",
                    headers={"Authorization": f"Bearer {p_tok}"},
                    json={"vote": "helpful", "stance": "parent"},
                )
                self.assertEqual(v_res.status_code, 200)
                self.assertEqual(
                    v_res.json()["status"],
                    "pending",
                    "One-sided parent-only votes must NOT publish note",
                )

            # Verify public school detail still does NOT expose this pending note
            pub_before = client.get(f"/api/schools/{note_school}").json()
            pub_ids_before = [n["id"] for n in pub_before["published_notes"]]
            self.assertNotIn(note_id, pub_ids_before)

            # Now an EDUCATOR / THIRD-PARTY voter also rates it 'helpful' -> Cross-perspective Bridging achieved!
            edu_tok = client.post(
                "/api/auth/dev-login",
                json={"email": "educator_reviewer@example.local", "name": "第三者評価員"},
            ).json()["access_token"]
            bridge_res = client.post(
                f"/api/schools/{note_school}/notes/{note_id}/vote",
                headers={"Authorization": f"Bearer {edu_tok}"},
                json={"vote": "helpful", "stance": "educator_or_third_party"},
            )
            self.assertEqual(bridge_res.status_code, 200)
            self.assertEqual(bridge_res.json()["status"], "published")
            self.assertGreaterEqual(bridge_res.json()["bridging_score"], 1.0)

            # Verify public school detail NOW includes the Bridging-approved note!
            pub_after = client.get(f"/api/schools/{note_school}").json()
            pub_ids_after = [n["id"] for n in pub_after["published_notes"]]
            self.assertIn(note_id, pub_ids_after)

    def test_pattern_a_witness_invite_and_pattern_b_handoff_baton(self):
        with TestClient(app) as client:
            # Create Victim Parent (Owner) and Friend's Parent (Witness) and Stranger
            owner_tok = client.post(
                "/api/auth/dev-login",
                json={"email": "victim_mom@example.local", "name": "当事者の母"},
            ).json()["access_token"]
            owner_headers = {"Authorization": f"Bearer {owner_tok}"}

            friend_tok = client.post(
                "/api/auth/dev-login",
                json={"email": "friend_mom@example.local", "name": "友人の母"},
            ).json()["access_token"]
            friend_headers = {"Authorization": f"Bearer {friend_tok}"}

            stranger_tok = client.post(
                "/api/auth/dev-login",
                json={"email": "stranger@example.local", "name": "第三者C"},
            ).json()["access_token"]
            stranger_headers = {"Authorization": f"Bearer {stranger_tok}"}

            # Owner records 1 initial incident
            client.post(
                "/api/evidence",
                headers=owner_headers,
                data={
                    "domain_mode": "school",
                    "source_type": "vault_log",
                    "occurred_at": "2026-12-01T10:20",
                    "location": "教室",
                    "reporter_role": "guardian",
                    "objective_fact": "教科書が机からなくなっていた。",
                },
            )

            # ==================================================================
            # PATTERN A: Witness Invite -> Anonymous Submit -> Merges into Owner's Hash Chain
            # ==================================================================
            inv_res = client.post(
                "/api/witness/invites",
                headers=owner_headers,
                json={
                    "domain_mode": "school",
                    "label": "3年2組 佐藤さんのお母様",
                    "expires_hours": 168,
                },
            )
            self.assertEqual(inv_res.status_code, 200)
            inv_token = inv_res.json()["token"]

            # Public check returns gentle prompt ONLY (no owner email/records leaked)
            pub_info = client.get(f"/api/witness/invites/{inv_token}")
            self.assertEqual(pub_info.status_code, 200)
            self.assertTrue(pub_info.json()["is_valid"])
            self.assertNotIn("victim_mom", json_str := str(pub_info.json()))
            self.assertNotIn("教科書", json_str)

            # Anonymous peer parent submits witness testimony without login
            sub_res = client.post(
                f"/api/witness/invites/{inv_token}/submit",
                json={
                    "occurred_at": "2026-12-01T10:15",
                    "location": "廊下",
                    "fact_text": "休み時間にAくんが机から本を持ち出しているのをうちの子が見かけたそうです。",
                    "witness_name": "Sの母（イニシャル）",
                },
            )
            self.assertEqual(sub_res.status_code, 200)
            self.assertIn("ありがとうございます", sub_res.json()["message"])

            # Re-submitting the same one-time witness invite token is blocked (403)
            sub_again = client.post(
                f"/api/witness/invites/{inv_token}/submit",
                json={
                    "occurred_at": "2026-12-01T10:15",
                    "location": "廊下",
                    "fact_text": "二重送信テスト",
                },
            )
            self.assertEqual(sub_again.status_code, 403)

            # Verify Owner's Vault now has 2 records, #2 has record_type == "第三者証言（目撃フォロー）", and valid SHA-256 chain!
            owner_evs = client.get("/api/evidence?mode=school", headers=owner_headers).json()
            self.assertEqual(len(owner_evs), 2)
            self.assertEqual(owner_evs[1]["record_type"], "第三者証言（目撃フォロー）")
            owner_chain = client.get("/api/evidence/verify-chain?mode=school", headers=owner_headers).json()
            self.assertTrue(owner_chain["valid"])
            self.assertEqual(owner_chain["total_records"], 2)

            # ==================================================================
            # PATTERN B: Record Handoff Baton -> Claimed by Victim's Parent -> One-Time Consumed
            # ==================================================================
            # Friend's mom records a witness memo in her own Vault first
            png_bytes = _generate_demo_notebook_png()
            friend_rec = client.post(
                "/api/evidence",
                headers=friend_headers,
                data={
                    "domain_mode": "school",
                    "source_type": "vault_log",
                    "occurred_at": "2026-12-02T14:50",
                    "location": "下駄箱",
                    "reporter_role": "witness_peer",
                    "objective_fact": "上履きが隠されているのをうちの子が見て一緒に探しました。",
                },
                files={"attachment": ("memo.png", io.BytesIO(png_bytes), "image/png")},
            ).json()

            # Friend's mom cannot hand off someone else's record ID
            bad_handoff = client.post(
                "/api/handoff/create",
                headers=friend_headers,
                json={"domain_mode": "school", "record_ids": [owner_evs[0]["id"]]},
            )
            self.assertEqual(bad_handoff.status_code, 403)

            # Friend's mom creates a baton link for her own witness record
            baton_res = client.post(
                "/api/handoff/create",
                headers=friend_headers,
                json={
                    "domain_mode": "school",
                    "record_ids": [friend_rec["id"]],
                    "message": "必要になったらいつでも使ってくださいね。",
                    "expires_hours": 168,
                },
            )
            self.assertEqual(baton_res.status_code, 200)
            baton_token = baton_res.json()["token"]

            # Public preview shows count & message ONLY (does NOT leak raw incident text)
            preview = client.get(f"/api/handoff/{baton_token}")
            self.assertEqual(preview.status_code, 200)
            self.assertTrue(preview.json()["is_valid"])
            self.assertEqual(preview.json()["record_count"], 1)
            self.assertNotIn("上履き", str(preview.json()))

            # Unauthenticated claim is rejected (401)
            self.assertEqual(client.post(f"/api/handoff/{baton_token}/claim").status_code, 401)

            # Victim's mom claims the baton into her own Vault!
            claim_res = client.post(
                f"/api/handoff/{baton_token}/claim",
                headers=owner_headers,
            )
            self.assertEqual(claim_res.status_code, 200)
            self.assertEqual(claim_res.json()["imported_count"], 1)

            # Stranger (or second claim attempt) is strictly rejected (one-time consumption -> 403)
            claim_stranger = client.post(
                f"/api/handoff/{baton_token}/claim",
                headers=stranger_headers,
            )
            self.assertEqual(claim_stranger.status_code, 403)

            # Verify Victim's mom now has 3 valid hash-chained records including "友人保護者からの引き継ぎ証言"
            owner_evs_after = client.get("/api/evidence?mode=school", headers=owner_headers).json()
            self.assertEqual(len(owner_evs_after), 3)
            self.assertEqual(owner_evs_after[2]["record_type"], "友人保護者からの引き継ぎ証言")
            self.assertIsNotNone(owner_evs_after[2]["attachment_stored_name"])
            # Copied attachment file is accessible to Victim's mom
            copied_file = client.get(
                f"/api/files/{owner_evs_after[2]['attachment_stored_name']}",
                headers=owner_headers,
            )
            self.assertEqual(copied_file.status_code, 200)

            final_chain = client.get("/api/evidence/verify-chain?mode=school", headers=owner_headers).json()
            self.assertTrue(final_chain["valid"])
            self.assertEqual(final_chain["total_records"], 3)

    def test_person_alias_extraction_reuse_and_isolation(self):
        with TestClient(app) as client:
            ua_tok = client.post(
                "/api/auth/dev-login",
                json={"email": "alias_user_a@example.local", "name": "保護者A"},
            ).json()["access_token"]
            ua_headers = {"Authorization": f"Bearer {ua_tok}"}

            ub_tok = client.post(
                "/api/auth/dev-login",
                json={"email": "alias_user_b@example.local", "name": "保護者B"},
            ).json()["access_token"]
            ub_headers = {"Authorization": f"Bearer {ub_tok}"}

            # 1. Automatic extraction & role-based pseudonym assignment
            r1 = client.post(
                "/api/ai/structure",
                headers=ua_headers,
                json={
                    "text": "今日、田中くんと鈴木さんにトイレで覗かれて怖かった。友達の佐藤ちゃんが助けてくれた。山田先生に相談した。",
                    "domain_mode": "school",
                    "client_now_iso": "2026-12-02T15:00:00+09:00",
                },
            )
            self.assertEqual(r1.status_code, 200)
            d1 = r1.json()

            # Real names MUST NOT remain in objective_fact or subjective_note
            for real_n in ("田中", "鈴木", "佐藤", "山田"):
                self.assertNotIn(real_n, d1["objective_fact"])
                self.assertNotIn(real_n, d1["subjective_note"])

            detected = d1["detected_persons"]
            self.assertEqual(len(detected), 4)
            roles = {p["alias_label"]: p["role"] for p in detected}
            self.assertIn("児童A", roles)
            self.assertIn("児童B", roles)
            self.assertIn("友人C", roles)
            self.assertEqual(roles["友人C"], "friend")
            self.assertIn("担任D", roles)
            self.assertEqual(roles["担任D"], "teacher")

            # Verify User A's private alias table has 4 entries
            list_a = client.get("/api/persons", headers=ua_headers).json()
            self.assertEqual(len(list_a), 4)
            tanaka_entry = next(x for x in list_a if x["real_name"] == "田中")
            self.assertEqual(tanaka_entry["alias_label"], "児童A")

            # 2. Consistent alias reuse on subsequent memos + new person gets next letter
            r2 = client.post(
                "/api/ai/structure",
                headers=ua_headers,
                json={
                    "text": "きのうも田中くんと高橋くんに下駄箱で靴を隠された。",
                    "domain_mode": "school",
                },
            )
            self.assertEqual(r2.status_code, 200)
            d2 = r2.json()
            self.assertIn("児童A", d2["objective_fact"])
            self.assertIn("児童E", d2["objective_fact"])
            self.assertNotIn("田中", d2["objective_fact"])
            self.assertNotIn("高橋", d2["objective_fact"])

            # 3. Strict data isolation: User B cannot view, edit, or delete User A's person aliases
            list_b = client.get("/api/persons", headers=ub_headers)
            self.assertEqual(list_b.status_code, 200)
            self.assertEqual(len(list_b.json()), 0)

            patch_steal = client.patch(
                f"/api/persons/{tanaka_entry['id']}",
                headers=ub_headers,
                json={"alias_label": "勝手変更"},
            )
            self.assertEqual(patch_steal.status_code, 403)

            del_steal = client.delete(
                f"/api/persons/{tanaka_entry['id']}",
                headers=ub_headers,
            )
            self.assertEqual(del_steal.status_code, 403)

            # 4. Mixed Kanji+Katakana full names + Kanji honorifics (君, 担任, 氏) without comma after 今日
            uc_tok = client.post(
                "/api/auth/dev-login",
                json={"email": "mixed_name_user@example.local", "name": "保護者C"},
            ).json()["access_token"]
            uc_headers = {"Authorization": f"Bearer {uc_tok}"}

            r_mix = client.post(
                "/api/ai/structure",
                headers=uc_headers,
                json={
                    "text": "今日藤井フミヤ君が廊下でノートを隠し、佐藤タロウくんも笑っていた。鈴木担任と佐々木氏に伝えた。",
                    "domain_mode": "school",
                },
            )
            self.assertEqual(r_mix.status_code, 200)
            d_mix = r_mix.json()
            for leaked in ("藤井", "フミヤ", "タロウ", "鈴木", "佐々木"):
                self.assertNotIn(leaked, d_mix["objective_fact"])

            uc_persons = client.get("/api/persons", headers=uc_headers).json()
            uc_real_names = {p["real_name"]: p for p in uc_persons}
            self.assertIn("藤井フミヤ", uc_real_names)
            self.assertEqual(uc_real_names["藤井フミヤ"]["alias_label"], "児童A")
            self.assertIn("佐藤タロウ", uc_real_names)
            self.assertEqual(uc_real_names["佐藤タロウ"]["alias_label"], "児童B")
            self.assertIn("鈴木担任", uc_real_names)
            self.assertEqual(uc_real_names["鈴木担任"]["role"], "teacher")

            # 5. Live person_overrides with protect=False leaves name as-is when requested
            r_keep = client.post(
                "/api/ai/structure",
                headers=uc_headers,
                json={
                    "text": "今日藤井フミヤ君がプリントを配った。",
                    "domain_mode": "school",
                    "person_overrides": [
                        {"real_name": "藤井フミヤ", "protect": False}
                    ],
                },
            )
            self.assertEqual(r_keep.status_code, 200)
            self.assertIn("藤井フミヤ君", r_keep.json()["objective_fact"])

            # 6. @mention tag inserted from picker (@児童A) is recognized & normalized cleanly
            r_mention = client.post(
                "/api/ai/structure",
                headers=uc_headers,
                json={
                    "text": "放課後に @児童A が下駄箱の近くで悪口を言っていた。",
                    "domain_mode": "school",
                },
            )
            self.assertEqual(r_mention.status_code, 200)
            d_mention = r_mention.json()
            self.assertIn("児童A", d_mention["objective_fact"])
            self.assertNotIn("@児童A", d_mention["objective_fact"])
            self.assertTrue(
                any(dp["alias_label"] == "児童A" for dp in d_mention["detected_persons"])
            )

    def test_zero_start_sample_showcase_and_clear_all(self):
        with TestClient(app) as client:
            # 1. Default local account (demo@and-you.local) MUST start with 0 records (never auto-seeded!)
            default_login = client.post("/api/auth/dev-login", json={})
            self.assertEqual(default_login.status_code, 200)
            self.assertEqual(default_login.json()["user"]["email"], "demo@and-you.local")
            def_headers = {
                "Authorization": f"Bearer {default_login.json()['access_token']}"
            }
            self.assertEqual(
                len(client.get("/api/evidence?mode=school", headers=def_headers).json()),
                0,
            )
            self.assertEqual(
                len(
                    client.get(
                        "/api/org-reports?mode=school", headers=def_headers
                    ).json()
                ),
                0,
            )
            self.assertEqual(
                len(client.get("/api/persons", headers=def_headers).json()),
                0,
            )

            # 2. Read-only sample showcase returns sample timeline, consultation, and A4 data WITHOUT touching DB
            s_school = client.get("/api/samples/showcase?mode=school")
            self.assertEqual(s_school.status_code, 200)
            b_school = s_school.json()
            self.assertTrue(b_school["is_sample"])
            self.assertEqual(len(b_school["evidence_records"]), 4)
            self.assertEqual(len(b_school["organization_reports"]), 2)
            self.assertTrue(b_school["chain_verification"]["valid"])

            s_work = client.get("/api/samples/showcase?mode=workplace")
            self.assertEqual(s_work.status_code, 200)
            self.assertEqual(s_work.json()["domain_mode"], "workplace")

            # Confirm user's production DB is STILL 0 records after viewing sample showcase!
            self.assertEqual(
                len(client.get("/api/evidence?mode=school", headers=def_headers).json()),
                0,
            )

            # 3. Clear-all requires JWT and deletes ONLY the caller's own records
            self.assertEqual(client.delete("/api/records/clear-all").status_code, 401)

            other_tok = client.post(
                "/api/auth/dev-login",
                json={"email": "keep_safe@example.local", "name": "別世帯"},
            ).json()["access_token"]
            other_headers = {"Authorization": f"Bearer {other_tok}"}

            # Add data to both accounts
            client.post(
                "/api/evidence",
                headers=def_headers,
                data={
                    "domain_mode": "school",
                    "source_type": "vault_log",
                    "occurred_at": "2026-12-02T11:00",
                    "location": "教室",
                    "reporter_role": "guardian",
                    "objective_fact": "消去対象の自分のメモ",
                },
            )
            client.post(
                "/api/persons",
                headers=def_headers,
                json={"real_name": "テスト太郎", "alias_label": "児童Z", "role": "target"},
            )
            client.post(
                "/api/evidence",
                headers=other_headers,
                data={
                    "domain_mode": "school",
                    "source_type": "vault_log",
                    "occurred_at": "2026-12-02T11:30",
                    "location": "廊下",
                    "reporter_role": "guardian",
                    "objective_fact": "別世帯の大切な本番記録",
                },
            )

            clear_res = client.delete("/api/records/clear-all", headers=def_headers)
            self.assertEqual(clear_res.status_code, 200)
            self.assertTrue(clear_res.json()["cleared"])

            # Caller's records and aliases are now 0
            self.assertEqual(
                len(client.get("/api/evidence?mode=school", headers=def_headers).json()),
                0,
            )
            self.assertEqual(
                len(client.get("/api/persons", headers=def_headers).json()),
                0,
            )
            # Other user's record is 100% untouched!
            self.assertEqual(
                len(
                    client.get(
                        "/api/evidence?mode=school", headers=other_headers
                    ).json()
                ),
                1,
            )


if __name__ == "__main__":
    unittest.main()
