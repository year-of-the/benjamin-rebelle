(function () {
  const P = globalThis.PaintPhysics;
  const model = globalThis.PAINT_MODEL;
  const catalog = globalThis.PAINT_CATALOG;
  const $ = (id) => document.getElementById(id);

  if (!catalog || !model) {
    $('missing').hidden = false;
    document.querySelector('main').hidden = true;
    return;
  }

  const byNumber = new Map(catalog.paints.map((p) => [p.number, p]));

  let state = load();

  function load() {
    try {
      const raw = decodeURIComponent(location.hash.slice(1));
      if (raw) {
        const s = JSON.parse(raw);
        if (Array.isArray(s.items)) return { items: s.items.filter((i) => i.parts >= 0 && byNumber.has(i.number)) };
      }
    } catch (e) {}
    return { items: [] };
  }

  function save() {
    history.replaceState(null, '', '#' + encodeURIComponent(JSON.stringify(state)));
  }

  function recipeOf(item) {
    const p = byNumber.get(item.number);
    return { base: p.base, colorants: p.recipe };
  }

  function nameOf(item) {
    const p = byNumber.get(item.number);
    return { title: p.name, paint: p };
  }

  function swatchOf(item) {
    return '#' + byNumber.get(item.number).hex;
  }

  function render() {
    $('evidence').href = 'evidence.html' + location.hash;
    const list = $('paints');
    list.textContent = '';
    const live = state.items.filter((i) => i.parts > 0);
    state.items.forEach((item, idx) => {
      const li = document.createElement('li');
      const chip = document.createElement('span');
      chip.className = 'chip';
      chip.style.background = swatchOf(item);
      const names = document.createElement('span');
      names.className = 'names';
      const n = nameOf(item);
      names.innerHTML = '<span class="name"></span><span class="sub"></span>';
      names.firstChild.textContent = n.title;
      globalThis.PaintSearch.subLine(names.lastChild, n.paint, catalog);
      const parts = document.createElement('span');
      parts.className = 'parts';
      const less = button('−', 'Fewer parts', () => setParts(idx, Math.max(0, round(item.parts - step(item.parts)))));
      const input = document.createElement('input');
      input.type = 'number';
      input.min = '0';
      input.step = 'any';
      input.value = String(item.parts);
      input.setAttribute('aria-label', 'Parts of ' + n.title);
      input.addEventListener('change', () => setParts(idx, Math.max(0, Number(input.value) || 0)));
      const more = button('+', 'More parts', () => setParts(idx, round(item.parts + step(item.parts))));
      parts.append(less, input, more, Object.assign(document.createElement('span'), { className: 'unit', textContent: item.parts === 1 ? 'part' : 'parts' }));
      const remove = button('×', 'Remove ' + n.title, () => {
        state.items.splice(idx, 1);
        update();
      });
      remove.className = 'remove';
      li.append(chip, names, parts, remove);
      list.append(li);
    });

    const swatch = $('swatch');
    const bar = $('proportions');
    bar.textContent = '';
    if (!live.length) {
      swatch.classList.add('empty');
      swatch.style.background = '';
      $('swatch-note').textContent = state.items.length ? 'All paints are at zero parts' : 'Add a paint to start';
      $('readout').textContent = '';
      return;
    }
    swatch.classList.remove('empty');
    $('swatch-note').textContent = '';
    const mix = P.predict(P.mixRecipes(live.map((i) => ({ recipe: recipeOf(i), parts: i.parts }))), model);
    swatch.style.background = live.length === 1 ? swatchOf(live[0]) : mix.hex;
    const total = live.reduce((a, i) => a + i.parts, 0);
    for (const i of live) {
      const seg = document.createElement('span');
      seg.style.background = swatchOf(i);
      seg.style.flexGrow = String(i.parts / total);
      seg.title = nameOf(i).title + ': ' + i.parts + ' of ' + total + ' parts';
      bar.append(seg);
    }
    $('readout').textContent = mix.clipped ? 'More vivid than this screen can show' : '';
  }

  function step(v) {
    return v < 1 ? 0.25 : 1;
  }

  function round(v) {
    return Math.round(v * 100) / 100;
  }

  function button(text, label, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.setAttribute('aria-label', label);
    b.addEventListener('click', onClick);
    return b;
  }

  function setParts(idx, v) {
    state.items[idx].parts = v;
    update();
  }

  function update() {
    save();
    render();
  }

  function add(item) {
    const existing = state.items.find((i) => i.number === item.number);
    if (existing) existing.parts = round(existing.parts + 1);
    else state.items.push(item);
    update();
  }

  const search = $('search');
  globalThis.PaintSearch.attach({
    input: search,
    list: $('suggestions'),
    catalog,
    onPick(p) {
      add({ number: p.number, parts: 1 });
      search.focus();
    },
  });

  window.addEventListener('hashchange', () => {
    state = load();
    render();
  });
  render();
})();
