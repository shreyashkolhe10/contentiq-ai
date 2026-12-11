from dataclasses import dataclass, field


@dataclass
class LoadedContent:
    """What a loader returns: plain text plus enough metadata to store and cite it."""

    source_type: str  # 'youtube' | 'website'
    source_url: str
    title: str
    text: str
    # YouTube only: [{"start": seconds, "text": "..."}], one entry per ~60s of video.
    # Stored now so timestamp links (Phase 8) and RAG metadata (Phase 6) need no re-download.
    segments: list = field(default_factory=list)
