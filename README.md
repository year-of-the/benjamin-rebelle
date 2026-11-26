# Paint mixing

Mix Benjamin Moore paints on screen the way the real cans would mix. [EXP: 2027-02-26]

- `index.html`: the mixing page. Open it in any browser; it needs no server and no internet. A paint with a mark beside its number, such as "base guessed", has mixes that deserve less trust; the evidence page says what each mark means. [EXP: 2027-06-01]
- `evidence.html`: how close the mixes are to real paint, when to trust them less, and what that rests on. `make` writes it from the data, so its figures always match the paints the mixing page uses. [EXP: 2027-02-26]

## Building the data

The paint list and the evidence page are built on your own machine from Benjamin Moore's published colours and product pages, because their terms allow personal use but not redistribution. Nothing in `data/` is committed. [EXP: 2027-02-26]

Needs Python 3 with `pypdf` (`pip install pypdf`) and Node 18 or newer. Then run: [EXP: 2027-02-26]

```
make
```

The first run downloads the sources and checks them against fixed checksums. It also reads Benjamin Moore product pages, one at a time with a pause between, to learn which base each colour is made in. By default it reads a sample of pages spread across the catalogue (`sample_pages` in `pipeline/sources.json`) and guesses the other bases from the nearest colours it has read. Set `sample_pages` to `null` to read every page, about two hours the first time. Everything fetched is kept in `.cache`, so later runs fetch only pages they have not read, and stopping part-way is safe: the next run carries on. It then fits the pigment descriptions, works out a recipe for every catalogue paint and writes `data/`. It uses three processor cores by default; set `PAINT_WORKERS` to change that. [EXP: 2027-02-26]

## Adding real formulas

Real formulas are the most valuable evidence. Add each one to `real_formulas` in `pipeline/facts.json` with its colour number, base (the base must be in `bases`, with figures from its safety data sheet), can size in ounces (`null` if the source does not say, with `can_oz_read_as`), and colorant lines as `[whole ounces, 32nds]`. Then run `make`. The colorant strengths are fitted to all real formulas; the evidence page scores each formula with strengths fitted only to the other colours' formulas. [EXP: 2027-02-26]

## Layout

- `app/physics.js`: the only implementation of the physics (Kubelka–Munk, surface correction, recipe and mixing arithmetic, colorimetry). The page and every pipeline script use it. [EXP: 2027-02-26]
- `pipeline/fetch.py`: downloads and extracts the sources listed in `pipeline/sources.json`, and reads the product pages. [EXP: 2027-02-26]
- `pipeline/build.js`: fits the pigments and colorant strengths, chooses the estimated pigments, guesses the bases no product page gives, works out the catalogue recipes and writes `data/model.js` and `data/catalog.js`. [EXP: 2027-02-26]
- `pipeline/report.js`: measures accuracy using those same data files and writes `data/evidence.js`. [EXP: 2027-02-26]
- `pipeline/facts.json`: everything transcribed by hand from safety data sheets and formula sources, with where each came from. [EXP: 2027-02-26]
