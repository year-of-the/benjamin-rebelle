# Paint mixing

Mix Benjamin Moore paints on screen the way the real cans would mix. [EXP: 2027-02-26]

- `index.html`: the mixing page. Open it in any browser; it needs no server and no internet. A paint with a mark beside its number, such as "base guessed", has mixes that deserve less trust; the evidence page says what each mark means. [EXP: 2027-06-01]
- `evidence.html`: how close the mixes are to real paint, when to trust them less, and what that rests on. `make` writes it from the data, so its figures always match the paints the mixing page uses. [EXP: 2027-02-26]

## Painting

`canvas.html` is the painting canvas: open it in Safari or Chrome straight from this folder, with no server, after the paint list has been built. The window is the canvas at about life size; brushes and marks are true size. The painting is not kept when the page closes. [EXP: 2027-05-26]

- Paint by dragging with the mouse or trackpad. Scrolling turns the brush. On a Force Touch trackpad in Safari, pressing harder presses the brush harder. [EXP: 2027-05-26]
- The tray holds the brushes (sash, flat, round), the open cans (type a name or number to open one; click a can to dip the brush in it again), Rinse, the Fan and Fresh canvas (click twice). Each brush keeps its own paint. [EXP: 2027-05-26]
- Press T to show frame timing, to check the painting stays fluid on your computer. [EXP: 2027-05-26]

### What the canvas rests on

Measured or published: [EXP: 2027-11-26]

- Volume solids 43%, a coat of 3.8 mil wet and 1.6 mil dry, touch-dry in 1 hour at 77 °F and 50% RH: the Regal Select Matte (N548) data sheet. The film dries at the rate that makes that coat touch-dry in that hour.
- Hiding: a white latex at 1.6 mil dry has a contrast ratio of 0.98 (Conley and Fasano, "Intrinsic Versus Applied Hiding", PCI Magazine, 2014). The paint model's one missing constant, scattering per micrometre of dry film, is worked out from the data at page load so Base 1 white hides exactly that much.
- Wet edge: conventional water-borne paint keeps a wet edge for 2 to 6 minutes (Progress in Organic Coatings 48 (2003) 125–139), measured on a 3-mil drawdown (ASTM D7488). The canvas uses 4 minutes: paint stops being workable at the solids content a 3-mil film reaches in 4 minutes, so thin edges set sooner and thick paint later.

Estimates, worth replacing with measurements of Regal Select: [EXP: 2027-05-26]

- Flow: surface tension 0.025 N/m (Hester, Journal of Coatings Technology, 1997), slow-shear viscosity 20 Pa·s and yield stress 0.35 Pa, chosen within published ranges for latex paint so marks at the bristle-clump scale (about 2.5 mm) stay and marks under about 1 mm soften within seconds.
- Wet look: the binder scatters light while wet and clears as the last water leaves; its strength makes a deep navy look about 5 L* lighter wet. Wet paint is glossy until the water falls below the level where the binder particles pack.
- The fan speeds evaporation 2.35 times (Penman's wind function at 2.5 m/s).
- One canvas cell is 0.22 mm, a MacBook's CSS pixel.
- The ground: one coat of Chantilly Lace (OC-65) at 1.6 mil dry over a cotton duck weave with 0.75 mm thread pitch and 70 µm relief; the raw cotton's colour is taken from the catalogue colour nearest unbleached cotton.
- The brushes: sizes, bristle-clump spacing, how much paint they hold, how much they release, how deep the bristles reach and how evenly a contact splits paint between brush and canvas.
- The light: from the upper left at 35°.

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

- `app/physics.js`: the only implementation of the optics (Kubelka–Munk for opaque and finite coats, surface correction, recipe and mixing arithmetic, colorimetry, the hiding calibration and the canvas's sampled wavelengths and colour weights). The pages and every pipeline script use it; the canvas's shaders take its coat and surface formulas from it. [EXP: 2027-05-26]
- `app/film.js`: the canvas's paint film on WebGL 2: laying and lifting paint, flow, drying and drawing, with the latex and brush constants. [EXP: 2027-05-26]
- `app/brush.js`: the brushes as bristle clumps, their movement and their paint. `app/canvas.js`: the canvas page. `app/search.js`: the paint search both pages use. [EXP: 2027-05-26]
- `pipeline/fetch.py`: downloads and extracts the sources listed in `pipeline/sources.json`, and reads the product pages. [EXP: 2027-02-26]
- `pipeline/build.js`: fits the pigments and colorant strengths, chooses the estimated pigments, guesses the bases no product page gives, works out the catalogue recipes and writes `data/model.js` and `data/catalog.js`. [EXP: 2027-02-26]
- `pipeline/report.js`: measures accuracy using those same data files and writes `data/evidence.js`. [EXP: 2027-02-26]
- `pipeline/facts.json`: everything transcribed by hand from safety data sheets and formula sources, with where each came from. [EXP: 2027-02-26]
