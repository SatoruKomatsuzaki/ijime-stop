# iijime (iijime Stop / SafeNote Sentry)

世界からいじめ・ハラスメントを構造的に撲滅するためのオープンソース・フリーWebプラットフォーム **「iijime (SafeNote Sentry)」** のフルスタックMVP実装です。

> **倫理設計（Anti-Vigilante / 私刑排除ポリシー）**  
> 本システムには、個人情報や音声・画像をインターネット上へ一般公開して私刑（SNS晒し）を行う機能は一切存在しません。  
> **ブラウザRAM限定60秒リングバッファ**と**SHA-256ハッシュチェーンによる改ざん不能な証拠保全**、および管理職・教育委員会・弁護士・労働基準監督署への**「逃げ道のない客観エスカレーション報告書出力」**に特化しています。

---

## ポート構成・環境制約

並行稼働システムとの競合を防止するため、ローカル・Dockerともに以下のポート構成に固定しています。

| レイヤー | 技術スタック | 固定ポート | ローカル起動コマンド |
| :--- | :--- | :--- | :--- |
| **Frontend** | Next.js (App Router, TypeScript, Tailwind CSS, Lucide Icons) | **`http://localhost:3001`** | `npm run dev` (`next dev -p 3001`) |
| **Backend** | FastAPI (Python 3.12, SQLite + SQLAlchemy, Pydantic) | **`http://localhost:8001`** | `uvicorn main:app --port 8001` |

- `frontend/.env.local`（サンプルは `frontend/.env.example`）は `NEXT_PUBLIC_API_URL=http://localhost:8001` を参照します。
- `backend/main.py` の CORS 設定は `http://localhost:3001` を明示的に許可しつつ、Cloud Run デプロイ時は環境変数 `CORS_ORIGINS` でフロントエンドURLを動的に追加許可します。

---

## 主な実装機能

1. **ブランド＆ユニバーサルUI/UX**
   - **カスタムSVGロゴ「iijime」**: 先頭の `ii` を「隣り合って支え合う2人の人間（ドットが頭、縦線が体、繋がる腕）」に見立てたモダンなベクターロゴ。
   - **学校iPad向け「ステルス偽装モード（Camouflage Mode）」**: 画面右上ボタン・`Esc`キー・ヘッダーダブルタップで瞬時に**「StudyNote（学習タイマー＆漢字・計算メモ帳）」**へ完全偽装（バックグラウンドで60秒RAMリングバッファは継続可能）。
   - **School いじめモード ／ Workplace パワハラ・セクハラモード切替**: 学校（いじめ防止対策推進法）と職場（労働施策総合推進法・労働契約法第5条）の用語・法的根拠をワンクリック切替。

2. **Sentry Engine（プライバシー保護型60秒リングバッファ録音＆異常検知）**
   - Web Audio API を用い、マイク音声をクラウドへ常時送信せずブラウザRAM上に**直近60秒間のみ**を循環保持（61秒目から自動上書き破棄）。
   - 手動SOSロックまたは調整可能なデシベル閾値（怒鳴り声・物音）超過時に直近バッファをWAVとして切り出し、サーバータイムスタンプ＋SHA-256ハッシュチェーン付きで永久ロック保存。

3. **Evidence Vault（AI会話＆音声入力・5W1H自動整理・SHA-256ハッシュチェーン）**
   - **話す／書くだけのAI自動整理（`POST /api/ai/structure`）**: ブラウザ標準の `Web Speech API (ja-JP)` によるリアルタイム音声文字起こしとチャット風入力欄から、話し言葉を「日時・場所・客観的な事実（報告書用）・気持ち／体調・登校ステータス」へ自動整理し、プレビュー確認のうえワンタップで保存可能。
   - **Gemini API 連携＋完全無料フォールバック**: 環境変数 `GEMINI_API_KEY` 設定時は `gemini-2.5-flash` で高精度に構造化し、未設定時は内蔵の日本語ルールベースパーサーが即座に自動分類するためAPIキーなしでも完全動作します。
   - アップロードファイルに対する拡張子・**マジックバイト検証**、10MB上限、パストラバーサル防止、**JPEG位置情報（EXIF）自動除去**、および SHA-256 ハッシュチェーン検証を実装。

4. **「組織の不作為（放置日数）カウンター」＆法的アラート**
   - 学校・企業への報告日時と対応ステータス（未対応・様子見・指導済・管理職エスカレーション済）を記録し、未解決期間を赤字でリアルタイムにカウントアップ。
   - 保健室登校・欠席の累積や複数回事案放置に基づき、**いじめ防止対策推進法 第28条「重大事態」該当リスク**（職場モード時は安全配慮義務違反リスク）を自動警告。

5. **公的機関・管理職提出用「客観エスカレーション報告書」（A4印刷/PDF）＆限定共有**
   - 校長・教育委員会・弁護士・労基署へそのまま提出できるA4最適化フォーマット（`@media print` 対応）と、ワンタイム検証トークンによる読み取り専用共有ビュー（`/share/[token]`）、および48時間以内初期対応組織を評価する **Safe Campus / Safe Workplace 認証インデックス** を搭載。

---

## ローカル開発環境での起動手順

### 1. Backend (Port 8001)

```powershell
cd backend
cp .env.example .env  # 任意: GEMINI_API_KEY を設定すると Gemini 2.5 Flash で高精度構造化（未設定でも無料ルールベースで動作）
pip install -r requirements.txt
uvicorn main:app --port 8001
```

### 2. Frontend (Port 3001)

```powershell
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

ブラウザで `http://localhost:3001` を開きます。画面右上の **「サンプル事案データ投入／リセット」** ボタンから、小3女子事案および職場事案の検証用デモデータをいつでも初期化・再構築できます。

---

## Docker Compose での起動手順

`docker-compose.yml` により、Frontend (`3001`) と Backend (`8001`) およびデータ永続化用 Docker Volume (`iijime_backend_data`) を一括起動できます。

```bash
docker compose up --build -d
```

- Frontend: `http://localhost:3001`
- Backend Health Check: `http://localhost:8001/api/health`
- 停止する場合: `docker compose down`（証跡ボリュームも完全削除する場合は `docker compose down -v`）

---

## Google Cloud Run デプロイ手順

GCP プロジェクト（例：`gen-lang-client-0681022550`）へ Backend と Frontend を順次ビルド・デプロイし、発行された Cloud Run URL 同士の `NEXT_PUBLIC_API_URL` 埋め込みと `CORS_ORIGINS` 連携まで自動完結するスクリプトを同梱しています。

### 前提条件
- [Google Cloud SDK (`gcloud`)](https://cloud.google.com/sdk/docs/install) がインストールされ、`gcloud auth login` 済みであること
- 対象 GCP プロジェクトで課金（Billing）が有効化されていること

### Windows (PowerShell) の場合

```powershell
# デフォルトリージョン (asia-northeast1) へデプロイ
.\deploy_gcp.ps1 -ProjectId "gen-lang-client-0681022550"

# Cloud Storage バケットを永続ボリューム (/data) としてマウントしてデプロイする場合
.\deploy_gcp.ps1 -ProjectId "gen-lang-client-0681022550" -Region "asia-northeast1" -GcsBucket "your-private-vault-bucket"
```

### macOS / Linux / Cloud Shell (Bash) の場合

```bash
chmod +x deploy_gcp.sh

# デフォルトリージョン (asia-northeast1) へデプロイ
./deploy_gcp.sh gen-lang-client-0681022550 asia-northeast1

# Cloud Storage バケットを永続ボリューム (/data) としてマウントする場合
./deploy_gcp.sh gen-lang-client-0681022550 asia-northeast1 your-private-vault-bucket
```

---

## Cloud Run におけるデータ永続化・セキュリティ運用の注意点

Cloud Run はデフォルトで**ステートレス（エフェメラル領域）**として動作するため、実運用・検証目的に応じて以下の点にご注意ください。

1. **デフォルト起動時（揮発ファイルシステム）の挙動**
   - ボリュームマウントを指定しない場合、コンテナ内の `/data`（SQLite `iijime.db` および `storage/` 内の添付音声・画像）はコンテナのメモリ領域上に保持されます。
   - デモ・UI検証用途では初回アクセス時に検証用サンプルデータが自動シードされるためそのまま動作しますが、**インスタンスのゼロスケール（縮小）や再デプロイ時にデータはリセット**されます。

2. **簡易永続化構成（Cloud Storage FUSE 第2世代実行環境マウント）**
   - `deploy_gcp.ps1 -GcsBucket "<バケット名>"`（または `deploy_gcp.sh` 第3引数）を指定すると、Cloud Run Gen2 の Cloud Storage FUSE 機能により非公開バケットが `/data` にマウントされ、再起動後も証跡ファイルが保持されます。
   - **重要**: SQLite は複数インスタンスからの同時書き込みロック競合に弱いため、GCS FUSE 上で SQLite を利用する場合は Cloud Run 側の最大インスタンス数を `--max-instances=1` に制限して運用してください。

3. **本格運用・自治体／法人導入時の推奨アーキテクチャ**
   - **DB**: `backend/database.py` は環境変数 `DATABASE_URL` による接続先切替に対応しています。本番環境では **Cloud SQL for PostgreSQL** 等を指定することでマルチインスタンス構成でも安全にハッシュチェーンの一貫性を維持できます。
   - **証跡ストレージ**: 添付音声・画像バケットには**公開アクセス防止（Public Access Prevention）**と**オブジェクト保持ポリシー（WORM / バージョニング）**を有効化し、物理的にも削除・改ざんが不可能な監査構成とすることを推奨します。
   - **アクセス制御**: 実事案の個人情報・音声を取り扱う本番環境では、`--allow-unauthenticated` を外すか、前段に **Identity-Aware Proxy (IAP)** や認証基盤を配置してください。

---

## セキュリティ除外ポリシー（Git / Docker / Cloud Build）

リポジトリ内の `.gitignore`、`.dockerignore`、`.gcloudignore` により、以下のファイル群が GitHub やコンテナイメージへ混入しないよう厳格に除外しています。

- 環境変数・秘密鍵（`.env`、`.env.local`、`*.pem`、`*.key`、`*credentials*.json` 等）
- ローカル SQLite データベース（`*.db`、`backend/iijime.db` 等）
- アップロードされた生の証跡データ（`backend/storage/*` ※ディレクトリ維持用の `.gitkeep` のみ追跡）
- ビルド成果物・依存キャッシュ（`node_modules/`、`.next/`、`__pycache__/` 等）
