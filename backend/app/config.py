from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    database_url: str = "sqlite:///./twiggy.db"
    gemini_api_key: str = ""
    mcp_bearer_token: str = ""
    jwt_secret_key: str = ""
    jwt_algorithm: str = "HS256"
    app_env: str = "development"
    confirmation_expiry_seconds: int = 900
    gemini_model: str = "gemini-2.5-flash"
    mcp_url: str = "http://127.0.0.1:8000/mcp"
    checkout_confirmation_encryption_key: str = ""

    model_config = SettingsConfigDict(
        env_file=(PROJECT_ROOT / ".env", PROJECT_ROOT / "backend" / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()

