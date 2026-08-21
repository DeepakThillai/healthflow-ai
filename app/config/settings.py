"""
Central settings loader. Everything reads env vars from here — nothing
in the rest of the codebase should call os.getenv() directly.
"""
import os
from dotenv import load_dotenv

# Load .env from project root regardless of current working directory
_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
load_dotenv(os.path.join(_ROOT, ".env"))


class Settings:
    MONGODB_URI: str = os.getenv("MONGODB_URI", "")
    MONGODB_DATABASE: str = os.getenv("MONGODB_DATABASE", "healthcare_agent")

    GROQ_API_KEY: str = os.getenv("GROQ_API_KEY", "")
    GROQ_MODEL: str = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")

    JWT_SECRET: str = os.getenv("JWT_SECRET", "change_me")
    OPS_REGISTRATION_CODE: str = os.getenv("OPS_REGISTRATION_CODE", "ops-secret-2026")

    def validate(self):
        missing = []
        if not self.MONGODB_URI:
            missing.append("MONGODB_URI")
        if not self.GROQ_API_KEY:
            missing.append("GROQ_API_KEY")
        if missing:
            raise RuntimeError(
                f"Missing required environment variables: {', '.join(missing)}. "
                f"Copy .env.example to .env and fill these in."
            )


settings = Settings()
