#!/usr/bin/env python3
import argparse
import json
import os
import re
import subprocess
import sys
import urllib.parse
import urllib.request
from pathlib import Path

try:
    from bs4 import BeautifulSoup
except ImportError:
    BeautifulSoup = None

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data" / "reading"
INDEX_PATH = BASE_DIR / "public" / "atlas" / "index.json"

DATA_DIR.mkdir(parents=True, exist_ok=True)

def load_atlas_words():
    if not INDEX_PATH.exists():
        return {}
    with open(INDEX_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)
    return {w[1].lower(): w[0] for w in data.get("words", [])}

def fetch_with_agent_browser(url):
    cmd = ["agent-browser", "read", url]
    try:
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        if res.returncode == 0 and res.stdout.strip():
            return res.stdout
    except Exception:
        pass
    return None

def fetch_with_requests(url):
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        html = resp.read().decode("utf-8", errors="replace")
    if BeautifulSoup:
        soup = BeautifulSoup(html, "html.parser")
        for tag in soup(["script", "style", "nav", "footer", "header", "noscript"]):
            tag.decompose()
        title = soup.title.string.strip() if soup.title and soup.title.string else "Untitled"
        paragraphs = [p.get_text().strip() for p in soup.find_all("p") if len(p.get_text().strip()) > 40]
        return {"title": title, "paragraphs": paragraphs}
    return None

def parse_gutenberg_text(text):
    lines = text.splitlines()
    body_lines = []
    in_book = False
    for line in lines:
        if "*** START OF" in line or "***START OF" in line:
            in_book = True
            continue
        if "*** END OF" in line or "***END OF" in line:
            break
        if in_book:
            body_lines.append(line)
    content = "\n".join(body_lines if body_lines else lines)
    raw_paras = [p.strip() for p in re.split(r'\n\s*\n', content) if len(p.strip()) > 50]
    return raw_paras

def process_and_save(title, topic, cefr, paragraphs, source_url=""):
    words_dict = load_atlas_words()
    slug = re.sub(r'[^a-z0-9]+', '-', title.lower()).strip('-')[:40]
    passage_id = f"reading-{topic}-{slug}"
    full_text = " ".join(paragraphs)
    word_pattern = re.compile(r'\b[a-zA-Z]{3,}\b')
    tokens = set(w.lower() for w in word_pattern.findall(full_text))
    matched = [{"word": tok, "id": words_dict[tok]} for tok in sorted(tokens) if tok in words_dict]

    data = {
        "id": passage_id,
        "topic": topic,
        "topicName": topic.capitalize(),
        "title": title,
        "cefr": cefr,
        "paragraphs": paragraphs,
        "questions": [],
        "vocabulary": matched,
        "wordCount": len(full_text.split()),
        "source": source_url
    }

    json_path = DATA_DIR / f"{passage_id}.json"
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

    md_path = DATA_DIR / f"{passage_id}.md"
    with open(md_path, "w", encoding="utf-8") as f:
        f.write(f"# {title}\n\n")
        f.write(f"**Topic:** {topic.capitalize()} | **Level:** {cefr} | **Words:** {data['wordCount']}\n")
        if source_url:
            f.write(f"**Source:** {source_url}\n")
        f.write("\n## Reading Passage\n\n")
        for p in paragraphs:
            f.write(f"{p}\n\n")
        f.write("## Linked Stella Vocabulary\n\n")
        f.write(", ".join(f"[{m['word']}](#word/{m['id']})" for m in matched[:40]))
        f.write("\n")

    return json_path

def main():
    parser = argparse.ArgumentParser(description="Crawl reading passages for Stella")
    parser.add_argument("--url", help="Target URL to crawl")
    parser.add_argument("--gutenberg", type=int, help="Project Gutenberg book ID")
    parser.add_argument("--title", help="Custom passage title")
    parser.add_argument("--topic", default="general", help="Topic classification")
    parser.add_argument("--cefr", default="B2", help="CEFR proficiency level (B1/B2/C1)")
    args = parser.parse_args()

    if args.gutenberg:
        url = f"https://www.gutenberg.org/files/{args.gutenberg}/{args.gutenberg}-0.txt"
        print(f"Fetching Project Gutenberg text: {url}...")
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=30) as resp:
                text = resp.read().decode("utf-8", errors="replace")
            paras = parse_gutenberg_text(text)[:10]
            title = args.title or f"Gutenberg Extract #{args.gutenberg}"
            out = process_and_save(title, args.topic, args.cefr, paras, url)
            print(f"Saved: {out}")
        except Exception as e:
            print(f"Error fetching Gutenberg: {e}", file=sys.stderr)
            sys.exit(1)
        return

    if args.url:
        print(f"Fetching URL: {args.url}...")
        title = args.title
        paras = []
        browser_text = fetch_with_agent_browser(args.url)
        if browser_text:
            paras = [p.strip() for p in browser_text.splitlines() if len(p.strip()) > 50][:15]
            if not title:
                title = paras[0][:50] if paras else "Extracted Article"
        else:
            res = fetch_with_requests(args.url)
            if res:
                title = title or res["title"]
                paras = res["paragraphs"][:15]

        if not paras:
            print("Failed to extract paragraphs from URL.", file=sys.stderr)
            sys.exit(1)

        out = process_and_save(title or "Article", args.topic, args.cefr, paras, args.url)
        print(f"Saved: {out}")
        return

    print("Please specify --url or --gutenberg. Run with --help for details.")

if __name__ == "__main__":
    main()
