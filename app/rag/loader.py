"""
Loads every .md file in app/rag/documents/ and splits it into chunks on
'# ' / '## ' headers. Each chunk becomes one retrievable unit.
"""
import os
import re

DOCS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "documents")


def load_chunks() -> list[dict]:
    chunks = []
    if not os.path.isdir(DOCS_DIR):
        return chunks

    for fname in sorted(os.listdir(DOCS_DIR)):
        if not fname.endswith(".md"):
            continue
        path = os.path.join(DOCS_DIR, fname)
        with open(path, "r", encoding="utf-8") as f:
            text = f.read()

        # Split on markdown headers, keep the header as the chunk title
        parts = re.split(r"\n(?=#{1,2} )", text.strip())
        for part in parts:
            part = part.strip()
            if not part:
                continue
            lines = part.split("\n", 1)
            title = lines[0].lstrip("#").strip()
            body = lines[1].strip() if len(lines) > 1 else ""
            if not body:
                continue
            chunks.append({
                "source": fname,
                "title": title,
                "text": f"{title}\n{body}",
            })
    return chunks
