"""Copy each entry's part of speech and Vietnamese word into index.json, as check-atlas.mjs expects."""
import json
from pathlib import Path

ATLAS = Path(__file__).resolve().parent.parent / "public/atlas"
index = json.loads((ATLAS / "index.json").read_text(encoding="utf-8"))
gloss = {
    e["id"]: f'{e["senses"][0]["pos"]} {e["vi_word"]}'
    for p in (ATLAS / "entries").glob("*.json")
    for e in json.loads(p.read_text(encoding="utf-8"))
}
for row in index["words"]:
    row[2] = gloss[row[0]]
(ATLAS / "index.json").write_text(json.dumps(index, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
