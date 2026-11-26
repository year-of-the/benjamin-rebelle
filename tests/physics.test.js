const test = require('node:test');
const assert = require('node:assert');
const P = require('../app/physics.js');

test('colour differences match the published CIEDE2000 reference pairs (Sharma, Wu and Dalal 2005)', () => {
  const pairs = [
    [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
    [[50, 0, 0], [50, -1, 2], 2.3669],
    [[50, 2.49, -0.001], [50, -2.49, 0.0009], 7.1792],
    [[50, 2.49, -0.001], [50, -2.49, 0.0011], 7.2195],
    [[50, -0.001, 2.49], [50, 0.0011, -2.49], 4.7461],
    [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644],
    [[2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514], 0.9082],
  ];
  for (const [a, b, expected] of pairs) assert.ok(Math.abs(P.deltaE2000(a, b) - expected) < 1e-4, `${a} vs ${b}`);
});

test('a perfect white reflector shows as screen white and a screen colour survives the trip through Lab', () => {
  assert.strictEqual(P.appearance(new Float64Array(P.N).fill(1)).hex, '#FFFFFF');
  for (const hex of ['#662A25', '#C280B4', '#415752', '#F8F7E8']) {
    assert.strictEqual(P.rgbHex(P.xyzSrgb(P.labXYZ(P.hexLab(hex))).rgb), hex);
  }
});

test('reading a spectrum back to absorption over scattering inverts the opaque-film reflectance the page uses', () => {
  for (const ks of [1e-3, 0.05, 0.7, 4, 60]) assert.ok(Math.abs(P.ksRatio(P.opaqueReflectance(ks, 1)) / ks - 1) < 1e-9, String(ks));
});

test('a coat laid over a background obeys Kubelka layering: two coats equal one of twice the thickness, and a thick coat reaches the opaque reflectance', () => {
  for (const [K, S] of [[0.002, 0.6], [0.8, 0.05], [0.3, 0.3]]) {
    for (const under of [0, 0.4, 0.95]) {
      const two = P.coatReflectance(K * 20, S * 20, P.coatReflectance(K * 20, S * 20, under));
      assert.ok(Math.abs(two - P.coatReflectance(K * 40, S * 40, under)) < 1e-12, `${K} ${S} ${under}`);
      assert.ok(Math.abs(P.coatReflectance(K * 1e4, S * 1e4, under) - P.opaqueReflectance(K, S)) < 1e-9, `${K} ${S} ${under}`);
    }
  }
  assert.ok(Math.abs(P.coatReflectance(0.5, 0, 0.8) - 0.8 * Math.exp(-1)) < 1e-12);
});
