const P = require('../app/physics.js');
const G = require('./gennex.js');
const { levenbergMarquardt } = require('./lm.js');

const PRIOR_SPREAD = { white: Math.log(1.3) };
const DEFAULT_SPREAD = Math.log(3);

function formulaRecipe(r) {
  const colorants = {};
  for (const [id, [whole, n32]] of Object.entries(r.label)) colorants[id] = (whole + n32 / 32) * (P.OZ_PER_GALLON / r.can_oz);
  return { base: r.base, colorants };
}

function modelWith(artist, golden, facts, choice, strengths) {
  const model = G.build(artist, golden, facts, choice, strengths);
  model.surface = { k1: choice.k1, k2: model.surface.k2 };
  return model;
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

module.exports = { fitStrengths, leaveOneColourOut, formulaRecipe, modelWith };
