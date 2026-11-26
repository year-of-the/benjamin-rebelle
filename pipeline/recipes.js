const P = require('../app/physics.js');
const { solve } = require('./lm.js');
const { colorantLimits, baseType } = require('./calibrate.js');

const INTERIOR = ['B1', 'G1', 'M1', 'O1', 'R1', 'R2', 'R3', 'S1', 'S2', 'Y2', 'Y3'];
const MIN_OZ = 1 / 256;
const MAX_OZ = 40;

function lineBases(facts) {
  return Object.keys(facts.bases).filter((b) => b.startsWith(facts.line + '-')).sort();
}

function lineName(facts) {
  return facts.bases[lineBases(facts)[0]].name.replace(/ Base.*$/, '');
}

function baseName(facts, base) {
  return facts.bases[base]?.name.replace(lineName(facts) + ' ', '') || base;
}

function createSolver(model, facts, options = {}) {
  const rules = facts.gennex_rules;
  const cost = {};
  for (const c of rules.first_choice) cost[c] = 0;
  for (const c of rules.tone) cost[c] = 0.3;
  for (const c of rules.when_needed) cost[c] = 0.6;
  const avoid = new Set(rules.avoid_together.map(([a, b]) => [a, b].sort().join('+')));
  const bases = lineBases(facts);
  const limits = colorantLimits(facts);
  const typical = Object.fromEntries(bases.map((b) => [b, limits[baseType(b)].median]));
  const deepBases = new Set(options.deepBases || bases.slice(-1));
  const allowed = options.allowed || INTERIOR;
  const tolerance = options.tolerance ?? 1.0;
  const R = new Float64Array(P.N);

  function labOf(parts, x) {
    P.layerReflectance(parts, P.recipeAmounts(x), model.surface, R);
    return P.xyzLab(P.reflectanceXYZ(R));
  }

  function fitSet(target, base, set, scale) {
    const parts = [model.materials[base], ...set.map((c) => model.materials[c])];
    const T = (scale ?? 1) * typical[base];
    const w = deepBases.has(base) ? 3 : 0;
    const n = set.length;
    const resid = (u) => {
      const x = u.map(Math.exp);
      const lab = labOf(parts, x);
      const r = [lab[0] - target[0], lab[1] - target[1], lab[2] - target[2]];
      const total = x.reduce((a, b) => a + b, 0);
      r.push(w ? w * (Math.log(total) - Math.log(T)) : 0.05 * (total / T));
      return r;
    };
    const lo = Math.log(MIN_OZ);
    const hi = Math.log(MAX_OZ);
    let best = null;
    for (const start of w ? [T / n] : [0.05, 1.5]) {
      let u = new Array(n).fill(Math.log(start));
      let r = resid(u);
      let c = r.reduce((a, v) => a + v * v, 0);
      let lambda = 1e-2;
      for (let it = 0; it < 40; it++) {
        const J = [];
        for (let j = 0; j < n; j++) {
          const up = u.slice();
          up[j] += 1e-4;
          const rp = resid(up);
          J.push(rp.map((v, i) => (v - r[i]) / 1e-4));
        }
        const JTJ = Array.from({ length: n }, (_, a) => Array.from({ length: n }, (_, b) => J[a].reduce((s, v, i) => s + v * J[b][i], 0)));
        const g = Array.from({ length: n }, (_, a) => J[a].reduce((s, v, i) => s + v * r[i], 0));
        let moved = false;
        for (let t = 0; t < 8; t++) {
          const step = solve(JTJ.map((row, a) => row.map((v, b) => (a === b ? v * (1 + lambda) + 1e-9 : v))), g.map((v) => -v));
          if (!step) { lambda *= 10; continue; }
          const un = u.map((v, i) => Math.min(hi, Math.max(lo, v + Math.max(-3, Math.min(3, step[i])))));
          const rn = resid(un);
          const cn = rn.reduce((a, v) => a + v * v, 0);
          if (cn < c) {
            const gain = c - cn;
            u = un; r = rn; c = cn; lambda = Math.max(1e-6, lambda / 4); moved = true;
            if (gain < 1e-7) it = 99;
            break;
          }
          lambda *= 5;
        }
        if (!moved) break;
      }
      if (!best || c < best.c) best = { u, c };
    }
    const x = best.u.map(Math.exp);
    const lab = labOf(parts, x);
    const colorants = {};
    set.forEach((id, i) => (colorants[id] = x[i]));
    return {
      base,
      colorants,
      total: x.reduce((a, b) => a + b, 0),
      lab,
      dE: P.deltaE2000(lab, target),
      preference: set.reduce((a, id) => a + (cost[id] ?? 1), 0) + 0.15 * set.length + (w ? 0 : 0.2 * (x.reduce((a, b) => a + b, 0) / T)),
    };
  }

  function allowedSet(set) {
    for (let i = 0; i < set.length; i++) for (let j = i + 1; j < set.length; j++) if (avoid.has([set[i], set[j]].sort().join('+'))) return false;
    return true;
  }

  const chromaticSets = [[]];
  for (let i = 0; i < allowed.length; i++) {
    chromaticSets.push([allowed[i]]);
    for (let j = i + 1; j < allowed.length; j++) {
      if (allowedSet([allowed[i], allowed[j]])) chromaticSets.push([allowed[i], allowed[j]]);
      for (let k = j + 1; k < allowed.length; k++) {
        const set = [allowed[i], allowed[j], allowed[k]];
        if (allowedSet(set)) chromaticSets.push(set);
      }
    }
  }
  const allSets = chromaticSets.flatMap((s) => (s.length ? [s, [...s, 'W1']] : [['W1']]));

  function candidates(target, base, scale) {
    return allSets.map((set) => fitSet(target, base, set, scale));
  }

  function choose(results) {
    const best = Math.min(...results.map((r) => r.dE));
    const good = results.filter((r) => r.dE <= Math.max(0.5, best + 0.25));
    good.sort((a, b) => a.preference - b.preference || a.dE - b.dE);
    return good[0];
  }

  function inBase(target, base, scale) {
    const results = candidates(target, base, scale);
    return { chosen: choose(results), results };
  }

  function plausible(results) {
    return results.filter((r) => r.dE <= tolerance);
  }

  return { fitSet, candidates, choose, inBase, plausible, typical, labOf, sets: allSets };
}

module.exports = { createSolver, lineBases, lineName, baseName, INTERIOR };
