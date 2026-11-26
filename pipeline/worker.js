const { parentPort, workerData } = require('worker_threads');
const { createSolver, BASES } = require('./recipes.js');

const { model, facts, options } = workerData;
const solver = createSolver(model, facts, options.solver || {});
const reachSolver = createSolver(model, facts, { ...(options.solver || {}), deepBases: [] });
const caps = options.caps || {};

function compact(r) {
  return { base: r.base, colorants: r.colorants, dE: r.dE, total: r.total, preference: r.preference };
}

function infer(job) {
  const tried = {};
  let chosenBase = job.base;
  if (!chosenBase) {
    for (const b of BASES) {
      tried[b] = solver.inBase(job.lab, b);
      const c = tried[b].chosen;
      if (c.dE <= 1.0 && c.total <= (caps[b] ?? Infinity)) { chosenBase = b; break; }
    }
    if (!chosenBase) chosenBase = BASES.reduce((a, b) => (tried[b].chosen.dE < tried[a].chosen.dE ? b : a));
  } else {
    tried[chosenBase] = solver.inBase(job.lab, chosenBase);
  }
  const { chosen, results } = tried[chosenBase];
  const plausible = solver.plausible(results).sort((a, b) => a.preference - b.preference).slice(0, options.keep || 8).map(compact);
  const variants = [];
  if (options.scales && chosenBase === 'N548-4X') {
    const set = Object.keys(chosen.colorants);
    for (const s of options.scales) variants.push({ ...compact(solver.fitSet(job.lab, chosenBase, set, s)), scale: s });
  }
  if (!job.base && options.neighbourBases) {
    const i = BASES.indexOf(chosenBase);
    for (const b of [BASES[i - 1], BASES[i + 1]]) {
      if (!b) continue;
      const r = tried[b] || solver.inBase(job.lab, b);
      if (r.chosen.dE <= 1.0) variants.push({ ...compact(r.chosen), neighbour: true });
    }
  }
  return { id: job.id, chosen: compact(chosen), plausible, variants };
}

function reach(job) {
  const results = reachSolver.candidates(job.lab, job.base || 'N548-4X');
  return { id: job.id, dE: Math.min(...results.map((r) => r.dE)) };
}

parentPort.on('message', (jobs) => {
  const out = jobs.map((job) => (job.task === 'reach' ? reach(job) : infer(job)));
  parentPort.postMessage(out);
});
