"""
Summarization with LangChain: chunking (text splitter) + map-reduce over a local Ollama model.

Why map-reduce: llama3.2:3b has a small context window (OLLAMA_NUM_CTX), so a long transcript cannot
go into one prompt. Flow for long content:

    text --split--> chunks --MAP (notes per chunk)--> notes --CONDENSE (only if still too long)-->
    one block of notes --REDUCE--> short / detailed / bullets summaries

Short content skips the MAP step and is summarized directly. All three formats are generated in one
run so the user can switch formats instantly afterwards.

Languages: MAP/CONDENSE always produce ENGLISH notes. The notes ("source") are returned and stored, so a
Hindi/Marathi version is just the three REDUCE calls over the stored notes (`write_summaries`). For
Devanagari languages the output is checked for the right script and retried once if the model answered
in English (llama3.2:3b is officially trained on Hindi but not Marathi, so this can fail for Marathi).
"""
import logging
import re

from langchain_text_splitters import RecursiveCharacterTextSplitter

from config.settings import Settings
from prompts.summary_prompts import CONDENSE_PROMPT, FORMAT_PROMPTS, LANGUAGES, MAP_PROMPT
from services.llm_service import build_llm, invoke_prompt
from utils.errors import EmptyContentError, InvalidInputError, LanguageNotSupportedError, LLMGenerationError

log = logging.getLogger("contentiq.summarizer")

MIN_CONTENT_CHARS = 50
CHUNK_OVERLAP_CHARS = 200
MAX_CONDENSE_ROUNDS = 5
# English starters, plus Hindi/Marathi ones ("यहाँ ... है:", "येथे ... आहे:"). No \b after the Devanagari words:
# their last character is often a combining mark, which Python does not treat as a word character.
_PREAMBLE_RE = re.compile(
    r"^\s*(?:(?:sure|certainly|okay|here(?:'s| is| are)|below is)\b|यहाँ|यहां|यह रहा|ये रहे|येथे|हा आहे|हे आहे|खाली).*?[:：]\s*$",
    re.IGNORECASE,
)
_BULLET_RE = re.compile(r"^\s*(?:[-*•–—]|(?:\d{1,2}|[\u0966-\u096F]{1,2})[.)])\s+(.*\S)\s*$")
MIN_SCRIPT_RATIO = 0.5
_DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")
_LATIN_RE = re.compile(r"[A-Za-z]")


def normalize_text(text: str) -> str:
    text = re.sub(r"[ \t ]+", " ", text)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def prepare_text(text: str, max_chars: int) -> tuple[str, bool]:
    """Clean the text and cap its length. Returns (text, was_truncated)."""
    text = normalize_text(text)
    if len(text) < MIN_CONTENT_CHARS:
        raise EmptyContentError("There is not enough text to summarize")
    if len(text) <= max_chars:
        return text, False
    cut = text[:max_chars]
    boundary = cut.rfind(" ")
    return (cut[:boundary] if boundary > max_chars * 0.9 else cut), True


def _clean_output(text: str, fmt: str) -> str:
    """Remove chatty preambles; make bullet output consistently '- ' prefixed."""
    lines = [ln.rstrip() for ln in text.strip().splitlines()]
    while lines and (not lines[0].strip() or _PREAMBLE_RE.match(lines[0])):
        lines.pop(0)
    if fmt == "bullets":
        bullets = []
        for ln in lines:
            m = _BULLET_RE.match(ln)
            if m:
                bullets.append(f"- {m.group(1)}")
        if len(bullets) >= 2:  # otherwise keep whatever the model wrote rather than lose it
            return "\n".join(bullets)
    result = "\n".join(lines).strip()
    if not result:
        raise LLMGenerationError("The model returned an empty summary")
    return result


def _split(text: str, chunk_chars: int) -> list[str]:
    splitter = RecursiveCharacterTextSplitter(chunk_size=chunk_chars, chunk_overlap=CHUNK_OVERLAP_CHARS)
    return splitter.split_text(text)


def _combine_notes(llm, settings: Settings, notes: list[str]) -> str:
    """Join per-chunk notes; if they still don't fit in one prompt, condense groups of them repeatedly."""
    limit = settings.summary_chunk_chars
    for _ in range(MAX_CONDENSE_ROUNDS):
        joined = "\n\n".join(notes)
        if len(joined) <= limit:
            return joined
        groups, current, size = [], [], 0
        for note in notes:
            if current and size + len(note) > limit:
                groups.append(current)
                current, size = [], 0
            current.append(note)
            size += len(note) + 2
        groups.append(current)
        if len(groups) >= len(notes):  # can't group any further; avoid looping forever
            break
        log.info("Condensing %d notes into %d groups", len(notes), len(groups))
        notes = [
            invoke_prompt(llm, settings, CONDENSE_PROMPT, {"text": "\n\n".join(g)})
            for g in groups
        ]
    return "\n\n".join(notes)[:limit]  # last resort: fit the budget rather than overflow the context


def language_config(language_key: str) -> dict:
    cfg = LANGUAGES.get(language_key)
    if cfg is None:
        raise InvalidInputError("Unsupported language")
    return cfg


def _in_expected_script(text: str, cfg: dict) -> bool:
    if cfg["script"] != "devanagari":
        return True
    deva, latin = len(_DEVANAGARI_RE.findall(text)), len(_LATIN_RE.findall(text))
    return deva > 0 and deva / (deva + latin) >= MIN_SCRIPT_RATIO


def build_source(settings: Settings, llm, text: str) -> tuple[str, bool, int, str]:
    """Clean + cap the text, then reduce it to the English `source` the summaries are written from.
    Returns (clean_text, truncated, chunk_count, source). Short text IS its own source."""
    text, truncated = prepare_text(text, settings.summary_max_chars)
    chunks = _split(text, settings.summary_chunk_chars)
    log.info("Preparing %d chars in %d chunk(s) (truncated=%s)", len(text), len(chunks), truncated)
    if len(chunks) == 1:
        return text, truncated, 1, chunks[0]
    notes = []
    for i, chunk in enumerate(chunks, 1):
        log.info("MAP %d/%d", i, len(chunks))
        notes.append(invoke_prompt(llm, settings, MAP_PROMPT, {"text": chunk}))
    return text, truncated, len(chunks), _combine_notes(llm, settings, notes)


def write_summaries(llm, settings: Settings, source: str, language_key: str) -> dict:
    """The three REDUCE calls: short / detailed / bullets in the requested language."""
    cfg = language_config(language_key)
    summaries = {}
    for fmt, template in FORMAT_PROMPTS.items():
        log.info("REDUCE %s (%s)", fmt, language_key)
        variables = {"text": source, "language": cfg["prompt_name"], "detail_words": cfg["detail_words"]}
        result = _clean_output(invoke_prompt(llm, settings, template, variables), fmt)
        if not _in_expected_script(result, cfg):
            log.warning("%s output for '%s' was not in the expected script; retrying once", fmt, language_key)
            variables["language"] = cfg["retry_name"]
            result = _clean_output(invoke_prompt(llm, settings, template, variables), fmt)
            if not _in_expected_script(result, cfg):
                raise LanguageNotSupportedError(
                    f"The model '{settings.ollama_model}' did not produce {cfg['label']} text"
                )
        summaries[fmt] = result
    return summaries


def summarize_text(settings: Settings, text: str, language_key: str = "english") -> dict:
    """Returns {text, truncated, chunk_count, notes, summaries: {short, detailed, bullets}}."""
    language_config(language_key)  # validate before doing any work
    llm = build_llm(settings)
    clean, truncated, chunk_count, source = build_source(settings, llm, text)
    summaries = write_summaries(llm, settings, source, language_key)
    return {"text": clean, "truncated": truncated, "chunk_count": chunk_count, "notes": source, "summaries": summaries}


def summarize_notes(settings: Settings, notes: str, language_key: str) -> dict:
    """Write the three summaries from already-prepared English notes (3 model calls)."""
    language_config(language_key)
    notes = normalize_text(notes)
    if len(notes) < MIN_CONTENT_CHARS:
        raise EmptyContentError("There is not enough text to summarize")
    return {"notes": notes, "summaries": write_summaries(build_llm(settings), settings, notes, language_key)}
