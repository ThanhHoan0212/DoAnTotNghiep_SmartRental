from pathlib import Path
from typing import List
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEV_INTERNAL_API_KEY = "smartrental-ai-secret-key-2026"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        hide_input_in_errors=True,
    )

    # General App Config
    PROJECT_NAME: str = "SmartRental AI Service"
    VERSION: str = "1.0.0"
    ENVIRONMENT: str = "development"
    DEBUG: bool = True

    # Server Network Config
    HOST: str = "0.0.0.0"
    PORT: int = 8000
    API_V1_STR: str = "/ai"

    # Security: Internal API Key for Spring Boot Backend communication
    INTERNAL_API_KEY: str = DEV_INTERNAL_API_KEY

    # CORS Origins (Allow Spring Boot backend & Frontend if needed)
    CORS_ORIGINS: List[str] = [
        "http://localhost:8080",
        "http://localhost:5173",
        "http://localhost:3000",
        "http://127.0.0.1:8080",
        "http://127.0.0.1:5173",
        "*"
    ]

    # Directories
    BASE_DIR: Path = Path(__file__).resolve().parent.parent.parent
    DATA_DIR: Path = BASE_DIR / "data"
    MODELS_DIR: Path = BASE_DIR / "app" / "models"

    @model_validator(mode="after")
    def require_production_key(self):
        if self.ENVIRONMENT.casefold() == "production" and (
            self.INTERNAL_API_KEY == DEV_INTERNAL_API_KEY or len(self.INTERNAL_API_KEY.strip()) < 32
        ):
            raise ValueError("Production requires a dedicated INTERNAL_API_KEY of at least 32 characters")
        return self


settings = Settings()
