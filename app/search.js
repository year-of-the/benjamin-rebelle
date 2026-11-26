(function (root) {
  const fold = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

  function doubts(p, catalog) {
    return [p.baseGuessed && 'base guessed', p.lessCertain && 'less certain', catalog.uncertainBases[p.base]].filter(Boolean);
  }

  function subLine(el, p, catalog) {
    el.textContent = p.number;
    for (const d of doubts(p, catalog)) el.append(' · ', Object.assign(document.createElement('span'), { className: 'doubt', textContent: d }));
  }

  function attach({ input, list, catalog, onPick }) {
    const index = catalog.paints.map((p) => ({ p, key: fold(p.name) + ' ' + fold(p.number) }));
    let active = -1;
    let found = [];

    function suggest() {
      const q = fold(input.value);
      list.textContent = '';
      active = -1;
      if (!q) {
        list.hidden = true;
        return;
      }
      const starts = [];
      const contains = [];
      for (const e of index) {
        const i = e.key.indexOf(q);
        if (i === 0 || e.key.includes(' ' + q)) starts.push(e.p);
        else if (i > 0) contains.push(e.p);
        if (starts.length >= 12) break;
      }
      found = starts.concat(contains).slice(0, 12);
      for (const [k, p] of found.entries()) {
        const li = document.createElement('li');
        li.innerHTML = '<span class="chip"></span><span class="name"></span><span class="sub"></span>';
        li.firstChild.style.background = '#' + p.hex;
        li.children[1].textContent = p.name;
        subLine(li.children[2], p, catalog);
        li.addEventListener('mousedown', (ev) => {
          ev.preventDefault();
          pick(k);
        });
        list.append(li);
      }
      list.hidden = !found.length;
    }

    function pick(k) {
      const p = found[k];
      if (!p) return;
      input.value = '';
      suggest();
      onPick(p);
    }

    input.addEventListener('input', suggest);
    input.addEventListener('blur', () => (list.hidden = true));
    input.addEventListener('focus', suggest);
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        if (!found.length) return;
        active = (active + (ev.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length;
        [...list.children].forEach((li, i) => li.classList.toggle('active', i === active));
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        pick(active >= 0 ? active : 0);
      } else if (ev.key === 'Escape') {
        input.value = '';
        suggest();
      }
    });
  }

  root.PaintSearch = { attach, subLine };
})(typeof globalThis !== 'undefined' ? globalThis : this);
