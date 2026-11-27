(function () {
  const F = globalThis.PaintFilm;
  const B = globalThis.PaintBrush;
  const model = globalThis.PAINT_MODEL;
  const catalog = globalThis.PAINT_CATALOG;
  const $ = (id) => document.getElementById(id);

  function fail(text) {
    if (text) $('missing').textContent = text;
    $('missing').hidden = false;
    $('tray').hidden = true;
  }

  if (!catalog || !model) {
    fail();
    return;
  }

  const CELL_MM = 0.22;
  const ELEVATION = (35 * Math.PI) / 180;
  const TURN_PER_PIXEL = 0.004;

  const byNumber = new Map(catalog.paints.map((p) => [p.number, p]));
  let optics = null;

  const filmCanvas = $('film');
  const cursorCanvas = $('cursor');
  const cursor = cursorCanvas.getContext('2d');
  const grid = { width: Math.ceil(Math.max(screen.width, innerWidth)), height: Math.ceil(Math.max(screen.height, innerHeight)) };
  let film = null;

  function build() {
    film = F.create(filmCanvas, {
      ...grid,
      cellMm: CELL_MM,
      sampling: optics.sampling,
      surface: model.surface,
      ground: optics.ground,
      light: { x: -Math.cos(ELEVATION) * Math.SQRT1_2, y: -Math.cos(ELEVATION) * Math.SQRT1_2, z: Math.sin(ELEVATION) },
      specular: 0.07,
      sheen: { tilt: 0.07, width: 0.05 },
      press: () => (brush ? brush.press : 1),
    });
  }

  try {
    optics = F.prepare(model, catalog);
    build();
  } catch (e) {
    fail(e.message);
    return;
  }

  let painted = false;
  addEventListener('beforeunload', (e) => {
    if (!painted) return;
    e.preventDefault();
    e.returnValue = '';
  });

  const view = { width: 1, height: 1, dpr: 1 };
  function resize() {
    view.dpr = devicePixelRatio || 1;
    view.width = Math.round(innerWidth * view.dpr);
    view.height = Math.round(innerHeight * view.dpr);
    for (const c of [filmCanvas, cursorCanvas]) {
      c.width = view.width;
      c.height = view.height;
    }
    redraw = true;
  }
  let redraw = true;
  addEventListener('resize', resize);
  resize();

  const brushes = {};
  const loads = {};
  let brush = null;
  let fan = false;
  let pointer = null;
  let loaded = null;
  const queue = [];

  function choose(name) {
    if (brush) loads[brush.name] = film.readLoads(brush.count);
    const held = brush && { angle: brush.angle, offset: brush.offset };
    brush = brushes[name] || (brushes[name] = B.create(name));
    if (held) Object.assign(brush, held);
    film.setLoads(loads[name] || []);
    for (const b of document.querySelectorAll('[data-brush]')) b.classList.toggle('on', b.dataset.brush === name);
    cursorDirty = true;
  }

  function dip(number) {
    film.setLoads(B.dip(film.readLoads(brush.count), optics.wetPerMicron(number), film.brush));
    loaded = number;
    showCans();
  }

  function wipe() {
    film.setLoads(B.wiped(film.readLoads(brush.count)));
  }

  function rinse() {
    film.setLoads(B.rinsed(brush.count, F.NV, film.brush));
    loaded = null;
    showCans();
  }

  const cans = [];
  function showCans() {
    const list = $('cans');
    list.textContent = '';
    for (const number of cans) {
      const p = byNumber.get(number);
      const li = document.createElement('li');
      li.className = number === loaded ? 'on' : '';
      li.title = p.name + ' ' + p.number + (number === loaded ? ' (on the brush)' : '');
      const dipper = document.createElement('button');
      dipper.type = 'button';
      dipper.className = 'can';
      dipper.innerHTML = '<span class="chip"></span><span class="name"></span>';
      dipper.firstChild.style.background = '#' + p.hex;
      dipper.lastChild.textContent = p.name;
      dipper.setAttribute('aria-label', 'Dip the brush in ' + p.name);
      dipper.addEventListener('click', () => dip(number));
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'close';
      close.textContent = '×';
      close.setAttribute('aria-label', 'Put away ' + p.name);
      close.addEventListener('click', () => {
        cans.splice(cans.indexOf(number), 1);
        showCans();
      });
      li.append(dipper, close);
      list.append(li);
    }
  }

  globalThis.PaintSearch.attach({
    input: $('search'),
    list: $('suggestions'),
    catalog,
    onPick(p) {
      if (!cans.includes(p.number)) cans.push(p.number);
      dip(p.number);
      $('search').blur();
    },
  });

  for (const b of document.querySelectorAll('[data-brush]')) b.addEventListener('click', () => choose(b.dataset.brush));
  $('wipe').addEventListener('click', wipe);
  $('rinse').addEventListener('click', rinse);
  $('fan').addEventListener('click', () => {
    fan = !fan;
    $('fan').setAttribute('aria-pressed', String(fan));
    $('fan').classList.toggle('on', fan);
  });
  let wiping = 0;
  $('fresh').addEventListener('click', () => {
    if (Date.now() - wiping < 4000) {
      film.ground();
      painted = false;
      wiping = 0;
      $('fresh').textContent = 'Fresh canvas';
      return;
    }
    wiping = Date.now();
    $('fresh').textContent = 'Wipe the painting?';
    setTimeout(() => {
      if (wiping && Date.now() - wiping >= 4000) $('fresh').textContent = 'Fresh canvas';
    }, 4100);
  });

  const mm = (e) => [e.clientX * CELL_MM, e.clientY * CELL_MM];
  const pressOf = (e) => (e.pointerType === 'pen' ? 2 * e.pressure : 1);
  let cursorDirty = true;

  filmCanvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    filmCanvas.setPointerCapture(e.pointerId);
    brush.press = pressOf(e);
    pointer = mm(e);
    queue.push(...brush.begin(pointer, CELL_MM));
    document.body.classList.add('busy');
    cursorDirty = true;
  });
  filmCanvas.addEventListener('pointermove', (e) => {
    pointer = mm(e);
    cursorDirty = true;
    if (!brush.painting) return;
    if (!(e.buttons & 1)) return lift();
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const c of events.length ? events : [e]) {
      brush.press = pressOf(c);
      queue.push(...brush.move(mm(c), CELL_MM));
    }
  });
  const lift = () => {
    queue.push(...brush.end(CELL_MM));
    document.body.classList.remove('busy');
    cursorDirty = true;
  };
  filmCanvas.addEventListener('pointerup', lift);
  filmCanvas.addEventListener('pointercancel', lift);
  filmCanvas.addEventListener('pointerleave', () => {
    if (!brush.painting) pointer = null;
    cursorDirty = true;
  });
  addEventListener(
    'wheel',
    (e) => {
      if (e.target.closest && e.target.closest('.tray')) return;
      e.preventDefault();
      if (e.ctrlKey) return;
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      brush.turn((e.deltaY + e.deltaX) * unit * TURN_PER_PIXEL);
      cursorDirty = true;
    },
    { passive: false },
  );
  addEventListener('gesturestart', (e) => e.preventDefault());

  filmCanvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    note('The graphics processor stopped; the painting is being set up again.');
  });
  filmCanvas.addEventListener('webglcontextrestored', () => {
    build();
    painted = false;
    for (const k of Object.keys(loads)) delete loads[k];
    const name = brush.name;
    brush = null;
    choose(name);
    note('The graphics processor restarted, so the painting was lost and the canvas is fresh.');
    redraw = true;
  });

  function note(text) {
    const n = $('note');
    n.textContent = text;
    n.hidden = false;
    clearTimeout(note.timer);
    note.timer = setTimeout(() => (n.hidden = true), 8000);
  }

  function drawCursor() {
    if (!cursorDirty) return;
    cursorDirty = false;
    cursor.setTransform(1, 0, 0, 1, 0, 0);
    cursor.clearRect(0, 0, cursorCanvas.width, cursorCanvas.height);
    if (!pointer) return;
    const s = view.dpr / CELL_MM;
    cursor.setTransform(s, 0, 0, s, 0, 0);
    cursor.lineWidth = 1 / s;
    for (const [style, grow] of [['rgba(255,255,255,0.55)', 1.5], ['rgba(0,0,0,0.45)', 0]]) {
      cursor.strokeStyle = style;
      cursor.beginPath();
      for (const c of brush.outline(pointer)) {
        const g = grow / s;
        cursor.moveTo(c.x + (c.along + g) * c.dx, c.y + (c.along + g) * c.dy);
        cursor.ellipse(c.x, c.y, c.along + g, c.across + g, Math.atan2(c.dy, c.dx), 0, 2 * Math.PI);
      }
      cursor.stroke();
    }
  }

  const timing = { shown: false, frames: [], last: 0 };
  addEventListener('keydown', (e) => {
    if (e.key !== 't' || e.target.closest('input')) return;
    timing.shown = !timing.shown;
    $('timing').hidden = !timing.shown;
  });
  function measure(now, stamps) {
    if (timing.last) timing.frames.push({ at: now, gap: now - timing.last, stamps });
    timing.last = now;
    while (timing.frames.length && now - timing.frames[0].at > 3000) timing.frames.shift();
    if (!timing.shown || timing.frames.length < 2) return;
    const gaps = timing.frames.map((f) => f.gap).sort((a, b) => a - b);
    const at = (q) => gaps[Math.min(gaps.length - 1, Math.floor(q * gaps.length))];
    const a = film.activity;
    $('timing').textContent = `last 3 s: frame ${at(0.5).toFixed(1)} ms typical, ${at(0.95).toFixed(1)} ms slowest 5%, ${(1000 / at(0.5)).toFixed(0)} per second · ${Math.max(...timing.frames.map((f) => f.stamps))} brush stamps in the busiest frame · ${a.flowing ? 'paint flowing' : a.drying ? 'paint drying' : 'all dry'}${a.region ? ` over ${a.region.x1 - a.region.x0} × ${a.region.y1 - a.region.y0} cells` : ''}`;
  }

  let lastWall = Date.now();
  let lastProbe = 0;
  let owed = 0;
  function frame(stamp) {
    const now = Date.now();
    owed += Math.max(0, (now - lastWall) / 1000);
    lastWall = now;
    const stamps = queue.length;
    for (const s of queue.splice(0)) film.stamp(s);
    if (stamps) painted = true;
    if (owed >= (film.activity.flowing ? 1 / 30 : 1)) {
      film.advance(owed, fan);
      owed = 0;
    }
    if (now - lastProbe > 1000) {
      film.probe();
      lastProbe = now;
    }
    if (film.shade() || redraw) film.display(view);
    redraw = false;
    drawCursor();
    measure(stamp, stamps);
    requestAnimationFrame(frame);
  }

  choose('flat');
  requestAnimationFrame(frame);
})();
