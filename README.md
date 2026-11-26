# Paint mixing

Mix Benjamin Moore paints on screen the way the real cans would mix. [EXP: 2027-02-26]

- `index.html`: the mixing page. Open it in any browser; it needs no server and no internet. [EXP: 2027-02-26]
- `evidence.html` / `ACCOUNT.md`: how close the mixes are to real paint, how that was measured, and what it rests on. [EXP: 2027-02-26]

## Building the data

The paint list is built on your own machine from Benjamin Moore's published colours, because their terms allow personal use but not redistribution. It is never committed. [EXP: 2027-02-26]

Needs Python 3 with `pypdf` (`pip install pypdf`) and Node 18 or newer. Then run: [EXP: 2027-02-26]

```
make
```

This downloads the sources and checks them against fixed checksums. It then fits the pigment descriptions, works out a recipe for every catalogue paint, and rewrites `data/` and `ACCOUNT.md` with fresh accuracy figures. It uses three processor cores by default; set `PAINT_WORKERS` to change that. [EXP: 2027-02-26]

## Adding real formulas

Real formulas are the most valuable evidence. Add each one to `real_formulas` in `pipeline/facts.json` with its colour number, base (the base must be in `bases`, with figures from its safety data sheet), can size in ounces, and colorant lines as `[whole ounces, 32nds]`. Then run `make`. Every real formula is scored as a test case and is never used for fitting. [EXP: 2027-02-26]

## Layout

- `app/physics.js`: the only implementation of the physics (Kubelka–Munk, surface correction, colorimetry). The page and every pipeline script use it. [EXP: 2027-02-26]
- `pipeline/fetch.py`: downloads and extracts the sources listed in `pipeline/sources.json`. [EXP: 2027-02-26]
- `pipeline/build.js`: fits the pigments, chooses the estimated ones, and works out the catalogue recipes. [EXP: 2027-02-26]
- `pipeline/report.js`: measures accuracy and writes `data/` and `ACCOUNT.md`. [EXP: 2027-02-26]
- `pipeline/facts.json`: everything transcribed by hand from safety data sheets, formula sources and product pages, with where each came from. [EXP: 2027-02-26]
