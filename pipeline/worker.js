const { parentPort, workerData } = require('worker_threads');
const P = require('../app/physics.js');
const { createSolver, lineBases } = require('./recipes.js');

const { model, facts, options } = workerData;
const solver = createSolver(model, facts);
const reachSolver = createSolver(model, facts, { deepBases: [] });
const bases = lineBases(facts);
const deepBase = bases[bases.length - 1];

function compact(r, target) {
  const colorants = Object.fromEntries(Object.entries(r.colorants).map(([k, v]) => [k, Number(v.toFixed(4))]));
  const lab = P.predict(P.recipeComposition({ base: r.base, colorants }), model).lab;
  return { base: r.base, colorants, dE: P.deltaE2000(lab, target), total: Object.values(colorants).reduce((a, b) => a + b, 0), preference: r.preference };
}

function infer(job) {
  const { chosen, results } = solver.inBase(job.lab, job.base);
  if (job.lite) return { id: job.id, chosen: compact(chosen, job.lab) };
  const plausible = solver.plausible(results).sort((a, b) => a.preference - b.preference).slice(0, options.keep).map((r) => compact(r, job.lab));
  const variants = [];
  if (job.base === deepBase) {
    const set = Object.keys(chosen.colorants);
    for (const s of options.scales) variants.push({ ...compact(solver.fitSet(job.lab, job.base, set, s), job.lab), scale: s });
  }
  if (job.guessed) {
    const i = bases.indexOf(job.base);
    for (const b of [bases[i - 1], bases[i + 1]]) {
      if (!b) continue;
      const r = solver.inBase(job.lab, b).chosen;
      if (r.dE <= options.reached) variants.push({ ...compact(r, job.lab), neighbour: true });
    }
  }
  return { id: job.id, chosen: compact(chosen, job.lab), plausible, variants };
}

function reach(job) {
  const results = reachSolver.candidates(job.lab, job.base);
  const best = (list) => list.reduce((m, r) => Math.min(m, r.dE), Infinity);
  return { id: job.id, dE: best(results.filter((r) => r.total <= job.cap)), any: best(results) };
}

parentPort.on('message', (jobs) => {
  parentPort.postMessage(jobs.map((job) => (job.task === 'reach' ? reach(job) : infer(job))));
});
