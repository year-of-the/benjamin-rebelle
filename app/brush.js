(function (root) {
  const PRESETS = {
    sash: { label: 'Sash', width: 38, depth: 9, clump: 2.6, contact: 3.2, bend: 4, angled: 0.35 },
    flat: { label: 'Flat', width: 25, depth: 7, clump: 2.4, contact: 2.8, bend: 3.5, angled: 0 },
    round: { label: 'Round', width: 8, depth: 8, clump: 1.8, contact: 2.4, bend: 3, angled: 0, round: true },
  };
  const SPLAY = 0.1;
  const STEP_MM = 0.5;
  const AIM_MM = 1;
  const TURN_MM = 2.5;
  const MAX_ALPHA = 0.6;
  const DAB = 0.3;
  const KEEP_ON_DIP = 0.1;
  const RINSE_WATER_MICRONS = 1500;
  const KEPT_BY_WIPE = 0.4;

  function layout(preset) {
    const out = [];
    let seed = 7;
    const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    const add = (u, v, scale) =>
      out.push({ u, v, across: 0.75 * preset.clump * scale, along: 0.5 * preset.contact * scale, bend: preset.bend * scale, lean: 2 * rand() - 1 });
    if (preset.round) {
      const r = preset.width / 2;
      const s = preset.clump;
      for (let row = -Math.ceil(r / s); row <= Math.ceil(r / s); row++)
        for (let col = -Math.ceil(r / s); col <= Math.ceil(r / s); col++) {
          const u = s * (col + (row & 1 ? 0.5 : 0));
          const v = s * row * 0.866;
          const d = Math.hypot(u, v);
          if (d <= r - s / 3) add(u, v, 1 - 0.25 * (d / r));
        }
    } else {
      for (const v of [-preset.depth / 4, preset.depth / 4]) {
        let u = -preset.width / 2 + preset.clump * (0.3 + 0.4 * rand());
        while (u < preset.width / 2) {
          add(u, v, 1 + preset.angled * ((2 * u) / preset.width));
          u += preset.clump * (0.7 + 0.6 * rand());
        }
      }
    }
    return out;
  }

  function settled(total, release) {
    return [total.map((x) => release * x), total.map((x) => (1 - release) * x)];
  }

  function dip(old, can, brush) {
    return old.map(([tip, held]) => {
      const kept = tip.map((x, k) => KEEP_ON_DIP * (x + held[k]));
      const fill = Math.max(0, brush.capacityMicrons - kept[0] - kept[1]);
      return settled(kept.map((x, k) => x + fill * can[k]), brush.release);
    });
  }

  function wiped(old) {
    return old.map((pair) => pair.map((v) => v.map((x) => KEPT_BY_WIPE * x)));
  }

  function rinsed(count, size, brush) {
    return Array.from({ length: count }, () => settled(Float32Array.from({ length: size }, (_, k) => (k === 0 ? RINSE_WATER_MICRONS : 0)), brush.release));
  }

  function create(name) {
    const preset = PRESETS[name];
    const clumps = layout(preset);
    const seed = Object.keys(PRESETS).indexOf(name) * 97.3;
    let angle = 0;
    let offset = 0;
    let press = 1;
    let pos = null;
    let tips = null;
    let centres = null;
    let last = null;
    let travelled = 0;
    let aiming = null;

    const axes = () => ({ u: [Math.cos(angle), Math.sin(angle)], v: [-Math.sin(angle), Math.cos(angle)] });
    const broadside = (dx, dy) => {
      const a = Math.atan2(dy, dx) + Math.PI / 2 + offset;
      return a + Math.PI * Math.round((angle - a) / Math.PI);
    };

    function anchors(at) {
      const { u, v } = axes();
      const spread = 1 + SPLAY * press;
      return clumps.map((c) => [at[0] + spread * c.u * u[0] + c.v * v[0], at[1] + spread * c.u * u[1] + c.v * v[1]]);
    }

    function contacts(anchor) {
      const { v } = axes();
      return clumps.map((c, i) => {
        const tip = tips ? tips[i] : anchor[i];
        let dx = anchor[i][0] - tip[0];
        let dy = anchor[i][1] - tip[1];
        const d = Math.hypot(dx, dy);
        if (d > 1e-3) {
          dx /= d;
          dy /= d;
        } else {
          dx = v[0];
          dy = v[1];
        }
        return { x: tip[0] + dx * c.along * 0.8, y: tip[1] + dy * c.along * 0.8, dx, dy };
      });
    }

    function pose(at) {
      const a = anchors(at);
      if (tips)
        clumps.forEach((c, i) => {
          const dx = tips[i][0] - a[i][0];
          const dy = tips[i][1] - a[i][1];
          const d = Math.hypot(dx, dy);
          if (d > c.bend) tips[i] = [a[i][0] + (dx * c.bend) / d, a[i][1] + (dy * c.bend) / d];
        });
      return contacts(a);
    }

    function stampOf(now, cellMm, alphas) {
      return {
        at: [pos[0] / cellMm, pos[1] / cellMm],
        axis: axes().u,
        seed,
        clumps: now.map((c, i) => ({
          x: c.x / cellMm,
          y: c.y / cellMm,
          dx: c.dx,
          dy: c.dy,
          across: (clumps[i].across * (1 + SPLAY * press)) / cellMm,
          along: clumps[i].along / cellMm,
          alpha: alphas[i],
          lean: clumps[i].lean,
        })),
      };
    }

    function land(at, cellMm) {
      pos = at.slice();
      tips = anchors(at);
      centres = pose(at);
      last = centres.map((c) => [c.x, c.y]);
      travelled = 0;
      return [stampOf(centres, cellMm, clumps.map(() => DAB))];
    }

    function drag(at, cellMm) {
      const out = [];
      const turn = 1 - Math.exp(-STEP_MM / TURN_MM);
      for (;;) {
        const dx = at[0] - pos[0];
        const dy = at[1] - pos[1];
        const dist = Math.hypot(dx, dy);
        if (travelled + dist < STEP_MM) {
          travelled += dist;
          pos = at.slice();
          pose(pos);
          return out;
        }
        const t = (STEP_MM - travelled) / dist;
        pos = [pos[0] + dx * t, pos[1] + dy * t];
        travelled = 0;
        angle += (broadside(dx, dy) - angle) * turn;
        centres = pose(pos);
        const ds = centres.map((c, i) => Math.hypot(c.x - last[i][0], c.y - last[i][1]));
        out.push(stampOf(centres, cellMm, ds.map((d, i) => Math.min(MAX_ALPHA, 1 - Math.exp(-d / clumps[i].along)))));
        last = centres.map((c) => [c.x, c.y]);
      }
    }

    function begin(at) {
      aiming = [at.slice()];
      return [];
    }

    function move(at, cellMm) {
      if (aiming) {
        aiming.push(at.slice());
        const [x0, y0] = aiming[0];
        if (Math.hypot(at[0] - x0, at[1] - y0) < AIM_MM) return [];
        angle = broadside(at[0] - x0, at[1] - y0);
        const path = aiming;
        aiming = null;
        const out = land(path[0], cellMm);
        for (const p of path.slice(1)) out.push(...drag(p, cellMm));
        return out;
      }
      return pos ? drag(at, cellMm) : [];
    }

    function end(cellMm) {
      const out = aiming ? land(aiming[0], cellMm) : [];
      aiming = null;
      pos = null;
      tips = null;
      return out;
    }

    function outline(at) {
      if (!at) return [];
      const shown = pos ? centres : contacts(anchors(at));
      return shown.map((c, i) => ({ x: c.x, y: c.y, dx: c.dx, dy: c.dy, across: clumps[i].across * (1 + SPLAY * press), along: clumps[i].along }));
    }

    return {
      name,
      label: preset.label,
      clumps,
      count: clumps.length,
      begin,
      move,
      end,
      outline,
      turn(radians) {
        offset += radians;
        angle += radians;
      },
      get angle() {
        return angle;
      },
      set angle(a) {
        angle = a;
      },
      get offset() {
        return offset;
      },
      set offset(a) {
        offset = a;
      },
      set press(p) {
        press = p;
      },
      get press() {
        return press;
      },
      get painting() {
        return !!(pos || aiming);
      },
    };
  }

  root.PaintBrush = { PRESETS, create, dip, wiped, rinsed };
})(typeof globalThis !== 'undefined' ? globalThis : this);
