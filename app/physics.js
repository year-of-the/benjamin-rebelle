(function (root) {
  const N = 31;
  const WAVELENGTHS = Array.from({ length: N }, (_, i) => 400 + 10 * i);
  const CMF = [
    [0.0015677, 0.0041613, 0.0122715, 0.0237871, 0.0336447, 0.036384, 0.0318213, 0.0214348, 0.0107221, 0.0036606, 0.0007577, 0.0013667, 0.0067371, 0.0168551, 0.028939, 0.0425305, 0.0562417, 0.0696939, 0.0817069, 0.0869474, 0.0895567, 0.0842007, 0.0701658, 0.051386, 0.035417, 0.0219914, 0.0128038, 0.0069792, 0.0035384, 0.0016194, 0.0015811],
    [0.0000438, 0.0001164, 0.0003868, 0.0010329, 0.0023138, 0.0042227, 0.0067214, 0.0101038, 0.0151926, 0.0220307, 0.0339581, 0.0514293, 0.0704749, 0.0864914, 0.0942524, 0.0970725, 0.0938796, 0.0869712, 0.0777916, 0.0645002, 0.0535569, 0.0426084, 0.0315417, 0.0213231, 0.0139047, 0.0083289, 0.0047474, 0.0025583, 0.0012873, 0.0005861, 0.000571],
    [0.0074324, 0.0198635, 0.0591068, 0.1164225, 0.1692945, 0.1923293, 0.1826898, 0.1405016, 0.0894807, 0.0499491, 0.02879, 0.0163963, 0.008238, 0.0043523, 0.0021063, 0.0009124, 0.0003934, 0.0002034, 0.0001456, 0.0000988, 0.0000676, 0.0000328, 0.0000149, 0.0000048, 0.0000016, 0.0000002, 0, 0, 0, 0, 0],
  ];
  const WHITE = [0.95047, 1, 1.08883];
  const WHITE_SUM = [0, 1, 2].map((k) => CMF[k].reduce((a, b) => a + b, 0));
  const OZ_PER_GALLON = 128;

  function opaqueReflectance(k, s) {
    const a = k / Math.max(s, 1e-12);
    return 1 + a - Math.sqrt(a * a + 2 * a);
  }

  function saunderson(r, surface) {
    return surface.k1 + ((1 - surface.k1) * (1 - surface.k2) * r) / (1 - surface.k2 * r);
  }

  function unsaunderson(rm, surface) {
    const x = rm - surface.k1;
    return x / ((1 - surface.k1) * (1 - surface.k2) + surface.k2 * x);
  }

  function ksRatio(r) {
    return (1 - r) ** 2 / (2 * r);
  }

  function recipeAmounts(colorantOz) {
    let total = 0;
    for (const oz of colorantOz) total += oz;
    const out = new Array(colorantOz.length + 1);
    out[0] = (OZ_PER_GALLON - total) / OZ_PER_GALLON;
    for (let i = 0; i < colorantOz.length; i++) out[i + 1] = colorantOz[i] / OZ_PER_GALLON;
    return out;
  }

  function recipeComposition(recipe) {
    const lines = Object.entries(recipe.colorants || {}).filter(([, oz]) => oz > 0);
    const amounts = recipeAmounts(lines.map(([, oz]) => oz));
    const out = { [recipe.base]: amounts[0] };
    lines.forEach(([id], i) => (out[id] = (out[id] || 0) + amounts[i + 1]));
    return out;
  }

  function mixRecipes(items) {
    return pool(items.map(({ recipe, parts }) => ({ composition: recipeComposition(recipe), amount: parts })));
  }

  function pool(parts) {
    const out = {};
    let total = 0;
    for (const { composition, amount } of parts) {
      if (!(amount > 0)) continue;
      total += amount;
      for (const [id, v] of Object.entries(composition)) out[id] = (out[id] || 0) + v * amount;
    }
    if (total > 0) for (const id of Object.keys(out)) out[id] /= total;
    return out;
  }

  function layerReflectance(parts, amounts, surface, R) {
    const out = R || new Float64Array(N);
    for (let i = 0; i < N; i++) {
      let k = 0;
      let s = 0;
      for (let j = 0; j < parts.length; j++) {
        k += amounts[j] * parts[j].K[i];
        s += amounts[j] * parts[j].S[i];
      }
      out[i] = saunderson(opaqueReflectance(k, s), surface);
    }
    return out;
  }

  function materialList(composition, materials) {
    const parts = [];
    const amounts = [];
    for (const [id, v] of Object.entries(composition)) {
      const m = materials[id];
      if (!m) throw new Error('unknown material ' + id);
      parts.push(m);
      amounts.push(v);
    }
    return { parts, amounts };
  }

  function filmKS(composition, materials) {
    const { parts, amounts } = materialList(composition, materials);
    const K = new Float64Array(N);
    const S = new Float64Array(N);
    for (let j = 0; j < parts.length; j++) {
      for (let i = 0; i < N; i++) {
        K[i] += amounts[j] * parts[j].K[i];
        S[i] += amounts[j] * parts[j].S[i];
      }
    }
    return { K, S };
  }

  function filmReflectance(composition, materials, surface) {
    const { parts, amounts } = materialList(composition, materials);
    return layerReflectance(parts, amounts, surface);
  }

  function reflectanceXYZ(R) {
    const out = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      let a = 0;
      for (let i = 0; i < N; i++) a += CMF[k][i] * R[i];
      out[k] = (a / WHITE_SUM[1]) * (WHITE[k] / (WHITE_SUM[k] / WHITE_SUM[1]));
    }
    return out;
  }

  function f(t) {
    return t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116;
  }

  function xyzLab(xyz) {
    const fx = f(xyz[0] / WHITE[0]);
    const fy = f(xyz[1] / WHITE[1]);
    const fz = f(xyz[2] / WHITE[2]);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  }

  function labXYZ(lab) {
    const fy = (lab[0] + 16) / 116;
    const fx = fy + lab[1] / 500;
    const fz = fy - lab[2] / 200;
    const inv = (t) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27));
    return [WHITE[0] * inv(fx), WHITE[1] * inv(fy), WHITE[2] * inv(fz)];
  }

  function lchLab(L, C, h) {
    const r = (h * Math.PI) / 180;
    return [L, C * Math.cos(r), C * Math.sin(r)];
  }

  const M_XYZ_RGB = [
    [3.2404542, -1.5371385, -0.4985314],
    [-0.969266, 1.8760108, 0.041556],
    [0.0556434, -0.2040259, 1.0572252],
  ];
  const M_RGB_XYZ = [
    [0.4124564, 0.3575761, 0.1804375],
    [0.2126729, 0.7151522, 0.072175],
    [0.0193339, 0.119192, 0.9503041],
  ];

  function encode(c) {
    return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  }

  function decode(c) {
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  function xyzSrgb(xyz) {
    const lin = M_XYZ_RGB.map((row) => row[0] * xyz[0] + row[1] * xyz[1] + row[2] * xyz[2]);
    const clipped = lin.some((c) => c < -1e-4 || c > 1 + 1e-4);
    const rgb = lin.map((c) => Math.round(255 * encode(Math.min(1, Math.max(0, c)))));
    return { rgb, clipped };
  }

  function hexRgb(hex) {
    const h = hex.replace('#', '');
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  }

  function rgbHex(rgb) {
    return '#' + rgb.map((c) => c.toString(16).padStart(2, '0')).join('').toUpperCase();
  }

  function srgbXYZ(rgb) {
    const lin = rgb.map((c) => decode(c / 255));
    return M_RGB_XYZ.map((row) => row[0] * lin[0] + row[1] * lin[1] + row[2] * lin[2]);
  }

  function hexLab(hex) {
    return xyzLab(srgbXYZ(hexRgb(hex)));
  }

  function lrvL(lrv) {
    return 116 * f(lrv / 100) - 16;
  }

  function deltaE2000(a, b) {
    const [L1, a1, b1] = a;
    const [L2, a2, b2] = b;
    const C1 = Math.hypot(a1, b1);
    const C2 = Math.hypot(a2, b2);
    const Cm = (C1 + C2) / 2;
    const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
    const a1p = (1 + G) * a1;
    const a2p = (1 + G) * a2;
    const C1p = Math.hypot(a1p, b1);
    const C2p = Math.hypot(a2p, b2);
    const hue = (x, y) => {
      if (x === 0 && y === 0) return 0;
      const h = (Math.atan2(y, x) * 180) / Math.PI;
      return h < 0 ? h + 360 : h;
    };
    const h1p = hue(a1p, b1);
    const h2p = hue(a2p, b2);
    const dLp = L2 - L1;
    const dCp = C2p - C1p;
    let dhp = 0;
    if (C1p * C2p !== 0) {
      dhp = h2p - h1p;
      if (dhp > 180) dhp -= 360;
      else if (dhp < -180) dhp += 360;
    }
    const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp * Math.PI) / 360);
    const Lmp = (L1 + L2) / 2;
    const Cmp = (C1p + C2p) / 2;
    let hmp = h1p + h2p;
    if (C1p * C2p !== 0) {
      if (Math.abs(h1p - h2p) <= 180) hmp = (h1p + h2p) / 2;
      else hmp = h1p + h2p < 360 ? (h1p + h2p + 360) / 2 : (h1p + h2p - 360) / 2;
    }
    const rad = Math.PI / 180;
    const T = 1 - 0.17 * Math.cos((hmp - 30) * rad) + 0.24 * Math.cos(2 * hmp * rad) + 0.32 * Math.cos((3 * hmp + 6) * rad) - 0.2 * Math.cos((4 * hmp - 63) * rad);
    const dTheta = 30 * Math.exp(-(((hmp - 275) / 25) ** 2));
    const RC = 2 * Math.sqrt(Cmp ** 7 / (Cmp ** 7 + 25 ** 7));
    const SL = 1 + (0.015 * (Lmp - 50) ** 2) / Math.sqrt(20 + (Lmp - 50) ** 2);
    const SC = 1 + 0.045 * Cmp;
    const SH = 1 + 0.015 * Cmp * T;
    const RT = -Math.sin(2 * dTheta * rad) * RC;
    return Math.sqrt((dLp / SL) ** 2 + (dCp / SC) ** 2 + (dHp / SH) ** 2 + RT * (dCp / SC) * (dHp / SH));
  }

  function appearance(R) {
    const xyz = reflectanceXYZ(R);
    const lab = xyzLab(xyz);
    const { rgb, clipped } = xyzSrgb(xyz);
    return { R: Array.from(R), xyz, lab, lrv: 100 * xyz[1], rgb, hex: rgbHex(rgb), clipped };
  }

  function predict(composition, model) {
    return appearance(filmReflectance(composition, model.materials, model.surface));
  }

  const MICRONS_PER_MIL = 25.4;
  const HIDING = { contrast: 0.98, dryMicrons: 1.6 * MICRONS_PER_MIL, chartWhite: 0.8, chartBlack: 0 };
  const DARK = 0.02;
  const ROUNDS = 20;

  function coatReflectance(k, s, under) {
    const b = Math.sqrt(k * k + 2 * k * s);
    const v = b < 1e-4 ? 1 - (b * b) / 3 : Math.tanh(Math.min(b, 20)) / b;
    return (v * (s - under * (k + s)) + under) / (v * (k + s - under * s) + 1);
  }

  function contrastRatio(film, perMicron, microns, surface, hiding = HIDING) {
    const over = (chart) => {
      const under = Math.max(0, unsaunderson(chart, surface));
      const R = new Float64Array(N);
      for (let i = 0; i < N; i++) R[i] = saunderson(coatReflectance(film.K[i] * perMicron * microns, film.S[i] * perMicron * microns, under), surface);
      return reflectanceXYZ(R)[1];
    };
    return over(hiding.chartBlack) / over(hiding.chartWhite);
  }

  function scatteringPerMicron(white, surface, hiding = HIDING) {
    let lo = 1e-4;
    let hi = 1e3;
    for (let i = 0; i < 80; i++) {
      const mid = Math.sqrt(lo * hi);
      if (contrastRatio(white, mid, hiding.dryMicrons, surface, hiding) < hiding.contrast) lo = mid;
      else hi = mid;
    }
    return Math.sqrt(lo * hi);
  }

  function solve(A, b) {
    const n = b.length;
    const M = A.map((row, i) => [...row, b[i]]);
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      [M[c], M[p]] = [M[p], M[c]];
      const d = M[c][c];
      if (Math.abs(d) < 1e-300) return null;
      for (let r = 0; r < n; r++) {
        if (r === c) continue;
        const f = M[r][c] / d;
        if (f === 0) continue;
        for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
      }
    }
    return M.map((row, i) => row[n] / row[i]);
  }

  function sampledXYZ(R, sampling) {
    return sampling.weights.map((w) => w.reduce((a, v, i) => a + v * R[i], 0));
  }

  function spectralSampling(films, surface, count = 10) {
    const set = [];
    const add = (K, S) => {
      const R = new Float64Array(N);
      for (let i = 0; i < N; i++) R[i] = saunderson(opaqueReflectance(K[i], S[i]), surface);
      const xyz = reflectanceXYZ(R);
      set.push({ R, xyz, lab: xyzLab(xyz) });
    };
    for (const f of films) add(f.K, f.S);
    let seed = 1;
    const pick = () => films[Math.floor(((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296) * films.length)];
    for (let t = 0, n = films.length >> 1; t < n; t++) {
      const a = pick();
      const b = pick();
      add(a.K.map((v, i) => (v + b.K[i]) / 2), a.S.map((v, i) => (v + b.S[i]) / 2));
    }
    const gram = (w) => {
      const G = Array.from({ length: N }, () => new Float64Array(N));
      const C = [0, 1, 2].map(() => new Float64Array(N));
      const T = [0, 0, 0];
      set.forEach((it, k) => {
        for (let i = 0; i < N; i++) {
          const a = w[k] * it.R[i];
          for (let j = i; j < N; j++) G[i][j] += a * it.R[j];
          for (let c = 0; c < 3; c++) C[c][i] += a * it.xyz[c];
        }
        for (let c = 0; c < 3; c++) T[c] += w[k] * it.xyz[c] ** 2;
      });
      for (let i = 0; i < N; i++) for (let j = 0; j < i; j++) G[i][j] = G[j][i];
      return { G, C, T };
    };
    const fit = (g, idx) => {
      const A = idx.map((i) => idx.map((j) => g.G[i][j]));
      let residual = 0;
      const weights = [0, 1, 2].map((c) => {
        const b = idx.map((i) => g.C[c][i]);
        const x = solve(A, b) || b.map(() => 0);
        residual += g.T[c] - x.reduce((a, v, i) => a + v * b[i], 0);
        return x;
      });
      return { weights, residual: Number.isFinite(residual) ? residual : Infinity };
    };
    const improve = (g, idx) => {
      let current = fit(g, idx).residual;
      for (let moved = true; moved; ) {
        moved = false;
        for (let k = 0; k < idx.length; k++) {
          for (let c = 0; c < N; c++) {
            if (idx.includes(c)) continue;
            const trial = idx.slice();
            trial[k] = c;
            trial.sort((a, b) => a - b);
            const r = fit(g, trial).residual;
            if (r < current * (1 - 1e-9)) {
              current = r;
              idx = trial;
              moved = true;
            }
          }
        }
      }
      return idx;
    };
    let w = set.map((it) => 1 / (it.xyz[1] + DARK));
    let idx = Array.from({ length: count }, (_, i) => Math.round((i * (N - 1)) / (count - 1)));
    let best = null;
    for (let round = 0; round < ROUNDS; round++) {
      const g = gram(w);
      idx = improve(g, idx);
      const { weights } = fit(g, idx);
      const sampling = { weights };
      const errors = set.map((it) => deltaE2000(xyzLab(sampledXYZ(idx.map((i) => it.R[i]), sampling)), it.lab));
      const worst = Math.max(...errors);
      if (!best || worst < best.worst) best = { indices: idx.slice(), weights, worst };
      w = w.map((v, i) => v * (1 + 4 * (errors[i] / worst) ** 2));
    }
    return { indices: best.indices, wavelengths: best.indices.map((i) => WAVELENGTHS[i]), weights: best.weights.map((x) => Array.from(x)), worst: best.worst };
  }

  const GLSL = `
float coatReflectance(float k, float s, float under) {
  float b = sqrt(k * k + 2.0 * k * s);
  float v = b < 1e-3 ? 1.0 - b * b / 3.0 : tanh(min(b, 20.0)) / b;
  return (v * (s - under * (k + s)) + under) / (v * (k + s - under * s) + 1.0);
}
float opaqueReflectance(float k, float s) {
  float a = k / max(s, 1e-12);
  return 1.0 + a - sqrt(a * a + 2.0 * a);
}
float ksRatio(float r) {
  return (1.0 - r) * (1.0 - r) / (2.0 * max(r, 1e-6));
}
float saunderson(float r, vec2 surface) {
  return surface.x + (1.0 - surface.x) * (1.0 - surface.y) * r / (1.0 - surface.y * r);
}
`;

  const api = {
    N,
    WAVELENGTHS,
    OZ_PER_GALLON,
    opaqueReflectance,
    ksRatio,
    saunderson,
    unsaunderson,
    recipeAmounts,
    recipeComposition,
    mixRecipes,
    pool,
    layerReflectance,
    filmKS,
    filmReflectance,
    reflectanceXYZ,
    xyzLab,
    labXYZ,
    lchLab,
    xyzSrgb,
    srgbXYZ,
    hexRgb,
    rgbHex,
    hexLab,
    lrvL,
    deltaE2000,
    appearance,
    predict,
    MICRONS_PER_MIL,
    HIDING,
    coatReflectance,
    contrastRatio,
    scatteringPerMicron,
    solve,
    sampledXYZ,
    spectralSampling,
    GLSL,
  };
  root.PaintPhysics = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
