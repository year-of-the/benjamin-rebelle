# Paint mixing

Mix Benjamin Moore paints on screen the way the real cans would mix. [EXP: 2027-02-26]

- `index.html`: the mixing page. Open it in any browser; it needs no server and no internet. A paint with a mark beside its number, such as "base guessed", has mixes that deserve less trust; the evidence page says what each mark means. [EXP: 2027-06-01]
- `evidence.html`: how close the mixes are to real paint, when to trust them less, and what that rests on. `make` writes it from the data, so its figures always match the paints the mixing page uses. [EXP: 2027-02-26]

## Painting

`canvas.html` is the painting canvas: open it in Safari or Chrome straight from this folder, with no server, after the paint list has been built. The window is the canvas at about life size; brushes and marks are true size. The painting is not kept when the page closes. [EXP: 2027-05-26]

- Paint by dragging with the mouse or trackpad. The brush turns to meet each stroke broadside, as a painter holds it; scrolling turns it away from that, for example edge-on to cut a line. A tablet pen's pressure presses the brush harder. [EXP: 2027-05-27]
- The tray holds the brushes (sash, flat, round), the open cans (type a name or number to open one; click a can to dip the brush in it again), Wipe (wipe the brush on the rim of the can: each wipe leaves 40% of its paint, so two or three wipes give a dry brush that catches only the tops of the weave), Rinse, the Fan and Fresh canvas (click twice). Each brush keeps its own paint, and paint it picks up off the canvas stays at its tip until it is laid down again. Mix opens the mixing page in a new tab. Once anything is painted, leaving or reloading the page asks first. [EXP: 2027-05-27]
- Press T to show frame timing, to check the painting stays fluid on your computer. [EXP: 2027-05-26]

### What the canvas rests on

Measured or published: [EXP: 2027-11-26]

- Volume solids 43%, a coat of 3.8 mil wet and 1.6 mil dry, touch-dry in 1 hour at 77 °F and 50% RH: the Regal Select Matte (N548) data sheet. The film dries at the rate that makes that coat touch-dry in that hour.
- Hiding: a white latex at 1.6 mil dry has a contrast ratio of 0.98 (Conley and Fasano, "Intrinsic Versus Applied Hiding", PCI Magazine, 2014). The paint model's one missing constant, scattering per micrometre of dry film, is worked out from the data at page load so the whitest base the catalogue uses (Base 1) hides exactly that much. [EXP: 2027-05-27]
- Wet edge: conventional water-borne paint keeps a wet edge for 2 to 6 minutes (Progress in Organic Coatings 48 (2003) 125–139), measured on a 3-mil drawdown (ASTM D7488). The canvas uses 4 minutes: paint stops being workable at the solids content a 3-mil film reaches in 4 minutes, so thin edges set sooner and thick paint later.

Estimates, worth replacing with measurements of Regal Select: [EXP: 2027-05-26]

- Flow: surface tension 0.025 N/m (Hester, Journal of Coatings Technology, 1997), slow-shear viscosity 20 Pa·s and yield stress 4 Pa. The yield stress is the paint's rested structure: latex paints rest above 1 Pa so they do not settle, and flat paints thickened with cellulose rebuild that structure within seconds of brushing, which is why they keep brush marks. On the canvas the streaks of one brushed coat do not level measurably in 30 seconds and dry to a relief of about 12 µm RMS. [EXP: 2027-05-27]
- Wet look: the binder scatters light while wet and clears as the last water leaves; one brushed coat of Hale Navy measures about 6 L* lighter wet than dry. Wet paint is glossy until the water falls below the level where the binder particles pack, and its sheen is the reflection of a broad light, so wet brush marks show as soft bands rather than glints. [EXP: 2027-05-27]
- The fan speeds evaporation 2.35 times (Penman's wind function at 2.5 m/s).
- One canvas cell is 0.22 mm, a MacBook's CSS pixel.
- The ground: one coat of Chantilly Lace (OC-65) at 1.6 mil dry over a plain-weave cotton duck with 0.75 mm mean thread pitch (warp a little finer than weft), threads that wander and thicken and thin along their length, and 70 µm relief; the raw cotton's colour is taken from the catalogue colour nearest unbleached cotton. If Chantilly Lace is missing from the paint list the canvas says so rather than showing another ground. [EXP: 2027-05-27]
- The brushes: sizes, bristle-clump spacing, how much paint they hold, the share of it at the tip (2.75%, refilled from the rest of the load), how a contact splits paint between brush and canvas, the streaks across a brush (about 1.2 mm apart), how far the paint is pushed into the weave, how far the bristles reach below the tops of the weave (6 µm at normal pressure, so a nearly empty brush touches only the high points), and how much paint a wipe leaves (40%). [EXP: 2027-05-27]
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
- `app/brush.js`: the brushes as bristle clumps, their movement, how they turn to the stroke, and dipping, wiping and rinsing. `app/canvas.js`: the canvas page. `app/search.js`: the paint search both pages use. [EXP: 2027-05-27]
- `pipeline/fetch.py`: downloads and extracts the sources listed in `pipeline/sources.json`, and reads the product pages. [EXP: 2027-02-26]
- `pipeline/build.js`: fits the pigments and colorant strengths, chooses the estimated pigments, guesses the bases no product page gives, works out the catalogue recipes and writes `data/model.js` and `data/catalog.js`. [EXP: 2027-02-26]
- `pipeline/report.js`: measures accuracy using those same data files and writes `data/evidence.js`. [EXP: 2027-02-26]
- `pipeline/facts.json`: everything transcribed by hand from safety data sheets and formula sources, with where each came from. [EXP: 2027-02-26]
