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


def ensure_schema_compatibility() -> None:
    """Add operational columns when upgrading an existing SQLite database."""
    if not settings.database_url.startswith("sqlite"):
        return
    with engine.begin() as connection:
        table = connection.exec_driver_sql(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='dishes'"
        ).first()
        if table is None:
            return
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


def get_db() -> Iterator[Session]:
    with SessionLocal() as session:
        yield session

