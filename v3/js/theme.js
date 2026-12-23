// Läuft vor dem ersten Bild, damit es nachts nicht weiß aufblitzt.
(function () {
  try { var t = JSON.parse(localStorage.getItem('rd3.settings') || '{}').theme; if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; } catch (e) { /* System */ }
})();
