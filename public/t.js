/* Clave Tracker: mede a visita e a ida ao checkout, e leva a origem do anúncio no link do checkout. */
(function () {
  'use strict';
  var s = document.currentScript;
  if (!s || !s.src || window.claveTracker) return;
  if (navigator.webdriver && !s.hasAttribute('data-teste')) return;

  var daqui = new URL(s.src), destino = daqui.origin + '/e';
  var oferta = daqui.searchParams.get('c') || undefined; // diz ao painel de qual oferta é esta página
  var alvos = (s.getAttribute('data-checkout') || '').toLowerCase().split(/[\s,]+/).filter(Boolean); // só no modelo antigo do script, que dizia qual era o checkout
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
    var d = { id: id, c: oferta, v: visitante, t: tipo, p: location.pathname, u: origem, m: matchMedia('(pointer: coarse)').matches ? 1 : 0, fbp: fbp || undefined, fbc: fbc || undefined, x: outros() };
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

  // ---------- Para onde vai cada botão ----------
  function limpo(t) { return String(t || '').replace(/\s+/g, ' ').trim(); }
  function endereco(href) { try { var u = new URL(href, location.href); return /^https?:$/.test(u.protocol) ? u : null; } catch (e) { return null; } }
  function mesmaPagina(u) { return u.href.split('#')[0] === location.href.split('#')[0]; }

  // O checkout é reconhecido pelo endereço, em qualquer plataforma: pay.…, checkout.…, seguro.…, …pay.com, ou um caminho como /checkout.
  // Trocar o texto do botão não quebra a contagem.
  var DE_CHECKOUT = /checkout|(^|[.-])(pay|pag(?![eio]))|pa[yg](app|br|s)?[.-]|cart\.|(^|\.)(chk|buy|seguro|secure|carrinho)\.|(^|\.)(eduzz|monetizze|braip|greenn|lastlink|digistore24|clickbank|jvzoo|buygoods|mycartpanda|yampi|clkdmg|mpago|mercadopago|asaas|doppus|pepper|disrupty(br)?|allpes|hub\.la|kiwify\.app)\b/;
  var NAO_E = /(^|\.)(app|dash|dashboard|painel|members?|membros?|area|alunos?|login|conta|ajuda|help|suporte|support|blog|docs?|status|cdn|static)\./;
  var CAMINHO = /\/(checkouts?|pay|payments?|pagamento|pagar|carrinho|cart|finalizar-(compra|pedido))(\/|\.|$)|[-_]checkout(\/|$)|\/checkout[-_]/i;
  function checkout(href) {
    var u = endereco(href), h = u && u.hostname;
    if (!u || mesmaPagina(u)) return null;
    if (alvos.length) return alvos.some(function (a) { return h === a || h.slice(-a.length - 1) === '.' + a; }) ? u : null;
    return CAMINHO.test(u.pathname) || (h !== location.hostname && DE_CHECKOUT.test(h) && !NAO_E.test(h)) ? u : null;
  }
  // Leva a origem o link que sai para outro site. Rede social, conversa e arquivo ficam como estão, e endereço assinado quebraria com qualquer letra a mais.
  var SEM_ORIGEM = /(^|\.)(facebook\.com|fb\.(com|me)|m\.me|instagram\.com|whatsapp\.com|wa\.me|t\.me|telegram\.(me|org)|tiktok\.com|youtube\.com|youtu\.be|twitter\.com|x\.com|linkedin\.com|pinterest\.[a-z.]+|google\.[a-z.]+|goo\.gl|apple\.com|vimeo\.com|reclameaqui\.com\.br|gov\.br)$/;
  var ARQUIVO = /\.(pdf|zip|rar|docx?|xlsx?|pptx?|epub|mp[34]|mov|webm|jpe?g|png|gif|webp|svg|apk|exe)$/i;
  function leva(href) {
    var u = endereco(href);
    if (!u || mesmaPagina(u)) return false;
    if (checkout(href)) return true;
    return u.hostname !== location.hostname && !SEM_ORIGEM.test(u.hostname) && !ARQUIVO.test(u.pathname) && !/[?&](x-amz-|x-goog-|signature=|sig=|expires=)/i.test(u.search);
  }
  // Põe no link só o que falta nele. O que a página ou outra ferramenta já colocou fica como está.
  function comOrigem(href, extra) {
    var u = new URL(href, location.href), falta = [];
    function por(c, v) {
      if (!v || u.searchParams.getAll(c).some(Boolean)) return;
      if (u.searchParams.has(c)) u.searchParams.delete(c); // veio escrito e vazio, como "utm_source="
      falta.push(c + '=' + encodeURIComponent(v).replace(/'/g, '%27'));
    }
    CAMPOS.forEach(function (c) { por(c, origem[c]); });
    if (extra) { por('sck', 'cl-' + visitante); por('fbclid', fbc.split('.')[3]); }
    if (!falta.length) return href;
    var pedacos = u.href.split('#');
    return pedacos[0] + (u.search ? '&' : '?') + falta.join('&') + (pedacos[1] ? '#' + pedacos[1] : '');
  }

  // ---------- O botão tocado ----------
  var BOTOES = 'a[href], button, [role=button], input[type=submit], input[type=button]', COM_CODIGO = BOTOES + ', [onclick]';
  // Há página que faz botão com uma caixa comum: vale a que mostra a mãozinha, se não for um pedaço grande da página.
  function mao(n) { return n && n !== document.body && getComputedStyle(n).cursor === 'pointer'; }
  function botaoDe(alvo) {
    var b = alvo.closest(COM_CODIGO);
    if (!b && mao(alvo)) for (b = alvo; mao(b.parentElement);) b = b.parentElement;
    return b && (b.matches(BOTOES) || limpo(b.textContent).length <= 120) ? b : null;
  }
  function textoDe(b) {
    if (!b) return '';
    var img = b.querySelector('img[alt]');
    return limpo(b.textContent) || limpo(b.value) || limpo(b.getAttribute('aria-label')) || limpo(img && img.alt);
  }
  var LINKS = /https?:\/\/[^\s'"`<>\\)]+/g; // dentro de onclick="location.href='https://…'"
  // O que está escrito no onclick, se ainda vale: a página pode ter posto outra coisa no lugar.
  function escrito(b) { var t = b.getAttribute('onclick') || ''; return t && String(b.onclick).indexOf(t) !== -1 ? t : ''; }
  function linkDe(b) {
    var u = typeof b.href === 'string' && b.href ? endereco(b.href) : null, href = b.getAttribute('href') || '';
    if (u && !mesmaPagina(u)) return b.href;
    return ((/^\s*javascript:/i.test(href) ? href : escrito(b)).match(LINKS) || [''])[0]; // href="#", com o endereço no onclick
  }
  function vestir(alvo) {
    var a = alvo.closest('a[href]'), b = alvo.closest('[onclick]'), novo;
    if (a && typeof a.href === 'string' && leva(a.href) && (novo = comOrigem(a.href, true)) !== a.href) a.href = novo;
    if (!b) return;
    var dele = escrito(b);
    novo = dele.replace(LINKS, function (l) { return leva(l) ? comOrigem(l, true) : l; });
    if (novo !== dele) b.setAttribute('onclick', novo);
  }

  // ---------- O que conta como IC ----------
  // Vazia, é o automático: quem sai mesmo para um checkout. O painel pode trocar por ['texto' | 'link' | 'css', [o que procurar]].
  var regra = null;
  function simples(t) { return limpo(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function seletor(v) { return /^[.#]/.test(v) ? v : '.' + v + ', #' + v; }
  // Link que só desce até outra parte da página e pergunta que abre e fecha nunca são ida ao checkout.
  function ficaAqui(b) {
    if (b.hasAttribute('aria-expanded')) return true;
    var u = b.hash && b.hash.length > 1 ? endereco(b.href) : null;
    try { return Boolean(u && mesmaPagina(u) && document.getElementById(decodeURIComponent(u.hash.slice(1)))); } catch (e) { return false; }
  }
  // Texto e classe contam no clique.
  function noClique(alvo, b) {
    if (!regra || regra[0] === 'link') return false;
    return regra[1].some(function (v) {
      if (regra[0] === 'css') try { return Boolean(alvo.closest(seletor(v))); } catch (e) { return false; }
      return Boolean(b) && !ficaAqui(b) && simples(textoDe(b)).indexOf(simples(v)) !== -1;
    });
  }
  // O automático e o link contam na saída.
  function naSaida(href) {
    if (!regra) return checkout(href);
    var u = regra[0] === 'link' ? endereco(href) : null;
    return u && !mesmaPagina(u) && regra[1].some(function (v) { return u.href.toLowerCase().indexOf(v.toLowerCase()) !== -1; }) ? u : null;
  }

  // Para a tela de Testes: os links do checkout, e se a UTM que chega nele é a desta visita.
  function comUtm(l) { return !origem.utm_content || new URL(comOrigem(l, true)).searchParams.get('utm_content') === origem.utm_content; }
  // Passa por todos os botões: quais contam como IC, quais vão ao checkout sem contar, e para que outros sites a página manda.
  function exame() {
    var e = { links: 0, utm: 0, contam: [], faltam: [], saem: [] };
    function por(lista, t) { if (t && lista.length < 8 && lista.indexOf(t) === -1) lista.push(t); }
    [].forEach.call(document.querySelectorAll(COM_CODIGO + (regra && regra[0] === 'css' ? ', ' + regra[1].map(seletor).join(', ') : '')), function (n) {
      var b = botaoDe(n), l = b === n ? linkDe(b) : '', vai = l && checkout(l), nome = textoDe(n).slice(0, 60) || (vai ? 'sem texto' : '');
      if (vai) { e.links++; if (comUtm(l)) e.utm++; }
      if (noClique(n, b) || (l && naSaida(l))) por(e.contam, nome); else if (vai) por(e.faltam, nome); else if (l && leva(l)) por(e.saem, endereco(l).hostname);
    });
    return e;
  }

  // Hotmart usa "off", outras usam "offer", e no resto a oferta é o fim do endereço.
  function ofertaDe(u) { return u.searchParams.get('offer') || u.searchParams.get('off') || u.pathname.split('/').filter(Boolean).pop() || ''; }
  var ultimo = { chave: '', em: 0 };
  function contar(href, texto) {
    var u = href && leva(href) ? endereco(href) : null, qual = u ? ofertaDe(u) : '', chave = u ? u.hostname + u.pathname + qual : 'b:' + limpo(texto);
    if (ultimo.chave === chave && Date.now() - ultimo.em < 3000) return; // clique duplo, ou a mesma ida vista de dois jeitos
    ultimo = { chave: chave, em: Date.now() };
    var id = codigo(), e = { o: qual.slice(0, 60), b: limpo(texto).slice(0, 80) };
    if (teste) e.l = { links: u ? 1 : 0, utm: u && comUtm(u.href) ? 1 : 0 };
    mandar(dados('ic', id, e));
    if (!teste) disparar('InitiateCheckout', id);
  }
  function ida(href, texto) { if (naSaida(href)) contar(href, texto); }

  // Só conta quem sai mesmo. Se a página segura o clique, por exemplo para abrir um pop-up antes, ainda não é uma ida: conta o botão que vier depois.
  var pendente = null, tocado = '';
  function antes(ev) {
    if (ev.type === 'auxclick' && ev.button !== 1) return;
    var alvo = ev.target && ev.target.closest ? ev.target : null;
    if (!alvo) return;
    vestir(alvo);
    if (ev.type === 'pointerdown') return; // segurar o dedo e abrir em outra aba também leva a origem
    var b = botaoDe(alvo), a = alvo.closest('a[href]');
    tocado = textoDe(b);
    if (noClique(alvo, b)) contar(b && linkDe(b), tocado || textoDe(alvo));
    if (a && naSaida(a.href)) { pendente = { ev: ev, a: a }; setTimeout(function () { depois(ev); }, 0); } // o relógio serve para quando a página interrompe o caminho do clique
    else if (b && !window.navigation) ida(linkDe(b), tocado); // iPhone antigo não avisa a saída por código: vale o endereço escrito no botão
  }
  function depois(ev) {
    if (!pendente || pendente.ev !== ev) return;
    var a = pendente.a;
    pendente = null;
    if (!ev.defaultPrevented) ida(a.href, textoDe(a));
  }
  ['pointerdown', 'click', 'auxclick'].forEach(function (tipo) {
    addEventListener(tipo, antes, true);
    if (tipo !== 'pointerdown') addEventListener(tipo, depois);
  });
  addEventListener('pagehide', function () { if (pendente) depois(pendente.ev); }); // a página já está saindo, e o clique ainda não foi contado
  // Botão que vai para o checkout por código, sem link: os navegadores novos avisam a saída.
  // No Chrome dá para pôr a origem nessa hora: para e vai de novo, já com ela. Nos outros, só conta.
  var troca = /Chrom(e|ium)\//.test(navigator.userAgent || ''), trocado = '';
  if (window.navigation && navigation.addEventListener) {
    navigation.addEventListener('navigate', function (ev) {
      var para = ev.destination && !ev.destination.sameDocument && ev.destination.url;
      if (!para || !/^(push|replace)$/.test(ev.navigationType)) return; // voltar e avançar não são clique
      if (troca && ev.cancelable && !ev.formData && !ev.downloadRequest && para !== trocado && leva(para)) {
        var novo = comOrigem(para, true);
        // Na mesma hora, e não depois: num link "javascript:" a página some logo em seguida, e a pessoa não chegaria a lugar nenhum.
        if (novo !== para) { trocado = endereco(novo).href; ev.preventDefault(); if (ev.navigationType === 'replace') location.replace(novo); else location.href = novo; return; }
      }
      ida(para, tocado);
    });
  }
  // E o que abre em outra aba por código.
  var abrir = window.open;
  if (typeof abrir === 'function') window.open = function (href) {
    var a = [].slice.call(arguments);
    try { if (href && leva(href)) { a[0] = comOrigem(href, true); ida(a[0], tocado); } } catch (e) { /* abre do jeito que veio */ }
    return abrir.apply(window, a);
  };

  // Voltar no celular leva para a página escolhida, com a mesma origem.
  var volta = s.getAttribute('data-volta');
  if (/^https:\/\//.test(volta || '') && window.top === window) {
    var marca = function (onde) { return Object.assign({}, history.state, { clave: onde }); };
    history.replaceState(marca('fim'), '');
    history.pushState(marca('aqui'), '');
    addEventListener('popstate', function (ev) { if (ev.state && ev.state.clave === 'fim') location.replace(comOrigem(volta)); });
  }

  // Para botão feito por código: ir(link) conta o IC e leva a pessoa com a origem, link(link) só devolve ele com a origem, ida(link, texto) só conta.
  window.claveTracker = { ida: contar, link: function (href) { return comOrigem(href, true); }, ir: function (href) { var l = comOrigem(href, true); ida(l, tocado); location.href = l; } };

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
    var corpo = dados('visita', chegada);
    if (!teste) disparar('PageView', chegada);
    try {
      fetch(destino, { method: 'POST', body: corpo, keepalive: true, credentials: 'omit' })
        .then(function (r) { return r.status === 200 ? r.json() : null; })
        .then(function (r) { if (r && r.ic) regra = r.ic; if (r && r.x) ligarPixel(r.x); })
        .catch(function () { mandar(corpo); }); // a mesma visita duas vezes conta uma só
    } catch (e) { mandar(corpo); }
    if (teste) { setTimeout(function () { mandar(dados('viu', chegada, { l: exame() })); }, 2500); return; } // dá tempo de o pixel e os botões carregarem
    relogio = setInterval(viu, 10e3);
    setTimeout(function () { addEventListener('scroll', rolou, { passive: true }); rolou(); }, 3000);
  }
  // Espera a página terminar de ser lida, para já saber quem mais manda eventos nela.
  function lida() { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', comecar, { once: true }); else comecar(); }
  // Página que o navegador abriu escondido, antes de a pessoa entrar, ainda não é visita.
  if (document.prerendering) document.addEventListener('prerenderingchange', lida, { once: true }); else lida();
})();
