// Sites que podem mandar números para cá, e o exame de uma página antes de rodar anúncio nela.
import { deJson, lerAjuste, salvarAjuste, uma } from './banco.js';
import { Recusa } from './recusa.js';

// Cada linha é { site, dash_id }: de qual oferta ele é, para a visita sem anúncio conhecido ir ao pixel certo.
// O mesmo site pode estar em mais de uma dashboard. Aí o endereço não diz a oferta, e quem diz é o anúncio de cada visita.
export const sitesLiberados = async (db) => deJson(await lerAjuste(db, 'sites'), []);
export const donaDoSite = (lista, site) => { const dele = lista.filter((s) => s.site === site); return dele.length === 1 ? dele[0].dash_id ?? null : null; };
const mesma = (a, b) => a.site === b.site && (a.dash_id ?? null) === (b.dash_id ?? null);
const guardar = async (db, lista) => {
  const nova = lista.filter((s, i) => lista.findIndex((o) => mesma(o, s)) === i).slice(0, 50);
  await salvarAjuste(db, 'sites', JSON.stringify(nova));
  return nova;
};

// Sem dash_id é a Geral. de: em qual dashboard ele estava, quando a mudança é de uma para outra.
export async function salvarSite(db, { site, remover, dash_id: dash, de }) {
  const nome = String(site ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').split(/[/:?#]/)[0];
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(nome)) throw new Recusa('Endereço inválido. Exemplo: minhaoferta.com.br');
  const lista = await sitesLiberados(db);
  if (remover) return guardar(db, lista.filter((s) => s.site !== nome || (dash !== undefined && !mesma(s, { site: nome, dash_id: dash || null }))));
  if (dash === undefined && lista.some((s) => s.site === nome)) return lista;
  const nova = { site: nome, dash_id: dash && await uma(db, 'SELECT id FROM dashboards WHERE id = ?', String(dash)) ? String(dash) : null };
  // O que estava na Geral, sem oferta, passa a ser da dashboard que o adicionou.
  const i = lista.findIndex((s) => mesma(s, { site: nome, dash_id: de || null }));
  return guardar(db, i < 0 ? [...lista, nova] : lista.map((s, n) => (n === i ? nova : s)));
}
// A dashboard foi apagada: o site continua liberado, na Geral, se não estiver em outra.
export async function soltarSites(db, dash) {
  const lista = await sitesLiberados(db);
  if (lista.some((s) => s.dash_id === dash)) await guardar(db, lista.filter((s) => s.dash_id !== dash || !lista.some((o) => o.site === s.site && o.dash_id !== dash)).map((s) => (s.dash_id === dash ? { ...s, dash_id: null } : s)));
}

// ---------- Testar página ----------
const paraFora = (u) => u.protocol === 'https:' && !u.port && /\.[a-z]{2,}$/i.test(u.hostname) && !/(^|\.)(local|internal|localhost|test|invalid)$/i.test(u.hostname);
async function baixar(endereco, buscar) {
  let u = new URL(endereco);
  for (let passo = 0; passo < 4; passo++) {
    if (!paraFora(u)) throw new Recusa('Use o endereço público da página, começando com https://');
    const r = await buscar(u.href, { redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148' }, signal: AbortSignal.timeout(10_000) }).catch(() => { throw new Recusa('A página não respondeu. Confira o endereço.'); });
    const para = r.status >= 300 && r.status < 400 ? r.headers.get('location') : null;
    if (para) { u = new URL(para, u); continue; }
    if (!r.ok) throw new Recusa(`A página respondeu com erro ${r.status}.`);
    return { texto: (await r.text()).slice(0, 3_000_000), final: u };
  }
  throw new Recusa('A página fica redirecionando sem parar.');
}
export function examinar(html, painel) {
  const scripts = [...html.matchAll(/<script\b[^>]*>/gi)].map((m) => m[0]);
  const nosso = scripts.filter((s) => s.includes(painel + '/t.js'));
  const links = [...new Set([...html.matchAll(/https?:\/\/[^\s"'<>\\)]+/gi)].map((m) => m[0]).filter((l) => /checkout|\/pay\b|pay\.|\/c\/|comprar/i.test(l) && !/\.(js|css|png|jpe?g|webp|svg|woff2?)(\?|$)/i.test(l)))];
  // Há script de rastreio com o endereço embaralhado dentro da página: o 1º número diz o tamanho da chave, depois vem a chave. Sem ler isso, dois rastreadores juntos passariam batido.
  const escondidos = [...html.matchAll(/atob\(\s*["']([\w+/=]{40,})["']/g)].map(([, t]) => {
    try { const b = Uint8Array.from(atob(t), (c) => c.charCodeAt(0)); const n = b[0]; return atob(t) + String.fromCharCode(...b.slice(1 + n).map((x, i) => x ^ b[1 + (i % n)])); } catch { return ''; }
  }).join(' ');
  const tudo = html + escondidos;
  return {
    script: nosso.length, checkouts: [...new Set(links.map((l) => { try { return new URL(l).hostname; } catch { return null; } }).filter(Boolean))].slice(0, 8), links: links.length,
    pixels: [...new Set([...html.matchAll(/fbq\(\s*['"]init['"]\s*,\s*['"]?(\d{8,20})/g)].map((m) => m[1]))], utmify: /utmify/i.test(tudo), utmify_pixel: /utmify[^"'\s]*\/pixel/i.test(tudo), gtm: /googletagmanager\.com\/gtm/i.test(html),
  };
}
export async function testarPagina(env, endereco, painel, agora, dash = null) {
  let u;
  try { u = new URL(/^https?:\/\//i.test(endereco) ? endereco : 'https://' + endereco); } catch { throw new Recusa('Endereço inválido.'); }
  const { texto, final } = await baixar(u.href, env.BUSCAR ?? fetch);
  const codigo = crypto.randomUUID().slice(0, 13);
  const teste = { codigo, em: agora, dash, pagina: final.origin + final.pathname, site: final.hostname, liberado: (await sitesLiberados(env.DB)).some((s) => s.site === final.hostname), ...examinar(texto, painel), passos: [] };
  await salvarAjuste(env.DB, 'teste_pagina', JSON.stringify(teste));
  // Os números são de mentira de propósito: não existe anúncio com eles.
  const abrirEm = new URL(teste.pagina);
  for (const [k, v] of Object.entries({ utm_source: 'FB', utm_campaign: 'Teste|100000000001', utm_medium: 'Teste|100000000002', utm_content: 'Teste|100000000003', utm_term: 'teste', clave_teste: codigo })) abrirEm.searchParams.set(k, v);
  return { ...teste, abrir: abrirEm.href };
}
