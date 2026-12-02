# & you｜安心のきろくノート

学校や職場でのいじめ・ハラスメントに悩む**子ども・保護者・社会人など誰もが、スマホやPCを開いて10秒で安心して記録でき、必要なときは先生・相談窓口・教育委員会・労働基準監督署・弁護士にそのまま渡せるA4相談シート／公式レポートを作成できる**オープンソース・フリーWebプラットフォームです。

> **プライバシー完全分離 ＆ 私刑排除ポリシー**  
> - **Googleログイン ＋ JWT認証によるアカウント単位のデータ完全分離**: 記録・写真・音声・相談履歴・SHA-256ハッシュチェーンはすべてログインユーザーごとに独立保護され、他のユーザーからは一切閲覧できません。  
> - **SNS晒し・私刑機能ゼロ**: 個人情報をネット上に一般公開する機能は一切作らず、当事者の安全確保と公的機関への誠実な説明責任レポート出力に特化しています。

---

## ポート構成・環境制約

並行稼働システムとの競合を防止するため、ローカル・Dockerともに以下のポート構成に固定しています。

| レイヤー | 技術スタック | 固定ポート | ローカル起動コマンド |
| :--- | :--- | :--- | :--- |
| **Frontend** | Next.js (App Router, TypeScript, Tailwind CSS, Lucide Icons) | **`http://localhost:3001`** | `npm run dev` (`next dev -p 3001`) |
| **Backend** | FastAPI (Python 3.12, SQLite + SQLAlchemy, Google Auth + PyJWT) | **`http://localhost:8001`** | `uvicorn main:app --port 8001` |

---

## 主な実装機能

1. **Googleログイン認証 ＆ ユーザー単位の完全データ分離**
   - Google Identity Services の公式 **「Googleでログイン」** で受け取った Google ID トークンをバックエンドの `google-auth` で検証し、署名付き JWT (`Bearer` トークン) を発行。
   - すべての保護API・添付ファイル取得において `record.user_id == current_user.id` の所有者チェックを徹底し、各ユーザー独立の SHA-256 ハッシュチェーンを形成。
   - ローカル開発時（`ENVIRONMENT != "production"` かつ `GOOGLE_CLIENT_ID` 未設定時のみ）は、ワンクリックの **「ローカル動作確認用アカウントではじめる」** が利用可能（本番環境では自動的に無効化され、`/docs`・`/openapi.json` も非公開化されます）。

2. **目に優しく迷わない3タブ構成 ＋ ステルス偽装モード**
   - **【記録する】**: Geminiチャットのように普段通りの呼び名で話す（`Web Speech API` 日本語音声入力）／書くだけで、AIが「日時・場所・客観的な事実・気持ち／体調・登校状況」に自動整理。さらに登場人物の本名を自動認識して **Teams風の仮名タグ（`@児童A`, `@担任D` 等）** に置き換えて保護し、タグクリックで人物別の記録絞り込みも可能です（A4レポート印刷時のみ、任意トグルで『実名対照メモ』の別枠添付を選択可能）。
   - **【音声で守る】**: 直近1分間だけをブラウザメモリ上に一時ループ保持し、何事もなければ自動消去。「今の音声をのこす」を押した時だけ保存。
   - **【まとめる・相談】**: 普段の画面から難しい法律用語やハッシュ値を隠し、「A4レポートをつくる」を押した時だけ法的根拠・SHA-256証跡一覧付きの公式書面を出力。また、ワンタイム検証トークン付きの限定共有リンク（`/share/[token]`）を発行可能。
   - **「かくす」ボタン（ステルス偽装モード）**: 右上ボタンや `Esc` キーで瞬時に **「StudyNote（学習タイマー＆漢字・計算ノート）」** へ切り替え可能。

3. **2つの見守り連携機能（一般公開なしのプライベート証言合流）**
   - **パターンA（目撃メモをお願いする専用リンク `/witness/[token]`）**: 信頼できるクラスメイトの保護者へワンタイム依頼リンクを送り、ログイン不要・10秒の優しい入力で「第三者証言（目撃フォロー）」として依頼者の非公開ノート・SHA-256ハッシュチェーンへ直接合流。
   - **パターンB（記録をそっと渡すバトンリンク `/handoff/[token]`）**: 見かけた出来事を自分のノートにメモしておいた友人の保護者が、「必要になったら使ってね」と1回限りの引き継ぎバトンリンクを発行し、当事者の親のアカウントへ「友人保護者からの引き継ぎ証言」として安全に取り込み可能。

4. **学校単位の透明性インデックス ＆ コミュニティノート型監査 (`/schools`, `/schools/[school_code]`)**
   - **k-匿名性ロック（`k >= 3`）**: オプトイン設定に同意した世帯からの「対応時間・48時間以内対応有無」の数値のみを一方向ハッシュで集計し、**3世帯未満の学校は詳細数値を自動マスク（「データ収集中」表示）**して個人特定を構造的に防止。
   - **Bridgingスコア（双方向合意）判定**: コミュニティノートは単なる多数決ではなく、**「保護者側」と「教育関係者・第三者側」の双方から客観的（`helpful`）と評価されたノートのみ公開**するアルゴリズムにより、一方的な誹謗中傷を排除。

---

## 環境変数の設定

### Backend (`backend/.env` — テンプレート: `backend/.env.example`)

| 変数名 | 説明 |
| :--- | :--- |
| `APP_ENV` | `development`（ローカル開発）または `production`（本番：開発用ログインおよび `/docs` を完全無効化） |
| `GOOGLE_CLIENT_ID` | Google Cloud Console で発行した **OAuth 2.0 クライアントID（ウェブアプリケーション）** |
| `JWT_SECRET_KEY` | JWT署名用のランダム秘密鍵（本番環境では32バイト以上の乱数文字列を必須指定） |
| `DATA_ENCRYPTION_KEY` | 人物実名カラム（`person_aliases.real_name`）のFernet対称暗号化鍵（本番必須・ローカル未設定時は自動生成） |
| `CORS_ORIGINS` | 許可するフロントエンドオリジン（カンマ区切り。本番時は指定オリジンのみ許可） |
| `GEMINI_API_KEY` | （任意）設定時は `gemini-2.5-flash` で高精度構造化、未設定時は内蔵ルールベースパーサーで無料動作 |

### Frontend (`frontend/.env.local` — テンプレート: `frontend/.env.example`)

| 変数名 | 説明 |
| :--- | :--- |
| `NEXT_PUBLIC_API_URL` | バックエンドAPIのURL（ローカルは `http://localhost:8001`） |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | `GOOGLE_CLIENT_ID` と同じ OAuth 2.0 ウェブクライアントID（未設定のローカル環境では開発用ログインボタンを表示） |

> **Google OAuth クライアントIDの作成メモ（GCP Console）**  
> 1. Google Cloud Console ＞「APIとサービス」＞「認証情報」＞「認証情報を作成」＞「OAuth クライアント ID」を選択。  
> 2. アプリケーションの種類で **「ウェブ アプリケーション」** を選択。  
> 3. **「承認済みの JavaScript 生成元」** にローカル用 `http://localhost:3001` およびデプロイ後の Cloud Run Frontend URL（例：`https://and-you-web-xxxx.run.app`）を追加。  
> 4. 発行されたクライアントIDを `GOOGLE_CLIENT_ID` と `NEXT_PUBLIC_GOOGLE_CLIENT_ID` の両方に設定します。

---

## ローカル開発環境での起動手順

### 1. Backend (Port 8001)

```powershell
cd backend
cp .env.example .env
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

ブラウザで `http://localhost:3001` を開きます。

---

## Docker Compose での起動手順

```bash
docker compose up --build -d
```

- Frontend: `http://localhost:3001`
- Backend Health Check: `http://localhost:8001/health`

---

## Google Cloud Run 本番デプロイ手順

### Windows (PowerShell)

```powershell
.\deploy_gcp.ps1 `
  -ProjectId "gen-lang-client-0681022550" `
  -GoogleClientId "YOUR_CLIENT_ID.apps.googleusercontent.com" `
  -JwtSecretKey "YOUR_32BYTE_RANDOM_SECRET" `
  -GcsBucket "your-private-vault-bucket"
```

### macOS / Linux / Cloud Shell (Bash)

```bash
chmod +x deploy_gcp.sh
GOOGLE_CLIENT_ID="YOUR_CLIENT_ID.apps.googleusercontent.com" \
JWT_SECRET_KEY="$(openssl rand -hex 32)" \
./deploy_gcp.sh gen-lang-client-0681022550 asia-northeast1 your-private-vault-bucket
```

---

## Cloud Run におけるデータ永続化・セキュリティ運用の注意点

1. **エフェメラル領域と永続化ボリューム**
   - ボリュームマウントなしの場合、コンテナ内の `/data`（SQLite `iijime.db` と `storage/`）はインスタンス縮小や再デプロイで初期化されます。
   - `-GcsBucket` を指定すると Cloud Run Gen2 の Cloud Storage FUSE により非公開バケットへ永続保存されます（SQLite の同時書込ロック競合を防ぐため、スクリプト内で `--max-instances 1` を自動設定しています）。
2. **大規模本番運用時（Cloud SQL 移行）**
   - `backend/database.py` は環境変数 `DATABASE_URL` による **Cloud SQL for PostgreSQL** への接続切替に対応しており、複数インスタンスへのオートスケール構成にそのまま拡張可能です。
