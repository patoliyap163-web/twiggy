from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    database_url: str = "sqlite:///./twiggy.db"
    gemini_api_keys: str = ""
    gemini_api_key: str = ""
    mcp_bearer_token: str = ""
    jwt_secret_key: str = ""
    jwt_algorithm: str = "HS256"
    app_env: str = "development"
    confirmation_expiry_seconds: int = 900
    store_simulated_time: str = "13:00"
    gemini_model: str = "gemini-3.5-flash-lite"
    mcp_url: str = "http://127.0.0.1:8000/mcp"
    checkout_confirmation_encryption_key: str = ""
    cors_allowed_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173"

    model_config = SettingsConfigDict(
        env_file=(PROJECT_ROOT / ".env", PROJECT_ROOT / "backend" / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def resolved_gemini_api_keys(self) -> list[str]:
        keys = []
        seen = set()
        for key in [*self.gemini_api_keys.split(","), self.gemini_api_key]:
            normalized = key.strip()
            if normalized and normalized not in seen:
                keys.append(normalized)
                seen.add(normalized)
        return keys


@lru_cache
def get_settings() -> Settings:
    return Settings()

