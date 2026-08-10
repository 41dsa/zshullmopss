from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    host: str = "0.0.0.0"
    port: int = 8000
    internal_token: str = "dev-internal-token-change-me"

    llm_mode: str = "http"  # mock | http；无 Key 时 client 仍回退 mock
    llm_base_url: str = ""
    llm_api_key: str = ""
    llm_model: str = "deepseek-chat"
    llm_temperature: float = 0.3
    llm_timeout_seconds: float = 30.0

    nest_api_base_url: str = "http://localhost:3000/api/v1"
    nest_internal_token: str = "dev-internal-token-change-me"


@lru_cache
def get_settings() -> Settings:
    return Settings()
