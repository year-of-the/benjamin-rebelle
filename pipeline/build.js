const fs = require('fs');
const path = require('path');
const P = require('../app/physics.js');
const A = require('./artist-paints.js');
const G = require('./gennex.js');
const { runJobs } = require('./parallel.js');
const { BASES } = require('./recipes.js');
const { fitStrengths } = require('./calibrate.js');

const ROOT = path.resolve(__dirname, '..');
const CACHE = path.join(ROOT, '.cache');
const EXTRACTED = path.join(CACHE, 'extracted');
const reuse = process.argv.includes('--reuse');
const facts = JSON.parse(fs.readFileSync(path.join(__dirname, 'facts.json')));
const read = (f) => JSON.parse(fs.readFileSync(path.join(EXTRACTED, f)));
const log = (...a) => console.log(new Date().toISOString(), ...a);

const SURFACE_CANDIDATES = [0, 0.01, 0.02];
const CAPS = { 'N548-1X': 6, 'N548-2X': 12.6, 'N548-3X': 13.6 };
const DEEP_SCALES = [9.5 / 15.13, 17.88 / 15.13];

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

function uniqueColours(colours) {
  const byHex = new Map();
  for (const c of colours) if (!byHex.has(c.hex)) byHex.set(c.hex, { hex: c.hex, lab: P.hexLab(c.hex) });
  return [...byHex.values()];
}

async function reachScore(artist, golden, choice, sample) {
  const model = G.build(artist, golden, facts, choice);
  model.surface = { k1: choice.k1, k2: model.surface.k2 };
  const jobs = sample.map((c, i) => ({ id: i, task: 'reach', lab: c.lab }));
  const out = await runJobs(jobs, { model: plainModel(model), facts, options: {} });
  const d = out.map((o) => o.dE);
  return { score: d.reduce((a, v) => a + Math.min(v, 3), 0) / d.length, reached: d.filter((v) => v <= 1).length, n: d.length };
}

async function searchChoices(artist, golden, colours) {
  const heldOut = new Set(facts.real_formulas.map((r) => colours.find((c) => c.number === r.number).hex));
  const sample = uniqueColours(colours.filter((c) => !heldOut.has(c.hex))).filter((c) => Math.hypot(c.lab[1], c.lab[2]) >= 30 || c.lab[0] <= 30).filter((_, i) => i % 2 === 0);
  const axes = { k1: SURFACE_CANDIDATES, ...G.CANDIDATES };
  const choice = Object.fromEntries(Object.entries(axes).map(([k, v]) => [k, v[0]]));
  const memoFile = path.join(CACHE, 'search-memo.json');
  const memo = new Map(reuse && fs.existsSync(memoFile) ? Object.entries(JSON.parse(fs.readFileSync(memoFile))) : []);
  const evaluate = async (c) => {
    const key = JSON.stringify(c);
    if (!memo.has(key)) {
      memo.set(key, await reachScore(artist, golden, c, sample));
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
        const trial = { ...choice, [axis]: option };
        const r = await evaluate(trial);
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
  return { choice, result: current, sample: sample.length, trail };
}

async function inferCatalogue(model, colours) {
  const pageBases = facts.product_page_bases;
  const jobs = [];
  const keyOf = (hex, base) => hex + '|' + (base || '');
  const seen = new Map();
  for (const c of colours) {
    const base = pageBases[c.number]?.base || null;
    const key = keyOf(c.hex, base);
    if (!seen.has(key)) {
      seen.set(key, jobs.length);
      jobs.push({ id: jobs.length, task: 'infer', lab: P.hexLab(c.hex), base });
    }
  }
  for (const num of Object.keys(pageBases)) {
    const c = colours.find((x) => x.number === num);
    const key = keyOf(c.hex, null) + 'blind';
    if (!seen.has(key)) {
      seen.set(key, jobs.length);
      jobs.push({ id: jobs.length, task: 'infer', lab: P.hexLab(c.hex), base: null });
    }
  }
  log('inferring', jobs.length, 'recipes');
  const out = await runJobs(jobs, { model: plainModel(model), facts, options: { caps: CAPS, scales: DEEP_SCALES, neighbourBases: true, keep: 8 } }, 4);
  const byId = new Map(out.map((o) => [o.id, o]));
  const entries = colours.map((c) => {
    const base = pageBases[c.number]?.base || null;
    return { colour: c, baseFromPage: !!base, result: byId.get(seen.get(keyOf(c.hex, base))) };
  });
  const blind = Object.fromEntries(Object.keys(pageBases).map((num) => {
    const c = colours.find((x) => x.number === num);
    return [num, byId.get(seen.get(keyOf(c.hex, null) + 'blind'))];
  }));
  return { entries, blind };
}

async function main() {
  const tints = read('okumura_tints.json');
  const golden = read('golden.json');
  const colours = read('bm_colors.json');
  log('characterising artist paints');
  const artist = cached('artist.json', () => {
    const r = A.characterise(tints, golden, {});
    return { ...r, model: plainModel(r.model) };
  });
  log('searching estimated choices');
  const search = reuse && fs.existsSync(path.join(CACHE, 'search.json'))
    ? JSON.parse(fs.readFileSync(path.join(CACHE, 'search.json')))
    : await searchChoices(artist, golden, colours);
  fs.writeFileSync(path.join(CACHE, 'search.json'), JSON.stringify(search));
  log('chosen', JSON.stringify(search.choice));
  const byNumber = new Map(colours.map((c) => [c.number, c]));
  const strengths = fitStrengths(artist, golden, facts, search.choice, facts.real_formulas, (f) => P.hexLab(byNumber.get(f.number).hex));
  log('strengths from real formulas', JSON.stringify(strengths));
  const model = G.build(artist, golden, facts, search.choice, strengths);
  model.surface = { k1: search.choice.k1, k2: model.surface.k2 };
  const catalogue = await inferCatalogue(model, colours);
  fs.writeFileSync(path.join(CACHE, 'catalogue.json'), JSON.stringify(catalogue));
  fs.writeFileSync(path.join(CACHE, 'model.json'), JSON.stringify({ model: plainModel(model), artist, search, strengths }));
  log('done');
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });

module.exports = { CAPS, DEEP_SCALES, SURFACE_CANDIDATES, plainModel };
