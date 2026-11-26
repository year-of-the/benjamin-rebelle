const P = require('../app/physics.js');
const { levenbergMarquardt } = require('./lm.js');

const GOLDEN_FOR_OKUMURA = {
  'Carbon Black': 'Carbon Black',
  'Cobalt Blue': 'Cobalt Blue',
  'Chromium Oxide Green': 'Chromium Oxide',
  'Quinacridone Magenta': 'Quin Magenta',
  'Diarylide Yellow': 'Diarylide Yellow',
  'Phthalo Blue (Green Shade)': 'Phthalo Blue GS',
  'Hansa Yellow Opaque': 'Hansa Yellow Medium',
  'Red Oxide': 'Red Oxide',
  'Phthalo Green (Blue Shade)': 'Phthalo Green BS',
  'Pyrrole Red': 'Pyrrole Red',
  'Yellow Ochre': 'Yellow Ochre',
  'Ultramarine Blue': 'Ultramarine Blue',
  'Dioxazine Purple': 'Dioxazine Purple',
  'Green Gold': 'Green Gold',
  'Cerulean Blue': 'Cerulean Blue Chromium',
  'Titan Buff': 'Titan Buff',
  'Quinacridone Crimson': 'Quin Crimson',
  'Raw Umber': 'Raw Umber',
  'Burnt Sienna': 'Burnt Sienna',
  'Burnt Umber': 'Burnt Umber',
  'Jenkins Green': 'Jenkins Green',
  'Anthraquinone Blue': 'Anthraquinone Blue',
  'Permanent Green Light': 'Perm Green Light',
  'Naphthol Red Medium': 'Napthol Red Medium',
  'Raw Sienna': 'Raw Sienna',
  'Paynes Gray': 'Paynes Gray',
};

const GOLDEN_SURFACE = { k1: 0.036, k2: 0.6 };
const WHITE = 'Titanium White';
const X = P.WAVELENGTHS.map((w) => (w - 550) / 150);
const SCATTER_SHAPE = P.WAVELENGTHS.map((w) => Math.log(w / 550));

function masstoneKS(reflectance) {
  return reflectance.map((rm) => {
    const r = Math.min(0.995, Math.max(0.002, P.unsaunderson(rm, GOLDEN_SURFACE)));
    return (1 - r) ** 2 / (2 * r);
  });
}

function whiteMaterial(p) {
  const [logA, logB, beta] = p;
  const K = P.WAVELENGTHS.map((w) => Math.exp(logA) + Math.exp(logB) * Math.exp(-(w - 400) / 15));
  const S = SCATTER_SHAPE.map((x) => Math.exp(-beta * x));
  return { K, S };
}

const ORDER = 3;
const NP = 4 + ORDER;

function paintMaterial(p, shape) {
  const [logSigma, beta, gamma, ...c] = p;
  const S = SCATTER_SHAPE.map((x) => Math.exp(logSigma - beta * x));
  const K = S.map((s, i) => s * Math.exp(gamma * Math.log(shape[i]) + c.reduce((a, v, j) => a + v * X[i] ** j, 0)));
  return { K, S };
}

const PAINT_START = [0, 0, 1, ...Array(ORDER + 1).fill(0)];
const PAINT_LOWER = [-6, -4, 0.3, -12, ...Array(ORDER).fill(-8)];
const PAINT_UPPER = [6, 4, 3, 12, ...Array(ORDER).fill(8)];
const PAINT_PRIOR = [null, 1.5, 0.5, null, ...Array(ORDER).fill(2)];
const PAINT_PRIOR_CENTRE = [0, 0, 1, ...Array(ORDER + 1).fill(0)];

function characterise(tints, golden, options = {}) {
  const names = options.paints || Object.keys(GOLDEN_FOR_OKUMURA);
  const shapes = Object.fromEntries(names.map((n) => [n, masstoneKS(golden[GOLDEN_FOR_OKUMURA[n]].reflectance)]));
  const samples = [];
  for (const n of names) {
    for (const t of tints[n]) {
      if (options.exclude && options.exclude(n, t)) continue;
      samples.push({ paint: n, c: t.concentration, lab: P.lchLab(t.L, t.C, t.h) });
    }
  }
  samples.push({ paint: null, c: 0, lab: P.lchLab(tints[WHITE][0].L, tints[WHITE][0].C, tints[WHITE][0].h) });
  const nW = 3;
  const offsets = Object.fromEntries(names.map((n, i) => [n, 1 + nW + NP * i]));
  const x0 = [0.035, -6, -2, 1, ...names.flatMap(() => PAINT_START)];
  const lower = [0.0, -14, -10, -1, ...names.flatMap(() => PAINT_LOWER)];
  const upper = [0.06, -1, 2, 3, ...names.flatMap(() => PAINT_UPPER)];
  function unpack(x) {
    const surface = { k1: x[0], k2: 0.6 };
    const materials = { [WHITE]: whiteMaterial(x.slice(1, 1 + nW)) };
    for (const n of names) materials[n] = paintMaterial(x.slice(offsets[n], offsets[n] + NP), shapes[n]);
    return { surface, materials };
  }
  function residuals(x) {
    const m = unpack(x);
    const r = [];
    for (const s of samples) {
      const comp = s.paint ? { [s.paint]: s.c, [WHITE]: 1 - s.c } : { [WHITE]: 1 };
      const lab = P.predict(comp, m).lab;
      const w = s.paint ? 1 : 3;
      r.push(w * (lab[0] - s.lab[0]), w * (lab[1] - s.lab[1]), w * (lab[2] - s.lab[2]));
    }
    r.push((x[3] - 1) / 0.5);
    for (const n of names) {
      const o = offsets[n];
      for (let j = 0; j < NP; j++) if (PAINT_PRIOR[j]) r.push((x[o + j] - PAINT_PRIOR_CENTRE[j]) / PAINT_PRIOR[j]);
    }
    return r;
  }
  const fit = levenbergMarquardt(residuals, x0, { lower, upper, maxIter: options.maxIter || 300 });
  const model = unpack(fit.x);
  const errors = samples.map((s) => {
    const comp = s.paint ? { [s.paint]: s.c, [WHITE]: 1 - s.c } : { [WHITE]: 1 };
    return { paint: s.paint || WHITE, c: s.c, dE: P.deltaE2000(P.predict(comp, model).lab, s.lab) };
  });
  const params = Object.fromEntries(names.map((n) => [n, fit.x.slice(offsets[n], offsets[n] + NP)]));
  return { model, x: fit.x, params, errors, names };
}

function predictMixtures(model, mixtures) {
  return mixtures.map((m) => {
    const comp = {};
    for (const [n, w] of Object.entries(m.weights)) if (w > 0) comp[n] = w;
    const lab = P.predict(comp, model).lab;
    return {
      number: m.number,
      label: m.label,
      measured: m.measured_lab,
      predicted: lab,
      dE: P.deltaE2000(lab, m.measured_lab),
      thesisDE: P.deltaE2000(m.thesis_estimate_lab, m.measured_lab),
    };
  });
}

module.exports = { characterise, predictMixtures, masstoneKS, paintMaterial, whiteMaterial, GOLDEN_FOR_OKUMURA, GOLDEN_SURFACE, WHITE };
