"""
Prompt templates (LangChain PromptTemplate syntax).

Multilingual design (Phase 8): the MAP/CONDENSE steps ALWAYS work in English. They produce "notes"
that are stored and reused, so a Hindi or Marathi summary only needs the final REDUCE step (3 model
calls) instead of re-reading the whole document. The REDUCE prompts take {language}, the name of the
output language, so a new language is new data in LANGUAGES, not a new prompt.

The rules repeated in every prompt matter for a small model (llama3.2:3b): stay inside the text,
and don't add chatty preambles like "Here is a summary:".
"""

# key -> how the language is named in prompts, and how to check the model really used it.
#   prompt_name  : used in "Write in {language}."
#   retry_name   : stronger wording for the single retry when the first answer came back in the wrong script
#   script       : "devanagari" => output must be mostly Devanagari; None => no check
#   detail_words : length hint for the detailed summary (Devanagari costs many more tokens per word)
LANGUAGES = {
    "english": {
        "label": "English", "prompt_name": "English", "retry_name": "English", "script": None,
        "detail_words": "250 to 400",
    },
    "hindi": {
        "label": "Hindi", "prompt_name": "Hindi (हिन्दी), written in Devanagari script",
        "retry_name": "Hindi (हिन्दी). Every word of your answer MUST be Hindi written in Devanagari script. Do NOT write in English",
        "script": "devanagari", "detail_words": "150 to 250",
    },
    "marathi": {
        "label": "Marathi", "prompt_name": "Marathi (मराठी), written in Devanagari script",
        "retry_name": "Marathi (मराठी). Every word of your answer MUST be Marathi written in Devanagari script. Do NOT write in English or Hindi",
        "script": "devanagari", "detail_words": "150 to 250",
    },
}

_RULES = (
    "Use ONLY information found in the text. Do not add facts, opinions or outside knowledge. "
    "Output only the requested content, with no introduction or closing remarks. "
)
_WRITE_IN = "Write in {language}."

# Step 1 of long-content summarization: condense ONE chunk into notes. Always English.
MAP_PROMPT = (
    "You are reading one part of a longer document. Write concise notes in English (bullet points starting "
    "with '- ') capturing every important fact, argument and detail in this part. If the part is not in "
    "English, translate the facts into English. " + _RULES + "\n\n"
    "TEXT:\n{text}\n\nNOTES:"
)

# Used when the combined notes are still too long to fit in one prompt. Always English.
CONDENSE_PROMPT = (
    "Below are notes taken from consecutive parts of one document. Merge them into a single shorter set "
    "of notes in English (bullet points starting with '- '), keeping all important facts and removing "
    "repetition. " + _RULES + "\n\nNOTES:\n{text}\n\nMERGED NOTES:"
)

SHORT_PROMPT = (
    "Summarize the following content in 2 to 3 sentences (no more than 70 words) that capture its main point. "
    + _RULES + _WRITE_IN + "\n\nCONTENT:\n{text}\n\nSHORT SUMMARY:"
)

DETAILED_PROMPT = (
    "Write a detailed summary of the following content in 3 to 5 well-organized paragraphs "
    "(roughly {detail_words} words). Cover the main topic, the key points, important details, and any "
    "conclusions. " + _RULES + _WRITE_IN + "\n\nCONTENT:\n{text}\n\nDETAILED SUMMARY:"
)

BULLETS_PROMPT = (
    "List the key points of the following content as 6 to 10 bullet points. Start every line with '- ' "
    "and keep each bullet to one clear sentence. " + _RULES + _WRITE_IN + "\n\nCONTENT:\n{text}\n\nKEY POINTS:"
)

FORMAT_PROMPTS = {
    "short": SHORT_PROMPT,
    "detailed": DETAILED_PROMPT,
    "bullets": BULLETS_PROMPT,
}
