const P = require('../app/physics.js');
const A = require('./artist-paints.js');

const PIGMENTS = {
  PW6: { paint: 'Titanium White', load: 0.5 },
  'PB15:4': { paint: 'Phthalo Blue (Green Shade)', load: 0.12 },
  'PB15:1': { shape: 'Phthalo Blue RS', paint: 'Phthalo Blue (Green Shade)', load: 0.12 },
  PG7: { paint: 'Phthalo Green (Blue Shade)', load: 0.12 },
  PG36: { shape: 'Phthalo Green YS', paint: 'Phthalo Green (Blue Shade)', load: 0.12 },
  PR101: { paint: 'Red Oxide', load: 0.4 },
  PY42: { shape: 'Yellow Oxide', paint: 'Yellow Ochre', load: 0.4 },
  PBk7: { paint: 'Carbon Black', load: 0.1 },
  PR122: { paint: 'Quinacridone Magenta', load: 0.2 },
  PV19: { shape: 'Quin Violet', paint: 'Quinacridone Magenta', load: 0.2 },
  PR206: { paint: 'Quinacridone Crimson', load: 0.2 },
  PO73: { shape: 'Pyrrole Orange', paint: 'Pyrrole Red', load: 0.2 },
  PO71: { shape: 'Transparent Pyrrole Orange', paint: 'Pyrrole Red', load: 0.2 },
  PO48: { shape: 'Quin Burnt Orange', paint: 'Quinacridone Crimson', load: 0.2 },
  PR254: { paint: 'Pyrrole Red', load: 0.2 },
  PR170: { paint: 'Naphthol Red Medium', load: 0.2 },
  PR112: { shape: 'Napthol red Light', paint: 'Naphthol Red Medium', load: 0.2 },
  PR255: { shape: 'Pyrrole Red Light', paint: 'Pyrrole Red', load: 0.2 },
  PY74: { paint: 'Hansa Yellow Opaque', load: 0.2 },
  PY83: { paint: 'Diarylide Yellow', load: 0.2 },
  PY3: { shape: 'Hansa Yellow Light', paint: 'Hansa Yellow Opaque', load: 0.2 },
  PY150: { shape: 'Nickel Azo Yellow', paint: 'Diarylide Yellow', load: 0.2 },
};

const CANDIDATES = {
  B1: ['PB15:4', 'PB15:1'],
  M1: ['PR122', 'PV19', 'PR206'],
  O1: ['PO73', 'PO71', 'PO48'],
  R2: ['PR254', 'PR170', 'PR112', 'PR255'],
  Y2: ['PY74', 'PY83', 'PY3', 'PY150'],
  Y1: ['PY74'],
};

const UNDISCLOSED_LOAD = { M1: 15, O1: 20, R2: 10, Y1: 25, Y2: 25 };
const EXTENDER_EFFICIENCY = 0.03;
const ZINC_OXIDE_EFFICIENCY = 0.15;
const BINDER_ABSORPTION = 1e-4;

const mid = (r) => (r[0] + r[1]) / 2;

function pigmentPerGram(artist, golden, ci) {
  const spec = PIGMENTS[ci];
  let m;
  if (ci === 'PW6') m = artist.model.materials[A.WHITE];
  else if (!spec.shape) m = artist.model.materials[spec.paint];
  else m = A.paintMaterial(artist.params[spec.paint], A.masstoneKS(golden[spec.shape].reflectance));
  return { K: Array.from(m.K, (v) => v / spec.load), S: Array.from(m.S, (v) => v / spec.load) };
}

const STRENGTH_GROUPS = {
  black: ['S1', 'S2'],
  'oxide red': ['R1', 'R3'],
  'oxide yellow': ['Y3'],
  'phthalo blue': ['B1'],
  'phthalo green': ['G1'],
  white: ['W1'],
  magenta: ['M1'],
  orange: ['O1'],
  'organic red': ['R2'],
  'organic yellow': ['Y1', 'Y2'],
};
const GROUP_OF = Object.fromEntries(Object.entries(STRENGTH_GROUPS).flatMap(([g, ids]) => ids.map((id) => [id, g])));

function build(artist, golden, facts, choice, strengths = {}) {
  const tio2 = pigmentPerGram(artist, golden, 'PW6');
  const meanTiO2S = tio2.S.reduce((a, b) => a + b, 0) / P.N;
  const blank = () => ({ K: new Array(P.N).fill(BINDER_ABSORPTION), S: new Array(P.N).fill(0) });
  const add = (m, src, grams) => {
    for (let i = 0; i < P.N; i++) {
      m.K[i] += grams * src.K[i];
      m.S[i] += grams * src.S[i];
    }
  };
  const addScatter = (m, grams, efficiency) => {
    for (let i = 0; i < P.N; i++) m.S[i] += grams * efficiency * meanTiO2S;
  };
  const materials = {};
  for (const [id, b] of Object.entries(facts.bases)) {
    const m = blank();
    const sg = mid(b.sg);
    add(m, tio2, (mid(b.tio2_wt) / 100) * sg);
    for (const e of b.extenders) addScatter(m, (mid(e.wt) / 100) * sg, EXTENDER_EFFICIENCY);
    if (b.zinc_oxide_wt) addScatter(m, (mid(b.zinc_oxide_wt) / 100) * sg, ZINC_OXIDE_EFFICIENCY);
    materials[id] = { ...m, kind: 'base', name: b.name };
  }
  for (const [id, c] of Object.entries(facts.colorants)) {
    const m = blank();
    const sg = mid(c.sg);
    const pigments = c.pigments.length
      ? c.pigments.map((p) => ({ ci: p.ci === 'PB15' ? choice.B1 : p.ci, wt: mid(p.wt) }))
      : [{ ci: choice[id], wt: UNDISCLOSED_LOAD[id] }];
    const strength = strengths[GROUP_OF[id]] ?? 1;
    for (const p of pigments) add(m, pigmentPerGram(artist, golden, p.ci), strength * (p.wt / 100) * sg);
    for (const e of c.extenders) addScatter(m, (mid(e.wt) / 100) * sg, EXTENDER_EFFICIENCY);
    materials[id] = { ...m, kind: 'colorant', name: c.name, pigments: pigments.map((p) => p.ci) };
  }
  return { surface: artist.model.surface, materials };
}

module.exports = { build, STRENGTH_GROUPS, GROUP_OF, PIGMENTS, CANDIDATES, UNDISCLOSED_LOAD, EXTENDER_EFFICIENCY, ZINC_OXIDE_EFFICIENCY };
