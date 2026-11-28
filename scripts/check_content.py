"""Check that every piece of visible text in index.html also appears in index.md.

index.md is the plain-text copy of the website for AI assistants and search tools.
Run this after editing any text:

    python scripts/check_content.py

Text inside elements marked data-md="skip" or aria-hidden="true" (product
illustrations and decorative duplicates) is ignored.
Exits with code 1 and lists the missing text if index.md is out of date.
"""

from __future__ import annotations

import re
import sys
import unicodedata
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HTML_FILE = ROOT / "index.html"
MD_FILE = ROOT / "index.md"

TEXT_TAGS = {"h1", "h2", "h3", "h4", "p", "li", "dt", "dd", "th", "td", "caption", "figcaption", "blockquote"}
VOID_TAGS = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}
IGNORED_TAGS = {"script", "style", "noscript", "template", "head", "nav", "button", "svg"}


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFKC", text).lower()
    text = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", text)  # Markdown links -> link text
    text = re.sub(r"[^\w\u3000-\u9fff]+", " ", text)  # drop punctuation and Markdown symbols
    return " ".join(text.split())


class TextCollector(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.stack: list[dict] = []
        self.blocks: list[str] = []

    def _skipping(self) -> bool:
        return any(frame["skip"] for frame in self.stack)

    def handle_starttag(self, tag, attrs):
        if tag in VOID_TAGS:
            if tag == "br":
                self.handle_data(" ")
            return
        attrs = dict(attrs)
        skip = tag in IGNORED_TAGS or attrs.get("data-md") == "skip" or attrs.get("aria-hidden") == "true"
        is_text = tag in TEXT_TAGS
        if is_text:
            # A text block that contains another text block is only a container.
            for frame in self.stack:
                if frame["text"] is not None:
                    frame["container"] = True
        self.stack.append({"tag": tag, "skip": skip, "text": [] if is_text else None, "container": False})

    def handle_endtag(self, tag):
        while self.stack:
            frame = self.stack.pop()
            if frame["text"] is not None and not frame["container"] and not frame["skip"] and not self._skipping():
                content = " ".join("".join(frame["text"]).split())
                if content:
                    self.blocks.append(content)
            if frame["tag"] == tag:
                break

    def handle_data(self, data):
        if self._skipping():
            return
        for frame in self.stack:
            if frame["text"] is not None:
                frame["text"].append(data)


def main() -> int:
    collector = TextCollector()
    collector.feed(HTML_FILE.read_text(encoding="utf-8"))
    markdown = normalize(MD_FILE.read_text(encoding="utf-8"))

    missing = [block for block in dict.fromkeys(collector.blocks) if normalize(block) not in markdown]
    print(f"Checked {len(collector.blocks)} text blocks from {HTML_FILE.name} against {MD_FILE.name}.")
    if missing:
        print(f"{len(missing)} missing from {MD_FILE.name}:")
        for block in missing:
            print(f"  - {block}")
        return 1
    print("All website text is present in index.md.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
