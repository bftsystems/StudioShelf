"""Build the offline numeric and categorical card index from Scryfall's JSONL feed.

Run from this directory after pack.py. Pipe the gzipped oracle_cards stream
to stdin. Only the explicitly selected fields below go into the web app.
"""
import gzip
import json
import sys
from pathlib import Path

target = Path(__file__).with_name("traits.bin")
fallback = {k: v for k, v in json.loads(gzip.decompress(target.read_bytes())).items()
            if v[6] != "Scryfall"}
cards = {}
def fields(f, card):
    kind, _, sub = str(f.get("type_line", "")).partition(" — ")
    stats = (str(f["power"]) + "/" + str(f["toughness"])
             if "power" in f and "toughness" in f else str(f.get("loyalty", f.get("defense", ""))))
    return [kind, f.get("mana_cost", ""), stats, "".join(f.get("colors", card.get("colors", []))), sub]

def pool(card,k):
    return {"legal":"L","banned":"B","restricted":"R","not_legal":"N"}.get(card.get("legalities",{}).get(k),"?")

def lines():
    stream=sys.stdin.buffer
    # Some HTTP clients already decompress a response with Content-Encoding.
    return gzip.GzipFile(fileobj=stream) if stream.peek(2)[:2]==b"\x1f\x8b" else stream

for line in lines():
    if not line.strip():
        continue
    card = json.loads(line)
    if card.get("object") != "card":
        continue
    name = card["name"]
    faces = card.get("card_faces") or [card]
    if not faces[0].get("type_line"):
        continue
    if name in cards and card.get("layout") in ["token","emblem","double_faced_token","art_series"]:
        continue
    front = fields(faces[0],card)
    printing = card.get("set","").upper()+" "+card.get("collector_number","")
    others = [[f.get("name",""), *fields(f,card)] for f in faces[1:] if f.get("name") and f.get("type_line")]
    cards[name] = [*front,printing.strip(),"Scryfall"," · ".join(card.get("keywords",[])),
                   card.get("cmc"),"".join(card.get("color_identity",[])),pool(card,"standard")+pool(card,"commander"),
                   card.get("rarity",""),others]
if len(cards)<25000 or "Island" not in cards:
    raise SystemExit("Incomplete Scryfall index")
print("Scryfall entries",len(cards),"extra faces",sum(bool(v[12]) for v in cards.values()))
print("Additional MTGJSON records",len(set(fallback)-set(cards)))
blob = json.dumps({**fallback,**cards},ensure_ascii=False,separators=(",",":")).encode()
target.write_bytes(gzip.compress(blob,compresslevel=9,mtime=0))
