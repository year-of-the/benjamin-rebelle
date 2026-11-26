const fs = require('fs');
const path = require('path');
const P = require('../app/physics.js');
const A = require('./artist-paints.js');
const C = require('./calibrate.js');

const ROOT = path.resolve(__dirname, '..');
const CACHE = path.join(ROOT, '.cache');
const EXTRACTED = path.join(CACHE, 'extracted');
const facts = JSON.parse(fs.readFileSync(path.join(__dirname, 'facts.json')));
const sources = JSON.parse(fs.readFileSync(path.join(__dirname, 'sources.json')));
const read = (f) => JSON.parse(fs.readFileSync(path.join(EXTRACTED, f)));
const { model, artist, strengths } = JSON.parse(fs.readFileSync(path.join(CACHE, 'model.json')));
const search = JSON.parse(fs.readFileSync(path.join(CACHE, 'search.json')));
const catalogue = JSON.parse(fs.readFileSync(path.join(CACHE, 'catalogue.json')));
const colours = read('bm_colors.json');
const byNumber = new Map(colours.map((c) => [c.number, c]));
const EXP = '[EXP: 2027-02-26]';
const meterSurface = artist.model.surface;
const THESIS_MEAN = 2.21;
const THESIS_WORST = [[2, 8.48], [3, 7.86], [1, 6.12], [4, 4.19], [10, 3.61], [8, 3.28]];

function percentile(sorted, q) {
  return sorted[Math.max(0, Math.ceil(q * sorted.length) - 1)];
}

function stats(values) {
  const s = [...values].sort((a, b) => a - b);
  return { n: s.length, median: percentile(s, 0.5), p90: percentile(s, 0.9), max: s[s.length - 1], mean: s.reduce((a, b) => a + b, 0) / s.length };
}

const f1 = (x) => x.toFixed(1);
const hexOf = (lab) => P.xyzSrgb(P.labXYZ(lab)).rgb;
const hexLab = (lab) => P.rgbHex(hexOf(lab));

function realWorld() {
  const golden = read('golden.json');
  const targetOf = (f) => P.hexLab(byNumber.get(f.number).hex);
  const sheetsOnly = C.modelWith(artist, golden, facts, search.choice, {});
  const loo = C.leaveOneColourOut(artist, golden, facts, search.choice, targetOf);
  return facts.real_formulas.map((r, i) => {
    const composition = P.recipeComposition(C.formulaRecipe(r));
    const first = P.predict(composition, sheetsOnly);
    const c = byNumber.get(r.number);
    const published = targetOf(r);
    const held = loo.find((x) => x.number === r.number && x.variant === (r.variant || ''));
    const foldModel = C.modelWith(artist, golden, facts, search.choice, held.strengths);
    return {
      ...r,
      composition,
      publishedHex: '#' + c.hex,
      sheetsHex: first.hex,
      sheetsDE: P.deltaE2000(first.lab, published),
      heldHex: held.predictedHex,
      heldDE: held.dE,
      foldModel,
    };
  });
}

function heldOutTints(tints, golden) {
  const bands = [[0.15, 0.25], [0.35, 0.45], [0.55, 0.65], [0.75, 0.85]];
  const errors = [];
  for (const [lo, hi] of bands) {
    const inBand = (t) => t.concentration > lo && t.concentration < hi;
    const fit = A.characterise(tints, golden, { exclude: (n, t) => inBand(t) });
    for (const n of fit.names) {
      for (const t of tints[n]) {
        if (!inBand(t)) continue;
        const lab = P.predict({ [n]: t.concentration, [A.WHITE]: 1 - t.concentration }, fit.model).lab;
        errors.push(P.deltaE2000(lab, P.lchLab(t.L, t.C, t.h)));
      }
    }
  }
  return errors;
}

function physics() {
  const mixtures = A.predictMixtures(artist.model, read('okumura_mixtures.json'));
  const tinted = mixtures.filter((m) => !/with 0% white/.test(m.label));
  const untinted = mixtures.filter((m) => /with 0% white/.test(m.label));
  return {
    mixtures,
    all: stats(mixtures.map((m) => m.dE)),
    tinted: stats(tinted.map((m) => m.dE)),
    untinted: stats(untinted.map((m) => m.dE)),
    thesis: stats(mixtures.map((m) => m.thesisDE)),
    training: stats(artist.errors.map((e) => e.dE)),
    heldOut: stats(heldOutTints(read('okumura_tints.json'), read('golden.json'))),
    readback: Math.max(Math.abs(stats(mixtures.map((m) => m.thesisDE)).mean - THESIS_MEAN), ...THESIS_WORST.map(([n, v]) => Math.abs(mixtures.find((m) => m.number === n).thesisDE - v))),
  };
}

function entriesByKey() {
  const unique = new Map();
  for (const e of catalogue.entries) {
    const key = e.colour.hex + '|' + e.result.chosen.base;
    if (!unique.has(key)) unique.set(key, e);
  }
  return [...unique.values()];
}

function recipeOf(r) {
  return P.recipeComposition({ base: r.base, colorants: r.colorants });
}

function internal() {
  const find = (num) => catalogue.entries.find((e) => e.colour.number === num).result.chosen;
  const partners = { 'OC-17': find('OC-17'), 'HC-154': find('HC-154') };
  const unique = entriesByKey();
  const out = {};
  for (const [pnum, partner] of Object.entries(partners)) {
    const mixLab = (r) => P.predict(P.pool([{ composition: recipeOf(r), amount: 1 }, { composition: recipeOf(partner), amount: 1 }]), model).lab;
    const sameBase = [];
    const anyBase = [];
    const byBase = {};
    for (const e of unique) {
      if (e.colour.number === pnum) continue;
      const chosen = e.result.chosen;
      const shown = mixLab(chosen);
      const spread = (alts) => alts.reduce((w, a) => Math.max(w, P.deltaE2000(mixLab(a), shown)), 0);
      const same = [...e.result.plausible, ...e.result.variants.filter((v) => !v.neighbour)];
      const s1 = spread(same);
      const s2 = Math.max(s1, spread(e.result.variants.filter((v) => v.neighbour)));
      sameBase.push(s1);
      anyBase.push(s2);
      (byBase[chosen.base] ||= []).push(s2);
    }
    out[pnum] = { all: stats(anyBase), sameBase: stats(sameBase), byBase: Object.fromEntries(Object.entries(byBase).sort().map(([b, v]) => [b, stats(v)])) };
  }
  return out;
}

function realMetamers(real) {
  const tg = real.filter((r) => r.number === 'HC-134');
  const dove = recipeOf(catalogue.entries.find((e) => e.colour.number === 'OC-17').result.chosen);
  const measure = (m) => {
    const alone = tg.map((r) => P.predict(r.composition, m).lab);
    const mixed = tg.map((r) => P.predict(P.pool([{ composition: r.composition, amount: 1 }, { composition: dove, amount: 1 }]), m).lab);
    return { alone: P.deltaE2000(alone[0], alone[1]), withDove: P.deltaE2000(mixed[0], mixed[1]) };
  };
  return { sheets: measure(C.modelWith(artist, read('golden.json'), facts, search.choice, {})), held: measure(tg[0].foldModel) };
}

function catalogueFit() {
  const unique = entriesByKey();
  const d = unique.map((e) => e.result.chosen.dE);
  const worst = unique.filter((e) => e.result.chosen.dE > 1).sort((a, b) => b.result.chosen.dE - a.result.chosen.dE);
  const bases = {};
  for (const e of catalogue.entries) bases[e.result.chosen.base] = (bases[e.result.chosen.base] || 0) + 1;
  const fromPage = catalogue.entries.filter((e) => e.baseFromPage).length;
  const lrvErr = unique.map((e) => {
    const lrv = P.predict(recipeOf(e.result.chosen), { ...model, surface: meterSurface }).lrv;
    return Math.abs(P.lrvL(lrv) - P.lrvL(e.colour.lrv));
  });
  const hexVsLrv = unique.map((e) => Math.abs(P.hexLab(e.colour.hex)[0] - P.lrvL(e.colour.lrv)));
  return { n: unique.length, records: catalogue.entries.length, dE: stats(d), within1: d.filter((v) => v <= 1).length, worst: worst.slice(0, 6), bases, fromPage, lrvErr: stats(lrvErr), hexVsLrvSame: stats(hexVsLrv) };
}

function baseCheck() {
  const rows = Object.entries(facts.product_page_bases).map(([num, pb]) => {
    const blind = catalogue.blind[num].chosen.base;
    const order = ['N548-1X', 'N548-2X', 'N548-3X', 'N548-4X'];
    return { num, actual: pb.base, blind, off: order.indexOf(blind) - order.indexOf(pb.base) };
  });
  return { n: rows.length, exact: rows.filter((r) => r.off === 0).length, one: rows.filter((r) => Math.abs(r.off) === 1).length, lighter: rows.filter((r) => r.off < 0).length, darker: rows.filter((r) => r.off > 0).length, rows };
}

function floor() {
  const d = colours.map((c) => Math.abs(P.hexLab(c.hex)[0] - P.lrvL(c.lrv)));
  const edge = colours.filter((c) => [c.r, c.g, c.b].some((v) => v === 0 || v === 255)).length;
  const signed = (lo, hi) => stats(colours.map((c) => [P.hexLab(c.hex)[0], P.lrvL(c.lrv)]).filter(([h]) => h >= lo && h < hi).map(([h, l]) => h - l));
  return { all: stats(d), edge, records: colours.length, dark: signed(0, 35), light: signed(70, 101) };
}

function pigmentList() {
  return Object.entries(model.materials).filter(([, m]) => m.kind === 'colorant').map(([id, m]) => `${id} ${m.name}: ${m.pigments.join(' + ')}`);
}

function table(header, rows) {
  return ['| ' + header.join(' | ') + ' |', '| ' + header.map(() => '---').join(' | ') + ' |', ...rows.map((r) => '| ' + r.join(' | ') + ' |')].join('\n');
}

function account(r) {
  const { real, phys, inner, metamer, cat, bases, fl } = r;
  const sheets = stats(real.map((x) => x.sheetsDE));
  const held = stats(real.map((x) => x.heldDE));
  const deep = inner['OC-17'].byBase['N548-4X'];
  const light = inner['OC-17'].byBase['N548-1X'];
  const k1 = search.choice.k1;
  const organic = ['M1', 'O1', 'R2', 'Y2', 'Y1'].map((id) => `${id} as ${model.materials[id].pigments.join('')}`).join(', ');
  const realRows = real.map((x) => [
    `${x.name} ${x.number}${x.variant ? ` (${x.variant.replace(' formula', '')})` : ''}`,
    `${x.product}, ${x.base}`,
    Object.entries(x.label).map(([id, [w, n]]) => `${id} ${w}x${n}`).join(', '),
    x.publishedHex,
    x.sheetsHex,
    f1(x.sheetsDE),
    x.heldHex,
    f1(x.heldDE),
  ]);
  const strengthText = Object.entries(strengths).map(([g, v]) => `${g} ×${v.toFixed(2)}`).join(', ');
  const physRows = phys.mixtures.map((m) => [m.label.replace('B+Y', 'Blue + Yellow').replace('Y+R', 'Yellow + Red').replace('R+B', 'Red + Blue'), hexLab(m.measured), hexLab(m.predicted), f1(m.dE), f1(m.thesisDE)]);
  const srcRows = [
    ...sources.downloads.map((s) => [s.title, s.page, s.retrieved]),
    ['Benjamin Moore safety data sheets for the 13 Gennex colorants and the bases above', 'media.benjaminmoore.com/WebServices/prod/assets/production/datasheets/', facts.retrieved],
    ['Benjamin Moore, Best Practices for Retail Color Matching with the Gennex system (2010)', facts.gennex_rules.source.split(', ').pop(), facts.retrieved],
    ["Benjamin Moore, Moore's COLORx manual (six real formulas in its screenshots)", 'https://media.benjaminmoore.com/RetailServices/prod/colorx/COLORx.pdf', facts.retrieved],
    ['Bristol View Homeowners Association colour list (one real formula, HC-184)', 'https://bristolview.org/paint-colors.shtml', facts.retrieved],
    ['Garaga garage-door Gennex formulas (how deep-base formulas are built; no colour data)', 'https://cmsgaraga.garaga.com/FAQ/BenjaminMooreCodes_ENG.pdf', facts.retrieved],
    [`Benjamin Moore product pages for ${bases.n} Regal Select Matte colours (which base each is made in)`, 'benjaminmoore.com/en-us/product/…', facts.retrieved],
    ['CIE 1931 2° observer and illuminant D65 tables (via the colour-science package)', 'https://www.colour-science.org', facts.retrieved],
  ];
  return `# How close is the mix on screen to the real paint?

Each Benjamin Moore paint here is described by what is in the can: a Regal Select Matte base plus Gennex colorants. Pouring paints together pools those ingredients, and the colour of the pool is worked out with the same light-scattering physics that paint companies use for colour matching (two-constant Kubelka–Munk with a surface correction, over 31 wavelengths). Almost nothing measured about real Benjamin Moore mixes has been published, so the evidence below is pieced together from what has been. It shows what each piece says and how far to trust it. ${EXP}

**What the numbers mean.** Differences are given in ΔE (CIE 2000). Below 1, most people cannot tell two swatches apart side by side. Around 2, a careful eye sees it side by side. Around 5 and up, they look like different paints. ${EXP}

## The short version

- **Real Benjamin Moore formulas:** only ${held.n} real formulas for catalogue colours could be found in published sources. With colorant strengths fitted to the others, the colour worked out from each formula lands a median of ${f1(held.median)} away from Benjamin Moore's published colour, and ${f1(held.max)} at worst. This is the only test against real Benjamin Moore paint, and it is small. ${EXP}
- **The physics on real mixtures:** on ${phys.all.n} measured mixtures of artist acrylics, the predictions land a median of ${f1(phys.all.median)} away; ${f1(phys.tinted.median)} for mixtures containing white, ${f1(phys.untinted.median)} for strong colours mixed without white. ${EXP}
- **Not knowing the real recipes:** mixed half and half with White Dove, half of the catalogue paints could land more than ${f1(inner['OC-17'].all.median)} away from what the page shows if their real recipe is a different plausible one, and one in ten more than ${f1(inner['OC-17'].all.p90)}. Most of that comes from not knowing which base each paint is made in. Where the base is known, the figures fall to ${f1(inner['OC-17'].sameBase.median)} and ${f1(inner['OC-17'].sameBase.p90)}. ${EXP}
- **The limit of the evidence:** Benjamin Moore's own on-screen colours and its light reflectance values disagree with each other by a median of ${f1(fl.all.median)} in lightness, so differences much below 1 cannot be checked at all. Your screen adds its own error on top. ${EXP}

## 1. Real Benjamin Moore formulas

Benjamin Moore's COLORx manual, written for its dealers, shows six real catalogue formulas in its screenshots. A homeowners' association colour list gives one more (HC-184). These seven are the only real formulas for catalogue colours that could be found in published sources. Each was scored twice against the colour Benjamin Moore publishes for that paint. ${EXP}

- **Safety sheets alone:** colorant strengths come from the middle of each ingredient range on Benjamin Moore's safety sheets, with no real formula used anywhere. Median ${f1(sheets.median)}, worst ${f1(sheets.max)}. That is clearly visible, so the strengths were then fitted to real formulas. ${EXP}
- **Strengths fitted to the other formulas:** each colour's formulas were set aside, the colorant strengths were fitted to the rest, and only then were the set-aside formulas worked out. Median ${f1(held.median)}, worst ${f1(held.max)}. The page uses strengths fitted to all seven: ${strengthText} (× the safety-sheet estimate). ${EXP}

${table(['Paint', 'Product and base', 'Formula (oz x 32nds)', 'Published', 'Safety sheets', 'ΔE', 'Fitted to others', 'ΔE'], realRows)}

Seven formulas are too few for a reliable typical figure or a 90th percentile, so every case is listed. Most strengths rest on one or two formulas. Y1 appears in none of them, so **Y1 is unmeasured**. None is in Regal Select Matte, the line the page uses, so **the Regal Select Matte bases are unmeasured**. The formulas date from 2007 to 2012 and may have been revised since. HC-184 is the worst in both scorings. Its list does not say what can size the formula is for (it was read as a gallon, COLORx's default), and nothing published can show whether the formula, its can size or the description of the colorants is at fault. ${EXP}

What this tests: how well the colorants are described, which matters for which base the page assumes and for how strongly deep paints tint. It matters less for mixing catalogue paints, because each of their recipes is fitted to the published colour. ${EXP}

The two real formulas for Tarrytown Green HC-134 are a natural check. Benjamin Moore makes the same published colour two different ways, so a perfect description would work them out to the same colour. With safety-sheet strengths they come out ${f1(metamer.sheets.alone)} apart. With strengths fitted to the other formulas they come out ${f1(metamer.held.alone)} apart, and ${f1(metamer.held.withDove)} apart when each is mixed half and half with White Dove. How far apart the two real mixes would land is unknown. ${EXP}

## 2. The physics on measured mixtures of real paint

Yoshio Okumura's 2005 RIT thesis measured 27 mixtures of three Golden artist acrylics (Hansa Yellow Opaque, Pyrrole Red, Ultramarine Blue), two at a time, with and without titanium white, along with each paint's tints in white. For this test, the paint descriptions were fitted **only** from the tint measurements and Golden's published spectra. The method was then fixed, and the 27 mixtures were predicted once and compared with the measurements. ${EXP}

| | Median | 9 in 10 within | Worst |
| --- | --- | --- | --- |
| All ${phys.all.n} mixtures | ${f1(phys.all.median)} | ${f1(phys.all.p90)} | ${f1(phys.all.max)} |
| ${phys.tinted.n} mixtures with white | ${f1(phys.tinted.median)} | ${f1(phys.tinted.p90)} | ${f1(phys.tinted.max)} |
| ${phys.untinted.n} mixtures without white | ${f1(phys.untinted.median)} | ${f1(phys.untinted.p90)} | ${f1(phys.untinted.max)} |
| The thesis's own predictions, which used full measured spectra | ${f1(phys.thesis.median)} | ${f1(phys.thesis.p90)} | ${f1(phys.thesis.max)} |

${EXP}

The worst cases are blue and yellow mixed without white. The thesis traces these to the yellow being slightly see-through in its test films, and its own predictions fail on the same mixtures. Held-out tints, meaning single paints in white at strengths left out of the fit, come out with a median of ${f1(phys.heldOut.median)} and a worst of ${f1(phys.heldOut.max)} (${phys.heldOut.n} tints). These are artist acrylics, not Benjamin Moore paint. They show how well this physics and this kind of data predict real mixing, not how well Benjamin Moore's colorants are described. ${EXP}

${table(['Mixture', 'Measured', 'Predicted', 'ΔE', 'Thesis ΔE'], physRows)}

The measured colours were read from the thesis's vector figure 27. The reading reproduces the thesis's published errors to within ${phys.readback.toFixed(2)}: its mean of 2.21 (here ${phys.thesis.mean.toFixed(2)}) and the six worst cases it names, 8.48 down to 3.28. ${EXP}

## 3. What not knowing the real recipes costs

Benjamin Moore does not publish recipes, so each catalogue paint gets one worked out to reproduce its published colour in its base. It is built the way the Gennex guidelines say real ones are: up to three colorants plus white, preferring oxides and black. Other plausible recipes give the same colour in the can but can mix differently. For every catalogue paint the page kept up to eight plausible recipes. For deep-base paints it also kept recipes with more or less total colorant, across the range seen in real deep-base formulas. Where the base was worked out rather than read from a product page, it also kept the recipe in the next base up or down, since that check gets the base wrong about ${Math.round((100 * (bases.n - bases.exact)) / bases.n)}% of the time. It then measured how far each mix could move from what the page shows. This is a measurement of the model against itself, not against real paint. ${EXP}

| Mixed half and half with | Half of paints could move more than | One in ten more than | Same, if the base were known | Base 1 paints (median) | Base 4 paints (median) |
| --- | --- | --- | --- | --- | --- |
| White Dove OC-17 | ${f1(inner['OC-17'].all.median)} | ${f1(inner['OC-17'].all.p90)} | ${f1(inner['OC-17'].sameBase.median)} and ${f1(inner['OC-17'].sameBase.p90)} | ${f1(light.median)} | ${f1(deep.median)} |
| Hale Navy HC-154 | ${f1(inner['HC-154'].all.median)} | ${f1(inner['HC-154'].all.p90)} | ${f1(inner['HC-154'].sameBase.median)} and ${f1(inner['HC-154'].sameBase.p90)} | ${f1(inner['HC-154'].byBase['N548-1X'].median)} | ${f1(inner['HC-154'].byBase['N548-4X'].median)} |

${EXP}

Two things drive this. How strongly a deep paint tints depends on how much colorant is really in it, which is not published. A light paint's covering power depends on which base it is made in, and that is known for only ${cat.fromPage} catalogue records. ${EXP}

## 4. The limit of the evidence

Across all ${fl.records} published colours, Benjamin Moore's on-screen colour and its light reflectance value (LRV) disagree by a median of ${f1(fl.all.median)} in lightness (L*). One in ten disagree by more than ${f1(fl.all.p90)}. The gap is systematic: dark colours are shown a median of ${f1(-fl.dark.median)} darker on screen than their LRV says, light ones ${f1(fl.light.median)} lighter. This is what you would expect if the on-screen colours leave out the shine off the paint's surface and the LRVs include it. The page matches the on-screen colours. Working the page's recipes back to LRVs with the shine included gives a median gap of ${f1(cat.lrvErr.median)} in lightness, against ${f1(cat.hexVsLrvSame.median)} between Benjamin Moore's own two figures. ${fl.edge} colours have a red, green or blue value at its limit (0 or 255), which means the true colour is more vivid than a screen can show. ${EXP}

## Also checked

- **Catalogue colours reproduced:** ${cat.within1} of ${cat.n} distinct colours get a recipe within 1 of their published colour (median ${cat.dE.median.toFixed(2)}). ${cat.n - cat.within1} cannot be matched that closely; the worst are ${cat.worst.slice(0, 3).map((e) => `${e.colour.name} ${e.colour.number} (${f1(e.result.chosen.dE)})`).join(', ')}. ${EXP}
- **Which base each paint is made in:** ${cat.fromPage} catalogue records take their base from Benjamin Moore's product pages. The rest are worked out as the base with the most white that can reach the colour with a normal amount of colorant. Checked blind against the ${bases.n} product pages, the worked-out base is right ${bases.exact} times and one base off ${bases.one} times (${bases.lighter} lighter, ${bases.darker} darker). ${EXP}
- **Your screen:** an uncalibrated screen can easily be several ΔE off. Everything above compares numbers, not what your screen shows. ${EXP}

## What was used

${table(['Source', 'Where', 'Retrieved'], srcRows)}

${EXP}

## What is grounded and what is estimated

Grounded in published information: ${EXP}

- the physics (Kubelka–Munk with Saunderson's surface correction, CIE colorimetry); ${EXP}
- which pigments are in B1, G1, R1, R3, S1, S2, W1 and Y3, and the ranges of how much, from Benjamin Moore's safety sheets; ${EXP}
- how much titanium white and filler each base contains, from its safety sheet; ${EXP}
- the published colour and LRV of every catalogue paint; ${EXP}
- ${cat.fromPage} catalogue records' bases (from product pages), the seven real formulas, and Benjamin Moore's rules for building formulas; ${EXP}
- the spectral shapes of the pigments, from RIT's measured tints and Golden's measured spectra of acrylics made with the same pigment types. ${EXP}

Estimated: ${EXP}

- the undisclosed organic pigments, chosen as whichever candidate lets the most catalogue colours be made: ${organic}; the phthalo blue in B1 is taken as ${model.materials.B1.pigments.join('')}; ${EXP}
- colorant strengths: they start from the middle of each safety-sheet range and assumed pigment loadings for the artist paints the spectra came from, then are fitted to the seven real formulas; ${EXP}
- how much the fillers scatter light, and how much shine the on-screen colours include (${k1 === 0 ? 'none' : k1}); ${EXP}
- every catalogue recipe, and the base of every paint without a product page; ${EXP}
- one product line (Regal Select Matte), one sheen, and a film thick enough to hide what is underneath. ${EXP}

Colorants as modelled: ${pigmentList().join('; ')}. ${EXP}

## Weak spots, plainly

- No mixture of real Benjamin Moore paint has ever been measured for this. The physics test uses artist acrylics. ${EXP}
- Only seven real formulas, none in Regal Select Matte. They are dated 2007 to 2012, so the colours may have been reformulated since. ${EXP}
- Benjamin Moore's undisclosed pigments are guesses that fit the catalogue, not facts. ${EXP}
- Golden's spectra are single coats of full-strength paint, and for strong pigments the deepest absorption is lost in the surface shine. The fit fills that in from the tints. ${EXP}
- The physics test's own worst case, strong blue and yellow without white, is ${f1(phys.untinted.max)}. Deep mixes without white deserve the least trust. ${EXP}

## What would make this stronger, cheapest first

1. The base each paint is made in. Benjamin Moore shows it on every colour's product page and on every can label (for example N548-4X). It was gathered here for only ${bases.n} colours, and it is the biggest single source of uncertainty in mixes. Adding more to \`product_page_bases\` in \`pipeline/facts.json\` shrinks it directly. ${EXP}
2. More real formulas for catalogue colours, ideally in Regal Select Matte: a Benjamin Moore dealer can print any of them, and a can label shows one. Each one becomes both a test case and more data for the colorant strengths. They can be added to \`pipeline/facts.json\`, and everything here is rebuilt from them. ${EXP}
3. A handheld colour meter reading of a few real mixes of Benjamin Moore paint, the only direct test of mixing. ${EXP}
4. RIT's measured spectra for the same pigments, which need the lab's permission. These would replace the spectral shapes estimated from Golden's data. ${EXP}

## How this was made

Everything above is produced by \`make\` in this folder. It downloads the sources (checked against fixed checksums), fits the paint descriptions, fits colorant strengths to the real formulas in \`pipeline/facts.json\`, works out the catalogue recipes, and writes this account with these numbers. The physics is one file, \`app/physics.js\`, used both by the page and by the scripts that produced these figures. ${EXP}
`;
}

function round(arr) {
  return Array.from(arr, (v) => Number(v.toPrecision(5)));
}

function writeApp() {
  const materials = Object.fromEntries(Object.entries(model.materials).map(([id, m]) => [id, { name: m.name, kind: m.kind, pigments: m.pigments, K: round(m.K), S: round(m.S) }]));
  const appModel = { surface: model.surface, materials, choice: search.choice };
  fs.writeFileSync(path.join(ROOT, 'data', 'model.js'), 'globalThis.PAINT_MODEL = ' + JSON.stringify(appModel) + ';\n');
  const paints = catalogue.entries.map((e) => ({
    number: e.colour.number,
    name: e.colour.name,
    hex: e.colour.hex,
    lrv: e.colour.lrv,
    base: e.result.chosen.base,
    baseFrom: e.baseFromPage ? 'product page' : 'worked out',
    recipe: Object.fromEntries(Object.entries(e.result.chosen.colorants).map(([k, v]) => [k, Number(v.toFixed(4))])),
    dE: Number(e.result.chosen.dE.toFixed(2)),
  }));
  fs.writeFileSync(path.join(ROOT, 'data', 'catalog.js'), 'globalThis.PAINT_CATALOG = ' + JSON.stringify({ paints }) + ';\n');
}

function main() {
  writeApp();
  const real = realWorld();
  const r = { real, phys: physics(), inner: internal(), metamer: realMetamers(real), cat: catalogueFit(), bases: baseCheck(), fl: floor() };
  for (const x of real) delete x.foldModel;
  const md = account(r);
  fs.writeFileSync(path.join(ROOT, 'ACCOUNT.md'), md);
  fs.writeFileSync(path.join(ROOT, 'data', 'evidence.js'), 'globalThis.PAINT_EVIDENCE = ' + JSON.stringify({ markdown: md }) + ';\n');
  fs.writeFileSync(path.join(CACHE, 'report.json'), JSON.stringify(r, null, 1));
  console.log(JSON.stringify({ realWorld: real.map((x) => [x.number, x.variant || '', x.publishedHex, x.sheetsHex, x.sheetsDE.toFixed(2), x.heldHex, x.heldDE.toFixed(2)]), metamer: r.metamer, physics: { all: r.phys.all, tinted: r.phys.tinted, untinted: r.phys.untinted, heldOut: r.phys.heldOut }, internal: r.inner['OC-17'].all, catalogue: { within1: r.cat.within1, n: r.cat.n }, bases: { exact: r.bases.exact, one: r.bases.one, n: r.bases.n } }, null, 1));
}

main();
