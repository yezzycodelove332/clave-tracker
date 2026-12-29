// Roda antes do painel carregar. No celular, mostra a intro do app e sai dela quando o painel estiver pronto. Tocar na tela pula a espera.
(function () {
  // A letra vem sem segurar a primeira imagem da tela.
  var letra = document.createElement('link');
  letra.rel = 'stylesheet';
  letra.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Unbounded:wght@800&display=swap';
  document.head.appendChild(letra);

  // Os dados do painel começam a vir junto com o programa, e não depois dele.
  if (location.hash.indexOf('#criar=') !== 0) window.cedo = fetch('/api/inicio').catch(function () { return null; });

  var caixa = document.getElementById('intro');
  var comeco = Date.now();
  var minimo = 1500; // o tempo do desenho; se os números demorarem mais, ela espera por eles
  var pronto = false;
  var saiu = false;
  function sair() {
    if (saiu) return;
    saiu = true;
    caixa.classList.add('saindo');
    document.dispatchEvent(new Event('intro-saiu'));
    setTimeout(function () { caixa.remove(); }, 500);
  }
  function terminar() { if (pronto) setTimeout(sair, Math.max(0, minimo - (Date.now() - comeco))); }
  window.painelPronto = function () { if (!pronto) { pronto = true; terminar(); } };

  // Uma vez por abertura do app: recarregar a tela não repete, e a volta do Facebook vai direto.
  var vista = true;
  try { vista = sessionStorage.getItem('clave_intro') === '1'; sessionStorage.setItem('clave_intro', '1'); } catch (e) { /* sem memória no navegador: sem intro */ }
  if (vista || !matchMedia('(max-width: 760px)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches || location.search.indexOf('state=') !== -1) { saiu = true; caixa.remove(); return; }
  caixa.hidden = false;
  // O desenho só começa com a marca já baixada; na internet ruim, não espera mais que meio segundo.
  caixa.classList.add('espera');
  var marca = new Image();
  marca.onload = function () { caixa.classList.remove('espera'); };
  marca.src = 'marca.webp';
  setTimeout(marca.onload, 500);
  caixa.addEventListener('pointerdown', function () { minimo = 0; terminar(); });
  setTimeout(sair, 8000); // nunca prende você nela
})();
