import datetime
import gzip
import hashlib
import json
import re
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from collections import defaultdict
from pathlib import Path

import pypdf

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache"
SOURCES = json.loads((ROOT / "pipeline" / "sources.json").read_text())


def fetch(source):
    path = CACHE / "sources" / source["file"]
    if not path.exists() or hashlib.sha256(path.read_bytes()).hexdigest() != source["sha256"]:
        path.parent.mkdir(parents=True, exist_ok=True)
        request = urllib.request.Request(source["download"], headers={"User-Agent": "Mozilla/5.0"})
        data = urllib.request.urlopen(request, timeout=120).read()
        digest = hashlib.sha256(data).hexdigest()
        if digest != source["sha256"]:
            sys.exit(f"{source['id']}: downloaded file has sha256 {digest}, expected {source['sha256']}")
        path.write_bytes(data)
    return path


def okumura_tints(reader):
    lines = "\n".join(page.extract_text() or "" for page in reader.pages).split("\n")
    start = max(i for i, l in enumerate(lines) if l.startswith("Table A-IIa. Colorimetric values in SPIN"))
    end = max(i for i, l in enumerate(lines) if l.startswith("Table A-IIb. Colorimetric values in SPEX"))
    num = r"(\d+(?:\.\d+)?)"
    named = re.compile(r"^([A-Za-z][A-Za-z ()]+?)\s+(\d+)\s+" + r"\s+".join([num] * 4) + r"(?:\s+.*)?$")
    bare = re.compile(r"^(\d+)\s+" + r"\s+".join([num] * 4) + r"(?:\s+.*)?$")
    paints, current = {}, None
    for line in lines[start:end]:
        line = line.strip()
        m = named.match(line)
        if m and not line.startswith("Paint Name"):
            current = m.group(1).strip()
            values = m.groups()[2:6]
        elif current and bare.match(line):
            values = bare.match(line).groups()[1:5]
        else:
            continue
        c, L, C, h = (float(v) for v in values)
        paints.setdefault(current, []).append({"concentration": c / 100, "L": L, "C": C, "h": h})
    return paints


def okumura_recipes(reader):
    lines = "\n".join(page.extract_text() or "" for page in reader.pages).split("\n")
    start = max(i for i, l in enumerate(lines) if l.startswith("Table A-IV. Recipes of Secondary Mixtures"))
    row = re.compile(r"^(\d+)\s+([BYR])\+([BYR])\s+\((\d):(\d)\)\s+\[(\d+)% TiO2\]\s+" + r"\s+".join([r"(\d+(?:\.\d+)?)"] * 8) + r"\s*$")
    recipes = {}
    for line in lines[start:start + 40]:
        m = row.match(line.strip())
        if m:
            g = m.groups()
            weights = [float(v) for v in g[6:10]]
            total = sum(weights)
            recipes[int(g[0])] = {
                "label": f"{g[1]}+{g[2]} ({g[3]}:{g[4]}) with {g[5]}% white",
                "weights": dict(zip(["Titanium White", "Hansa Yellow Opaque", "Ultramarine Blue", "Pyrrole Red"], [w / total for w in weights])),
            }
    if len(recipes) != 27:
        sys.exit(f"expected 27 mixture recipes, parsed {len(recipes)}")
    return recipes


def transform(a, b):
    return [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2],
            a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]]


def stroked_segments(page):
    content = page.get_contents().get_data().decode("latin1")
    content = re.sub(r"BT.*?ET", " ", content, flags=re.S)
    tokens = re.findall(r"\[[^\]]*\]|/[^\s/\[\]()<>]+|[-+]?\d*\.\d+|[-+]?\d+|[A-Za-z*']+", content)
    operands, ctm, saved, colour, path, segments = [], [1, 0, 0, 1, 0, 0], [], (0, 0, 0), [], []
    current = start = None

    def device(x, y):
        return (x * ctm[0] + y * ctm[2] + ctm[4], x * ctm[1] + y * ctm[3] + ctm[5])

    for t in tokens:
        if re.match(r"^[-+]?(\d*\.\d+|\d+)$", t):
            operands.append(float(t))
            continue
        if t[0] in "[/":
            operands.append(t)
            continue
        if t == "q":
            saved.append((ctm[:], colour))
        elif t == "Q":
            ctm, colour = saved.pop()
        elif t == "cm":
            ctm = transform(operands[-6:], ctm)
        elif t == "m":
            current = start = device(*operands[-2:])
        elif t in ("l", "c"):
            p = device(*operands[-2:])
            path.append((current, p))
            current = p
        elif t == "h" and current and start:
            path.append((current, start))
        elif t in ("S", "s"):
            segments.extend({"a": a, "b": b, "colour": colour} for a, b in path)
            path = []
        elif t in ("f", "F", "f*", "B", "b", "n"):
            path = []
        elif t == "RG":
            colour = tuple(operands[-3:])
        elif t == "G":
            colour = (operands[-1],) * 3
        operands = []
    return segments


def arrows(segments):
    key = lambda p: (round(p[0], 2), round(p[1], 2))
    touching = defaultdict(list)
    for i, s in enumerate(segments):
        touching[key(s["a"])].append(i)
        touching[key(s["b"])].append(i)
    found = []
    for vertex, ids in touching.items():
        if len(ids) == 3:
            ends = [key(segments[i]["b"]) if key(segments[i]["a"]) == vertex else key(segments[i]["a"]) for i in ids]
            found.append((vertex, ends))
    return found


def okumura_mixtures(reader, spec):
    blue = [s for s in stroked_segments(reader.pages[spec["page"]]) if s["colour"] == (0.0, 0.0, 1.0)]
    split = spec["split_x"]
    axis = lambda v, ref: ref[2] + (v - ref[0]) * (ref[3] - ref[2]) / (ref[1] - ref[0])

    def project(segs, xref, yref):
        out = []
        for tip, ends in arrows(segs):
            t = (axis(tip[0], xref), axis(tip[1], yref))
            e = [(axis(x, xref), axis(y, yref)) for x, y in ends]
            out.append((t, e))
        return out

    ab = project([s for s in blue if max(s["a"][0], s["b"][0]) < split], spec["ab_x"], spec["ab_y"])
    al = project([s for s in blue if min(s["a"][0], s["b"][0]) > split], spec["aL_x"], spec["aL_y"])
    if len(ab) != 27 or len(al) != 27:
        sys.exit(f"expected 27 arrows per projection, found {len(ab)} and {len(al)}")
    ab.sort(key=lambda a: (round(a[0][0], 1), round(a[0][1], 1)))
    tails = [max(e, key=lambda p: (p[0] - t[0]) ** 2 + (p[1] - t[1]) ** 2) for t, e in ab]
    out = []
    for index, ((tip, _), tail) in enumerate(zip(ab, tails)):
        match = min(al, key=lambda a: abs(a[0][0] - tip[0]) + min(abs(p[0] - tail[0]) for p in a[1]))
        cost = abs(match[0][0] - tip[0]) + min(abs(p[0] - tail[0]) for p in match[1])
        if cost > 0.2:
            sys.exit(f"arrow {index}: projections disagree by {cost:.3f} in a*")
        tailL = min(match[1], key=lambda p: abs(p[0] - tail[0]) - 1e-3 * ((p[0] - match[0][0]) ** 2 + (p[1] - match[0][1]) ** 2))
        out.append({"arrow": index, "measured": [tailL[1], tail[0], tail[1]], "thesis_estimate": [match[0][1], tip[0], tip[1]]})
    by_arrow = {o["arrow"]: o for o in out}
    recipes = okumura_recipes(reader)
    mixtures = []
    for recipe in spec["recipes"]:
        o = by_arrow[recipe["arrow"]]
        mixtures.append({**recipe, **recipes[recipe["number"]], "measured_lab": o["measured"], "thesis_estimate_lab": o["thesis_estimate"]})
    if len({m["arrow"] for m in mixtures}) != 27:
        sys.exit("recipe-to-arrow assignment is not one-to-one")
    return mixtures


def golden(path):
    outer = zipfile.ZipFile(path)
    book = zipfile.ZipFile(outer.open(outer.namelist()[0]))
    ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    strings = ["".join(t.text or "" for t in si.iter("{%s}t" % ns["m"]))
               for si in ET.fromstring(book.read("xl/sharedStrings.xml")).findall("m:si", ns)]
    sheet = ET.fromstring(book.read("xl/worksheets/sheet1.xml"))
    rows = []
    for r in sheet.find("m:sheetData", ns).findall("m:row", ns):
        cells = {}
        for c in r.findall("m:c", ns):
            v = c.find("m:v", ns)
            if v is None:
                continue
            col = re.match(r"[A-Z]+", c.get("r")).group()
            cells[col] = strings[int(v.text)] if c.get("t") == "s" else float(v.text)
        rows.append(cells)

    def column(i):
        s = ""
        while True:
            s = chr(65 + i % 26) + s
            i = i // 26 - 1
            if i < 0:
                return s

    header = rows[1]
    wl_cols = [column(i) for i in range(6, 37)]
    if [int(header[c]) for c in wl_cols] != list(range(400, 701, 10)):
        sys.exit("Golden spreadsheet layout changed")
    paints = {}
    for r in rows[2:]:
        if "B" not in r:
            continue
        paints[r["B"].strip()] = {
            "product": int(r["A"]),
            "lab_d65_10": [r["C"], r["D"], r["E"]],
            "reflectance": [r[c] / 100 for c in wl_cols],
        }
    return paints


def polite_get(url, pages):
    request = urllib.request.Request(url, headers={"User-Agent": pages["user_agent"], "Accept-Encoding": "gzip"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                data = response.read()
                if response.headers.get("Content-Encoding") == "gzip":
                    data = gzip.decompress(data)
                return 200, data
        except urllib.error.HTTPError as e:
            if e.code in (404, 410):
                return e.code, b""
            wait = int(e.headers.get("Retry-After") or 0) or 30 * (attempt + 1)
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            wait = 30 * (attempt + 1)
        time.sleep(wait)
    sys.exit(f"{url}: no answer after 4 tries; run make again later and it will carry on where it stopped")


def page_record(url, status, html):
    if status != 200:
        return {"url": url, "status": status}
    m = re.search(rb'<script id="__NEXT_DATA__" type="application/json">(.*?)</script>', html, re.S)
    try:
        detail = json.loads(m.group(1))["props"]["pageProps"]["componentData"]["components"][0]["color_data"]["props"]["productDetail"]
    except (AttributeError, KeyError, IndexError, TypeError, json.JSONDecodeError):
        return {"url": url, "status": "unreadable"}
    colour = detail.get("colorData") or {}
    return {
        "url": url,
        "status": status,
        "number": detail.get("colorCode"),
        "name": detail.get("colorName"),
        "reference_sku": detail.get("referenceSKU"),
        "ready_mix": colour.get("isReadyMix"),
        "rgb": [colour.get("redValue"), colour.get("greenValue"), colour.get("blueValue")],
        "retrieved": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }


def product_bases(colours):
    pages = SOURCES["product_pages"]
    sitemap = CACHE / "sources" / pages["sitemap_file"]
    if not sitemap.exists():
        sitemap.parent.mkdir(parents=True, exist_ok=True)
        sitemap.write_bytes(polite_get(pages["sitemap"], pages)[1])
    slug = lambda s: re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")
    wanted = {slug(c["number"]): c["number"] for c in colours}
    urls = {}
    for loc in re.findall(r"<loc>([^<]+)</loc>", sitemap.read_text()):
        m = re.search(pages["page_pattern"], loc)
        if not m:
            continue
        words = m.group(1).split("-")
        for i in range(len(words)):
            number = wanted.get("-".join(words[i:]))
            if number:
                urls.setdefault(number, loc)
                break
    log = CACHE / "sources" / pages["cache_file"]
    done = {}
    if log.exists():
        for line in log.read_text().splitlines():
            try:
                r = json.loads(line)
            except json.JSONDecodeError:
                continue
            done[r["url"]] = r
    listed = list(urls.values())
    size = pages["sample_pages"] or len(listed)
    wanted_urls = [listed[i * len(listed) // size] for i in range(min(size, len(listed)))]
    todo = [u for u in wanted_urls if u not in done]
    if todo:
        print(f"reading {len(todo)} Benjamin Moore product pages one at a time, about {len(todo) * (pages['pause_seconds'] + 0.8) / 60:.0f} minutes; stopping is safe")
    with log.open("a") as out:
        for i, url in enumerate(todo):
            record = page_record(url, *polite_get(url, pages))
            out.write(json.dumps(record) + "\n")
            out.flush()
            done[url] = record
            if (i + 1) % 100 == 0:
                print(f"  {i + 1} of {len(todo)}")
            time.sleep(pages["pause_seconds"])
    bases = {}
    for number, url in urls.items():
        r = done.get(url)
        if not r:
            continue
        sku = r.get("reference_sku") or ""
        m = re.match(r"^([A-Z0-9]{4})(\d[A-Z]|\d\d)-", sku)
        if r["status"] == 200 and r["number"] == number and m:
            bases[number] = {"base": f"{m.group(1)}-{m.group(2)}", "reference_sku": sku, "page": url, "retrieved": r["retrieved"][:10]}
    return {"sample_pages": pages["sample_pages"], "listed": sorted(urls), "bases": bases}


def main():
    out = CACHE / "extracted"
    out.mkdir(parents=True, exist_ok=True)
    paths = {s["id"]: fetch(s) for s in SOURCES["downloads"]}
    (out / "bm_colors.json").write_bytes(paths["bm_colors"].read_bytes())
    colours = json.loads(paths["bm_colors"].read_text())
    (out / "bm_bases.json").write_text(json.dumps(product_bases(colours), indent=1))
    reader = pypdf.PdfReader(str(paths["okumura_thesis"]))
    spec = json.loads((ROOT / "pipeline" / "okumura_figure27.json").read_text())
    (out / "okumura_tints.json").write_text(json.dumps(okumura_tints(reader), indent=1))
    (out / "okumura_mixtures.json").write_text(json.dumps(okumura_mixtures(reader, spec), indent=1))
    (out / "golden.json").write_text(json.dumps(golden(paths["golden_spectra"]), indent=1))
    print("extracted to", out)


if __name__ == "__main__":
    main()
