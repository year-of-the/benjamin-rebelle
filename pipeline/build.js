const fs = require('fs');
const path = require('path');
const P = require('../app/physics.js');
const A = require('./artist-paints.js');
const G = require('./gennex.js');
const C = require('./calibrate.js');
const { runJobs } = require('./parallel.js');
const { lineBases, baseName } = require('./recipes.js');

const ROOT = path.resolve(__dirname, '..');
const CACHE = path.join(ROOT, '.cache');
const EXTRACTED = path.join(CACHE, 'extracted');
const reuse = process.argv.includes('--reuse');
const facts = JSON.parse(fs.readFileSync(path.join(__dirname, 'facts.json')));
const read = (f) => JSON.parse(fs.readFileSync(path.join(EXTRACTED, f)));
const log = (...a) => console.log(new Date().toISOString(), ...a);

const SURFACE_CANDIDATES = [0, 0.01, 0.02];
const NEIGHBOURS = 5;
const REACHED = 1.0;
const KEEP = 8;
const SENSITIVITY_EVERY = 12;
const PARTNERS = ['OC-17', 'HC-154'];
const DIFFERENT = 5;
const BASES = lineBases(facts);
const LIMITS = C.colorantLimits(facts);
const DEEP = LIMITS[C.baseType(BASES[BASES.length - 1])];
const DEEP_SCALES = [DEEP.min / DEEP.median, DEEP.max / DEEP.median];
const capOf = (base) => LIMITS[C.baseType(base)].max;

function cached(name, compute) {
  const file = path.join(CACHE, name);
  if (reuse && fs.existsSync(file)) return JSON.parse(fs.readFileSync(file));
  const value = compute();
  fs.writeFileSync(file, JSON.stringify(value));
  return value;
}

function plainModel(model) {
  return {
    surface: model.surface,
    materials: Object.fromEntries(Object.entries(model.materials).map(([k, m]) => [k, { ...m, K: Array.from(m.K), S: Array.from(m.S) }])),
  };
}

function publishedBases(colours) {
  const { bases: pages, listed, sample_pages: samplePages } = read('bm_bases.json');
  const known = {};
  const unmodelled = {};
  const unread = listed.filter((n) => !pages[n]);
  for (const c of colours) {
    const b = pages[c.number]?.base;
    if (!b) continue;
    if (BASES.includes(b)) known[c.number] = b;
    else unmodelled[c.number] = b;
  }
  return { known, unmodelled, pages, unread, samplePages };
}

function guessBases(colours, known) {
  const ref = colours.filter((c) => known[c.number]).map((c) => ({ number: c.number, hex: c.hex, lab: P.hexLab(c.hex), base: known[c.number] }));
  const vote = (lab, hex) => {
    const near = [];
    for (const r of ref) {
      if (r.hex === hex) continue;
      const d = P.deltaE2000(lab, r.lab);
      if (near.length < NEIGHBOURS || d < near[near.length - 1][0]) {
        near.push([d, r.base]);
        near.sort((a, b) => a[0] - b[0]);
        if (near.length > NEIGHBOURS) near.pop();
      }
    }
    const count = {};
    for (const [, b] of near) count[b] = (count[b] || 0) + 1;
    return Object.keys(count).sort((a, b) => count[b] - count[a] || near.findIndex((n) => n[1] === a) - near.findIndex((n) => n[1] === b))[0];
  };
  const guesses = {};
  for (const c of colours) if (!known[c.number]) guesses[c.number] = vote(P.hexLab(c.hex), null);
  const blind = Object.fromEntries(ref.map((r) => [r.number, vote(r.lab, r.hex)]));
  return { guesses, blind, neighbours: NEIGHBOURS };
}

function uniqueByHexBase(colours, baseOf) {
  const seen = new Map();
  for (const c of colours) {
    const base = baseOf(c);
    const key = c.hex + '|' + base;
    if (base && !seen.has(key)) seen.set(key, { hex: c.hex, base, lab: P.hexLab(c.hex) });
  }
  return [...seen.values()];
}

async function reachScore(artist, golden, choice, sample, targetOf) {
  const strengths = C.fitStrengths(artist, golden, facts, choice, facts.real_formulas, targetOf);
  const model = C.shippedModel(C.modelWith(artist, golden, facts, choice, strengths));
  const jobs = sample.map((c, i) => ({ id: i, task: 'reach', lab: c.lab, base: c.base, cap: capOf(c.base) }));
  const out = await runJobs(jobs, { model, facts, options: {} });
  const d = out.map((o) => o.dE);
  return { score: d.reduce((a, v) => a + Math.min(v, 3), 0) / d.length, reached: d.filter((v) => v <= REACHED).length, n: d.length };
}

async function searchChoices(artist, golden, colours, known, targetOf) {
  const heldOut = new Set(facts.real_formulas.map((r) => colours.find((c) => c.number === r.number).hex));
  const sample = uniqueByHexBase(colours.filter((c) => !heldOut.has(c.hex)), (c) => known[c.number])
    .filter((c) => Math.hypot(c.lab[1], c.lab[2]) >= 30 || c.lab[0] <= 30)
    .filter((_, i) => i % 2 === 0);
  const axes = { k1: SURFACE_CANDIDATES, ...G.CANDIDATES };
  const choice = Object.fromEntries(Object.entries(axes).map(([k, v]) => [k, v[0]]));
  const memoFile = path.join(CACHE, 'search-memo.json');
  const memo = new Map(reuse && fs.existsSync(memoFile) ? Object.entries(JSON.parse(fs.readFileSync(memoFile))) : []);
  const evaluate = async (c) => {
    const key = JSON.stringify(c);
    if (!memo.has(key)) {
      memo.set(key, await reachScore(artist, golden, c, sample, targetOf));
      fs.writeFileSync(memoFile, JSON.stringify(Object.fromEntries(memo)));
    }
    return memo.get(key);
  };
  let current = await evaluate(choice);
  const trail = [];
  for (let sweep = 0; sweep < 3; sweep++) {
    let changed = false;
    for (const [axis, options] of Object.entries(axes)) {
      if (options.length < 2) continue;
      for (const option of options) {
        if (option === choice[axis]) continue;
        const r = await evaluate({ ...choice, [axis]: option });
        trail.push({ axis, option, ...r });
        log('search', axis, option, r.score.toFixed(4), r.reached + '/' + r.n);
        if (r.score < current.score - 1e-4) {
          choice[axis] = option;
          current = r;
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
  return { choice, result: current, sample: sample.map((c) => c.hex + '|' + c.base), trail };
}

async function inferCatalogue(model, colours, known, guesses, blind) {
  const jobs = [];
  const index = new Map();
  const job = (c, base, extra) => {
    const key = c.hex + '|' + base + '|' + (extra.guessed ? 'g' : '') + (extra.lite ? 'l' : '');
    if (!index.has(key)) {
      index.set(key, jobs.length);
      jobs.push({ id: jobs.length, task: 'infer', lab: P.hexLab(c.hex), base, ...extra });
    }
    return index.get(key);
  };
  const entries = colours.map((c) => {
    const published = !!known[c.number];
    const base = known[c.number] || guesses[c.number];
    return { colour: c, base, published, job: job(c, base, { guessed: !published }) };
  });
  const wrong = colours.filter((c) => known[c.number] && blind[c.number] !== known[c.number]).map((c) => ({ number: c.number, base: blind[c.number], job: job(c, blind[c.number], { lite: true }) }));
  log('inferring', jobs.length, 'recipes');
  const out = await runJobs(jobs, { model, facts, options: { scales: DEEP_SCALES, keep: KEEP, reached: REACHED } }, 4);
  const byId = new Map(out.map((o) => [o.id, o]));
  return {
    entries: entries.map(({ job: id, ...e }) => ({ ...e, result: byId.get(id) })),
    wrongBase: Object.fromEntries(wrong.map(({ job: id, number }) => [number, byId.get(id).chosen])),
  };
}

async function strengthSensitivity(artist, golden, choice, loo, catalogue) {
  const unique = new Map();
  for (const e of catalogue.entries) if (e.published && !unique.has(e.colour.hex + '|' + e.base)) unique.set(e.colour.hex + '|' + e.base, e);
  const sample = [...unique.values()].filter((_, i) => i % SENSITIVITY_EVERY === 0);
  const partners = PARTNERS.map((n) => catalogue.entries.find((e) => e.colour.number === n));
  const targets = [...sample, ...partners];
  const runs = [];
  const byLeftOut = Object.fromEntries(loo.map((x) => [x.number, x.strengths]));
  for (const [leftOut, strengths] of Object.entries(byLeftOut)) {
    const model = C.shippedModel(C.modelWith(artist, golden, facts, choice, strengths));
    const jobs = targets.map((e, i) => ({ id: i, task: 'infer', lite: true, lab: P.hexLab(e.colour.hex), base: e.base }));
    const out = (await runJobs(jobs, { model, facts, options: {} })).sort((a, b) => a.id - b.id);
    runs.push({ leftOut, strengths, recipes: Object.fromEntries(targets.map((e, i) => [e.colour.number, out[i].chosen])) });
    log('strength check without', leftOut);
  }
  return { every: SENSITIVITY_EVERY, sample: sample.map((e) => e.colour.number), partners: PARTNERS, runs };
}

function recipeSpreads(model, catalogue) {
  const recipe = (r) => ({ base: r.base, colorants: r.colorants });
  const half = (a, b) => P.predict(P.mixRecipes([{ recipe: a, parts: 1 }, { recipe: b, parts: 1 }]), model).lab;
  const chosen = new Map(catalogue.entries.map((e) => [e.colour.number, e.result.chosen]));
  for (const e of catalogue.entries) {
    e.spread = {};
    for (const n of PARTNERS) {
      if (n === e.colour.number) continue;
      const partner = recipe(chosen.get(n));
      const shown = half(recipe(e.result.chosen), partner);
      const worst = (alts) => alts.reduce((w, a) => Math.max(w, P.deltaE2000(half(recipe(a), partner), shown)), 0);
      const own = e.result.variants.filter((v) => !v.neighbour);
      e.spread[n] = { inBase: worst([...e.result.plausible, ...own]), amount: worst(own.filter((v) => v.scale)), any: worst([...e.result.plausible, ...e.result.variants]) };
    }
  }
}

function uncertainBases(catalogue) {
  const byBase = {};
  for (const e of catalogue.entries) if (e.spread[PARTNERS[0]]) (byBase[e.result.chosen.base] ||= []).push(e.spread[PARTNERS[0]].inBase);
  const median = (v) => [...v].sort((a, b) => a - b)[v.length >> 1];
  return Object.fromEntries(Object.entries(byBase).filter(([, v]) => median(v) >= DIFFERENT).map(([b]) => [b, baseName(facts, b)]));
}

function writeApp(model, choice, catalogue) {
  const paints = catalogue.entries.map((e) => {
    const r = e.result.chosen;
    const p = { number: e.colour.number, name: e.colour.name, hex: e.colour.hex, base: r.base, recipe: r.colorants };
    if (!e.published) p.baseGuessed = true;
    if (r.dE > REACHED || r.total > capOf(r.base)) p.lessCertain = true;
    return p;
  });
  fs.mkdirSync(path.join(ROOT, 'data'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'data', 'model.js'), 'globalThis.PAINT_MODEL = ' + JSON.stringify({ ...model, choice }) + ';\n');
  fs.writeFileSync(path.join(ROOT, 'data', 'catalog.js'), 'globalThis.PAINT_CATALOG = ' + JSON.stringify({ paints, uncertainBases: uncertainBases(catalogue) }) + ';\n');
}

async function main() {
  const tints = read('okumura_tints.json');
  const golden = read('golden.json');
  const colours = read('bm_colors.json');
  const byNumber = new Map(colours.map((c) => [c.number, c]));
  const targetOf = (f) => P.hexLab(byNumber.get(f.number).hex);
  log('characterising artist paints');
  const artist = cached('artist.json', () => {
    const r = A.characterise(tints, golden, {});
    return { ...r, model: plainModel(r.model) };
  });
  const { known, unmodelled, pages, unread, samplePages } = publishedBases(colours);
  const guess = guessBases(colours, known);
  log('published bases', Object.keys(known).length, 'guessed', Object.keys(guess.guesses).length);
  log('searching estimated choices');
  const search = reuse && fs.existsSync(path.join(CACHE, 'search.json'))
    ? JSON.parse(fs.readFileSync(path.join(CACHE, 'search.json')))
    : await searchChoices(artist, golden, colours, known, targetOf);
  fs.writeFileSync(path.join(CACHE, 'search.json'), JSON.stringify(search));
  log('chosen', JSON.stringify(search.choice));
  const strengths = C.fitStrengths(artist, golden, facts, search.choice, facts.real_formulas, targetOf);
  const loo = C.leaveOneColourOut(artist, golden, facts, search.choice, targetOf);
  log('strengths from real formulas', JSON.stringify(strengths));
  const model = C.shippedModel(C.modelWith(artist, golden, facts, search.choice, strengths));
  const catalogue = await inferCatalogue(model, colours, known, guess.guesses, guess.blind);
  const sensitivity = await strengthSensitivity(artist, golden, search.choice, loo, catalogue);
  recipeSpreads(model, catalogue);
  writeApp(model, search.choice, catalogue);
  fs.writeFileSync(path.join(CACHE, 'catalogue.json'), JSON.stringify(catalogue));
  fs.writeFileSync(path.join(CACHE, 'model.json'), JSON.stringify({ artist, search, strengths, loo, limits: LIMITS, reached: REACHED, different: DIFFERENT, keep: KEEP, deepScales: DEEP_SCALES }));
  fs.writeFileSync(path.join(CACHE, 'bases.json'), JSON.stringify({ known, unmodelled, pages, unread, samplePages, ...guess }));
  fs.writeFileSync(path.join(CACHE, 'sensitivity.json'), JSON.stringify(sensitivity));
  log('done');
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
