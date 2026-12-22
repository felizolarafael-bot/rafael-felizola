// Farol: ajusta a altura do quadro da edição ao conteúdo (mesma origem),
// para a seção crescer com a página em vez de rolar por dentro.
(function () {
  var frame = document.getElementById("farol-frame");
  if (!frame) return;
  function resize() {
    try {
      var doc = frame.contentDocument;
      if (doc && doc.body) {
        frame.style.height = Math.max(doc.body.scrollHeight, doc.documentElement.scrollHeight) + "px";
      }
    } catch (e) { /* mantém a altura padrão */ }
  }
  frame.addEventListener("load", function () {
    resize();
    setTimeout(resize, 600);
    setTimeout(resize, 1800);
  });
  window.addEventListener("resize", resize);
})();
