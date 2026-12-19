#!/usr/bin/env python3
"""Re-pins every local script and stylesheet in the site's HTML files after an edit.

    python3 tools/sri.py          # rewrite ?v= and integrity= in place
    python3 tools/sri.py --check  # exit 1 if anything is stale (used in CI)

?v= is the first 10 hex digits of the file's SHA-256 (so browsers fetch a changed file, not a cached one);
integrity= is its SHA-384, so the page refuses a file that was changed anywhere else.
"""
import base64, hashlib, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
TAG = re.compile(r'(?P<attr>src|href)="(?P<path>[^"?#:]+)\?v=(?P<v>[0-9a-f]+)"(?P<mid>[^>]*?)integrity="(?P<sri>sha384-[^"]+)"')


def pin(html_path, check):
    text = html_path.read_text(encoding="utf-8")
    stale = []

    def fix(m):
        f = (html_path.parent / m["path"]).resolve()
        data = f.read_bytes()
        v = hashlib.sha256(data).hexdigest()[:10]
        sri = "sha384-" + base64.b64encode(hashlib.sha384(data).digest()).decode()
        if v != m["v"] or sri != m["sri"]:
            stale.append(m["path"])
        return f'{m["attr"]}="{m["path"]}?v={v}"{m["mid"]}integrity="{sri}"'

    new = TAG.sub(fix, text)
    if not check and new != text:
        html_path.write_text(new, encoding="utf-8")
    return stale


def main():
    check = "--check" in sys.argv
    stale = []
    for p in sorted(ROOT.glob("*.html")) + sorted((ROOT / "licenses").glob("*.html")):
        stale += [f"{p.name}: {s}" for s in pin(p, check)]
    if stale:
        print(("stale: " if check else "re-pinned: ") + ", ".join(stale))
    if check and stale:
        sys.exit(1)


if __name__ == "__main__":
    main()
