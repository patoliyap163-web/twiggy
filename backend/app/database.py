from collections.abc import Iterator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings


class Base(DeclarativeBase):
    pass


settings = get_settings()
connect_args = (
    {"check_same_thread": False}
    if settings.database_url.startswith("sqlite")
    else {}
)
engine = create_engine(settings.database_url, connect_args=connect_args)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


POSTGRES_PENDING_CHECKOUT_MIGRATION = """
DO $migration$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.tables
        WHERE table_schema = current_schema()
          AND table_name = 'pending_checkouts'
    ) THEN
        IF NOT EXISTS (
            SELECT 1
            FROM information_schema.columns
            WHERE table_schema = current_schema()
              AND table_name = 'pending_checkouts'
              AND column_name = 'encrypted_confirmation_id'
        ) THEN
            ALTER TABLE pending_checkouts
                ADD COLUMN encrypted_confirmation_id TEXT;
        END IF;

        DELETE FROM pending_checkouts
        WHERE encrypted_confirmation_id IS NULL
          AND preview IS NOT NULL
          AND (preview::text)::jsonb ? 'confirmation_id';
    END IF;
END
$migration$;
"""


def ensure_postgresql_schema_compatibility(connection) -> None:
    connection.exec_driver_sql(POSTGRES_PENDING_CHECKOUT_MIGRATION)


def ensure_schema_compatibility() -> None:
    """Apply small compatibility migrations before metadata creation."""
    if settings.database_url.startswith(("postgresql", "postgres")):
        with engine.begin() as connection:
            ensure_postgresql_schema_compatibility(connection)
        return
    if not settings.database_url.startswith("sqlite"):
        return
    with engine.begin() as connection:
        table = connection.exec_driver_sql(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='dishes'"
        ).first()
        if table is not None:
            columns = connection.exec_driver_sql("PRAGMA table_info(dishes)").all()
            if not any(column[1] == "is_available" for column in columns):
                connection.exec_driver_sql(
                    "ALTER TABLE dishes ADD COLUMN is_available BOOLEAN NOT NULL DEFAULT 1"
                )
        cart_table = connection.exec_driver_sql(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='carts'"
        ).first()
        if cart_table is not None:
            cart_columns = connection.exec_driver_sql("PRAGMA table_info(carts)").all()
            if not any(column[1] == "version" for column in cart_columns):
                connection.exec_driver_sql(
                    "ALTER TABLE carts ADD COLUMN version INTEGER NOT NULL DEFAULT 1"
                )
        pending_table = connection.exec_driver_sql(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='pending_checkouts'"
        ).first()
        if pending_table is not None:
            pending_columns = connection.exec_driver_sql(
                "PRAGMA table_info(pending_checkouts)"
            ).all()
            if not any(
                column[1] == "encrypted_confirmation_id"
                for column in pending_columns
            ):
                connection.exec_driver_sql(
                    "ALTER TABLE pending_checkouts "
                    "ADD COLUMN encrypted_confirmation_id TEXT"
                )


def get_db() -> Iterator[Session]:
    with SessionLocal() as session:
        yield session

