"""Check that website prose in index.html matches index.md and verify i18n dictionary coverage.

Runs with zero third-party dependencies:

    python3 scripts/check_content.py

1. Collects every visible English prose block in index.html (ignoring nav, button, svg,
   data-md="skip", aria-hidden="true") and asserts it appears in index.md.
2. Parses assets/js/translations.js and verifies every [data-i18n] and [data-i18n-attr] key
   used in index.html is present across en, zh-HK, and zh-CN.
"""

from __future__ import annotations

import json
import re
import sys
import unicodedata
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HTML_FILE = ROOT / "index.html"
MD_FILE = ROOT / "index.md"
I18N_FILE = ROOT / "assets" / "js" / "translations.js"

TEXT_TAGS = {"h1", "h2", "h3", "h4", "p", "li", "dt", "dd", "th", "td", "caption", "figcaption", "blockquote"}
VOID_TAGS = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}
IGNORED_TAGS = {"script", "style", "noscript", "template", "head", "nav", "button", "svg"}


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFKC", text).lower()
    text = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"[^\w\u3000-\u9fff]+", " ", text)
    return " ".join(text.split())


class TextCollector(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.stack: list[dict] = []
        self.blocks: list[str] = []
        self.i18n_keys: set[str] = set()

    def _skipping(self) -> bool:
        return any(frame["skip"] for frame in self.stack)

    def handle_starttag(self, tag, attrs):
        attr_map = dict(attrs)
        if "data-i18n" in attr_map and attr_map["data-i18n"]:
            self.i18n_keys.add(attr_map["data-i18n"])
        if "data-i18n-attr" in attr_map and attr_map["data-i18n-attr"]:
            for pair in attr_map["data-i18n-attr"].split(","):
                if ":" in pair:
                    _, key = pair.split(":", 1)
                    if key.strip():
                        self.i18n_keys.add(key.strip())

        if tag in VOID_TAGS:
            if tag == "br":
                self.handle_data(" ")
            return

        skip = tag in IGNORED_TAGS or attr_map.get("data-md") == "skip" or attr_map.get("aria-hidden") == "true"
        is_text = tag in TEXT_TAGS
        if is_text:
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


def load_translations() -> dict[str, dict]:
    import shutil
    import subprocess

    raw = I18N_FILE.read_text(encoding="utf-8")
    node = shutil.which("node")
    if not node:
        return {}
    script = f"const window={{}};{raw};console.log(JSON.stringify(window.THEODIC_I18N));"
    res = subprocess.run([node], input=script, capture_output=True, text=True, encoding="utf-8", check=True)
    return json.loads(res.stdout)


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

    translations = load_translations()
    if translations:
        for locale in ("en", "zh-HK", "zh-CN"):
            present = set(translations.get(locale, {}).keys())
            missing_keys = sorted(k for k in collector.i18n_keys if k not in present)
            if missing_keys:
                print(f"Locale {locale} missing {len(missing_keys)} data-i18n keys: {missing_keys}")
                return 1
        print(f"All {len(collector.i18n_keys)} i18n keys verified across en, zh-HK, and zh-CN.")

        skip_prefixes = (
            "skip", "brand_", "nav_", "lang_", "menu_", "pipe_",
            "outcomes_", "footer_aria", "pause", "resume", "per_",
            "hero_cta", "hero_sandbox", "cta_btn",
        )
        for locale, md_name in (("zh-HK", "index.zh-HK.md"), ("zh-CN", "index.zh-CN.md")):
            md_norm = normalize((ROOT / md_name).read_text(encoding="utf-8"))
            absent = [
                k for k, v in translations[locale].items()
                if k != "_meta"
                and isinstance(v, str)
                and not any(k.startswith(p) for p in skip_prefixes)
                and len(v) > 8
                and normalize(v) not in md_norm
            ]
            if absent:
                print(f"Locale {locale} has {len(absent)} strings missing from {md_name}: {absent[:10]}")
                return 1
        print("All zh-HK and zh-CN content verified against index.zh-HK.md and index.zh-CN.md.")

    return 0


if __name__ == "__main__":
    sys.exit(main())
