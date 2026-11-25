#!/usr/bin/env python3
"""Look up an English word without changing the Atlas.

Requires agent-browser and Chrome. Oxford supplies the English definition,
example, and pronunciation. Audio downloads are for local use where permitted.

Example: python3 tools/translate_word.py hello --audio-dir /tmp/stella-audio
"""

import argparse
import json
import shutil
import subprocess
import sys
from base64 import b64decode
from pathlib import Path
from urllib.parse import quote, urlencode
from uuid import uuid4


def browser(session, *args, timeout=12, stdin=None):
    try:
        return subprocess.run(
            ["agent-browser", "--session", session, *args],
            check=True,
            capture_output=True,
            input=stdin,
            text=True,
            timeout=timeout,
        ).stdout
    except subprocess.TimeoutExpired as exc:
        raise RuntimeError(f"Browser command '{args[0]}' timed out") from exc
    except subprocess.CalledProcessError as exc:
        # A failed command may contain user input in its URL.
        raise RuntimeError(f"Browser command '{args[0]}' failed") from exc


def oxford(session, word):
    slug = quote(word.lower().replace(" ", "-"), safe="")
    url = f"https://www.oxfordlearnersdictionaries.com/definition/english/{slug}?{urlencode({'q': word})}"
    no_entry = (
        "(document.title.includes('Did you spell it correctly?') && "
        "document.body?.textContent.includes('Word not found in the dictionary'))"
    )
    extract = """(() => {
            if (location.origin !== 'https://www.oxfordlearnersdictionaries.com') return null;
            const heading = document.querySelector('h1.headword');
            const entry = heading?.closest('.entry');
            const text = s => entry?.querySelector(s)?.textContent.trim() || null;
            const definition = entry?.querySelector('.sense .def');
            const audio = accent => {
                const src = entry?.querySelector(`.pron-${accent}[data-src-mp3]`)?.getAttribute('data-src-mp3');
                if (!src) return null;
                const url = new URL(src, location.href);
                return url.origin === 'https://www.oxfordlearnersdictionaries.com'
                    && url.pathname.startsWith(`/media/english/${accent}_pron/`)
                    && url.pathname.endsWith('.mp3') ? url.href : null;
            };
            const uk = audio('uk'), us = audio('us');
            return {
                word: heading?.textContent.trim() || null,
                no_entry: """ + no_entry + """,
                part_of_speech: text('.pos'),
                ipa_uk: text('.phons_br .phon'),
                ipa_us: text('.phons_n_am .phon'),
                definition_en: definition?.textContent.trim() || null,
                example: definition?.closest('.sense')?.querySelector('.examples .x')?.textContent.trim() || null,
                has_uk_audio: !!uk,
                has_us_audio: !!us,
                audio_urls: {uk, us},
            };
        })()"""
    # Wait for the entry markup, not for images, ads, or the full load event.
    # Leave time for session cleanup inside the dev server's 35-second budget.
    commands = [
        ["open"],
        ["eval", f"void setTimeout(() => location.assign({json.dumps(url)}), 0)"],
        ["wait", "--fn", "location.origin === 'https://www.oxfordlearnersdictionaries.com' && "
         "((document.querySelector('h1.headword') && document.querySelector('.entry .sense .def')) || "
         f"{no_entry})", "--timeout", "16000"],
        ["eval", extract],
    ]
    unavailable = {"url": url, "status": "unavailable"}
    try:
        results = json.loads(browser(session, "batch", "--json", "--bail", timeout=28, stdin=json.dumps(commands)))
        data = results[-1]["result"]["result"]
    except (RuntimeError, json.JSONDecodeError, IndexError, KeyError, TypeError):
        return unavailable
    if not isinstance(data, dict):
        return unavailable
    if data.pop("no_entry", False) or (data.get("word") and data["word"].casefold() != word.casefold()):
        return {"url": url, "status": "no_exact_entry"}
    if not data.get("word") or not data.get("definition_en"):
        return unavailable
    return {"url": url, "status": "ok", **data}


def download_audio(session, urls):
    if not urls:
        raise RuntimeError("Oxford has no word audio for this exact entry")
    script = """(async (urls) => Object.fromEntries(await Promise.all(Object.entries(urls).map(async ([accent, url]) => {
        const res = await fetch(url, {redirect: 'error', signal: AbortSignal.timeout(7000)});
        if (!res.ok || !res.headers.get('content-type')?.startsWith('audio/mpeg')) throw new Error('Audio unavailable');
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (!bytes.length || bytes.length > 262144) throw new Error('Unexpected audio size');
        return [accent, btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''))];
    }))))"""
    raw = json.loads(browser(session, "eval", f"{script}({json.dumps(urls)})"))
    files = {accent: b64decode(raw[accent], validate=True) for accent in urls}
    if any(not (data.startswith(b"ID3") or len(data) > 2 and data[0] == 255 and data[1] & 224 == 224) for data in files.values()):
        raise RuntimeError("Oxford returned an invalid MP3")
    return files


def save_audio(directory, word, files):
    directory.mkdir(parents=True, exist_ok=True)
    paths = {accent: directory / f"{word.lower().replace(' ', '-')}-{accent}.mp3" for accent in files}
    created = []
    try:
        for accent, path in paths.items():
            with path.open("xb") as output:
                created.append(path)
                output.write(files[accent])
    except OSError:
        for path in created:
            path.unlink(missing_ok=True)
        raise
    return {accent: str(path) for accent, path in paths.items()}


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0], epilog="The browser sends the word to Oxford. The result is in English.")
    parser.add_argument("word", help="English word or phrase")
    parser.add_argument("--audio-dir", type=Path, help="Save Oxford UK/US word MP3s locally, where permitted. Never overwrites files.")
    args = parser.parse_args()
    word = " ".join(args.word.split())
    if not (0 < len(word) <= 80 and any(c.isalpha() for c in word) and all(c.isalpha() or c in " -'’" for c in word)):
        parser.error("word must be an English word or phrase of 1–80 characters")
    if not shutil.which("agent-browser"):
        parser.error("agent-browser is required on PATH")

    session = f"stella-translate-{uuid4().hex}"
    try:
        entry = oxford(session, word)
        result = {"word": word, "oxford": entry}
        urls = {accent: url for accent, url in entry.get("audio_urls", {}).items() if url}
        files = download_audio(session, urls) if args.audio_dir else None
        example = entry.pop("example", None)
        if example:
            result.update(sentence=example, sentence_source=entry["url"])
        else:
            result["sentence_status"] = "no_example" if entry["status"] == "ok" else entry["status"]
        if files is not None:
            entry["audio_files"] = save_audio(args.audio_dir, word, files)
    except (RuntimeError, ValueError, OSError) as exc:
        print(f"Lookup failed: {exc}", file=sys.stderr)
        return 1
    finally:
        try:
            browser(session, "close", timeout=4)
        except RuntimeError:
            pass
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
