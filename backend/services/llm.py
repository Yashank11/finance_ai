"""Language-model access with failover: Gemini → Groq → OpenRouter → Mistral.

Every answer says which provider and model produced it, so the UI can label AI text as AI. The model
ids the original code hard-wired (llama3-8b-8192, llama-3-8b-instruct:free, open-mistral-7b) have all
been retired; these defaults are current and each can be overridden from the environment.
Keys travel in headers, never in URLs, so they cannot leak into error messages.
"""
from __future__ import annotations

import json
import logging
import os
import re
import threading
import time
from dataclasses import dataclass

import requests

log = logging.getLogger("tell.llm")


@dataclass
class LLMResult:
    text: str
    provider: str
    model: str


class LLMUnavailable(RuntimeError):
    pass


def _key(name: str) -> str:
    return (os.getenv(name) or "").strip()


def configured() -> dict:
    return {
        "gemini": bool(_key("GEMINI_API_KEY")),
        "groq": bool(_key("GROQ_API_KEY")),
        "openrouter": bool(_key("OPENROUTER_API_KEY")),
        "mistral": bool(_key("MISTRAL_API_KEY")),
    }


def _redact(msg: str) -> str:
    msg = re.sub(r"(key=)[A-Za-z0-9_\-]+", r"\1…", msg)
    msg = re.sub(r"(Bearer\s+)[A-Za-z0-9_\-.]+", r"\1…", msg)
    return re.sub(r"org_[A-Za-z0-9]+", "org_…", msg)[:300]


# ---------------------------------------------------------------- providers

def _gemini(prompt: str, system: str | None, json_mode: bool) -> LLMResult:
    model = os.getenv("GEMINI_MODEL", "gemini-3.1-flash-lite")
    body: dict = {"contents": [{"role": "user", "parts": [{"text": prompt}]}], "generationConfig": {"temperature": 0.2}}
    if system:
        body["systemInstruction"] = {"parts": [{"text": system}]}
    if json_mode:
        body["generationConfig"]["responseMimeType"] = "application/json"
    r = requests.post(
        f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
        headers={"x-goog-api-key": _key("GEMINI_API_KEY"), "Content-Type": "application/json"},
        json=body,
        timeout=(10, 25),  # connect, read: a stalled provider should hand over quickly
    )
    if r.status_code != 200:
        raise RuntimeError(f"gemini {r.status_code}: {r.text[:200]}")
    parts = (r.json().get("candidates") or [{}])[0].get("content", {}).get("parts") or []
    text = "".join(p.get("text", "") for p in parts)
    if not text.strip():
        raise RuntimeError("gemini returned no text")
    return LLMResult(text, "gemini", model)


def _openai_style(url: str, key: str, provider: str, model: str, prompt: str, system: str | None, json_mode: bool) -> LLMResult:
    messages = ([{"role": "system", "content": system}] if system else []) + [{"role": "user", "content": prompt}]
    attempts = [True, False] if json_mode else [False]
    last = None
    for strict in attempts:  # JSON mode first; some models fail its validator, so retry in plain mode
        body: dict = {"model": model, "messages": messages, "temperature": 0.2}
        if strict:
            body["response_format"] = {"type": "json_object"}
        if model.startswith("openai/gpt-oss"):
            body["reasoning_effort"] = "low"
        r = requests.post(url, headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"}, json=body, timeout=(10, 45))
        if r.status_code == 200:
            text = r.json()["choices"][0]["message"].get("content") or ""
            if text.strip():
                return LLMResult(text, provider, model)
            last = RuntimeError(f"{provider} returned no text")
            continue
        last = RuntimeError(f"{provider} {r.status_code}: {r.text[:200]}")
        if r.status_code == 400 and strict:
            continue
        break
    raise last or RuntimeError(f"{provider} failed")


def _groq(prompt, system, json_mode):
    last = None
    for model in [m.strip() for m in os.getenv("GROQ_MODELS", "openai/gpt-oss-120b,qwen/qwen3.8-27b").split(",") if m.strip()]:
        try:
            return _openai_style("https://api.groq.com/openai/v1/chat/completions", _key("GROQ_API_KEY"), "groq", model, prompt, system, json_mode)
        except Exception as e:  # rate-limited or retired → next model, each has its own quota
            last = e
    raise last or RuntimeError("groq: no model")


_or_model: str | None = None
_or_lock = threading.Lock()
_OR_PREFER = ("gemma", "glm", "nemotron-3.5-super", "llama", "qwen", "mistral")


def _openrouter_model() -> str:
    """Free model ids on OpenRouter churn monthly; pick a current one unless OPENROUTER_MODEL is set."""
    global _or_model
    env = os.getenv("OPENROUTER_MODEL")
    if env:
        return env
    with _or_lock:
        if _or_model:
            return _or_model
        try:
            ids = [m["id"] for m in requests.get("https://openrouter.ai/api/v1/models", timeout=20).json().get("data", [])]
            free = [i for i in ids if i.endswith(":free") and not i.startswith("~")]
            for fam in _OR_PREFER:
                pick = next((i for i in free if fam in i), None)
                if pick:
                    _or_model = pick
                    break
            _or_model = _or_model or (free[0] if free else "openrouter/auto")
        except Exception:
            _or_model = "openrouter/auto"
        return _or_model


def _openrouter(prompt, system, json_mode):
    return _openai_style("https://openrouter.ai/api/v1/chat/completions", _key("OPENROUTER_API_KEY"), "openrouter", _openrouter_model(), prompt, system, json_mode)


def _mistral(prompt, system, json_mode):
    return _openai_style("https://api.mistral.ai/v1/chat/completions", _key("MISTRAL_API_KEY"), "mistral", os.getenv("MISTRAL_MODEL", "mistral-small-latest"), prompt, system, json_mode)


_CHAIN = [("gemini", "GEMINI_API_KEY", _gemini), ("groq", "GROQ_API_KEY", _groq), ("openrouter", "OPENROUTER_API_KEY", _openrouter), ("mistral", "MISTRAL_API_KEY", _mistral)]
_cooldown: dict[str, float] = {}


def generate(prompt: str, system: str | None = None, json_mode: bool = False) -> LLMResult:
    errors = []
    for name, keyname, fn in _CHAIN:
        if not _key(keyname):
            continue
        if _cooldown.get(name, 0) > time.time():
            errors.append(f"{name}: cooling down after a rate limit")
            continue
        try:
            res = fn(prompt, system, json_mode)
            if json_mode:
                parse_json(res.text)  # an unparseable reply counts as a failure → next provider
            return res
        except Exception as e:
            msg = _redact(str(e))
            low = msg.lower()
            if " 429" in msg or "quota" in low:
                _cooldown[name] = time.time() + 60
            elif "timed out" in low or "timeout" in low or "connection" in low:
                _cooldown[name] = time.time() + 120  # a hanging provider shouldn't stall every request
            log.warning("LLM %s failed: %s", name, msg)
            errors.append(f"{name}: {msg}")
    raise LLMUnavailable("; ".join(errors) or "No LLM API key is configured.")


def generate_json(prompt: str, system: str | None = None) -> tuple[dict | list, LLMResult]:
    res = generate(prompt, system, json_mode=True)
    return parse_json(res.text), res


# ---------------------------------------------------------------- JSON healing

def _first_block(text: str) -> str:
    """The first balanced {...} or [...] block, ignoring braces inside strings."""
    starts = [i for i in (text.find("{"), text.find("[")) if i >= 0]
    if not starts:
        return text
    start = min(starts)
    open_c = text[start]
    close_c = "}" if open_c == "{" else "]"
    depth, in_str, esc = 0, False, False
    for i in range(start, len(text)):
        ch = text[i]
        if esc:
            esc = False
            continue
        if ch == "\\":
            esc = True
            continue
        if ch == '"':
            in_str = not in_str
            continue
        if in_str:
            continue
        if ch == open_c:
            depth += 1
        elif ch == close_c:
            depth -= 1
            if depth == 0:
                return text[start : i + 1]
    return text[start:]


def parse_json(text: str):
    t = text.strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", t)
    if fence:
        t = fence.group(1).strip()
    try:
        return json.loads(t)
    except json.JSONDecodeError:
        return json.loads(_first_block(t))
