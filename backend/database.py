import os
from pathlib import Path
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import declarative_base, sessionmaker

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = Path(os.getenv("IIJIME_DATA_DIR", str(BASE_DIR))).resolve()
DATA_DIR.mkdir(parents=True, exist_ok=True)

DB_PATH = DATA_DIR / "iijime.db"
DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{DB_PATH.as_posix()}")

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}

engine = create_engine(
    DATABASE_URL,
    connect_args=connect_args,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def ensure_schema_up_to_date() -> None:
    """
    Safely migrate existing SQLite tables (e.g., adding `school_code` and
    `telemetry_opt_in` to `users`) and create all new tables idempotently.
    """
    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())

    needs_rebuild = False
    for tbl in ("evidence_records", "organization_reports", "share_tokens"):
        if tbl in existing_tables:
            cols = {c["name"] for c in inspector.get_columns(tbl)}
            if "user_id" not in cols:
                needs_rebuild = True
                break

    if needs_rebuild:
        with engine.begin() as conn:
            conn.execute(text("DROP TABLE IF EXISTS share_tokens"))
            conn.execute(text("DROP TABLE IF EXISTS organization_reports"))
            conn.execute(text("DROP TABLE IF EXISTS evidence_records"))

    if "users" in existing_tables:
        user_cols = {c["name"] for c in inspector.get_columns("users")}
        with engine.begin() as conn:
            if "school_code" not in user_cols:
                conn.execute(text("ALTER TABLE users ADD COLUMN school_code VARCHAR(20)"))
            if "telemetry_opt_in" not in user_cols:
                conn.execute(
                    text("ALTER TABLE users ADD COLUMN telemetry_opt_in BOOLEAN NOT NULL DEFAULT 0")
                )
            if "terms_accepted_at" not in user_cols:
                conn.execute(
                    text("ALTER TABLE users ADD COLUMN terms_accepted_at VARCHAR(40)")
                )
            if "ai_usage_date" not in user_cols:
                conn.execute(
                    text("ALTER TABLE users ADD COLUMN ai_usage_date VARCHAR(16)")
                )
            if "ai_usage_count" not in user_cols:
                conn.execute(
                    text("ALTER TABLE users ADD COLUMN ai_usage_count INTEGER NOT NULL DEFAULT 0")
                )

    if "evidence_records" in existing_tables and not needs_rebuild:
        ev_cols = {c["name"] for c in inspector.get_columns("evidence_records")}
        if "record_type" not in ev_cols:
            with engine.begin() as conn:
                conn.execute(
                    text(
                        "ALTER TABLE evidence_records ADD COLUMN record_type VARCHAR(80) NOT NULL DEFAULT '通常記録'"
                    )
                )

    Base.metadata.create_all(bind=engine)

    # Encrypt any legacy plaintext person_aliases.real_name rows at rest automatically
    try:
        import security

        with engine.begin() as conn:
            rows = conn.execute(
                text(
                    "SELECT id, real_name FROM person_aliases WHERE real_name NOT LIKE 'enc:v1:%'"
                )
            ).fetchall()
            for row_id, raw_val in rows:
                if raw_val:
                    enc_val = security.encrypt_real_name(str(raw_val))
                    conn.execute(
                        text(
                            "UPDATE person_aliases SET real_name = :enc WHERE id = :id"
                        ),
                        {"enc": enc_val, "id": row_id},
                    )
    except Exception:
        # In production before DATA_ENCRYPTION_KEY check or if table is empty
        pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
