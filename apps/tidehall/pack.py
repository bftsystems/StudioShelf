"""Build Tidehall's local, text-free product catalog from matched MTGJSON files."""
import collections
import gzip
import json
from pathlib import Path
import sys
from zipfile import ZipFile

source = Path(sys.argv[1])
raw = json.loads((source / "DeckList.json").read_bytes())
names, standard, commander = {}, set(), set()


def cards(items):
    counts = collections.Counter()
    for card in items:
        if card.get("side") in ("b", "c", "d", "e"):
            continue
        index = names.setdefault(card["name"], len(names))
        counts[index] += int(card.get("count", 1))
        for key, pool in [("standard", standard), ("commander", commander)]:
            if card.get("legalities", {}).get(key) == "Legal":
                pool.add(index)
    return [[i, n] for i, n in counts.items() if n > 0]


rows = []
sections = ["mainBoard", "commander", "sideBoard", "planes", "schemes", "tokens"]
with ZipFile(source / "AllDeckFiles.zip") as archive:
    for product in raw["data"]:
        filename = product["fileName"]
        doc = json.loads(archive.read("AllDeckFiles/" + filename + ".json"))
        if doc["meta"]["date"] != raw["meta"]["date"]:
            raise ValueError("Download both sources from the same MTGJSON release.")
        groups = [cards(doc["data"].get(section, [])) for section in sections]
        rows.append([filename, product["name"], product["code"], product["type"],
                     product.get("releaseDate", ""), *groups])
rows.sort(key=lambda row: row[4], reverse=True)
catalog = {
    "date": raw["meta"]["date"], "labels": list(names), "rows": rows,
    "standard": sorted(standard), "commander": sorted(commander),
}
content = json.dumps(catalog, ensure_ascii=False, separators=(",", ":")).encode()
Path(__file__).with_name("lists.bin").write_bytes(gzip.compress(content, compresslevel=9, mtime=0))
print(f'{len(rows)} products from {catalog["date"]}')
