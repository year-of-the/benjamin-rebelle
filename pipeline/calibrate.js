const P = require('../app/physics.js');
const G = require('./gennex.js');
const { levenbergMarquardt } = require('./lm.js');

const PRIOR_SPREAD = { white: Math.log(1.3) };
const DEFAULT_SPREAD = Math.log(3);

function formulaRecipe(r, canOz = r.can_oz || r.can_oz_read_as) {
  const colorants = {};
  for (const [id, [whole, n32]] of Object.entries(r.label)) colorants[id] = (whole + n32 / 32) * (P.OZ_PER_GALLON / canOz);
  return { base: r.base, colorants };
}

const baseType = (base) => base.split('-').pop();
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);

function colorantLimits(facts) {
  const totals = {};
  for (const [type, list] of Object.entries(facts.formula_totals_oz_per_gallon)) if (Array.isArray(list)) (totals[type] ||= []).push(...list);
  for (const f of facts.real_formulas) if (f.can_oz) (totals[baseType(f.base)] ||= []).push(sum(formulaRecipe(f).colorants));
  return Object.fromEntries(Object.entries(totals).map(([type, list]) => {
    const s = [...list].sort((a, b) => a - b);
    return [type, { n: s.length, min: s[0], median: s[s.length >> 1], max: s[s.length - 1] }];
  }));
}

function modelWith(artist, golden, facts, choice, strengths) {
  const model = G.build(artist, golden, facts, choice, strengths);
  model.surface = { k1: choice.k1, k2: model.surface.k2 };
  return model;
}

function shippedModel(model) {
  const sig = (v) => Number(v.toPrecision(5));
  const materials = Object.fromEntries(Object.entries(model.materials).map(([id, m]) => [id, { name: m.name, kind: m.kind, pigments: m.pigments, K: Array.from(m.K, sig), S: Array.from(m.S, sig) }]));
  return { surface: model.surface, materials };
}

function fitStrengths(artist, golden, facts, choice, formulas, targetOf) {
  const groups = Object.keys(G.STRENGTH_GROUPS).filter((g) => formulas.some((f) => Object.keys(f.label).some((id) => G.GROUP_OF[id] === g)));
  const compositions = formulas.map((f) => P.recipeComposition(formulaRecipe(f)));
  const targets = formulas.map(targetOf);
  const strengthsOf = (x) => Object.fromEntries(groups.map((g, i) => [g, Math.exp(x[i])]));
  const residuals = (x) => {
    const model = modelWith(artist, golden, facts, choice, strengthsOf(x));
    const r = [];
    compositions.forEach((c, i) => {
      const lab = P.predict(c, model).lab;
      r.push(lab[0] - targets[i][0], lab[1] - targets[i][1], lab[2] - targets[i][2]);
    });
    groups.forEach((g, i) => r.push((10 * x[i]) / (PRIOR_SPREAD[g] || DEFAULT_SPREAD)));
    return r;
  };
  const fit = levenbergMarquardt(residuals, groups.map(() => 0), { lower: groups.map(() => -3), upper: groups.map(() => 3), maxIter: 100 });
  return strengthsOf(fit.x);
}

function leaveOneColourOut(artist, golden, facts, choice, targetOf) {
  const numbers = [...new Set(facts.real_formulas.map((f) => f.number))];
  const out = [];
  for (const number of numbers) {
    const train = facts.real_formulas.filter((f) => f.number !== number);
    const test = facts.real_formulas.filter((f) => f.number === number);
    const strengths = fitStrengths(artist, golden, facts, choice, train, targetOf);
    const model = modelWith(artist, golden, facts, choice, strengths);
    for (const f of test) {
      const pred = P.predict(P.recipeComposition(formulaRecipe(f)), model);
      out.push({ number: f.number, variant: f.variant || '', predictedHex: pred.hex, lab: pred.lab, dE: P.deltaE2000(pred.lab, targetOf(f)), strengths });
    }
  }
  return out;
}

module.exports = { fitStrengths, leaveOneColourOut, formulaRecipe, modelWith, shippedModel, colorantLimits, baseType };
