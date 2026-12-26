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
// Um pedaço da página: atende aos seletores simples que o script usa. O que cada tipo de botão faz de verdade é provado no navegador, em conferir/cliques/botoes.mjs.
const atende = (no, seletor) => seletor.split(',').some((s) => {
  const [, tag, nome, atributo, valor] = /^\s*(\w+)?([.#][\w-]+)?(?:\[(\w+)(?:=(\w+))?\])?\s*$/.exec(s);
  return (!tag || tag === no.tag) && (!nome || (nome[0] === '#' ? no.at.id === nome.slice(1) : (no.at.class ?? '').split(' ').includes(nome.slice(1)))) && (!atributo || (atributo in no.at && (!valor || no.at[atributo] === valor)));
});
function pedaco(tag, at = {}, textContent = '', { pai = null, dentro = () => null, mao = false } = {}) {
  const no = { tag, at, textContent, parentElement: pai, mao, onclick: at.onclick ? { toString: () => `function onclick(event) {\n${at.onclick}\n}` } : null, matches: (s) => atende(no, s),
    closest: (s) => { for (let n = no; n; n = n.parentElement) if (atende(n, s)) return n; return null; }, querySelector: dentro, getAttribute: (k) => at[k] ?? null, hasAttribute: (k) => k in at, setAttribute: (k, v) => { at[k] = v; } };
  if (tag === 'a') Object.defineProperties(no, { href: { get: () => ('href' in at ? new URL(at.href, 'https://loja.test/').href : ''), set: (v) => { at.href = v; } }, hash: { get: () => new URL(at.href ?? '', 'https://loja.test/').hash } });
  if ('value' in at) no.value = at.value;
  return no;
}
// Uma página de mentira, só com o que o script usa. O clique passa por ela na mesma ordem do navegador.
function abrir({ busca = '', memoria = {}, sessao = {}, robo = false, codigo = 'oferta-bordado', atributos = {}, cookie = '', nos = [], navegacao = false, maquina = 'loja.test', resposta = null, semRede = false, escondida = false, lendo = false, scripts = [], extra = {} } = {}) {
  const enviados = [];
  const ouvintes = [];
  const todos = { ...atributos };
  const guardado = (m) => ({ getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); } });
  const script = { src: 'https://clave.test/t.js' + (codigo ? '?c=' + codigo : ''), getAttribute: (n) => todos[n] ?? null, hasAttribute: (n) => n in todos };
  const espera = [];
  const postos = [];
  const documento = Object.defineProperties({ currentScript: script, prerendering: escondida, readyState: lendo ? 'loading' : 'complete', hidden: false, querySelectorAll: (s) => nos.filter((n) => atende(n, s)), getElementById: (id) => (id === 'planos' ? {} : null), querySelector: () => scripts[0] ?? null, createElement: () => ({}), head: { appendChild: (n) => postos.push(n.src) },
    addEventListener: (tipo, f) => ouvintes.push({ tipo, f, captura: false }) }, Object.getOwnPropertyDescriptors(pote(cookie, maquina)));
  const janela = {
    document: documento, navigator: { webdriver: robo, sendBeacon: (url, b) => { enviados.push([url, b, 'aviso']); return true; } },
    fetch: async (url, o) => { if (semRede) throw new TypeError('sem rede'); enviados.push([url, new Blob([o.body]), 'pedido']); return { status: resposta ? 200 : 204, json: async () => resposta }; },
    location: { href: `https://${maquina}/${busca}`, hostname: maquina, search: busca, pathname: '/', replace: (u) => { janela.foi = u; } }, matchMedia: () => ({ matches: true }), scrollY: 0, innerHeight: 800,
    localStorage: guardado(memoria), sessionStorage: guardado(sessao), addEventListener: (tipo, f, captura = false) => ouvintes.push({ tipo, f, captura }), removeEventListener: (tipo, f) => { const i = ouvintes.findIndex((o) => o.tipo === tipo && o.f === f); if (i !== -1) ouvintes.splice(i, 1); },
    history: { state: { pagina: 1 }, pilha: [], replaceState(e) { this.state = e; this.pilha[0] = e; }, pushState(e) { this.state = e; this.pilha.push(e); } },
    getComputedStyle: (n) => ({ cursor: n.mao ? 'pointer' : 'auto' }), crypto, URL, URLSearchParams, Blob, Date, setTimeout: (f, ms) => (ms > 1000 ? espera.push(f) : setTimeout(f, ms)), setInterval: (f) => espera.push(f), clearInterval: (n) => { espera[n - 1] = () => {}; }, ...extra,
  };
  Object.assign(janela, { window: janela, top: janela });
  if (navegacao) janela.navigation = { addEventListener: (tipo, f) => ouvintes.push({ tipo, f, captura: false }) };
  runInNewContext(CODIGO, janela);
  const disparar = (tipo, ev) => ouvintes.filter((o) => o.tipo === tipo).forEach((o) => o.f(ev));
  const clicar = (alvo, { texto = 'Adquirir', pagina = () => {}, tipo = 'click', botao = 0 } = {}) => { // alvo: um pedaço, ou só o endereço de um link
    const no = typeof alvo === 'string' ? pedaco('a', { href: alvo }, texto) : alvo;
    let cortado = false;
    const ev = { type: tipo, button: botao, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { cortado = true; }, target: no };
    const passar = (captura) => ouvintes.filter((o) => o.tipo === tipo && o.captura === captura).forEach((o) => o.f(ev));
    passar(true); pagina(ev, no); if (!cortado) passar(false);
    return no.at.href;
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
  p.clicar(pedaco('p', {}, 'Texto solto'));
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

test('script da página: reconhece o checkout de qualquer plataforma pelo endereço', async () => {
  const conta = async (href, extra) => { const p = abrir(extra); p.clicar(href); return (await p.idas()).length === 1; };
  const sim = ['https://pay.kiwify.com.br/AbC123', 'https://pay.hotmart.com/A1B2?off=xyz', 'https://pay.cakto.com.br/abc_123', 'https://checkout.wiven.com.br/checkout/abc?offer=1', 'https://go.perfectpay.com.br/PPU38COABC', 'https://go.tribopay.com.br/abc', 'https://checkout.ticto.app/OABC', 'https://payment.ticto.app/OABC',
    'https://chk.eduzz.com/123456', 'https://sun.eduzz.com/123456', 'https://app.monetizze.com.br/checkout/DKK123', 'https://ev.braip.com/checkout/pla123/che456', 'https://pay.lowify.com.br/go.php?offer=abc', 'https://checkout.payt.com.br/abc', 'https://payfast.greenn.com.br/123', 'https://lastlink.com/p/ABC/checkout-payment',
    'https://hub.la/r/abc', 'https://seguro.minhaloja.com.br/r/ABC', 'https://minhaloja.com.br/checkout/abc', 'https://minhaloja.com.br/carrinho', 'https://pagamento.minhaloja.com.br/x', 'https://minhaloja.pay.yampi.com.br/r/ABC', 'https://minhaloja.mycartpanda.com/checkout/1:1', 'https://buy.stripe.com/abc', 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=1', 'https://mpago.la/abc',
    'https://pag.ae/abc', 'https://www.digistore24.com/product/123', 'https://secure.doppus.com/abc', 'https://checkout.nubank.com.br/abc', 'https://loja.test/checkout/abc',
    'https://pay.kirvano.com/abc', 'https://go.paradisepagbr.com/abc', 'https://link.mercadopago.com.br/loja', 'https://www.asaas.com/c/123', 'https://go.pepper.com.br/abc', 'https://marca.thrivecart.com/abc', 'https://www.paypal.com/ncp/payment/ABC', 'https://payment-link.pagar.me/pl_1', 'https://minhaloja.com/cart/123:1', 'https://minhaloja.com.br/finalizar-compra/'];
  const nao = ['https://wa.me/5511999990000', 'https://api.whatsapp.com/send?phone=1', 'https://www.instagram.com/loja', 'https://meusite.pages.dev/oferta', 'https://outra.com.br/comprar', 'https://comprar.outra.com.br/', 'https://app.eduzz.com/login', 'https://app-vlc.hotmart.com/login', 'https://dashboard.kiwify.com.br/login', 'https://loja.test/#planos', 'https://loja.test/obrigado',
    'https://outra.com.br/pagina-de-vendas', 'https://pagina.outra.com.br/oferta', 'https://paineldeled.com.br/', 'https://paginas.outra.com.br/', 'https://pagodeiros.com.br/', 'https://ajuda.kiwify.com.br/artigo', 'mailto:oi@loja.test', 'tel:0800', 'javascript:void(0)'];
  const errados = [];
  for (const [lista, certo] of [[sim, true], [nao, false]]) for (const href of lista) if (await conta(href) !== certo) errados.push([href, 'devia contar: ' + certo]);
  assert.deepEqual(errados, []);
  // No script antigo a página dizia qual era o checkout: só ele conta.
  const antigo = { codigo: null, atributos: { 'data-checkout': 'checkout.wiven.com.br' } };
  assert.deepEqual([await conta(CHECKOUT, antigo), await conta('https://checkout.wiven.com.br.golpe.com/?offer=X', antigo), await conta('https://pay.kiwify.com.br/AbC123', antigo)], [true, false, false]);
});

test('script da página: o painel pode trocar o que conta como IC, por texto, link ou classe', async () => {
  const com = async (regra, extra) => { const p = abrir({ resposta: { ic: regra }, ...extra }); await p.lidos(); await p.lidos(); return p; };
  const botao = (texto, at = {}, mais) => pedaco('button', at, texto, mais);
  let p = await com(['texto', ['adquirir', 'Garantir JÁ']]);
  for (const b of [botao('ADQUIRIR o plano'), botao('  garantir\n ja '), pedaco('input', { type: 'submit', value: 'Adquirir!' }), botao('', { 'aria-label': 'Adquirir agora' }), botao('', {}, { dentro: () => ({ alt: 'Adquirir na imagem' }) }), pedaco('div', {}, 'Adquirir na caixa', { mao: true })]) p.clicar(b);
  assert.deepEqual((await p.idas()).map((x) => x[1]), ['ADQUIRIR o plano', 'garantir ja', 'Adquirir!', 'Adquirir agora', 'Adquirir na imagem', 'Adquirir na caixa']);
  p = await com(['texto', ['adquirir']]);
  p.clicar(CHECKOUT, { texto: 'Quero só o básico' });
  p.clicar('https://loja.test/#planos', { texto: 'Adquirir agora' });
  p.clicar(botao('Como adquirir?', { 'aria-expanded': 'false' }));
  p.clicar(pedaco('p', {}, 'Vai adquirir hoje'));
  p.clicar(pedaco('section', { onclick: 'x()' }, 'Adquirir ' + 'e muito mais texto '.repeat(9)));
  assert.deepEqual(await p.idas(), [], 'nem o que leva ao checkout com outro texto, nem o que só desce ou abre, nem um pedaço grande da página');
  p.clicar(CHECKOUT); p.clicar(CHECKOUT);
  assert.deepEqual(await p.idas(), [['OFERTA1', 'Adquirir']], 'com link, vai a oferta, e uma vez só');

  p = await com(['link', ['off=vip', 'minhapagina.com/ir']]);
  p.clicar(CHECKOUT); p.clicar('https://pay.kiwify.com.br/a?off=VIP'); p.clicar('https://minhapagina.com/ir/2');
  assert.deepEqual((await p.idas()).map((x) => x[0]), ['VIP', '2']);
  p = await com(['css', ['comprar', '#cta']]);
  p.clicar(botao('A', { class: 'grande comprar' })); p.clicar(pedaco('b', {}, 'dentro', { pai: botao('B', { id: 'cta' }) })); p.clicar(botao('C', { class: 'comprar-nao' })); p.clicar(CHECKOUT);
  assert.deepEqual((await p.idas()).map((x) => x[1]), ['A', 'B']);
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
  assert.equal(p.clicar('https://pay.kiwify.com.br/a?utm_source=&off=1').split('utm_source=').length, 2, 'UTM vazia no link é trocada, e não repetida');
  assert.match(p.clicar('https://outra-pagina.com.br/quiz'), /utm_source=FB/, 'outra página sua recebe a origem também');
  for (const fica of ['https://wa.me/5511999990000?text=oi', 'https://arquivos.com.br/guia.pdf', 'https://bucket.s3.amazonaws.com/x?X-Amz-Signature=1', 'https://loja.test/obrigado']) assert.equal(p.clicar(fica), fica);
  const escrito = "location.href='https://pay.kiwify.com.br/a'";
  const b = pedaco('button', { onclick: escrito }, 'Comprar');
  abrir({ busca: ANUNCIO.replace('Bor', "D'água") }).clicar(b);
  assert.match(b.at.onclick, /^location\.href='https:\/\/pay\.kiwify\.com\.br\/a\?utm_source=FB&utm_campaign=D%27%C3%A1gua[^']*sck=cl-[^']*'$/, 'endereço escrito no onclick, sem quebrar com aspas no nome da campanha');
  const trocado = Object.assign(pedaco('button', { onclick: escrito }, 'Comprar'), { onclick: () => 'abre um pop-up' });
  p.clicar(trocado);
  assert.equal(trocado.at.onclick, escrito, 'a página já pôs outra coisa no botão: não mexe');
});

test('script da página: botão feito por código, volta no celular e modo de teste', async () => {
  let p = abrir({ navegacao: true }); // o botão troca o endereço por código; e o clique num link não conta duas vezes
  p.clicar(pedaco('button', {}, 'Garantir'));
  p.disparar('navigate', { navigationType: 'push', destination: { url: CHECKOUT } });
  p.disparar('navigate', { navigationType: 'push', destination: { url: 'https://loja.test/#planos' } });
  p.disparar('navigate', { navigationType: 'push', destination: { url: p.clicar(CHECKOUT.replace('OFERTA1', 'LINK')) } });
  p.disparar('navigate', { navigationType: 'traverse', destination: { url: CHECKOUT.replace('OFERTA1', 'AVANCOU') } });
  assert.deepEqual(await p.idas(), [['OFERTA1', 'Garantir'], ['LINK', 'Adquirir']]);

  p = abrir({ busca: ANUNCIO, atributos: { 'data-volta': 'https://loja.test/desconto?a=1' } });
  assert.deepEqual(p.janela.history.pilha.map((x) => ({ ...x })), [{ pagina: 1, clave: 'fim' }, { pagina: 1, clave: 'aqui' }]);
  p.disparar('popstate', { state: null }); // clique em âncora não é volta
  p.disparar('popstate', { state: { clave: 'aqui' } });
  assert.equal(p.janela.foi, undefined);
  p.disparar('popstate', { state: { clave: 'fim' } });
  assert.deepEqual(partes(p.janela.foi), { a: '1', utm_source: 'FB', utm_campaign: 'Bor|120000000000000001', utm_content: 'ad|120000000000000003' });

  const link = (href, texto) => pedaco('a', { href }, texto);
  const nos = [link(CHECKOUT, 'Adquirir'), link(CHECKOUT + '&utm_content=errado', 'Só o básico'), link('https://loja.test/#planos', 'Ver planos'), link('https://outra.com.br/termos', 'Termos'), link('https://wa.me/55', 'Dúvidas'), pedaco('button', {}, 'Abrir menu')];
  p = abrir({ busca: ANUNCIO + '&clave_teste=abc-123', nos });
  assert.deepEqual((await p.lidos()).map((e) => [e.t, e.k, e.c]), [['visita', 'abc-123', 'oferta-bordado']]);
  p.janela.fbq = { getState: () => ({ pixels: [{ id: '555000111222' }] }) };
  p.espera.forEach((f) => f()); // depois de a página carregar, passa por todos os botões
  p.clicar(CHECKOUT);
  const [, exame, ic] = await p.lidos();
  assert.deepEqual([exame.t, exame.l, exame.x, ic.k, ic.l], ['viu', { links: 2, utm: 1, contam: ['Adquirir', 'Só o básico'], faltam: [], saem: ['outra.com.br'] }, ['555000111222'], 'abc-123', { links: 1, utm: 1 }]);
  assert.equal(abrir({ sessao: p.sessao }).espera.length, 1, 'o teste continua na página seguinte da mesma aba');
  p = abrir({ busca: '?clave_teste=abc-123', nos, resposta: { ic: ['texto', ['adquirir']] } });
  await p.lidos(); await p.lidos();
  p.espera.forEach((f) => f());
  assert.deepEqual([(await p.lidos())[1].l.contam, (await p.lidos())[1].l.faltam], [['Adquirir'], ['Só o básico']], 'e diz qual vai ao checkout sem contar');
});
