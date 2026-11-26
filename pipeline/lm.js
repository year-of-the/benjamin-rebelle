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

function levenbergMarquardt(residuals, x0, opts = {}) {
  const maxIter = opts.maxIter ?? 200;
  const lower = opts.lower ?? x0.map(() => -Infinity);
  const upper = opts.upper ?? x0.map(() => Infinity);
  const clamp = (x) => x.map((v, i) => Math.min(upper[i], Math.max(lower[i], v)));
  let x = clamp(x0.slice());
  let r = residuals(x);
  let cost = r.reduce((a, v) => a + v * v, 0);
  let lambda = opts.lambda ?? 1e-2;
  for (let it = 0; it < maxIter; it++) {
    const J = [];
    for (let j = 0; j < x.length; j++) {
      const h = opts.step?.[j] ?? 1e-6 * Math.max(1, Math.abs(x[j]));
      const xp = x.slice();
      xp[j] = x[j] + h > upper[j] ? x[j] - h : x[j] + h;
      const rp = residuals(xp);
      const dh = xp[j] - x[j];
      J.push(rp.map((v, i) => (v - r[i]) / dh));
    }
    const n = x.length;
    const JTJ = Array.from({ length: n }, (_, a) => Array.from({ length: n }, (_, b) => {
      let s = 0;
      for (let i = 0; i < r.length; i++) s += J[a][i] * J[b][i];
      return s;
    }));
    const JTr = Array.from({ length: n }, (_, a) => {
      let s = 0;
      for (let i = 0; i < r.length; i++) s += J[a][i] * r[i];
      return s;
    });
    let improved = false;
    for (let tries = 0; tries < 12; tries++) {
      const A = JTJ.map((row, a) => row.map((v, b) => (a === b ? v + lambda * (v + 1e-12) : v)));
      const step = solve(A, JTr.map((v) => -v));
      if (!step) { lambda *= 10; continue; }
      const xn = clamp(x.map((v, i) => v + step[i]));
      const rn = residuals(xn);
      const cn = rn.reduce((a, v) => a + v * v, 0);
      if (Number.isFinite(cn) && cn < cost) {
        const gain = cost - cn;
        x = xn; r = rn; cost = cn; lambda = Math.max(lambda / 3, 1e-9); improved = true;
        if (gain < (opts.tol ?? 1e-10) * (1 + cost)) return { x, cost, r, iterations: it + 1 };
        break;
      }
      lambda *= 4;
    }
    if (!improved) break;
  }
  return { x, cost, r };
}

module.exports = { levenbergMarquardt, solve };
