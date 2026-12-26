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

        IF EXISTS (
            SELECT 1
            FROM information_schema.columns
            WHERE table_schema = current_schema()
              AND table_name = 'pending_checkouts'
              AND column_name = 'confirmation_id'
        ) THEN
            DELETE FROM pending_checkouts
            WHERE confirmation_id IS NOT NULL;
            ALTER TABLE pending_checkouts
                DROP COLUMN confirmation_id;
        END IF;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM information_schema.tables
        WHERE table_schema = current_schema()
          AND table_name = 'checkout_confirmations'
    ) AND NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'checkout_confirmations'
          AND column_name = 'high_value_acknowledged_at'
    ) THEN
        ALTER TABLE checkout_confirmations
            ADD COLUMN high_value_acknowledged_at TIMESTAMPTZ;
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
            pending_columns = connection.exec_driver_sql(
                "PRAGMA table_info(pending_checkouts)"
            ).all()
            if any(column[1] == "confirmation_id" for column in pending_columns):
                connection.exec_driver_sql(
                    "DELETE FROM pending_checkouts "
                    "WHERE confirmation_id IS NOT NULL "
                    "OR CAST(preview AS TEXT) LIKE '%confirmation_id%'"
                )
                try:
                    connection.exec_driver_sql(
                        "ALTER TABLE pending_checkouts "
                        "DROP COLUMN confirmation_id"
                    )
                except Exception:
                    connection.exec_driver_sql(
                        "CREATE TABLE pending_checkouts__migration "
                        "(id TEXT PRIMARY KEY, "
                        "user_id TEXT NOT NULL, "
                        "conversation_id TEXT NOT NULL UNIQUE, "
                        "confirmation_hash TEXT NOT NULL, "
                        "encrypted_confirmation_id TEXT, "
                        "preview JSON NOT NULL, "
                        "expires_at DATETIME NOT NULL, "
                        "created_at DATETIME NOT NULL)"
                    )
                    connection.exec_driver_sql(
                        "INSERT INTO pending_checkouts__migration "
                        "(id,user_id,conversation_id,confirmation_hash,"
                        "encrypted_confirmation_id,preview,expires_at,created_at) "
                        "SELECT id,user_id,conversation_id,confirmation_hash,"
                        "encrypted_confirmation_id,preview,expires_at,created_at "
                        "FROM pending_checkouts"
                    )
                    connection.exec_driver_sql("DROP TABLE pending_checkouts")
                    connection.exec_driver_sql(
                        "ALTER TABLE pending_checkouts__migration "
                        "RENAME TO pending_checkouts"
                    )
        confirmation_table = connection.exec_driver_sql(
            "SELECT name FROM sqlite_master "
            "WHERE type='table' AND name='checkout_confirmations'"
        ).first()
        if confirmation_table is not None:
            confirmation_columns = connection.exec_driver_sql(
                "PRAGMA table_info(checkout_confirmations)"
            ).all()
            if not any(
                column[1] == "high_value_acknowledged_at"
                for column in confirmation_columns
            ):
                connection.exec_driver_sql(
                    "ALTER TABLE checkout_confirmations "
                    "ADD COLUMN high_value_acknowledged_at DATETIME"
                )


def get_db() -> Iterator[Session]:
    with SessionLocal() as session:
        yield session

