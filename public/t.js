/* Clave Tracker: mede a visita e a ida ao checkout, e leva a origem do anúncio no link do checkout. */
(function () {
  'use strict';
  var s = document.currentScript;
  if (!s || !s.src || window.claveTracker) return;
  if (navigator.webdriver && !s.hasAttribute('data-teste')) return;

  var destino = new URL(s.src).origin + '/e';
  var alvos = (s.getAttribute('data-checkout') || '').toLowerCase().split(/[\s,]+/).filter(Boolean);
  var botoes = s.getAttribute('data-ic');
  var CAMPOS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'src'];
  var SEMANA = 7 * 864e5;

  function ler(k, onde) { try { return window[onde || 'localStorage'].getItem(k); } catch (e) { return null; } }
  function guardar(k, v, onde) { try { window[onde || 'localStorage'].setItem(k, v); } catch (e) { /* navegação privada */ } }
  function cookie(nome) { try { var m = new RegExp('(?:^|; )' + nome + '=([^;]*)').exec(document.cookie || ''); return m ? decodeURIComponent(m[1]) : ''; } catch (e) { return ''; } }
  function codigo() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  }

  // Cookies no maior domínio que o navegador aceita: valem também nos subdomínios da página.
  var partes = location.hostname.split('.'), dominio = '', nivel = partes.length - 1;
  for (var i = partes.length - 2; i >= 0 && !dominio && !/^[\d.]+$/.test(location.hostname); i--) {
    var d = partes.slice(i).join('.');
    try { document.cookie = 'clave_d=1; path=/; domain=' + d; } catch (e) { break; }
    if (cookie('clave_d')) { document.cookie = 'clave_d=; path=/; max-age=0; domain=' + d; dominio = d; nivel = partes.length - i - 1; }
  }
  function lembrar(nome, valor, dias) {
    try { document.cookie = nome + '=' + valor + '; path=/; max-age=' + dias * 86400 + '; samesite=lax' + (dominio ? '; domain=' + dominio : ''); } catch (e) { /* página sem cookie */ }
    return cookie(nome) === valor;
  }

  var visitante = ler('clave_v') || cookie('clave_v');
  if (!/^[\w-]{8,64}$/.test(visitante || '')) visitante = codigo();
  guardar('clave_v', visitante);
  lembrar('clave_v', visitante, 365);

  // Vale a UTM do endereço. Sem ela, a do último anúncio que trouxe a pessoa, por até 7 dias.
  var busca = new URLSearchParams(location.search);
  function utms() {
    var u = {}, tem = false;
    CAMPOS.forEach(function (c) { var v = busca.get(c); if (v) { u[c] = v.slice(0, 500); tem = true; } });
    if (tem) { guardar('clave_u', JSON.stringify({ u: u, em: Date.now() })); return u; }
    try {
      var g = JSON.parse(ler('clave_u'));
      if (g && Date.now() - g.em < SEMANA) return g.u;
    } catch (e) { /* nada guardado */ }
    return {};
  }
  var origem = utms();

  // O clique do anúncio e o código do navegador, nos mesmos cookies e no mesmo formato que a Meta usa, por 90 dias.
  // Clique novo troca o guardado; o mesmo clique mantém a hora em que apareceu. O código do clique nunca é cortado.
  var clique = busca.get('fbclid') || '', fbc = cookie('_fbc'), fbp = cookie('_fbp');
  if (/^[\w-]{20,800}$/.test(clique) && fbc.split('.')[3] !== clique) { fbc = ['fb', nivel, Date.now(), clique].join('.'); lembrar('_fbc', fbc, 90); }
  if (!fbp) {
    fbp = ['fb', nivel, Date.now(), Math.floor(1e8 + Math.random() * 9e8) + '' + Math.floor(1e8 + Math.random() * 9e8)].join('.');
    if (!lembrar('_fbp', fbp, 90)) fbp = ''; // um código que muda a cada página não serve para nada
  }

  // Teste pedido no painel: vale para esta aba e não entra nos números.
  var teste = busca.get('clave_teste') || '';
  if (teste) guardar('clave_k', teste, 'sessionStorage'); else teste = ler('clave_k', 'sessionStorage') || '';

  // Quem mais manda eventos para a Meta nesta página. É com isto que o servidor evita contar em dobro.
  var nossos = {};
  function outros() {
    var l = [], f = window.fbq;
    function por(id) { id = String(id); if (!nossos[id] && l.indexOf(id) === -1) l.push(id); }
    try { f.getState().pixels.forEach(function (p) { por(p.id); }); } catch (e) {
      // O script da Meta ainda não carregou: os pixels da página estão na fila dele.
      if (f) [].forEach.call(f.queue || [], function (a) { if (a[0] === 'init') por(a[1]); });
    }
    if (/^[0-9a-f]{24}$/.test(window.pixelId || '') || document.querySelector('script[src*="utmify"][src*="/pixel"]')) l.push('utmify');
    return l;
  }

  function dados(tipo, id, extra) {
    var d = { id: id, v: visitante, t: tipo, p: location.pathname, u: origem, m: matchMedia('(pointer: coarse)').matches ? 1 : 0, fbp: fbp || undefined, fbc: fbc || undefined, x: outros() };
    for (var k in extra) d[k] = extra[k];
    if (teste) d.k = teste;
    return JSON.stringify(d);
  }
  function mandar(corpo) {
    try { if (navigator.sendBeacon && navigator.sendBeacon(destino, new Blob([corpo], { type: 'text/plain' }))) return; } catch (e) { /* tenta abaixo */ }
    try { fetch(destino, { method: 'POST', body: corpo, mode: 'no-cors', keepalive: true }).catch(function () {}); } catch (e) { /* desiste em silêncio */ }
  }

  // Pixel no navegador: só quando o servidor responde que ele está ligado. O código do evento é o mesmo dos dois lados, e a Meta junta os dois em um.
  var NOSSOS = ['PageView', 'ViewContent', 'InitiateCheckout', 'AddPaymentInfo', 'Purchase'];
  var pixels = [], antesDele = [], alheios = [];
  function ligarPixel(lista) {
    if (window.fbq || outros().length) return; // a página já tem pixel: não mexe
    function passar(a) { if (f.callMethod) f.callMethod.apply(f, a); else f.queue.push(a); }
    // Se outro código de pixel chegar depois, os eventos dele valem só para o pixel dele. Sem isto, cairiam também no nosso e contariam em dobro.
    var f = window.fbq = function (acao, nome) {
      var a = [].slice.call(arguments);
      if (acao === 'init' && alheios.indexOf(String(nome)) === -1) alheios.push(String(nome));
      if (acao !== 'track' && acao !== 'trackCustom') return passar(a);
      alheios.forEach(function (id) { if (!nossos[id] || NOSSOS.indexOf(nome) === -1) passar([acao.replace('track', 'trackSingle'), id].concat(a.slice(1))); });
    };
    window._fbq = window._fbq || f;
    f.push = f; f.loaded = true; f.version = '2.0'; f.queue = [];
    f.disablePushState = true; // sem isto, a volta no celular contaria outra visita
    var js = document.createElement('script');
    js.async = true;
    js.src = 'https://connect.facebook.net/en_US/fbevents.js';
    document.head.appendChild(js);
    lista.forEach(function (x) {
      nossos[x[0]] = 1;
      passar(['set', 'autoConfig', false, x[0]]); // só saem os eventos daqui, e não os que o script da Meta inventa a cada toque
      passar(['init', x[0], { external_id: visitante }]);
    });
    pixels = lista;
    antesDele.forEach(function (e) { disparar(e[0], e[1]); });
  }
  function disparar(nome, id) {
    if (!pixels.length) { antesDele.push([nome, id]); return; }
    if (outros().indexOf('utmify') === -1) pixels.forEach(function (x) { if (x[1].indexOf(nome) !== -1) window.fbq('trackSingle', x[0], nome, {}, { eventID: id }); });
  }

  // O checkout é reconhecido pelo endereço do link. Trocar o texto do botão não quebra a contagem.
  function checkout(href) {
    try {
      var u = new URL(href, location.href), h = u.hostname.toLowerCase();
      return alvos.some(function (a) { return h === a || h.slice(-a.length - 1) === '.' + a; }) ? u : null;
    } catch (e) { return null; }
  }
  // Põe no link só o que falta nele. O que a página ou outra ferramenta já colocou fica como está.
  function comOrigem(href, extra) {
    var u = new URL(href, location.href), falta = [];
    function por(c, v) { if (v && !u.searchParams.get(c)) falta.push(c + '=' + encodeURIComponent(v)); }
    CAMPOS.forEach(function (c) { por(c, origem[c]); });
    if (extra) { por('sck', 'cl-' + visitante); por('fbclid', fbc.split('.')[3]); }
    if (!falta.length) return href;
    var pedacos = u.href.split('#');
    return pedacos[0] + (u.search ? '&' : '?') + falta.join('&') + (pedacos[1] ? '#' + pedacos[1] : '');
  }

  function situacao(href) {
    if (!teste) return {};
    var links = href ? [href] : [].map.call(document.querySelectorAll('a[href]'), function (a) { return a.href; }).filter(checkout).map(function (l) { return comOrigem(l, true); });
    return { l: { links: links.length, utm: links.filter(function (l) { return !origem.utm_content || new URL(l).searchParams.get('utm_content') === origem.utm_content; }).length } };
  }
  var ultimo = { chave: '', em: 0 };
  function ida(href, texto) {
    var u = checkout(href);
    if (!u) return;
    contar(u.hostname + u.pathname + (u.searchParams.get('offer') || ''), u.searchParams.get('offer'), texto, u.href);
  }
  function contar(chave, oferta, texto, href) {
    if (ultimo.chave === chave && Date.now() - ultimo.em < 3000) return;
    ultimo = { chave: chave, em: Date.now() };
    var e = situacao(href), id = codigo();
    e.o = oferta || '';
    e.b = String(texto || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    mandar(dados('ic', id, e));
    if (!teste) disparar('InitiateCheckout', id);
  }

  // Só conta quem sai mesmo para o checkout. Se a página segura o clique, por exemplo
  // para abrir um pop-up antes, ainda não é uma ida: conta o botão que vier depois.
  var pendente = null, tocado = '';
  function antes(ev) {
    if (ev.type === 'auxclick' && ev.button !== 1) return;
    var alvo = ev.target && ev.target.closest ? ev.target : null;
    if (!alvo) return;
    var botao = alvo.closest('a[href], button, [role=button]');
    tocado = botao ? botao.textContent : '';
    var a = alvo.closest('a[href]');
    if (!a || !checkout(a.href)) {
      if (botoes && alvo.closest(botoes)) contar(botoes, '', alvo.closest(botoes).textContent);
      return;
    }
    a.href = comOrigem(a.href, true);
    pendente = { ev: ev, a: a };
    setTimeout(function () { depois(ev); }, 0); // para quando a página interrompe o caminho do clique
  }
  function depois(ev) {
    if (!pendente || pendente.ev !== ev) return;
    var p = pendente;
    pendente = null;
    if (!ev.defaultPrevented) ida(p.a.href, p.a.textContent);
  }
  ['click', 'auxclick'].forEach(function (tipo) {
    addEventListener(tipo, antes, true);
    addEventListener(tipo, depois);
  });
  // Botão que vai para o checkout por código, sem link: os navegadores novos avisam a saída.
  if (window.navigation && navigation.addEventListener) {
    navigation.addEventListener('navigate', function (ev) { if (ev.destination && ev.destination.url) ida(ev.destination.url, tocado); });
  }

  // Voltar no celular leva para a página escolhida, com a mesma origem.
  var volta = s.getAttribute('data-volta');
  if (/^https:\/\//.test(volta || '') && window.top === window) {
    var marca = function (onde) { return Object.assign({}, history.state, { clave: onde }); };
    history.replaceState(marca('fim'), '');
    history.pushState(marca('aqui'), '');
    addEventListener('popstate', function (ev) { if (ev.state && ev.state.clave === 'fim') location.replace(comOrigem(volta)); });
  }

  // Para botão feito por código: claveTracker.ida(link) conta, claveTracker.link(link) devolve ele com a origem.
  window.claveTracker = { ida: ida, link: function (href) { return comOrigem(href, true); } };

  // Ficou na página: 10 segundos com ela aberta na frente, ou rolou mais de meia tela.
  var chegada = codigo(), relogio = 0;
  function viu() {
    if (!relogio || document.hidden) return;
    clearInterval(relogio);
    relogio = 0;
    removeEventListener('scroll', rolou);
    mandar(dados('viu', chegada));
    disparar('ViewContent', chegada + '-v');
  }
  function rolou() { if (scrollY > innerHeight / 2) viu(); }

  function comecar() {
    if (teste) { setTimeout(function () { mandar(dados('visita', chegada, situacao())); }, 2500); return; } // dá tempo de o pixel e os links carregarem
    var corpo = dados('visita', chegada);
    disparar('PageView', chegada);
    try {
      fetch(destino, { method: 'POST', body: corpo, keepalive: true, credentials: 'omit' })
        .then(function (r) { return r.status === 200 ? r.json() : null; })
        .then(function (r) { if (r && r.x) ligarPixel(r.x); })
        .catch(function () { mandar(corpo); }); // a mesma visita duas vezes conta uma só
    } catch (e) { mandar(corpo); }
    relogio = setInterval(viu, 10e3);
    setTimeout(function () { addEventListener('scroll', rolou, { passive: true }); rolou(); }, 3000);
  }
  // Espera a página terminar de ser lida, para já saber quem mais manda eventos nela.
  function lida() { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', comecar, { once: true }); else comecar(); }
  // Página que o navegador abriu escondido, antes de a pessoa entrar, ainda não é visita.
  if (document.prerendering) document.addEventListener('prerenderingchange', lida, { once: true }); else lida();
})();
