import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const CODIGO = readFileSync(new URL('../public/t.js', import.meta.url), 'utf8');
const CHECKOUT = 'https://checkout.wiven.com.br/checkout/abc?offer=OFERTA1';
const ANUNCIO = '?utm_source=FB&utm_campaign=Bor%7C120000000000000001&utm_content=ad|120000000000000003';

// Pote de cookies que recusa domínio de todo mundo (com.br, vercel.app), como o navegador.
function pote(texto, maquina) {
  const c = new Map(texto.split('; ').filter(Boolean).map((p) => p.split(/=(.*)/s).slice(0, 2)));
  return { get cookie() { return [...c].map(([k, v]) => `${k}=${v}`).join('; '); },
    set cookie(t) {
      const [par, ...resto] = t.split('; ');
      const o = Object.fromEntries(resto.map((r) => r.split('=')));
      if (o.domain && (['com.br', 'vercel.app', 'test', 'com'].includes(o.domain) || !('.' + maquina).endsWith('.' + o.domain))) return;
      const [k, v] = par.split(/=(.*)/s);
      if (o['max-age'] === '0') c.delete(k); else c.set(k, v);
    } };
}
// Uma página de mentira, só com o que o script usa. O clique passa por ela na mesma ordem do navegador.
function abrir({ busca = '', memoria = {}, sessao = {}, robo = false, atributos = {}, cookie = '', links = [], navegacao = false, maquina = 'loja.test', resposta = null, semRede = false, escondida = false, lendo = false, scripts = [], extra = {} } = {}) {
  const enviados = [];
  const ouvintes = [];
  const todos = { 'data-checkout': 'checkout.wiven.com.br', ...atributos };
  const guardado = (m) => ({ getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); } });
  const script = { src: 'https://clave.test/t.js', getAttribute: (n) => todos[n] ?? null, hasAttribute: (n) => n in todos };
  const espera = [];
  const postos = [];
  const documento = Object.defineProperties({ currentScript: script, prerendering: escondida, readyState: lendo ? 'loading' : 'complete', hidden: false, querySelectorAll: () => links.map((href) => ({ href })), querySelector: () => scripts[0] ?? null, createElement: () => ({}), head: { appendChild: (n) => postos.push(n.src) },
    addEventListener: (tipo, f) => ouvintes.push({ tipo, f, captura: false }) }, Object.getOwnPropertyDescriptors(pote(cookie, maquina)));
  const janela = {
    document: documento, navigator: { webdriver: robo, sendBeacon: (url, b) => { enviados.push([url, b, 'aviso']); return true; } },
    fetch: async (url, o) => { if (semRede) throw new TypeError('sem rede'); enviados.push([url, new Blob([o.body]), 'pedido']); return { status: resposta ? 200 : 204, json: async () => resposta }; },
    location: { href: `https://${maquina}/${busca}`, hostname: maquina, search: busca, pathname: '/', replace: (u) => { janela.foi = u; } }, matchMedia: () => ({ matches: true }), scrollY: 0, innerHeight: 800,
    localStorage: guardado(memoria), sessionStorage: guardado(sessao), addEventListener: (tipo, f, captura = false) => ouvintes.push({ tipo, f, captura }), removeEventListener: (tipo, f) => { const i = ouvintes.findIndex((o) => o.tipo === tipo && o.f === f); if (i !== -1) ouvintes.splice(i, 1); },
    history: { state: { pagina: 1 }, pilha: [], replaceState(e) { this.state = e; this.pilha[0] = e; }, pushState(e) { this.state = e; this.pilha.push(e); } },
    crypto, URL, URLSearchParams, Blob, Date, setTimeout: (f, ms) => (ms > 1000 ? espera.push(f) : setTimeout(f, ms)), setInterval: (f) => espera.push(f), clearInterval: (n) => { espera[n - 1] = () => {}; }, ...extra,
  };
  Object.assign(janela, { window: janela, top: janela });
  if (navegacao) janela.navigation = { addEventListener: (tipo, f) => ouvintes.push({ tipo, f, captura: false }) };
  runInNewContext(CODIGO, janela);
  const disparar = (tipo, ev) => ouvintes.filter((o) => o.tipo === tipo).forEach((o) => o.f(ev));
  const clicar = (href, { texto = 'Adquirir', pagina = () => {}, tipo = 'click', botao = 0, classe = null } = {}) => {
    const no = { href, textContent: texto };
    let cortado = false;
    const ev = { type: tipo, button: botao, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { cortado = true; },
      target: { closest: (s) => (href ? s.includes('a[href]') && no : classe && (s.includes('button') || s === classe) && no) || null } };
    const passar = (captura) => ouvintes.filter((o) => o.tipo === tipo && o.captura === captura).forEach((o) => o.f(ev));
    passar(true); pagina(ev, no); if (!cortado) passar(false);
    return no.href;
  };
  const lidos = async () => { await new Promise((ok) => setTimeout(ok, 5)); return Promise.all(enviados.map(async ([url, b, como]) => ({ url, como, ...JSON.parse(await b.text()) }))); };
  return { janela, clicar, disparar, espera, postos, idas: async () => (await lidos()).filter((e) => e.t === 'ic').map((e) => [e.o, e.b]), lidos, memoria, sessao };
}
const partes = (href) => Object.fromEntries(new URL(href).searchParams);

const CLIQUE = 'IwAR3xK9mP2qL8nR5vT7wY1zA4bC6dE8fG0hI2jK4lM6nO8pQ';
const COOKIE = 'fb.1.1766000000000.123456789012';
test('script da página: visita com a origem, lembrada na volta, e robô de fora', async () => {
  const p = abrir({ busca: ANUNCIO, cookie: 'a=1; _fbp=' + COOKIE });
  const [v] = await p.lidos();
  assert.deepEqual([v.url, v.como, v.t, v.u.utm_content, v.m, v.fbp, v.fbc, v.x], ['https://clave.test/e', 'pedido', 'visita', 'ad|120000000000000003', 1, COOKIE, undefined, []]);
  const [volta] = await abrir({ memoria: p.memoria }).lidos();
  assert.deepEqual([volta.v, volta.u.utm_content], [v.v, 'ad|120000000000000003']);
  p.memoria.clave_u = JSON.stringify({ u: v.u, em: Date.now() - 8 * 864e5 });
  assert.deepEqual((await abrir({ memoria: p.memoria }).lidos())[0].u, {}, 'anúncio de mais de 7 dias não vale mais');
  assert.equal((await abrir({ robo: true }).lidos()).length, 0);
  assert.deepEqual((await abrir({ semRede: true }).lidos()).map((e) => [e.t, e.como]), [['visita', 'aviso']], 'sem resposta, tenta pelo outro caminho');
  const escondida = abrir({ escondida: true }); // o navegador adianta a página antes de a pessoa entrar
  assert.equal((await escondida.lidos()).length, 0);
  escondida.disparar('prerenderingchange', {});
  assert.equal((await escondida.lidos()).length, 1);
  const lendo = abrir({ lendo: true }); // o resto da página ainda pode trazer outro pixel
  assert.equal((await lendo.lidos()).length, 0);
  lendo.janela.pixelId = '6b10f9d2866f6e7b54d2f2c2';
  lendo.disparar('DOMContentLoaded', {});
  assert.deepEqual((await lendo.lidos()).map((e) => e.x), [['utmify']]);
});

test('script da página: o clique do anúncio fica guardado inteiro, com a hora em que chegou', async () => {
  const guardado = (p) => p.janela.document.cookie;
  const p = abrir({ busca: '?fbclid=' + CLIQUE, maquina: 'www.loja.com.br' });
  const [v] = await p.lidos();
  assert.match(v.fbc, new RegExp(`^fb\\.2\\.\\d{13}\\.${CLIQUE}$`), 'o número diz em que parte do domínio o cookie está: loja.com.br');
  assert.match(v.fbp, /^fb\.2\.\d{13}\.\d{18}$/);
  const volta = abrir({ cookie: guardado(p), maquina: 'www.loja.com.br' });
  assert.deepEqual([(await volta.lidos())[0].fbc, (await volta.lidos())[0].fbp, (await volta.lidos())[0].v], [v.fbc, v.fbp, v.v], 'volta sem o clique no endereço');
  assert.equal((await abrir({ busca: '?fbclid=' + CLIQUE, cookie: guardado(p), maquina: 'www.loja.com.br' }).lidos())[0].fbc, v.fbc, 'o mesmo clique não ganha hora nova');
  const outro = CLIQUE.replace('IwAR3', 'IwAR9');
  assert.ok((await abrir({ busca: '?fbclid=' + outro, cookie: guardado(p), maquina: 'www.loja.com.br' }).lidos())[0].fbc.endsWith('.' + outro), 'clique novo troca o guardado');
  const dela = `fb.1.1766000000000.${CLIQUE}`; // cookie posto pelo pixel da Meta
  assert.equal((await abrir({ busca: '?fbclid=' + CLIQUE, cookie: '_fbc=' + dela }).lidos())[0].fbc, dela);
  assert.equal((await abrir({ busca: '?fbclid=curto' }).lidos())[0].fbc, undefined);
  const longo = CLIQUE.repeat(9);
  assert.ok((await abrir({ busca: '?fbclid=' + longo }).lidos())[0].fbc.endsWith('.' + longo), 'nunca é cortado');
  assert.match((await abrir({ maquina: 'bordado-riscos.vercel.app' }).lidos())[0].fbp, /^fb\.2\./, 'vercel.app é de todo mundo: o cookie fica só no endereço da página');
});

test('script da página: pixel no navegador só quando o servidor manda, com o mesmo código', async () => {
  const X = { x: [['1234567890123', ['PageView', 'InitiateCheckout']]] };
  const chamadas = (p) => Array.from(p.janela.fbq?.queue ?? [], (a) => JSON.parse(JSON.stringify([...a])));
  let p = abrir();
  await p.lidos();
  assert.deepEqual([p.postos, p.janela.fbq], [[], undefined], 'desligado ou em ensaio, nada da Meta é carregado');

  p = abrir({ resposta: X });
  p.clicar(CHECKOUT);
  const [visita, ic] = await p.lidos();
  await p.lidos();
  assert.deepEqual(p.postos, ['https://connect.facebook.net/en_US/fbevents.js']);
  assert.deepEqual(chamadas(p), [['set', 'autoConfig', false, '1234567890123'], ['init', '1234567890123', { external_id: visita.v }], ['trackSingle', '1234567890123', 'PageView', {}, { eventID: visita.id }], ['trackSingle', '1234567890123', 'InitiateCheckout', {}, { eventID: ic.id }]]);
  assert.equal(p.janela.fbq.disablePushState, true);

  const fbq = Object.assign(() => {}, { getState: () => ({ pixels: [{ id: '555000111222' }] }) });
  p = abrir({ resposta: X, extra: { fbq } }); // a página já tem pixel: não mexe nele
  assert.deepEqual([(await p.lidos())[0].x, p.postos, p.janela.fbq === fbq], [['555000111222'], [], true]);
  const fila = Object.assign(() => {}, { queue: [['init', '555000111222'], ['track', 'PageView']] }); // o script da Meta ainda não carregou
  assert.deepEqual((await abrir({ extra: { fbq: fila } }).lidos())[0].x, ['555000111222']);
  p = abrir({ resposta: X, extra: { pixelId: '6b10f9d2866f6e7b54d2f2c2' } });
  assert.deepEqual([(await p.lidos())[0].x, p.postos], [['utmify'], []]);
  p = abrir({ resposta: X, scripts: [{}] });
  assert.deepEqual([(await p.lidos())[0].x, p.postos], [['utmify'], []]);
});

test('script da página: pixel de outro código, que chega depois, não joga eventos no nosso', async () => {
  const X = { x: [['1234567890123', ['PageView', 'InitiateCheckout']]] };
  const nova = async (numero) => {
    const p = abrir({ resposta: X });
    await p.lidos(); await p.lidos();
    const antes = p.janela.fbq.queue.length;
    p.janela.fbq('init', numero);
    p.janela.fbq('track', 'PageView');
    p.janela.fbq('track', 'Lead', { valor: 7 }, { eventID: 'L1' });
    p.janela.fbq('trackCustom', 'Rolou');
    p.clicar(CHECKOUT);
    return Array.from(p.janela.fbq.queue).slice(antes).map((a) => [...a].slice(0, 3)).filter((a) => a[0] !== 'init');
  };
  assert.deepEqual(JSON.parse(JSON.stringify(await nova('555000111222'))), [['trackSingle', '555000111222', 'PageView'], ['trackSingle', '555000111222', 'Lead'], ['trackSingleCustom', '555000111222', 'Rolou'], ['trackSingle', '1234567890123', 'InitiateCheckout']]);
  assert.deepEqual(JSON.parse(JSON.stringify(await nova('1234567890123'))), [['trackSingle', '1234567890123', 'Lead'], ['trackSingleCustom', '1234567890123', 'Rolou'], ['trackSingle', '1234567890123', 'InitiateCheckout']], 'do mesmo número: o que já mandamos não sai outra vez');
});

test('script da página: "ficou na página" conta uma vez, com 10 segundos ou rolando', async () => {
  const vistos = async (p) => (await p.lidos()).filter((e) => e.t === 'viu');
  let p = abrir();
  const [v] = await p.lidos();
  const [relogio, ouvirRolagem] = [p.espera[0], p.espera[1]];
  p.janela.document.hidden = true; relogio();
  assert.equal((await vistos(p)).length, 0, 'aba escondida não conta');
  p.janela.document.hidden = false; p.espera[0](); p.espera[0]();
  ouvirRolagem(); p.janela.scrollY = 900; p.disparar('scroll', {});
  assert.deepEqual((await vistos(p)).map((e) => e.id), [v.id]);

  p = abrir();
  p.espera[1]();
  p.disparar('scroll', {});
  assert.equal((await vistos(p)).length, 0);
  p.janela.scrollY = 500; p.disparar('scroll', {}); p.disparar('scroll', {});
  assert.equal((await vistos(p)).length, 1);
});

test('script da página: IC é só quem sai mesmo para o checkout', async () => {
  let p = abrir();
  p.clicar(CHECKOUT, { texto: ' Adquirir \n o plano ' });
  p.clicar(CHECKOUT); // clique duplo
  p.clicar('https://loja.test/#planos');
  p.clicar('https://checkout.wiven.com.br.golpe.com/?offer=X');
  p.clicar(null);
  p.clicar(CHECKOUT.replace('OFERTA1', 'MEIO'), { tipo: 'auxclick', botao: 1 });
  p.clicar(CHECKOUT.replace('OFERTA1', 'DIREITO'), { tipo: 'auxclick', botao: 2 });
  assert.deepEqual(await p.idas(), [['OFERTA1', 'Adquirir o plano'], ['MEIO', 'Adquirir']]);

  p = abrir(); // o botão abre um pop-up em vez de ir: só conta o que a pessoa escolher nele
  p.clicar(CHECKOUT.replace('OFERTA1', 'BASICO'), { pagina: (ev) => ev.preventDefault() });
  assert.deepEqual(await p.idas(), []);
  p.clicar(CHECKOUT.replace('OFERTA1', 'DESCONTO'));
  assert.deepEqual(await p.idas(), [['DESCONTO', 'Adquirir']]);

  p = abrir(); // o botão segura o clique e aperta outro por código
  p.clicar(CHECKOUT.replace('OFERTA1', 'A'), { pagina: (ev) => { p.clicar(CHECKOUT.replace('OFERTA1', 'B')); ev.preventDefault(); } });
  assert.deepEqual(await p.idas(), [['B', 'Adquirir']]);

  p = abrir(); // a página corta o caminho do clique, mas a pessoa vai para o checkout
  p.clicar(CHECKOUT, { pagina: (ev) => ev.stopPropagation() });
  assert.deepEqual(await p.idas(), [['OFERTA1', 'Adquirir']]);

  p.janela.claveTracker.ida(CHECKOUT.replace('OFERTA1', 'CODIGO'), 'Comprar');
  assert.deepEqual((await p.idas()).at(-1), ['CODIGO', 'Comprar']);
});

test('script da página: o link do checkout leva a origem, sem trocar o que já está nele', async () => {
  const p = abrir({ busca: ANUNCIO });
  const { v } = (await p.lidos())[0];
  assert.deepEqual(partes(p.clicar(CHECKOUT)), { offer: 'OFERTA1', utm_source: 'FB', utm_campaign: 'Bor|120000000000000001', utm_content: 'ad|120000000000000003', sck: 'cl-' + v });
  // Outra ferramenta já pôs a UTM e o sck: ficam os dela, e os bytes do link não mudam.
  const pronto = `${CHECKOUT}&utm_source=FB&utm_campaign=Bor+teste|1&utm_content=outro%7C2&sck=afiliado#topo`;
  assert.equal(p.clicar(pronto), pronto);
  assert.equal(p.clicar('https://loja.test/#planos'), 'https://loja.test/#planos');
  assert.match(p.clicar('https://checkout.wiven.com.br/x#fim'), /^https:\/\/checkout\.wiven\.com\.br\/x\?utm_source=FB&.*#fim$/);
  assert.deepEqual(Object.keys(partes(abrir().clicar(CHECKOUT))), ['offer', 'sck'], 'sem anúncio, vai só o código da visita');
  assert.equal(partes(abrir({ busca: '?fbclid=' + CLIQUE }).clicar(CHECKOUT)).fbclid, CLIQUE, 'o clique vai junto, para o checkout devolver');
  assert.equal(partes(p.janela.claveTracker.link(CHECKOUT)).utm_source, 'FB');
});

test('script da página: botão feito por código, volta no celular e modo de teste', async () => {
  let p = abrir({ atributos: { 'data-ic': '.comprar' } });
  p.clicar(null, { classe: '.comprar', texto: 'Quero' });
  p.clicar(null, { classe: '.outro', texto: 'Menu' });
  assert.deepEqual(await p.idas(), [['', 'Quero']]);

  p = abrir({ navegacao: true }); // o botão troca o endereço por código; e o clique num link não conta duas vezes
  p.clicar(null, { classe: 'x', texto: 'Garantir' });
  p.disparar('navigate', { destination: { url: CHECKOUT } });
  p.disparar('navigate', { destination: { url: 'https://loja.test/#planos' } });
  p.disparar('navigate', { destination: { url: p.clicar(CHECKOUT.replace('OFERTA1', 'LINK')) } });
  assert.deepEqual(await p.idas(), [['OFERTA1', 'Garantir'], ['LINK', 'Adquirir']]);

  p = abrir({ busca: ANUNCIO, atributos: { 'data-volta': 'https://loja.test/desconto?a=1' } });
  assert.deepEqual(p.janela.history.pilha.map((x) => ({ ...x })), [{ pagina: 1, clave: 'fim' }, { pagina: 1, clave: 'aqui' }]);
  p.disparar('popstate', { state: null }); // clique em âncora não é volta
  p.disparar('popstate', { state: { clave: 'aqui' } });
  assert.equal(p.janela.foi, undefined);
  p.disparar('popstate', { state: { clave: 'fim' } });
  assert.deepEqual(partes(p.janela.foi), { a: '1', utm_source: 'FB', utm_campaign: 'Bor|120000000000000001', utm_content: 'ad|120000000000000003' });

  p = abrir({ busca: ANUNCIO + '&clave_teste=abc-123', links: [CHECKOUT, CHECKOUT + '&utm_content=errado', 'https://loja.test/'] });
  assert.equal((await p.lidos()).length, 0, 'espera a página terminar de carregar');
  p.janela.fbq = { getState: () => ({ pixels: [{ id: '555000111222' }] }) };
  p.espera.forEach((f) => f());
  p.clicar(CHECKOUT);
  const [v, ic] = await p.lidos();
  assert.deepEqual([v.k, v.t, v.l, v.x, ic.k, ic.l], ['abc-123', 'visita', { links: 2, utm: 1 }, ['555000111222'], 'abc-123', { links: 1, utm: 1 }]);
  assert.equal(abrir({ sessao: p.sessao }).espera.length, 1, 'o teste continua na página seguinte da mesma aba');
});
