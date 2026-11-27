(function (root) {
  const P = root.PaintPhysics;
  const NW = 10;
  const NV = 2 + 2 * NW;
  const MAX_CLUMPS = 40;
  const MAX_FLOW_STEPS = 4;
  const SCRATCH = 320;

  const LATEX = {
    volumeSolids: 0.43,
    coatWetMicrons: 3.8 * P.MICRONS_PER_MIL,
    touchDrySeconds: 3600,
    wetEdgeSeconds: 240,
    wetEdgeTestMicrons: 3 * P.MICRONS_PER_MIL,
    surfaceTension: 0.025,
    viscosity: 20,
    yieldStress: 4,
    packing: 0.64,
    milkPerSolidMicron: 0.015,
    glossWaterMicrons: 3,
    fanEvaporation: 2.35,
  };

  const BRUSH = {
    capacityMicrons: 6000,
    split: 0.5,
    release: 0.0275,
    pressMicrons: 6,
    touchMicrons: 4,
    stripe: 0.8,
    stripeMm: 1.2,
    lean: 0.12,
  };

  const GROUND = {
    primer: 'OC-65',
    primerName: 'Chantilly Lace',
    cottonLab: [80, 2, 12],
    pitchMm: 0.75,
    weaveMicrons: 70,
    primerMicrons: P.HIDING.dryMicrons,
  };

  function prepare(model, catalog) {
    const filmOf = (p) => P.filmKS(P.recipeComposition({ base: p.base, colorants: p.recipe }), model.materials);
    const films = new Map(catalog.paints.map((p) => [p.number, filmOf(p)]));
    const sampling = P.spectralSampling([...films.values()], model.surface, NW);
    const whiteness = (base) => P.predict({ [base]: 1 }, model).xyz[1];
    const whiteBase = [...new Set(catalog.paints.map((p) => p.base))].reduce((a, b) => (whiteness(b) > whiteness(a) ? b : a));
    const perMicron = P.scatteringPerMicron(P.filmKS({ [whiteBase]: 1 }, model.materials), model.surface);
    const at = (spectrum) => sampling.indices.map((i) => spectrum[i]);
    const vs = LATEX.volumeSolids;
    const wetPerMicron = (number) => {
      const f = films.get(number);
      return Float32Array.from([1 - vs, vs, ...at(f.K).map((k) => perMicron * vs * k), ...at(f.S).map((s) => perMicron * vs * s)]);
    };
    let cotton = null;
    for (const p of catalog.paints) {
      const d = P.deltaE2000(P.hexLab(p.hex), GROUND.cottonLab);
      if (!cotton || d < cotton.d) cotton = { p, d };
    }
    const raw = films.get(cotton.p.number);
    const primer = films.get(GROUND.primer);
    if (!primer) throw new Error(`The canvas is primed with ${GROUND.primerName} (${GROUND.primer}), which is not in the paint list on this computer, so the canvas cannot be shown. Running make in this folder rebuilds the list.`);
    const ground = {
      pitchMm: GROUND.pitchMm,
      weaveMicrons: GROUND.weaveMicrons,
      primerMicrons: GROUND.primerMicrons,
      primer: { K: at(primer.K).map((k) => perMicron * k), S: at(primer.S).map((s) => perMicron * s) },
      cotton: at(raw.K).map((k, i) => P.opaqueReflectance(k, at(raw.S)[i])),
    };
    return { sampling, wetPerMicron, ground };
  }

  function derived(latex) {
    const coatWater = (1 - latex.volumeSolids) * latex.coatWetMicrons;
    const evaporation = coatWater / latex.touchDrySeconds;
    const test = latex.wetEdgeTestMicrons;
    const setSolids = (latex.volumeSolids * test) / (test - evaporation * latex.wetEdgeSeconds);
    return { evaporation, setSolids, packWater: 1 / latex.packing - 1 };
  }

  const HEADER = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
precision highp sampler2D;
#define NW ${NW}
#define NV ${NV}
#define MAXC ${MAX_CLUMPS}
${P.GLSL}
uniform ivec2 uSize;
uniform uint uSalt;

uint hashu(uint x) {
  x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16;
  return x;
}

float quantum(float x, float u) {
  if (x <= 0.0) return 0.0;
  int e = ((floatBitsToInt(x) >> 23) & 255) - 127;
  float step = exp2(float(max(e - 10, -24)));
  return floor(x / step + u) * step;
}

void unpackFilm(uvec4 a, uvec4 b, uvec4 c, out float v[NV]) {
  v[0] = uintBitsToFloat(a.x);
  v[1] = uintBitsToFloat(a.y);
  uint q[10] = uint[10](a.z, a.w, b.x, b.y, b.z, b.w, c.x, c.y, c.z, c.w);
  for (int i = 0; i < 10; i++) {
    vec2 t = unpackHalf2x16(q[i]);
    v[2 + 2 * i] = t.x;
    v[3 + 2 * i] = t.y;
  }
}

void packFilm(float v[NV], ivec2 p, out uvec4 a, out uvec4 b, out uvec4 c) {
  uint q[10];
  uint seed = hashu(uint(p.x) * 2654435761u ^ hashu(uint(p.y) + uSalt));
  for (int i = 0; i < 10; i++) {
    seed = hashu(seed + uint(i));
    float u0 = float(seed & 0xffffu) / 65536.0;
    float u1 = float(seed >> 16) / 65536.0;
    q[i] = packHalf2x16(vec2(quantum(v[2 + 2 * i], u0), quantum(v[3 + 2 * i], u1)));
  }
  a = uvec4(floatBitsToUint(max(v[0], 0.0)), floatBitsToUint(max(v[1], 0.0)), q[0], q[1]);
  b = uvec4(q[2], q[3], q[4], q[5]);
  c = uvec4(q[6], q[7], q[8], q[9]);
}

uniform usampler2D uWet0;
uniform usampler2D uWet1;
uniform usampler2D uWet2;
uniform usampler2D uDry0;
uniform usampler2D uDry1;

ivec2 clampCell(ivec2 p) { return clamp(p, ivec2(0), uSize - 1); }

void readWet(ivec2 p, out float v[NV]) {
  unpackFilm(texelFetch(uWet0, p, 0), texelFetch(uWet1, p, 0), texelFetch(uWet2, p, 0), v);
}

float wetThickness(ivec2 p) {
  uvec4 a = texelFetch(uWet0, p, 0);
  return uintBitsToFloat(a.x) + uintBitsToFloat(a.y);
}

float dryHeight(ivec2 p) { return uintBitsToFloat(texelFetch(uDry1, p, 0).z); }

float surfaceHeight(ivec2 p) {
  p = clampCell(p);
  return dryHeight(p) + wetThickness(p);
}

void readDry(ivec2 p, out float R[NW], out float height, out float setWater, out float setSolids, out float setScatter) {
  uvec4 a = texelFetch(uDry0, p, 0);
  uvec4 b = texelFetch(uDry1, p, 0);
  uint q[5] = uint[5](a.x, a.y, a.z, a.w, b.x);
  for (int i = 0; i < 5; i++) {
    vec2 t = unpackHalf2x16(q[i]);
    R[2 * i] = t.x;
    R[2 * i + 1] = t.y;
  }
  setWater = uintBitsToFloat(b.y);
  height = uintBitsToFloat(b.z);
  vec2 setPair = unpackHalf2x16(b.w);
  setSolids = setPair.x;
  setScatter = setPair.y;
}

void packDry(float R[NW], float height, float setWater, float setSolids, float setScatter, ivec2 p, out uvec4 a, out uvec4 b) {
  uint q[5];
  uint seed = hashu(uint(p.y) * 2246822519u ^ hashu(uint(p.x) + uSalt * 3u));
  for (int i = 0; i < 5; i++) {
    seed = hashu(seed + uint(i));
    q[i] = packHalf2x16(vec2(quantum(R[2 * i], float(seed & 0xffffu) / 65536.0), quantum(R[2 * i + 1], float(seed >> 16) / 65536.0)));
  }
  seed = hashu(seed + 7u);
  uint setPair = packHalf2x16(vec2(quantum(setSolids, float(seed & 0xffffu) / 65536.0), quantum(setScatter, float(seed >> 16) / 65536.0)));
  a = uvec4(q[0], q[1], q[2], q[3]);
  b = uvec4(q[4], floatBitsToUint(max(setWater, 0.0)), floatBitsToUint(height), setPair);
}
`;

  const VERTEX = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

  const GROUND_SHADER = HEADER + `
uniform float uCellMm;
uniform float uPitchMm;
uniform float uWeaveMicrons;
uniform float uPrimerMicrons;
uniform float uPrimerK[NW];
uniform float uPrimerS[NW];
uniform float uCotton[NW];
layout(location = 0) out uvec4 oDry0;
layout(location = 1) out uvec4 oDry1;
layout(location = 2) out uvec4 oWet0;
layout(location = 3) out uvec4 oWet1;
layout(location = 4) out uvec4 oWet2;

float rand(float i, uint salt) { return float(hashu(uint(int(i) + 100000) * 747796405u + salt) >> 8) / 16777216.0; }

float wobble(float x, uint salt) {
  float i = floor(x);
  float f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return 2.0 * mix(rand(i, salt), rand(i + 1.0, salt), f) - 1.0;
}

vec3 nearestThread(float across, float along, float width, uint salt) {
  vec3 best = vec3(1e9, 0.0, 0.0);
  float n0 = floor(across);
  for (int k = -1; k <= 1; k++) {
    float n = n0 + float(k);
    float centre = n + 0.5 + 0.25 * (rand(n, salt) - 0.5) + 0.12 * wobble(along / 6.0 + 50.0 * rand(n, salt + 1u), salt + 2u);
    float spread = width * (1.0 + 0.25 * wobble(along / 2.2 + 50.0 * rand(n, salt + 3u), salt + 4u));
    float t = (across - centre) / spread;
    if (abs(t) < abs(best.x)) best = vec3(t, n, across - centre);
  }
  return best;
}

float threadHeight(vec3 th, float crossing, float along, uint salt) {
  float t = th.x;
  if (abs(t) >= 1.0) return 0.0;
  float n = th.y;
  float lift = 0.55 + 0.45 * cos(3.14159265 * (crossing + n));
  float thick = (0.8 + 0.4 * rand(n, salt + 5u)) * (1.0 + 0.2 * wobble(along / 1.6 + 50.0 * rand(n, salt + 6u), salt + 7u));
  return sqrt(1.0 - t * t) * lift * thick;
}

float weave(vec2 mm) {
  vec2 g = mm / (uPitchMm * vec2(0.9, 1.1));
  vec3 warp = nearestThread(g.x, g.y, 0.36, 11u);
  vec3 weft = nearestThread(g.y, g.x, 0.46, 23u);
  return max(threadHeight(warp, weft.y + weft.z, g.y, 11u), 1.1 * threadHeight(weft, warp.y + 1.0 + warp.z, g.x, 23u));
}

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec2 mm = (vec2(p) + 0.5) * uCellMm;
  float bare = weave(mm) * uWeaveMicrons;
  float primer = uPrimerMicrons + 0.5 * (0.5 * uWeaveMicrons - bare);
  float R[NW];
  for (int i = 0; i < NW; i++) R[i] = coatReflectance(uPrimerK[i] * primer, uPrimerS[i] * primer, uCotton[i]);
  packDry(R, bare + primer, 0.0, 0.0, 0.0, p, oDry0, oDry1);
  oWet0 = uvec4(0u);
  oWet1 = uvec4(0u);
  oWet2 = uvec4(0u);
}
`;

  const PRESSURE = HEADER + `
uniform float uCellMetres;
uniform float uSurfaceTension;
layout(location = 0) out vec4 oPressure;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  float h = surfaceHeight(p);
  float lap = surfaceHeight(p + ivec2(1, 0)) + surfaceHeight(p - ivec2(1, 0)) + surfaceHeight(p + ivec2(0, 1)) + surfaceHeight(p - ivec2(0, 1)) - 4.0 * h;
  oPressure = vec4(-uSurfaceTension * lap * 1e-6 / (uCellMetres * uCellMetres), 0.0, 0.0, 0.0);
}
`;

  const FLUX = HEADER + `
uniform sampler2D uPressure;
uniform float uCellMetres;
uniform float uViscosity;
uniform float uYield;
uniform float uDt;
uniform float uMobilityCap;
uniform ivec4 uRegion;
layout(location = 0) out vec4 oFlux;

bool inside(ivec2 q) { return all(greaterThanEqual(q, uRegion.xy)) && all(lessThan(q, uRegion.zw)); }

float face(float p0, float p1, float h0, float h1) {
  float hf = 0.5 * (h0 + h1) * 1e-6;
  float G = (p1 - p0) / uCellMetres;
  if (hf <= 0.0 || G == 0.0) return 0.0;
  float r = uYield / (abs(G) * hf);
  if (r >= 1.0) return 0.0;
  float bingham = (1.0 - r) * (1.0 - r) * (1.0 + 0.5 * r);
  float mobility = min(hf * hf * hf / (3.0 * uViscosity), uMobilityCap);
  float moved = -mobility * G * bingham * uDt / uCellMetres * 1e6;
  float source = moved > 0.0 ? h0 : h1;
  return clamp(moved, -0.2 * source, 0.2 * source);
}

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  float p0 = texelFetch(uPressure, p, 0).x;
  float h0 = wetThickness(p);
  vec2 f = vec2(0.0);
  if (!inside(p)) {
    oFlux = vec4(0.0);
    return;
  }
  if (inside(p + ivec2(1, 0))) f.x = face(p0, texelFetch(uPressure, p + ivec2(1, 0), 0).x, h0, wetThickness(p + ivec2(1, 0)));
  if (inside(p + ivec2(0, 1))) f.y = face(p0, texelFetch(uPressure, p + ivec2(0, 1), 0).x, h0, wetThickness(p + ivec2(0, 1)));
  oFlux = vec4(f, 0.0, 0.0);
}
`;

  const UPDATE = HEADER + `
uniform sampler2D uFlux;
uniform float uEvaporate;
uniform float uSetSolids;
uniform bool uFlow;
layout(location = 0) out uvec4 oWet0;
layout(location = 1) out uvec4 oWet1;
layout(location = 2) out uvec4 oWet2;
layout(location = 3) out uvec4 oDry0;
layout(location = 4) out uvec4 oDry1;

void exchange(inout float v[NV], float own[NV], float ownH, ivec2 q, float moved) {
  if (moved == 0.0) return;
  if (moved > 0.0) {
    float frac = moved / max(ownH, 1e-12);
    for (int k = 0; k < NV; k++) v[k] -= frac * own[k];
  } else {
    float n[NV];
    readWet(q, n);
    float frac = -moved / max(n[0] + n[1], 1e-12);
    for (int k = 0; k < NV; k++) v[k] += frac * n[k];
  }
}

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  float own[NV];
  readWet(p, own);
  float v[NV] = own;
  float ownH = own[0] + own[1];
  if (uFlow) {
    vec2 f = texelFetch(uFlux, p, 0).xy;
    float left = p.x > 0 ? texelFetch(uFlux, p - ivec2(1, 0), 0).x : 0.0;
    float down = p.y > 0 ? texelFetch(uFlux, p - ivec2(0, 1), 0).y : 0.0;
    exchange(v, own, ownH, p + ivec2(1, 0), f.x);
    exchange(v, own, ownH, p + ivec2(0, 1), f.y);
    exchange(v, own, ownH, p - ivec2(1, 0), -left);
    exchange(v, own, ownH, p - ivec2(0, 1), -down);
  }
  float R[NW];
  float height, setWater, setSolids, setScatter;
  readDry(p, R, height, setWater, setSolids, setScatter);
  float evaporate = uEvaporate;
  float fromWet = min(max(v[0], 0.0), evaporate);
  v[0] -= fromWet;
  evaporate -= fromWet;
  setWater = max(setWater - evaporate, 0.0);
  if (setWater <= 0.0) {
    setSolids = 0.0;
    setScatter = 0.0;
  }
  for (int k = 0; k < NV; k++) v[k] = max(v[k], 0.0);
  if (v[1] > 0.0 && v[1] >= uSetSolids * (v[0] + v[1])) {
    for (int i = 0; i < NW; i++) R[i] = coatReflectance(v[2 + i], v[12 + i], R[i]);
    float scatter = 0.0;
    for (int i = 0; i < NW; i++) scatter += v[12 + i] / float(NW);
    height += v[1];
    setWater += v[0];
    setSolids += v[1];
    setScatter += scatter;
    for (int k = 0; k < NV; k++) v[k] = 0.0;
  } else if (v[1] <= 0.0 && v[0] <= 0.0) {
    for (int k = 0; k < NV; k++) v[k] = 0.0;
  }
  packFilm(v, p, oWet0, oWet1, oWet2);
  packDry(R, height, setWater, setSolids, setScatter, p, oDry0, oDry1);
}
`;

  const CONTACT = `
uniform vec4 uClumpA[MAXC];
uniform vec4 uClumpB[MAXC];
uniform vec4 uClumpC[MAXC];
uniform int uClumps;
uniform float uSplit;
uniform float uRelease;
uniform float uTipCapacity;
uniform float uPress;
uniform float uTouch;
uniform float uStripe;
uniform float uStripeCells;
uniform float uLean;
uniform vec2 uBrushAt;
uniform vec2 uBrushAxis;
uniform float uSeed;
uniform sampler2D uLoad0;
uniform sampler2D uLoad1;
uniform sampler2D uLoad2;
uniform sampler2D uLoad3;
uniform sampler2D uLoad4;
uniform sampler2D uLoad5;

void readLoad(int i, int row, out float b[NV]) {
  ivec2 c = ivec2(i, row);
  vec4 l0 = texelFetch(uLoad0, c, 0);
  vec4 l1 = texelFetch(uLoad1, c, 0);
  vec4 l2 = texelFetch(uLoad2, c, 0);
  vec4 l3 = texelFetch(uLoad3, c, 0);
  vec4 l4 = texelFetch(uLoad4, c, 0);
  vec4 l5 = texelFetch(uLoad5, c, 0);
  b = float[NV](l0.x, l0.y, l0.z, l0.w, l1.x, l1.y, l1.z, l1.w, l2.x, l2.y, l2.z, l2.w, l3.x, l3.y, l3.z, l3.w, l4.x, l4.y, l4.z, l4.w, l5.x, l5.y);
}

float footprint(int i, ivec2 p) {
  vec2 q = vec2(p) + 0.5 - uClumpA[i].xy;
  vec2 dir = uClumpA[i].zw;
  float a = dot(q, dir) / uClumpB[i].y;
  float x = abs(dot(q, vec2(-dir.y, dir.x))) / uClumpB[i].x;
  if (abs(a) >= 1.0 || x >= 1.0) return 0.0;
  return (0.5 + 0.5 * cos(3.14159265 * a)) * smoothstep(1.0, 0.55, x);
}

float streak(ivec2 p) {
  float s = dot(vec2(p) + 0.5 - uBrushAt, uBrushAxis) / uStripeCells + uSeed;
  float i = floor(s);
  float f = fract(s);
  f = f * f * (3.0 - 2.0 * f);
  float a = float(hashu(uint(int(i) + 100000)) >> 8) / 16777216.0;
  float b = float(hashu(uint(int(i) + 100001)) >> 8) / 16777216.0;
  return 2.0 * mix(a, b, f) - 1.0;
}

float share(int i, float streaked, float c[NV], float t[NV]) {
  float tip = t[0] + t[1];
  float contact = c[0] + c[1] + tip;
  float phi = contact > 0.0 ? max(uSplit, 1.0 - max(uTipCapacity, tip) / contact) : uSplit;
  float g = max(0.2, streaked + uLean * uClumpC[i].x);
  return g * phi / (1.0 - phi + g * phi);
}

float filled(float t[NV], float phi, float D, float top) {
  float tip = t[0] + t[1];
  return tip > 0.0 ? (1.0 - phi) * clamp(top - D, 0.0, tip) / tip : 0.0;
}

float touching(float H, float top, float tip) {
  float reach = top - uPress - tip;
  return smoothstep(reach - uTouch, reach + uTouch, H);
}
`;

  const CLUMP = HEADER + CONTACT + `
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
layout(location = 2) out vec4 o2;
layout(location = 3) out vec4 o3;
layout(location = 4) out vec4 o4;
layout(location = 5) out vec4 o5;

void main() {
  int i = int(gl_FragCoord.x);
  float t[NV];
  float r[NV];
  readLoad(i, 0, t);
  readLoad(i, 1, r);
  float top = -1e30;
  if (i < uClumps && uClumpB[i].z > 0.0) {
    float reach = max(uClumpB[i].x, uClumpB[i].y) + 1.0;
    ivec2 lo = max(ivec2(floor(uClumpA[i].xy - reach)), ivec2(0));
    ivec2 hi = min(ivec2(ceil(uClumpA[i].xy + reach)), uSize - 1);
    for (int y = lo.y; y <= hi.y; y++)
      for (int x = lo.x; x <= hi.x; x++) {
        ivec2 p = ivec2(x, y);
        if (footprint(i, p) > 0.0) top = max(top, dryHeight(p));
      }
    float tip = t[0] + t[1];
    float sum[NV];
    for (int k = 0; k < NV; k++) sum[k] = 0.0;
    for (int y = lo.y; y <= hi.y; y++)
      for (int x = lo.x; x <= hi.x; x++) {
        ivec2 p = ivec2(x, y);
        float w = footprint(i, p);
        if (w <= 0.0) continue;
        float c[NV];
        readWet(p, c);
        float D = dryHeight(p);
        w *= touching(D + c[0] + c[1], top, tip);
        if (w <= 0.0) continue;
        float a = uClumpB[i].z * w;
        float phi = share(i, 1.0 + uStripe * streak(p), c, t);
        float fill = filled(t, phi, D, top);
        for (int k = 0; k < NV; k++) sum[k] += a * (phi * c[k] + (phi + fill) * t[k] - c[k]);
      }
    float area = 3.14159265 * uClumpB[i].x * uClumpB[i].y;
    for (int k = 0; k < NV; k++) t[k] = max(t[k] - sum[k] / area, 0.0);
  }
  float tip = t[0] + t[1];
  float held = r[0] + r[1];
  float want = uRelease * (tip + held);
  if (tip < want && held > 0.0) {
    float f = min((want - tip) / held, 1.0);
    for (int k = 0; k < NV; k++) {
      float m = f * r[k];
      t[k] += m;
      r[k] -= m;
    }
  } else if (tip > want) {
    float f = (tip - want) / tip;
    for (int k = 0; k < NV; k++) {
      float m = f * t[k];
      r[k] += m;
      t[k] -= m;
    }
  }
  float b[NV];
  if (int(gl_FragCoord.y) == 0) b = t;
  else b = r;
  o0 = vec4(b[0], b[1], b[2], b[3]);
  o1 = vec4(b[4], b[5], b[6], b[7]);
  o2 = vec4(b[8], b[9], b[10], b[11]);
  o3 = vec4(b[12], b[13], b[14], b[15]);
  o4 = vec4(b[16], b[17], b[18], b[19]);
  o5 = vec4(b[20], b[21], top, 0.0);
}
`;

  const STAMP = HEADER + CONTACT + `
uniform sampler2D uTop;
uniform ivec2 uOrigin;
layout(location = 0) out uvec4 oWet0;
layout(location = 1) out uvec4 oWet1;
layout(location = 2) out uvec4 oWet2;

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy) + uOrigin;
  float c[NV];
  readWet(p, c);
  float D = dryHeight(p);
  float H = D + c[0] + c[1];
  float streaked = 1.0 + uStripe * streak(p);
  float d[NV];
  for (int k = 0; k < NV; k++) d[k] = 0.0;
  for (int i = 0; i < MAXC; i++) {
    if (i >= uClumps) break;
    if (uClumpB[i].z <= 0.0) continue;
    float w = footprint(i, p);
    if (w <= 0.0) continue;
    vec4 l0 = texelFetch(uLoad0, ivec2(i, 0), 0);
    float top = texelFetch(uTop, ivec2(i, 0), 0).z;
    w *= touching(H, top, l0.x + l0.y);
    if (w <= 0.0) continue;
    float t[NV];
    readLoad(i, 0, t);
    float a = uClumpB[i].z * w;
    float phi = share(i, streaked, c, t);
    float fill = filled(t, phi, D, top);
    for (int k = 0; k < NV; k++) d[k] += a * (phi * c[k] + (phi + fill) * t[k] - c[k]);
  }
  for (int k = 0; k < NV; k++) c[k] = max(c[k] + d[k], 0.0);
  packFilm(c, p, oWet0, oWet1, oWet2);
}
`;

  const COLOUR = HEADER + `
uniform float uWX[NW];
uniform float uWY[NW];
uniform float uWZ[NW];
uniform vec2 uSurface;
uniform float uMilk;
uniform float uPackWater;
uniform float uGlossWater;
uniform float uCellMicrons;
layout(location = 0) out vec4 oColour;
layout(location = 1) out vec4 oShape;

const mat3 XYZ_RGB = mat3(3.2404542, -0.969266, 0.0556434, -1.5371385, 1.8760108, -0.2040259, -0.4985314, 0.041556, 1.0572252);

float milk(float water, float solids) {
  if (solids <= 0.0) return 0.0;
  return uMilk * solids * clamp(water / (solids * uPackWater), 0.0, 1.0);
}

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  float v[NV];
  readWet(p, v);
  float R[NW];
  float height, setWater, setSolids, setScatter;
  readDry(p, R, height, setWater, setSolids, setScatter);
  float milkSet = milk(setWater, setSolids);
  float clearing = setScatter / max(setScatter + milkSet, 1e-12);
  float milkWet = milk(v[0], v[1]);
  vec3 xyz = vec3(0.0);
  for (int i = 0; i < NW; i++) {
    float r = R[i];
    if (milkSet > 0.0) r = opaqueReflectance(ksRatio(r) * clearing, 1.0);
    r = coatReflectance(v[2 + i], v[12 + i] + milkWet, r);
    xyz += saunderson(r, uSurface) * vec3(uWX[i], uWY[i], uWZ[i]);
  }
  float freeWater = max(v[0] - v[1] * uPackWater, setWater - setSolids * uPackWater);
  float gloss = clamp(freeWater / uGlossWater, 0.0, 1.0);
  vec2 slope = vec2(surfaceHeight(p + ivec2(1, 0)) - surfaceHeight(p - ivec2(1, 0)), surfaceHeight(p + ivec2(0, 1)) - surfaceHeight(p - ivec2(0, 1))) / (2.0 * uCellMicrons);
  oColour = vec4(XYZ_RGB * xyz, gloss);
  oShape = vec4(slope, 0.0, 0.0);
}
`;

  const DISPLAY = `#version 300 es
precision highp float;
uniform sampler2D uColour;
uniform sampler2D uShape;
uniform vec2 uGrid;
uniform vec2 uView;
uniform float uDpr;
uniform vec3 uLight;
uniform float uSpecular;
uniform float uSheenTilt;
uniform float uSheenWidth;
out vec4 o;

float encode(float c) {
  c = clamp(c, 0.0, 1.0);
  return c <= 0.0031308 ? 12.92 * c : 1.055 * pow(c, 1.0 / 2.4) - 0.055;
}

void main() {
  vec2 css = vec2(gl_FragCoord.x, uView.y - gl_FragCoord.y) / uDpr;
  vec2 uv = css / uGrid;
  if (uv.x > 1.0 || uv.y > 1.0) {
    o = vec4(0.553, 0.545, 0.525, 1.0);
    return;
  }
  vec4 c = texture(uColour, uv);
  vec2 g = texture(uShape, uv).xy;
  float shade = max(0.0, 1.0 - dot(g, uLight.xy) / uLight.z);
  vec2 tilt = -g - uSheenTilt * normalize(uLight.xy);
  float spec = c.a * uSpecular * exp(-dot(tilt, tilt) / (2.0 * uSheenWidth * uSheenWidth));
  vec3 rgb = c.rgb * shade + spec;
  float dither = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  o = vec4(encode(rgb.r) + dither, encode(rgb.g) + dither, encode(rgb.b) + dither, 1.0);
}
`;

  const PROBE = HEADER + `
uniform bool uWetOnly;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  uvec4 a = texelFetch(uWet0, p, 0);
  bool wet = uintBitsToFloat(a.x) + uintBitsToFloat(a.y) > 0.0;
  bool damp = uintBitsToFloat(texelFetch(uDry1, p, 0).y) > 0.0;
  if (!(wet || (!uWetOnly && damp))) discard;
  o = vec4(1.0);
}
`;

  function create(canvas, setup) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('This browser cannot run WebGL 2.');
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('This browser cannot render to floating-point textures.');
    if (gl.getParameter(gl.MAX_DRAW_BUFFERS) < 6) throw new Error('This graphics processor cannot write six layers at once.');

    const rates = derived(LATEX);
    const W = setup.width;
    const H = setup.height;
    const cellMm = setup.cellMm;
    const cellMetres = cellMm / 1000;

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

    function program(source) {
      const compile = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
      };
      const p = gl.createProgram();
      gl.attachShader(p, compile(gl.VERTEX_SHADER, VERTEX));
      gl.attachShader(p, compile(gl.FRAGMENT_SHADER, source));
      gl.bindAttribLocation(p, 0, 'aPos');
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const locations = new Map();
      const loc = (name) => {
        if (!locations.has(name)) locations.set(name, gl.getUniformLocation(p, name));
        return locations.get(name);
      };
      return { p, loc };
    }

    const programs = {
      ground: program(GROUND_SHADER),
      pressure: program(PRESSURE),
      flux: program(FLUX),
      update: program(UPDATE),
      clump: program(CLUMP),
      stamp: program(STAMP),
      colour: program(COLOUR),
      display: program(DISPLAY),
      probe: program(PROBE),
    };

    function texture(w, h, internal, filter) {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, internal, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter || gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter || gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }

    function target(textures) {
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      textures.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
      gl.drawBuffers(textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      if (status !== gl.FRAMEBUFFER_COMPLETE) throw new Error('framebuffer incomplete ' + status);
      return { f, textures };
    }

    const uint = () => texture(W, H, gl.RGBA32UI);
    const states = [0, 1].map(() => ({ wet: [uint(), uint(), uint()], dry: [uint(), uint()] }));
    for (const s of states) {
      s.all = target([...s.wet, ...s.dry]);
      s.wetOnly = target(s.wet);
      s.ground = target([...s.dry, ...s.wet]);
    }
    const pressure = texture(W, H, gl.R32F);
    const flux = texture(W, H, gl.RG32F);
    const colour = texture(W, H, gl.RGBA16F, gl.LINEAR);
    const shape = texture(W, H, gl.RG16F, gl.LINEAR);
    const pressureTarget = target([pressure]);
    const fluxTarget = target([flux]);
    const colourTarget = target([colour, shape]);
    const scratch = target([0, 1, 2].map(() => texture(SCRATCH, SCRATCH, gl.RGBA32UI)));
    const loads = [0, 1].map(() => {
      const t = [0, 1, 2, 3, 4, 5].map(() => texture(MAX_CLUMPS, 2, gl.RGBA32F));
      return { t, target: target(t) };
    });
    let cur = 0;
    let load = 0;
    let salt = 1;
    let region = null;
    let dirty = null;
    let activity = { flowing: false, drying: false };
    let generation = 0;
    const queries = [];

    function grow(a, b) {
      if (!a) return b && { ...b };
      if (!b) return a;
      return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
    }

    function clip(r) {
      const x0 = Math.max(0, Math.floor(r.x0));
      const y0 = Math.max(0, Math.floor(r.y0));
      const x1 = Math.min(W, Math.ceil(r.x1));
      const y1 = Math.min(H, Math.ceil(r.y1));
      return x1 > x0 && y1 > y0 ? { x0, y0, x1, y1 } : null;
    }

    function bindCommon(prog) {
      gl.uniform2i(prog.loc('uSize'), W, H);
      gl.uniform1ui(prog.loc('uSalt'), (salt = (salt * 1664525 + 1013904223) >>> 0));
    }

    function bindState(prog, s) {
      const names = ['uWet0', 'uWet1', 'uWet2', 'uDry0', 'uDry1'];
      const tex = [...s.wet, ...s.dry];
      names.forEach((n, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, tex[i]);
        gl.uniform1i(prog.loc(n), i);
      });
      bindCommon(prog);
    }

    function bindTexture(prog, name, unit, tex) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(prog.loc(name), unit);
    }

    function draw(prog, fbo, rect, vw, vh) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo ? fbo.f : null);
      gl.viewport(0, 0, vw || W, vh || H);
      if (rect) {
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(rect.x0, rect.y0, rect.x1 - rect.x0, rect.y1 - rect.y0);
      } else gl.disable(gl.SCISSOR_TEST);
      gl.useProgram(prog.p);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function blit(from, to, count, rect, at) {
      const dx = at ? at.x - rect.x0 : 0;
      const dy = at ? at.y - rect.y0 : 0;
      gl.disable(gl.SCISSOR_TEST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.f);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.f);
      for (let i = 0; i < count; i++) {
        gl.readBuffer(gl.COLOR_ATTACHMENT0 + i);
        gl.drawBuffers(Array.from({ length: i + 1 }, (_, k) => (k === i ? gl.COLOR_ATTACHMENT0 + i : gl.NONE)));
        gl.blitFramebuffer(rect.x0, rect.y0, rect.x1, rect.y1, rect.x0 + dx, rect.y0 + dy, rect.x1 + dx, rect.y1 + dy, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      }
      gl.drawBuffers(Array.from({ length: to.textures.length }, (_, k) => gl.COLOR_ATTACHMENT0 + k));
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    function ground() {
      const g = programs.ground;
      gl.useProgram(g.p);
      gl.uniform1f(g.loc('uCellMm'), cellMm);
      gl.uniform1f(g.loc('uPitchMm'), setup.ground.pitchMm);
      gl.uniform1f(g.loc('uWeaveMicrons'), setup.ground.weaveMicrons);
      gl.uniform1f(g.loc('uPrimerMicrons'), setup.ground.primerMicrons);
      gl.uniform1fv(g.loc('uPrimerK'), setup.ground.primer.K);
      gl.uniform1fv(g.loc('uPrimerS'), setup.ground.primer.S);
      gl.uniform1fv(g.loc('uCotton'), setup.ground.cotton);
      for (const s of states) {
        bindCommon(g);
        draw(g, s.ground);
      }
      generation++;
      region = null;
      activity = { flowing: false, drying: false };
      dirty = { x0: 0, y0: 0, x1: W, y1: H };
    }

    function step(dt, fan, flow) {
      if (!region) return;
      const s = states[cur];
      const next = states[1 - cur];
      const evaporate = rates.evaporation * (fan ? LATEX.fanEvaporation : 1) * dt;
      if (flow) {
        const pr = programs.pressure;
        gl.useProgram(pr.p);
        bindState(pr, s);
        gl.uniform1f(pr.loc('uCellMetres'), cellMetres);
        gl.uniform1f(pr.loc('uSurfaceTension'), LATEX.surfaceTension);
        const halo = { x0: Math.max(0, region.x0 - 1), y0: Math.max(0, region.y0 - 1), x1: Math.min(W, region.x1 + 1), y1: Math.min(H, region.y1 + 1) };
        draw(pr, pressureTarget, halo);
        const fx = programs.flux;
        gl.useProgram(fx.p);
        bindState(fx, s);
        bindTexture(fx, 'uPressure', 5, pressure);
        gl.uniform1f(fx.loc('uCellMetres'), cellMetres);
        gl.uniform1f(fx.loc('uViscosity'), LATEX.viscosity);
        gl.uniform1f(fx.loc('uYield'), LATEX.yieldStress);
        gl.uniform1f(fx.loc('uDt'), dt);
        gl.uniform1f(fx.loc('uMobilityCap'), (0.8 * cellMetres ** 4) / (32 * LATEX.surfaceTension * dt));
        gl.uniform4i(fx.loc('uRegion'), region.x0, region.y0, region.x1, region.y1);
        draw(fx, fluxTarget, halo);
      }
      const up = programs.update;
      gl.useProgram(up.p);
      bindState(up, s);
      bindTexture(up, 'uFlux', 5, flux);
      gl.uniform1f(up.loc('uEvaporate'), evaporate);
      gl.uniform1f(up.loc('uSetSolids'), rates.setSolids);
      gl.uniform1i(up.loc('uFlow'), flow ? 1 : 0);
      draw(up, next.all, region);
      cur = 1 - cur;
      dirty = grow(dirty, region);
    }

    function advance(seconds, fan) {
      if (!region || seconds <= 0) return;
      if (activity.flowing) {
        const dtMax = 1 / 30 + 1e-6;
        const steps = Math.min(Math.ceil(seconds / dtMax), MAX_FLOW_STEPS);
        const dt = Math.min(dtMax, seconds / steps);
        for (let i = 0; i < steps; i++) step(dt, fan, true);
        const rest = seconds - steps * dt;
        if (rest > 1e-6) step(rest, fan, false);
      } else if (activity.drying) step(seconds, fan, false);
    }

    function touch(rect) {
      const r = clip(rect);
      if (!r) return;
      region = grow(region, r);
      dirty = grow(dirty, r);
      generation++;
      activity.flowing = true;
      activity.drying = true;
    }

    function setClumps(prog, s) {
      const clumps = s.clumps;
      const a = new Float32Array(MAX_CLUMPS * 4);
      const b = new Float32Array(MAX_CLUMPS * 4);
      const d = new Float32Array(MAX_CLUMPS * 4);
      clumps.forEach((c, i) => {
        a.set([c.x, c.y, c.dx, c.dy], 4 * i);
        b.set([c.across, c.along, c.alpha, 0], 4 * i);
        d[4 * i] = c.lean;
      });
      gl.uniform4fv(prog.loc('uClumpA'), a);
      gl.uniform4fv(prog.loc('uClumpB'), b);
      gl.uniform4fv(prog.loc('uClumpC'), d);
      gl.uniform1i(prog.loc('uClumps'), clumps.length);
      gl.uniform1f(prog.loc('uSplit'), BRUSH.split);
      gl.uniform1f(prog.loc('uRelease'), BRUSH.release);
      gl.uniform1f(prog.loc('uTipCapacity'), BRUSH.release * BRUSH.capacityMicrons);
      gl.uniform1f(prog.loc('uPress'), BRUSH.pressMicrons * (setup.press ? setup.press() : 1));
      gl.uniform1f(prog.loc('uTouch'), BRUSH.touchMicrons);
      gl.uniform1f(prog.loc('uStripe'), BRUSH.stripe);
      gl.uniform1f(prog.loc('uStripeCells'), BRUSH.stripeMm / cellMm);
      gl.uniform1f(prog.loc('uLean'), BRUSH.lean);
      gl.uniform2f(prog.loc('uBrushAt'), s.at[0], s.at[1]);
      gl.uniform2f(prog.loc('uBrushAxis'), s.axis[0], s.axis[1]);
      gl.uniform1f(prog.loc('uSeed'), s.seed);
      for (let k = 0; k < 6; k++) bindTexture(prog, 'uLoad' + k, 6 + k, loads[load].t[k]);
    }

    function stamp(s) {
      const live = s.clumps.filter((c) => c.alpha > 0);
      if (!live.length) return;
      let box = null;
      for (const c of live) {
        const r = Math.max(c.across, c.along) + 2;
        box = grow(box, { x0: c.x - r, y0: c.y - r, x1: c.x + r, y1: c.y + r });
      }
      box = clip(box);
      if (!box) return;
      touch(box);
      const state = states[cur];
      const cl = programs.clump;
      gl.useProgram(cl.p);
      bindState(cl, state);
      setClumps(cl, s);
      draw(cl, loads[1 - load].target, null, MAX_CLUMPS, 2);
      const st = programs.stamp;
      gl.useProgram(st.p);
      bindState(st, state);
      setClumps(st, s);
      bindTexture(st, 'uTop', 12, loads[1 - load].t[5]);
      for (let y = box.y0; y < box.y1; y += SCRATCH)
        for (let x = box.x0; x < box.x1; x += SCRATCH) {
          const w = Math.min(SCRATCH, box.x1 - x);
          const h = Math.min(SCRATCH, box.y1 - y);
          gl.useProgram(st.p);
          gl.uniform2i(st.loc('uOrigin'), x, y);
          draw(st, scratch, { x0: 0, y0: 0, x1: w, y1: h }, SCRATCH, SCRATCH);
          blit(scratch, state.wetOnly, 3, { x0: 0, y0: 0, x1: w, y1: h }, { x, y });
        }
      load = 1 - load;
    }

    function setLoads(list) {
      const data = [0, 1, 2, 3, 4, 5].map(() => new Float32Array(MAX_CLUMPS * 8));
      list.forEach((pair, i) =>
        pair.forEach((v, row) => {
          for (let k = 0; k < NV; k++) data[k >> 2][4 * (row * MAX_CLUMPS + i) + (k & 3)] = v[k];
        }),
      );
      for (const l of loads)
        l.t.forEach((t, k) => {
          gl.bindTexture(gl.TEXTURE_2D, t);
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MAX_CLUMPS, 2, gl.RGBA, gl.FLOAT, data[k]);
        });
    }

    function readLoads(count) {
      const out = Array.from({ length: count }, () => [new Float32Array(NV), new Float32Array(NV)]);
      const px = new Float32Array(MAX_CLUMPS * 8);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, loads[load].target.f);
      for (let k = 0; k < 6; k++) {
        gl.readBuffer(gl.COLOR_ATTACHMENT0 + k);
        gl.readPixels(0, 0, MAX_CLUMPS, 2, gl.RGBA, gl.FLOAT, px);
        for (let i = 0; i < count; i++)
          for (let row = 0; row < 2; row++) for (let c = 0; c < 4; c++) if (4 * k + c < NV) out[i][row][4 * k + c] = px[4 * (row * MAX_CLUMPS + i) + c];
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      return out;
    }

    function shade() {
      if (!dirty) return false;
      const r = clip(dirty);
      dirty = null;
      if (!r) return false;
      const c = programs.colour;
      gl.useProgram(c.p);
      bindState(c, states[cur]);
      const w = setup.sampling.weights;
      gl.uniform1fv(c.loc('uWX'), w[0]);
      gl.uniform1fv(c.loc('uWY'), w[1]);
      gl.uniform1fv(c.loc('uWZ'), w[2]);
      gl.uniform2f(c.loc('uSurface'), setup.surface.k1, setup.surface.k2);
      gl.uniform1f(c.loc('uMilk'), LATEX.milkPerSolidMicron);
      gl.uniform1f(c.loc('uPackWater'), rates.packWater);
      gl.uniform1f(c.loc('uGlossWater'), LATEX.glossWaterMicrons);
      gl.uniform1f(c.loc('uCellMicrons'), cellMm * 1000);
      draw(c, colourTarget, { x0: Math.max(0, r.x0 - 1), y0: Math.max(0, r.y0 - 1), x1: Math.min(W, r.x1 + 1), y1: Math.min(H, r.y1 + 1) });
      return true;
    }

    function display(view) {
      const d = programs.display;
      gl.useProgram(d.p);
      bindTexture(d, 'uColour', 0, colour);
      bindTexture(d, 'uShape', 1, shape);
      gl.uniform2f(d.loc('uGrid'), W, H);
      gl.uniform2f(d.loc('uView'), view.width, view.height);
      gl.uniform1f(d.loc('uDpr'), view.dpr);
      const light = setup.light;
      gl.uniform3f(d.loc('uLight'), light.x, light.y, light.z);
      gl.uniform1f(d.loc('uSpecular'), setup.specular);
      gl.uniform1f(d.loc('uSheenTilt'), setup.sheen.tilt);
      gl.uniform1f(d.loc('uSheenWidth'), setup.sheen.width);
      draw(d, null, null, view.width, view.height);
    }

    function probe() {
      if (!region) return;
      for (const q of queries.splice(0)) {
        if (!gl.getQueryParameter(q.q, gl.QUERY_RESULT_AVAILABLE)) {
          queries.push(q);
          continue;
        }
        const any = gl.getQueryParameter(q.q, gl.QUERY_RESULT);
        gl.deleteQuery(q.q);
        if (q.generation !== generation) continue;
        if (!any) activity[q.kind] = false;
      }
      if (queries.length) return;
      const pr = programs.probe;
      for (const kind of ['flowing', 'drying']) {
        if (!activity[kind]) continue;
        gl.useProgram(pr.p);
        bindState(pr, states[cur]);
        gl.uniform1i(pr.loc('uWetOnly'), kind === 'flowing' ? 1 : 0);
        gl.colorMask(false, false, false, false);
        const q = gl.createQuery();
        gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, q);
        draw(pr, colourTarget, region);
        gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE);
        gl.colorMask(true, true, true, true);
        queries.push({ q, kind, generation });
      }
      if (!activity.flowing && !activity.drying) settle();
    }

    function settle() {
      if (!region) return;
      blit(states[cur].all, states[1 - cur].all, 5, region);
      region = null;
    }

    ground();

    return {
      brush: BRUSH,
      ground,
      advance,
      stamp,
      setLoads,
      readLoads,
      shade,
      display,
      probe,
      get activity() {
        return { ...activity, region: region && { ...region } };
      },
    };
  }

  root.PaintFilm = { create, prepare, NV };
})(typeof globalThis !== 'undefined' ? globalThis : this);
