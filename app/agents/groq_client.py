"""
Thin wrapper around the Groq SDK. Keeps the SDK call in one place so every
agent uses the same model/config, and centralizes JSON-mode parsing.

Matches the pattern from Deepak's sample snippet, but non-streaming and
in JSON mode since agents need a single parseable object back, not a
token stream.
"""
import json
from groq import Groq

from app.config.settings import settings

_client: Groq | None = None


def get_client() -> Groq:
    global _client
    if _client is None:
        settings.validate()
        _client = Groq(api_key=settings.GROQ_API_KEY)
    return _client


def complete_json(system_prompt: str, user_prompt: str, temperature: float = 0.3) -> dict:
    """
    Calls Groq's GPT-OSS-120B in JSON mode and returns a parsed dict.
    Falls back to a safe error-shaped dict on any parse/API failure so a
    single bad LLM call never crashes the pipeline.
    """
    client = get_client()
    try:
        completion = client.chat.completions.create(
            model=settings.GROQ_MODEL,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            temperature=temperature,
            max_tokens=1024,
            top_p=1,
            stream=False,
            response_format={"type": "json_object"},
        )
        raw = completion.choices[0].message.content or "{}"
        return json.loads(raw)
    except json.JSONDecodeError as e:
        return {"error": f"llm_returned_invalid_json: {e}", "raw": raw}
    except Exception as e:
        return {"error": f"groq_call_failed: {e}"}


def complete_text(system_prompt: str, user_prompt: str, temperature: float = 0.4) -> str:
    """Plain-text completion, used for summarization/documentation agents."""
    client = get_client()
    try:
        completion = client.chat.completions.create(
            model=settings.GROQ_MODEL,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            temperature=temperature,
            max_tokens=1024,
            top_p=1,
            stream=False,
        )
        return completion.choices[0].message.content or ""
    except Exception as e:
        return f"[generation_failed: {e}]"
