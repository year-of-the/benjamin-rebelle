(function () {
  const root = document.getElementById('account');
  const evidence = globalThis.PAINT_EVIDENCE;
  if (!evidence) {
    root.textContent = 'The account has not been built on this computer yet. Run make in this folder.';
    return;
  }

  function inline(text) {
    const esc = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return esc
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/(https?:\/\/[^\s|)]+)/g, '<a href="$1">$1</a>')
      .replace(/\[EXP: ([0-9-]+)\]/g, '<span class="exp" title="Checked until $1">[EXP: $1]</span>')
      .replace(/^(#[0-9A-F]{6})$/, '<span class="chip" style="display:inline-block;width:14px;height:14px;vertical-align:-2px;margin-right:6px;background:$1"></span>$1');
  }

  function cells(line) {
    return line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  }

  const lines = evidence.markdown.split('\n');
  const html = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    let m;
    if ((m = line.match(/^(#{1,3}) (.*)$/))) {
      html.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`);
    } else if (line.startsWith('|')) {
      const head = cells(line);
      i++;
      const body = [];
      while (i + 1 < lines.length && lines[i + 1].startsWith('|')) body.push(cells(lines[++i]));
      html.push('<table><thead><tr>' + head.map((c) => `<th>${inline(c)}</th>`).join('') + '</tr></thead><tbody>' +
        body.map((r) => '<tr>' + r.map((c) => `<td>${inline(c)}</td>`).join('') + '</tr>').join('') + '</tbody></table>');
    } else if ((m = line.match(/^(- |\d+\. )/))) {
      const ordered = /\d/.test(m[1]);
      const items = [line.slice(m[1].length)];
      while (i + 1 < lines.length && /^(- |\d+\. )/.test(lines[i + 1])) items.push(lines[++i].replace(/^(- |\d+\. )/, ''));
      const tag = ordered ? 'ol' : 'ul';
      html.push(`<${tag}>` + items.map((t) => `<li>${inline(t)}</li>`).join('') + `</${tag}>`);
    } else {
      html.push(`<p>${inline(line)}</p>`);
    }
  }
  root.innerHTML = html.join('\n');
})();
