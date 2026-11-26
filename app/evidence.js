(function () {
  const root = document.getElementById('account');
  document.getElementById('back').href = 'index.html' + location.hash;
  const evidence = globalThis.PAINT_EVIDENCE;
  if (!evidence) {
    root.textContent = 'The account has not been built on this computer yet. Run make in this folder.';
    return;
  }
  root.innerHTML = evidence.html;
})();
