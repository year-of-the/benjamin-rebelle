const fs = require('fs');
const path = require('path');
const vm = require('vm');
const P = require('../app/physics.js');
const A = require('./artist-paints.js');
const C = require('./calibrate.js');
const G = require('./gennex.js');
const R = require('./recipes.js');

const ROOT = path.resolve(__dirname, '..');
const CACHE = path.join(ROOT, '.cache');
const EXTRACTED = path.join(CACHE, 'extracted');
const facts = JSON.parse(fs.readFileSync(path.join(__dirname, 'facts.json')));
const sources = JSON.parse(fs.readFileSync(path.join(__dirname, 'sources.json')));
const figure = JSON.parse(fs.readFileSync(path.join(__dirname, 'okumura_figure27.json')));
const read = (f) => JSON.parse(fs.readFileSync(path.join(EXTRACTED, f)));
const cache = (f) => JSON.parse(fs.readFileSync(path.join(CACHE, f)));

function shipped(file, name) {
  const context = {};
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'data', file), 'utf8'), context);
  return context[name];
}

const model = shipped('model.js', 'PAINT_MODEL');
const catalog = shipped('catalog.js', 'PAINT_CATALOG');
const { artist, search, loo, limits, reached, different, keep, strengths: shippedStrengths } = cache('model.json');
const catalogue = cache('catalogue.json');
const bases = cache('bases.json');
const sensitivity = cache('sensitivity.json');
const colours = read('bm_colors.json');
const golden = read('golden.json');
const byNumber = new Map(colours.map((c) => [c.number, c]));
const paintOf = new Map(catalog.paints.map((p) => [p.number, p]));
const BASES = R.lineBases(facts);
const lineName = R.lineName(facts);
const baseName = (b) => R.baseName(facts, b);
const unmarked = (p) => !p.baseGuessed && !p.lessCertain && !catalog.uncertainBases[p.base];
const colorantName = (id) => `${id} (${facts.colorants[id].name.replace(/ \((.*)\)$/, ', $1')})`;

function percentile(sorted, q) {
  return sorted[Math.max(0, Math.ceil(q * sorted.length) - 1)];
}

function stats(values) {
  const s = [...values].sort((a, b) => a - b);
  return { n: s.length, min: s[0], median: percentile(s, 0.5), p90: percentile(s, 0.9), max: s[s.length - 1], mean: s.reduce((a, b) => a + b, 0) / s.length };
}

const f1 = (x) => x.toFixed(1);
const pct = (a, b) => Math.round((100 * a) / b) + '%';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const labHex = (lab) => P.rgbHex(P.xyzSrgb(P.labXYZ(lab)).rgb);
const total = (recipe) => Object.values(recipe).reduce((a, b) => a + b, 0);
const recipeOf = (p) => ({ base: p.base, colorants: p.recipe });
const asRecipe = (r) => ({ base: r.base, colorants: r.colorants });
const half = (a, b, m = model) => P.predict(P.mixRecipes([{ recipe: a, parts: 1 }, { recipe: b, parts: 1 }]), m).lab;
const nameOf = (number) => `${byNumber.get(number).name} ${number}`;
const list = (items) => (items.length < 2 ? items.join('') : items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1]);
const numberKind = (n) => (n.match(/^[A-Z]+/) || [/^\d+-\d+$/.test(n) ? 'dashed' : 'plain'])[0];

function family(lab) {
  const [L, a, b] = lab;
  const chroma = Math.hypot(a, b);
  const h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  if (chroma < 8) return L >= 85 ? 'off-whites' : L < 40 ? 'deep greys' : 'greys';
  let hue;
  if (h < 45 || h >= 345) hue = L >= 70 ? 'pinks' : 'reds';
  else if (h < 75) hue = L < 55 ? 'browns' : 'oranges';
  else if (h < 105) hue = L < 60 ? 'olives' : 'yellows';
  else if (h < 170) hue = 'greens';
  else if (h < 235) hue = 'blue-greens';
  else if (h < 300) hue = 'blues';
  else hue = 'purples';
  const tone = L >= 88 ? 'palest ' : L < 40 && hue !== 'browns' ? 'deep ' : '';
  return tone + hue;
}

function describe(labs) {
  const count = {};
  for (const lab of labs) count[family(lab)] = (count[family(lab)] || 0) + 1;
  const ranked = Object.entries(count).sort((a, b) => b[1] - a[1]);
  const top = [];
  let covered = 0;
  for (const [name, n] of ranked) {
    if (covered >= labs.length / 2 || top.length === 3) break;
    top.push(name);
    covered += n;
  }
  return { names: top, share: covered / labs.length, text: covered >= labs.length / 2 ? list(top) : null };
}

function uniqueEntries(entries) {
  const seen = new Map();
  for (const e of entries) {
    const key = e.colour.hex + '|' + e.base;
    if (!seen.has(key)) seen.set(key, e);
  }
  return [...seen.values()];
}

function realWorld() {
  const targetOf = (f) => P.hexLab(byNumber.get(f.number).hex);
  const sheetsOnly = C.modelWith(artist, golden, facts, search.choice, {});
  const rows = facts.real_formulas.map((r) => {
    const composition = P.recipeComposition(C.formulaRecipe(r));
    const sheets = P.predict(composition, sheetsOnly);
    const held = loo.find((x) => x.number === r.number && x.variant === (r.variant || ''));
    return { ...r, publishedHex: '#' + byNumber.get(r.number).hex, sheetsDE: P.deltaE2000(sheets.lab, targetOf(r)), heldHex: held.predictedHex, heldDE: held.dE };
  });
  const groups = Object.entries(G.STRENGTH_GROUPS).map(([group, ids]) => ({
    group,
    colours: [...new Set(facts.real_formulas.filter((f) => Object.keys(f.label).some((id) => ids.includes(id))).map((f) => f.number))],
  }));
  const used = new Set(facts.real_formulas.flatMap((f) => Object.keys(f.label)));
  const unmeasured = Object.keys(facts.colorants).filter((id) => !used.has(id));
  const inLine = facts.real_formulas.filter((f) => BASES.includes(f.base)).length;
  const years = facts.real_formulas.filter((f) => f.revised).map((f) => Number(f.revised.slice(0, 4)));
  const unstated = facts.real_formulas.filter((f) => !f.can_oz).map((f) => {
    const at = (oz) => P.predict(P.recipeComposition(C.formulaRecipe(f, oz)), model).lab;
    return { number: f.number, readAs: f.can_oz_read_as, quartVsGallon: P.deltaE2000(at(32), at(128)) };
  });
  return { rows, groups, unmeasured, inLine, years, unstated, colourCount: new Set(rows.map((r) => r.number)).size };
}

function heldOutTints(tints) {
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
  const raw = read('okumura_mixtures.json');
  const mixtures = A.predictMixtures(artist.model, raw).map((m, i) => {
    const w = raw[i].weights;
    const white = Math.round(100 * w[A.WHITE]);
    const ratio = (m.label.match(/\((\d+:\d+)\)/) || [])[1];
    const names = Object.keys(w).filter((n) => n !== A.WHITE && w[n] > 0);
    return { ...m, white, names, title: `${names.join(' + ')} ${ratio}`, whiteText: white ? `${white}% white` : 'no white' };
  });
  const tints = read('okumura_tints.json');
  const hue = (n) => {
    const t = [...tints[n]].sort((a, b) => b.concentration - a.concentration)[0];
    return family(P.lchLab(t.L, t.C, t.h)).replace(/^(deep|palest) /, '').replace(/s$/, '');
  };
  const worst = [...mixtures].sort((a, b) => b.dE - a.dE)[0];
  const sameKind = (m) => m.names.join('+') === worst.names.join('+') && !m.white === !worst.white;
  const tinted = mixtures.filter((m) => m.white > 0);
  const untinted = mixtures.filter((m) => m.white === 0);
  const thesis = stats(mixtures.map((m) => m.thesisDE));
  const pub = figure.published_errors;
  return {
    mixtures,
    all: stats(mixtures.map((m) => m.dE)),
    tinted: stats(tinted.map((m) => m.dE)),
    untinted: stats(untinted.map((m) => m.dE)),
    worst,
    worstKind: { hues: worst.names.map(hue), white: worst.white, ...stats(mixtures.filter(sameKind).map((m) => m.dE)), others: stats(mixtures.filter((m) => !sameKind(m)).map((m) => m.dE)) },
    thesis,
    heldOut: stats(heldOutTints(tints)),
    readback: Math.max(Math.abs(thesis.mean - pub.mean), ...pub.worst.map(([n, v]) => Math.abs(mixtures.find((m) => m.number === n).thesisDE - v))),
    paints: [...new Set(mixtures.flatMap((m) => m.title.split(' + ').map((t) => t.replace(/ \d+:\d+$/, ''))))],
  };
}

function catalogueTest() {
  const sampled = new Set(search.sample);
  const tested = uniqueEntries(catalogue.entries.filter((e) => e.published)).filter((e) => !sampled.has(e.colour.hex + '|' + e.base));
  const rows = tested.map((e) => {
    const p = paintOf.get(e.colour.number);
    const target = P.hexLab(e.colour.hex);
    const dE = P.deltaE2000(P.predict(P.recipeComposition(recipeOf(p)), model).lab, target);
    const oz = total(p.recipe);
    const cap = limits[C.baseType(p.base)].max;
    return { number: p.number, base: p.base, lab: target, dE, oz, cap, near: dE <= reached, believable: oz <= cap };
  });
  const byBase = BASES.map((b) => {
    const r = rows.filter((x) => x.base === b);
    return { base: b, n: r.length, ok: r.filter((x) => x.near && x.believable).length, far: r.filter((x) => !x.near).length, heavy: r.filter((x) => x.near && !x.believable).length, cap: limits[C.baseType(b)].max, capN: limits[C.baseType(b)].n, medianOz: r.length ? stats(r.map((x) => x.oz)).median : 0 };
  });
  const far = rows.filter((x) => !x.near);
  const heavy = rows.filter((x) => x.near && !x.believable);
  return { n: rows.length, sampled: sampled.size, ok: rows.filter((x) => x.near && x.believable).length, byBase, far: { n: far.length, about: describe(far.map((x) => x.lab)), worst: [...far].sort((a, b) => b.dE - a.dE).slice(0, 3) }, heavy: { n: heavy.length, about: describe(heavy.map((x) => x.lab)), worst: [...heavy].sort((a, b) => b.oz / b.cap - a.oz / a.cap).slice(0, 3) } };
}

function baseGuess() {
  const order = (b) => BASES.indexOf(b);
  const known = Object.keys(bases.known);
  const rows = known.map((n) => ({ n, off: order(bases.blind[n]) - order(bases.known[n]) }));
  const wrong = rows.filter((r) => r.off !== 0);
  const dove = recipeOf(paintOf.get(sensitivity.partners[0]));
  const effect = wrong.filter((r) => r.n !== sensitivity.partners[0]).map((r) => {
    const shown = recipeOf(paintOf.get(r.n));
    return { number: r.n, dE: P.deltaE2000(half(asRecipe(catalogue.wrongBase[r.n]), dove), half(shown, dove)) };
  });
  const guessed = catalog.paints.filter((p) => p.baseGuessed);
  const unread = new Set(bases.unread);
  const noPage = guessed.filter((p) => !unread.has(p.number) && !bases.unmodelled[p.number]);
  const prefix = {};
  for (const p of noPage) (prefix[numberKind(p.number)] ||= { kind: numberKind(p.number), example: p.number, n: 0 }).n += 1;
  const kinds = {};
  for (const n of [...Object.keys(bases.pages), ...bases.unread]) {
    const k = (kinds[numberKind(n)] ||= { kind: numberKind(n), example: n, read: 0, n: 0 });
    k.n += 1;
    if (bases.pages[n]) k.read += 1;
  }
  const coverage = Object.values(kinds).sort((a, b) => b.read / b.n - a.read / a.n);
  const dates = Object.values(bases.pages).map((p) => p.retrieved).sort();
  const share = {};
  for (const n of known) share[bases.known[n]] = (share[bases.known[n]] || 0) + 1;
  return {
    published: known.length,
    unmodelled: Object.keys(bases.unmodelled).length,
    unmodelledBases: [...new Set(Object.values(bases.unmodelled))],
    guessed: guessed.length,
    unread: unread.size,
    read: Object.keys(bases.pages).length,
    samplePages: bases.samplePages,
    coverage,
    noPage: noPage.length,
    total: catalog.paints.length,
    neighbours: bases.neighbours,
    exact: rows.length - wrong.length,
    n: rows.length,
    oneOff: wrong.filter((r) => Math.abs(r.off) === 1).length,
    lighter: wrong.filter((r) => r.off < 0).length,
    darker: wrong.filter((r) => r.off > 0).length,
    effect: stats(effect.map((x) => x.dE)),
    worstEffect: [...effect].sort((a, b) => b.dE - a.dE).slice(0, 3),
    prefix: Object.values(prefix).sort((a, b) => b.n - a.n),
    dates: [dates[0], dates[dates.length - 1]],
    share,
  };
}

function recipeSpread() {
  const out = {};
  const entries = uniqueEntries(catalogue.entries);
  for (const n of sensitivity.partners) {
    const rows = entries.filter((e) => e.spread[n]).map((e) => ({ ...e.spread[n], e, p: paintOf.get(e.colour.number) }));
    const of = (list, k) => (list.length ? stats(list.map((r) => r[k])) : null);
    const published = rows.filter((r) => r.e.published);
    out[n] = {
      published: of(published, 'any'),
      guessed: of(rows.filter((r) => !r.e.published), 'any'),
      byBase: Object.fromEntries(BASES.map((b) => [b, of(published.filter((r) => r.e.base === b), 'any')]).filter(([, v]) => v)),
      unmarked: of(rows.filter((r) => unmarked(r.p)), 'inBase'),
      uncertain: Object.fromEntries(Object.keys(catalog.uncertainBases).map((b) => {
        const marked = rows.filter((r) => r.p.base === b);
        return [b, { ...of(marked, 'inBase'), amount: of(marked, 'amount').median }];
      })),
    };
  }
  return out;
}

function strengthSpread() {
  const runs = sensitivity.runs.map((run) => ({ ...run, model: C.shippedModel(C.modelWith(artist, golden, facts, search.choice, run.strengths)) }));
  const out = {};
  for (const partnerNumber of sensitivity.partners) {
    const shownPartner = recipeOf(paintOf.get(partnerNumber));
    const rows = sensitivity.sample.filter((n) => n !== partnerNumber).map((number) => {
      const shown = half(recipeOf(paintOf.get(number)), shownPartner);
      let worst = 0;
      let by = null;
      for (const run of runs) {
        const d = P.deltaE2000(half(asRecipe(run.recipes[number]), asRecipe(run.recipes[partnerNumber]), run.model), shown);
        if (d > worst) [worst, by] = [d, run.leftOut];
      }
      return { number, lab: P.hexLab(byNumber.get(number).hex), dE: worst, by };
    });
    const s = stats(rows.map((r) => r.dE));
    const top = rows.filter((r) => r.dE >= s.p90);
    const blame = {};
    for (const r of top) blame[r.by] = (blame[r.by] || 0) + 1;
    out[partnerNumber] = { ...s, about: describe(top.map((r) => r.lab)), worst: [...rows].sort((a, b) => b.dE - a.dE).slice(0, 3), blame: Object.entries(blame).sort((a, b) => b[1] - a[1])[0] };
  }
  const ranges = Object.keys(shippedStrengths).map((g) => {
    const v = sensitivity.runs.map((r) => r.strengths[g] ?? 1);
    return { group: g, value: shippedStrengths[g], lo: Math.min(...v), hi: Math.max(...v) };
  });
  return { out, ranges, n: sensitivity.sample.length, every: sensitivity.every, runs: runs.length };
}

function floor() {
  const d = colours.map((c) => Math.abs(P.hexLab(c.hex)[0] - P.lrvL(c.lrv)));
  const edge = colours.filter((c) => [c.r, c.g, c.b].some((v) => v === 0 || v === 255)).length;
  const signed = (lo, hi) => stats(colours.map((c) => [P.hexLab(c.hex)[0], P.lrvL(c.lrv)]).filter(([h]) => h >= lo && h < hi).map(([h, l]) => h - l));
  const meter = { ...model, surface: artist.model.surface };
  const pageLrv = stats(uniqueEntries(catalogue.entries).map((e) => Math.abs(P.lrvL(P.predict(P.recipeComposition(recipeOf(paintOf.get(e.colour.number))), meter).lrv) - P.lrvL(e.colour.lrv))));
  return { all: stats(d), edge, records: colours.length, dark: signed(0, 35), light: signed(70, 101), pageLrv };
}

function flags() {
  const less = catalog.paints.filter((p) => p.lessCertain);
  return { less: less.length, lessGuessed: less.filter((p) => p.baseGuessed).length, about: describe(less.map((p) => P.hexLab(p.hex))) };
}

function pair(a, b, caption) {
  return `<figure class="pair"><div class="two"><span style="background:${a}"></span><span style="background:${b}"></span></div><figcaption>${caption}</figcaption></figure>`;
}

function details(title, body) {
  return `<details><summary>${title}</summary>${body}</details>`;
}

function account(r) {
  const { real, phys, cat, guess, spread, strength, fl, flag } = r;
  const dove = sensitivity.partners[0];
  const navy = sensitivity.partners[1];
  const doveName = byNumber.get(dove).name;
  const held = stats(real.rows.map((x) => x.heldDE));
  const sheets = stats(real.rows.map((x) => x.sheetsDE));
  const worstReal = [...real.rows].sort((a, b) => b.heldDE - a.heldDE)[0];
  const sp = spread[dove];
  const st = strength.out[dove];
  const deepBase = BASES[BASES.length - 1];
  const wk = phys.worstKind;
  const thin = real.groups.filter((g) => g.colours.length > 0 && g.colours.length <= 2);
  const k1 = search.choice.k1;
  const undisclosed = (many) => Object.entries(facts.colorants).filter(([id, c]) => !c.pigments.length && (G.CANDIDATES[id].length > 1) === many).map(([id]) => `${colorantName(id)} as ${model.materials[id].pigments.join(' + ')}`);
  const disclosed = Object.entries(facts.colorants).filter(([, c]) => c.pigments.length).map(([id]) => id);
  const placeholder = BASES.filter((b) => !facts.bases[b].tio2_wt[1]);
  const pageDates = guess.dates[0] === guess.dates[1] ? guess.dates[0] : `${guess.dates[0]} to ${guess.dates[1]}`;

  const trust = [];
  if (guess.guessed) trust.push(`<li>a paint says <span class="doubt">base guessed</span>: the guess is right ${pct(guess.exact, guess.n)} of the time, and a wrong base moves its mixes about ${f1(guess.effect.median)}, up to ${f1(guess.effect.max)};</li>`);
  const lessNotes = [flag.about.text && `mostly ${flag.about.text}`, flag.lessGuessed && `for ${flag.lessGuessed} of the ${flag.less}, that base is a guess`].filter(Boolean);
  if (flag.less) trust.push(`<li>a paint says <span class="doubt">less certain</span>: the model cannot make its colour in the base it is given with a normal amount of colorant${lessNotes.length ? ` (${lessNotes.join('; ')})` : ''};</li>`);
  for (const [b, name] of Object.entries(catalog.uncertainBases)) {
    const u = sp.uncertain[b];
    trust.push(`<li>a paint says <span class="doubt">${esc(name)}</span>: its recipe is much less certain${u.amount >= u.median / 2 ? `, mostly because the colour of a ${esc(name)} paint does not show how much colorant it holds` : ''}, which could move its mixes about ${f1(u.median)}${u.median >= different ? ', a different paint' : ''};</li>`);
  }
  trust.push(`<li>you mix ${wk.white ? `${list(wk.hues)} with white` : `${list(wk.hues.map((h) => `strong ${h}`))} with no white`}: ${wk.n === 1 ? `the one such artist-paint mix was off by ${f1(wk.max)}` : `all ${wk.n} such artist-paint mixes were off by ${f1(wk.min)} to ${f1(wk.max)}`}${wk.others.max < wk.min ? `, and no other by more than ${f1(wk.others.max)}` : ''};</li>`);
  trust.push(`<li>the mix has ${st.about.text || 'the paints most sensitive to colorant strength'}: the colorant strengths rest on only ${real.rows.length} real formulas, which can move a mix up to ${f1(st.max)};</li>`);
  trust.push(`<li>your screen is not calibrated.</li>`);

  const short = `<section class="answer">
<p>No measurement of a real mix of Benjamin Moore paint was found, so no mix here has been checked against real paint. Below are the parts that could be measured; real mixes could be further off than any of them.</p>
<ul class="close">
<li><b>The physics,</b> on ${phys.all.n} measured mixes of artist acrylics: with white, half within ${f1(phys.tinted.median)}, 9 in 10 within ${f1(phys.tinted.p90)}; strong colours with no white, half within ${f1(phys.untinted.median)}, worst ${f1(phys.untinted.max)}.</li>
<li><b>The only ${real.rows.length} real Benjamin Moore formulas found,</b> worked out by this page: ${f1(held.min)} to ${f1(held.max)} from the colour Benjamin Moore publishes.</li>
<li><b>Not knowing each paint's exact recipe,</b> for a paint with no mark beside its number: a typical mix with ${doveName} could move by ${f1(sp.unmarked.median)}, 1 in 10 by over ${f1(sp.unmarked.p90)}.</li>
</ul>
<p class="scale">Under 1: hard to see side by side. 2: a careful eye sees it. ${different} and up: a different paint.</p>
<h2>Trust it less when</h2>
<ul class="trust">${trust.join('')}</ul>
</section>`;

  const physPairs = phys.mixtures.map((m) => pair(labHex(m.measured), labHex(m.predicted), `${esc(m.title)}, ${m.whiteText}: ${f1(m.dE)}`)).join('');
  const physBody = `<p>Yoshio Okumura's 2005 RIT thesis measured mixtures of ${list(phys.paints)}, two at a time, with and without titanium white, along with each paint's tints in white. The paint descriptions here were fitted only to the tints and to Golden's published spectra, then the mixtures were worked out once and compared. Left half of each pair: measured. Right half: worked out.</p>
<ul>
<li>All ${phys.all.n}: median ${f1(phys.all.median)}, 9 in 10 within ${f1(phys.all.p90)}, worst ${f1(phys.all.max)} (${esc(phys.worst.title)}, ${phys.worst.whiteText}).</li>
<li>${phys.tinted.n} with white: median ${f1(phys.tinted.median)}, worst ${f1(phys.tinted.max)}. ${phys.untinted.n} without: median ${f1(phys.untinted.median)}, worst ${f1(phys.untinted.max)}.</li>
<li>The thesis's own predictions, from full measured spectra: median ${f1(phys.thesis.median)}, worst ${f1(phys.thesis.max)}.</li>
<li>Single paints in white at strengths left out of the fit: median ${f1(phys.heldOut.median)}, worst ${f1(phys.heldOut.max)} (${phys.heldOut.n} tints).</li>
</ul>
<div class="pairs">${physPairs}</div>
<p>These are artist acrylics, not Benjamin Moore paint: they test the physics and this kind of data, not how Benjamin Moore's colorants are described. The measured colours were read from the thesis's figure 27; the reading reproduces the errors the thesis publishes to within ${phys.readback.toFixed(2)}.</p>`;

  const realPairs = real.rows.map((x) => pair(x.publishedHex, x.heldHex, `${esc(x.name)} ${x.number}${x.variant ? ` (${esc(x.variant.replace(' formula', ''))})` : ''}: ${f1(x.heldDE)}`)).join('');
  const groupText = real.groups.map((g) => `${g.group} ${g.colours.length}`).join(', ');
  const realBody = `<p>Only ${real.rows.length} real Benjamin Moore formulas for catalogue colours (${real.colourCount} colours) were found in published sources${real.inLine ? `, ${real.inLine} of them in ${lineName}` : `, none in ${lineName}, the line this page uses`}. Each was worked out from its formula and compared with the colour Benjamin Moore publishes. Left: published. Right: worked out with colorant strengths fitted to the other colours' formulas.</p>
<div class="pairs">${realPairs}</div>
<ul>
<li>With strengths fitted to the other colours, they land between ${f1(held.min)} and ${f1(held.max)} from the published colour, the worst being ${esc(worstReal.name)} ${worstReal.number}. With strengths straight from the safety sheets: between ${f1(sheets.min)} and ${f1(sheets.max)}.</li>
<li>The page uses strengths fitted to all ${real.rows.length}. How many colours each rests on: ${groupText}.${real.unmeasured.length ? ` ${list(real.unmeasured.map(colorantName))} ${real.unmeasured.length === 1 ? 'appears' : 'appear'} in none, so ${real.unmeasured.length === 1 ? 'it is' : 'they are'} untested.` : ''}</li>
${real.years.length ? `<li>The dated formulas run from ${Math.min(...real.years)} to ${Math.max(...real.years)}; colours may have been reformulated since.</li>` : ''}
${real.unstated.map((u) => `<li>${esc(nameOf(u.number))} does not state its can size and is read as ${u.readAs === 128 ? 'a gallon' : u.readAs + ' oz'}. Read as a quart instead, its worked-out colour moves by ${f1(u.quartVsGallon)}.</li>`).join('')}
</ul>
<p>With so few cases, every one is shown rather than a typical figure. This test is why a painter's own can-label formula is not offered for entry: it would show that can between ${f1(held.min)} and ${f1(held.max)} off its real colour.</p>`;

  const capText = cat.byBase.map((b) => `${baseName(b.base)} ${f1(b.cap)} oz per gallon (the most in ${b.capN} formula${b.capN === 1 ? '' : 's'})`).join('; ');
  const baseRows = cat.byBase.map((b) => `<li>${baseName(b.base)}: ${b.ok} of ${b.n} (${pct(b.ok, b.n)})${b.far ? `; ${b.far} cannot be matched` : ''}${b.heavy ? `; ${b.heavy} need too much colorant` : ''}.</li>`).join('');
  const catBody = `<p>Benjamin Moore publishes the base each colour is made in. If this model's bases and colorants were right, every colour should be reachable in its own base with no more colorant than real formulas put in that kind of base: ${capText}. Checked on the ${cat.n} distinct colours with a published base that were not used to choose anything in the model:</p>
<ul>
<li><b>${cat.ok} of ${cat.n} (${pct(cat.ok, cat.n)}) pass.</b></li>
${baseRows}
${cat.far.n ? `<li>${cat.far.n === 1 ? 'The one that cannot' : `The ${cat.far.n} that cannot`} be matched within ${f1(reached)}${cat.far.about.text ? ` ${cat.far.n === 1 ? 'is' : 'are mostly'} ${cat.far.about.text};` : ':'} the worst ${cat.far.n === 1 ? 'is' : 'are'} ${list(cat.far.worst.map((x) => `${esc(nameOf(x.number))} (${f1(x.dE)})`))}.</li>` : ''}
${cat.heavy.n ? `<li>${cat.heavy.n === 1 ? 'The one that needs' : `The ${cat.heavy.n} that need`} too much colorant${cat.heavy.about.text ? ` ${cat.heavy.n === 1 ? 'is' : 'are mostly'} ${cat.heavy.about.text};` : ':'} the worst ${cat.heavy.n === 1 ? 'is' : 'are'} ${list(cat.heavy.worst.map((x) => `${esc(nameOf(x.number))} (${f1(x.oz)} oz)`))}.</li>` : ''}
</ul>
<p>Paints that fail are marked <span class="doubt">less certain</span> on the mixing page.</p>`;

  const kindName = (k) => (k.kind === 'plain' ? 'with plain numbers' : k.kind === 'dashed' ? `numbered like ${k.example}` : `numbered ${k.kind}`);
  const prefixText = guess.prefix.slice(0, 4).map((k) => `${k.n} ${kindName(k)}`).join(', ');
  const [most, least] = [guess.coverage[0], guess.coverage[guess.coverage.length - 1]];
  const coverText = most.read / most.n - least.read / least.n < 0.2 ? `They cover ${pct(least.read, least.n)} to ${pct(most.read, most.n)} of each kind of colour number.` : `They cover ${pct(most.read, most.n)} of paints ${kindName(most)} but only ${pct(least.read, least.n)} of those ${kindName(least)}.`;
  const shareText = BASES.map((b) => `${baseName(b)} ${guess.share[b] || 0}`).join(', ');
  const baseBody = `<p>${guess.published} paints take their base from Benjamin Moore's ${lineName} product pages, read ${pageDates} (${shareText}).${guess.unmodelled ? ` ${guess.unmodelled} more pages name a base this model does not describe (${list(guess.unmodelledBases)}).` : ''}${guess.unread ? ` This build has read ${guess.read} of the ${guess.read + guess.unread} pages${guess.samplePages ? ` (a first build reads an even sample of ${guess.samplePages}, and every page read on this computer is kept)` : ''}. ${coverText}` : ''}${guess.noPage ? ` ${guess.noPage} have no ${lineName} page (${prefixText}).` : ''} The ${guess.guessed} paints without a published base get the base most of the ${guess.neighbours} nearest colours with a published base use.</p>
<ul>
<li>Tried blind on the ${guess.n} paints whose base is known, the guess is right ${guess.exact} times (${pct(guess.exact, guess.n)}) and one base off ${guess.oneOff} times (${guess.lighter} towards a whiter base, ${guess.darker} towards a deeper one).</li>
<li>Where it was wrong, mixing half and half with ${doveName} lands a median of ${f1(guess.effect.median)} away from the mix in the right base, 1 in 10 more than ${f1(guess.effect.p90)}, at most ${f1(guess.effect.max)} (${list(guess.worstEffect.map((x) => esc(nameOf(x.number))))}).</li>
</ul>`;

  const spreadRow = (n) => {
    const s = spread[n];
    return `<li>With ${esc(nameOf(n))}: half of paints could move more than ${f1(s.published.median)}, 1 in 10 more than ${f1(s.published.p90)}${s.guessed ? `; for paints whose base is guessed, ${f1(s.guessed.median)} and ${f1(s.guessed.p90)}` : ''}. By base: ${BASES.filter((b) => s.byBase[b]).map((b) => `${baseName(b)} ${f1(s.byBase[b].median)}`).join(', ')} (median).</li>`;
  };
  const spreadBody = `<p>Benjamin Moore does not publish recipes, so each paint gets one worked out to reproduce its published colour in its base, built the way Benjamin Moore's Gennex guidelines say real ones are. Other recipes give the same colour in the can but can mix differently. For each paint the build kept up to ${keep} other recipes that match within ${f1(reached)}; for ${baseName(deepBase)} it also kept recipes with as little and as much colorant as real deep-base formulas use (${f1(limits[C.baseType(deepBase)].min)} to ${f1(limits[C.baseType(deepBase)].max)} oz per gallon); for guessed bases, the recipe in the next base up and down. How far a half-and-half mix could move across them:</p>
<ul>${spreadRow(dove)}${spreadRow(navy)}</ul>
<p>This measures the model against itself, not against real paint.</p>`;

  const rangeText = strength.ranges.map((g) => `${g.group} ×${g.value.toFixed(2)} (${g.lo.toFixed(2)} to ${g.hi.toFixed(2)})`).join(', ');
  const strengthBody = `<p>The colorant strengths are fitted to the ${real.rows.length} real formulas${thin.length ? `, and ${list(thin.map((g) => g.group))} rest on ${thin.every((g) => g.colours.length === 1) ? 'one colour' : 'one or two colours'} each` : ''}. Refitting ${strength.runs} times, each time without one colour's formulas, moves the strengths as follows, each given as a multiple of the safety-sheet figure, then its range across the refits: ${rangeText}.</p>
<p>Every ${strength.every}th paint (${strength.n}) was then given a new recipe under each refit and mixed half and half with ${doveName}. The mix moves by a median of ${f1(st.median)}, 1 in 10 more than ${f1(st.p90)}, at most ${f1(st.max)} (${list(st.worst.map((x) => esc(nameOf(x.number))))}). ${st.about.text ? `The paints that move most are mostly ${st.about.text}` : 'The paints that move most are of every kind'}${st.blame ? `, and leaving out ${esc(nameOf(st.blame[0]))} moves the most of them` : ''}. With ${esc(nameOf(navy))}: median ${f1(strength.out[navy].median)}, 1 in 10 more than ${f1(strength.out[navy].p90)}, at most ${f1(strength.out[navy].max)}.</p>`;

  const floorBody = `<p>Across all ${fl.records} published colours, Benjamin Moore's on-screen colour and its light reflectance value (LRV) disagree by a median of ${f1(fl.all.median)} in lightness, 1 in 10 by more than ${f1(fl.all.p90)}. Dark colours are shown a median ${f1(Math.abs(fl.dark.median))} ${fl.dark.median < 0 ? 'darker' : 'lighter'} on screen than their LRV says, light ones ${f1(Math.abs(fl.light.median))} ${fl.light.median > 0 ? 'lighter' : 'darker'}${fl.dark.median < 0 && fl.light.median > 0 ? ", as if the on-screen colours leave out the shine off the paint's surface and the LRVs include it" : ''}. The page matches the on-screen colours. Its recipes, worked back to LRVs with the shine included, land a median ${f1(fl.pageLrv.median)} from the published LRV. Differences much below 1 cannot be checked at all. ${fl.edge} colours have a red, green or blue value at its limit, so their true colour is more vivid than a screen can show.</p>`;

  const groundBody = `<p><b>Taken from published information:</b></p>
<ul>
<li>The physics: two-constant Kubelka–Munk with a surface correction, over 31 wavelengths, and CIE colorimetry.</li>
<li>Which pigments are in ${list(disclosed)}, and roughly how much, from Benjamin Moore's safety sheets; how much titanium white and filler each base holds, from its safety sheet.</li>
<li>The colour and LRV of all ${fl.records} catalogue paints, and the base of ${guess.published}, from Benjamin Moore.</li>
<li>${real.rows.length} real formulas and Benjamin Moore's rules for building formulas.</li>
<li>The spectral shapes of the pigments, from measured artist acrylics made with the same kinds of pigment.</li>
</ul>
<p><b>Estimated:</b></p>
<ul>
<li>The pigments Benjamin Moore does not disclose, chosen from candidates as whichever lets the most catalogue colours be made in their own bases: ${undisclosed(true).join('; ')}; and the shade of the phthalo blue in B1, ${model.materials.B1.pigments.join('')}.${undisclosed(false).length ? ` Assumed with no alternative tried: ${undisclosed(false).join('; ')}.` : ''}</li>
<li>Colorant strengths, fitted to ${real.rows.length} real formulas; how much the fillers scatter; how much surface shine the on-screen colours include (${k1 === 0 ? 'none' : k1}).</li>
<li>Every recipe, and the base of ${guess.guessed} paints.</li>
<li>One product line (${lineName}) and one sheen.</li>
<li>How much light each paint absorbs and scatters is known only relative to each other, because every film in the data is treated as thick enough to hide what is beneath it.${placeholder.length ? ` ${list(placeholder.map(baseName))} has no white or coloured pigment on its safety sheet, so its own absorption is a placeholder.` : ''} Mixing needs only the ratio, but covering, layering and thin coats will need a real measurement of hiding.</li>
</ul>`;

  const stronger = [];
  if (guess.unread) stronger.push(`<li>Reading the other ${guess.unread} product pages, which takes the build about ${Math.ceil((guess.unread * (sources.product_pages.pause_seconds + 0.8)) / 60)} minutes, once (the README says how).</li>`);
  stronger.push(`<li>More real formulas for catalogue colours${real.inLine ? '' : `, ideally in ${lineName}`}: from can labels or a Benjamin Moore dealer's printout. Each becomes both a test case and more data for the colorant strengths.</li>`);
  if (guess.noPage) stronger.push(`<li>The base of the ${guess.noPage} paints with no ${lineName} page, which a can label shows.</li>`);
  stronger.push(`<li>Colour-meter readings of a few real mixes of Benjamin Moore paint: the only direct test of mixing.</li>`);
  stronger.push(`<li>A drawdown of each base and colorant over a black-and-white chart, which would pin down hiding for covering and layering.</li>`);
  stronger.push(`<li>RIT's measured spectra for the same pigments, which need the lab's permission.</li>`);

  const srcItems = [
    ...sources.downloads.map((s) => [s.title, s.page, s.retrieved]),
    [`${sources.product_pages.title} (${guess.published + guess.unmodelled} colours)`, sources.product_pages.page, pageDates],
    ['Benjamin Moore safety data sheets for the Gennex colorants and the bases', facts.sds_url.replace('{folder}/{code}_SDS_EN.pdf', ''), facts.retrieved],
    ['Benjamin Moore, Best Practices for Retail Color Matching with the Gennex system', facts.gennex_rules.source.split(', ').pop(), facts.retrieved],
    ...[...new Map(facts.real_formulas.map((f) => [f.source, f])).values()].map((f) => [`${f.source} (real formulas for ${list([...new Set(facts.real_formulas.filter((x) => x.source === f.source).map((x) => x.number))])})`, f.source_url, facts.retrieved]),
    [`Formula totals: ${facts.formula_totals_oz_per_gallon.source.replace(/, https?:\/\/\S+$/, '')}`, (facts.formula_totals_oz_per_gallon.source.match(/https?:\/\/\S+$/) || [''])[0], facts.retrieved],
  ];
  const srcBody = `<ul class="sources">${srcItems.map(([t, u, d]) => `<li>${esc(t)}${u ? `: <a href="${esc(u)}">${esc(u.replace(/^https?:\/\//, ''))}</a>` : ''} (read ${d})</li>`).join('')}</ul>
<p>Everything on this page is worked out by <code>make</code> from these sources, with the same physics file and the same paint data the mixing page uses.</p>`;

  return `<h1>How close is this to real paint?</h1>
${short}
<h2>The evidence</h2>
${details('Measured mixes of artist paint', physBody)}
${details('Real Benjamin Moore formulas', realBody)}
${details("Benjamin Moore's catalogue as a test", catBody)}
${details('Which base each paint is made in', baseBody)}
${details('What not knowing the recipes costs', spreadBody)}
${details('How much rests on the colorant strengths', strengthBody)}
${details('The limit of the evidence', floorBody)}
${details('What is taken from sources and what is estimated', groundBody)}
${details('What would make this stronger, cheapest first', `<ol>${stronger.join('')}</ol>`)}
${details('Sources', srcBody)}`;
}

function main() {
  const r = { real: realWorld(), phys: physics(), cat: catalogueTest(), guess: baseGuess(), spread: recipeSpread(), strength: strengthSpread(), fl: floor(), flag: flags() };
  const html = account(r);
  fs.writeFileSync(path.join(ROOT, 'data', 'evidence.js'), 'globalThis.PAINT_EVIDENCE = ' + JSON.stringify({ html }) + ';\n');
  delete r.phys.mixtures;
  fs.writeFileSync(path.join(CACHE, 'report.json'), JSON.stringify(r, null, 1));
  console.log(JSON.stringify({
    physics: { all: r.phys.all, tinted: r.phys.tinted, untinted: r.phys.untinted },
    realWorld: r.real.rows.map((x) => [x.number, x.variant || '', x.sheetsDE.toFixed(2), x.heldDE.toFixed(2)]),
    catalogue: { ok: r.cat.ok, n: r.cat.n, byBase: r.cat.byBase, far: r.cat.far.about, heavy: r.cat.heavy.about },
    bases: { published: r.guess.published, guessed: r.guess.guessed, exact: r.guess.exact, n: r.guess.n, effect: r.guess.effect },
    spread: r.spread,
    strength: Object.fromEntries(Object.entries(r.strength.out).map(([k, v]) => [k, { median: v.median, p90: v.p90, max: v.max, about: v.about.text }])),
    flags: r.flag,
  }, null, 1));
}

main();
