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
    Create tables and safely rebuild pre-authentication MVP tables if an older
    local SQLite database without `user_id` columns is detected.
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

    Base.metadata.create_all(bind=engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
