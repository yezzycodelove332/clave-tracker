// A página de vendas: de qual oferta ela é, o que conta como IC nela, em que endereços o script apareceu, e o exame antes de rodar anúncio.
import { ajustesDe, consulta, deJson, juntas, lerAjuste, rodar, salvarAjuste, uma } from './banco.js';
import { Recusa } from './recusa.js';

// Tudo o que se precisa saber para reconhecer uma página: os códigos e as regras de cada oferta, e os endereços já vistos.
export const sobrePaginas = (db, mais = 'outros') => [consulta(db, "SELECT chave, valor FROM ajustes WHERE chave IN ('sites', 'codigo_geral', 'ic_geral', ?)", mais), consulta(db, 'SELECT id, codigo, ic FROM dashboards')];
export function lerPaginas([ajustes, { results: ofertas }]) {
  const a = ajustesDe(ajustes);
  return { ajustes: a, ofertas, sites: deJson(a.sites, []) };
}
// 'geral', o id da dashboard, ou null quando o código não é daqui.
export const donoDoCodigo = ({ ajustes, ofertas }, codigo) => (!codigo ? null : codigo === ajustes.codigo_geral ? 'geral' : ofertas.find((d) => d.codigo === codigo)?.id ?? null);

// Para a tela de Testes: o script sem código é o do modelo antigo.
export const donoDoScript = (lido, codigo) => (codigo ? donoDoCodigo(lido, codigo) ?? 'outro' : 'antigo');

// Vale o código que vem no script. Página de antes de existir código é reconhecida pelo endereço.
// Devolve null quando não é página nossa: código desconhecido, ou endereço bloqueado.
export function donaDaPagina(lido, codigo, site) {
  const [dono, dele] = [donoDoCodigo(lido, codigo), lido.sites.filter((s) => s.site === site)];
  if (dele.some((s) => s.fora) || (!dono && !dele.length)) return null;
  const [deQuem, donas] = [dono === 'geral' ? null : dono, [...new Set(dele.map((s) => s.dash_id).filter(Boolean))]];
  // O mesmo endereço em duas ofertas não diz de qual é: aí quem diz é o anúncio de cada visita.
  return { dash: deQuem ?? (donas.length === 1 ? donas[0] : null), aprender: dono && !dele.some((s) => (s.dash_id ?? null) === deQuem) ? { site, dash_id: deQuem } : null };
}
// O endereço entra sozinho, na primeira visita. Em um comando só: duas visitas ao mesmo tempo não se apagam.
export const aprenderSite = (db, novo) => consulta(db, `INSERT INTO ajustes (chave, valor) VALUES ('sites', json_array(json(?1)))
  ON CONFLICT (chave) DO UPDATE SET valor = json_insert(valor, '$[#]', json(?1)) WHERE json_array_length(valor) < 200
    AND NOT EXISTS (SELECT 1 FROM json_each(ajustes.valor) s WHERE json_extract(s.value, '$.site') = ?2 AND json_extract(s.value, '$.dash_id') IS ?3)`, JSON.stringify(novo), novo.site, novo.dash_id);

const lerSites = async (db) => deJson(await lerAjuste(db, 'sites'), []);
// Quem copia a sua página leva o script junto. Bloqueado, nada que venha daquele endereço conta, em oferta nenhuma.
export async function bloquearSite(db, { site, fora }) {
  const lista = await lerSites(db);
  if (!lista.some((s) => s.site === site)) throw new Recusa('Esse endereço não está na lista.', 404);
  await salvarAjuste(db, 'sites', JSON.stringify(lista.map(({ fora: estava, ...s }) => ((s.site === site ? fora === true : estava) ? { ...s, fora: 1 } : s))));
}
// A dashboard foi apagada: a página continua contando, na Geral.
export async function soltarSites(db, dash) {
  const lista = await lerSites(db);
  if (lista.some((s) => s.dash_id === dash)) await salvarAjuste(db, 'sites', JSON.stringify(lista.filter((s) => s.dash_id !== dash || !lista.some((o) => o.site === s.site && o.dash_id !== dash)).map((s) => (s.dash_id === dash ? { ...s, dash_id: null } : s))));
}

// ---------- O que conta como IC ----------
// Do jeito que a página recebe: ['texto', ['adquirir', 'comprar']]. null é o automático: quem sai mesmo para um checkout.
const FALTA = { texto: 'Escreva a palavra que está no botão.', link: 'Escreva um pedaço do link do botão.', css: 'Escreva a classe ou o ID do botão.' };
export const regraDoIc = ({ ajustes, ofertas }, dash) => deJson(dash ? ofertas.find((d) => d.id === dash)?.ic : ajustes.ic_geral, null);
export async function salvarIc(db, { dash, por, valor }) {
  let regra = null;
  if (por !== 'auto') {
    if (!Object.hasOwn(FALTA, por ?? '')) throw new Recusa('Escolha como contar o IC.');
    const valores = [...new Set(String(valor ?? '').split(',').map((v) => v.replace(/\s+/g, ' ').trim().slice(0, 80)).filter((v) => v.length > 1))].slice(0, 10);
    if (!valores.length) throw new Recusa(FALTA[por]);
    if (por === 'css' && valores.some((v) => !/^[.#]?[a-z_-][\w-]*$/i.test(v))) throw new Recusa('Escreva só o nome da classe ou do ID, sem espaço. Exemplo: botao-comprar');
    regra = JSON.stringify([por, valores]);
  }
  if (dash && !(await uma(db, 'SELECT id FROM dashboards WHERE id = ?', String(dash)))) throw new Recusa('Essa dashboard não existe mais.', 404);
  if (dash) await rodar(db, 'UPDATE dashboards SET ic = ? WHERE id = ?', regra, String(dash)); else await salvarAjuste(db, 'ic_geral', regra ?? 'null');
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
  const codigo = /\/t\.js\?c=([\w-]{6,40})/.exec(nosso[0] ?? '')?.[1] ?? null; // sem código é o modelo antigo
  const links = [...new Set([...html.matchAll(/https?:\/\/[^\s"'<>\\)]+/gi)].map((m) => m[0]).filter((l) => /checkout|\/pay\b|pay\.|\/c\/|comprar/i.test(l) && !/\.(js|css|png|jpe?g|webp|svg|woff2?)(\?|$)/i.test(l)))];
  // Há script de rastreio com o endereço embaralhado dentro da página: o 1º número diz o tamanho da chave, depois vem a chave. Sem ler isso, dois rastreadores juntos passariam batido.
  const escondidos = [...html.matchAll(/atob\(\s*["']([\w+/=]{40,})["']/g)].map(([, t]) => {
    try { const b = Uint8Array.from(atob(t), (c) => c.charCodeAt(0)); const n = b[0]; return atob(t) + String.fromCharCode(...b.slice(1 + n).map((x, i) => x ^ b[1 + (i % n)])); } catch { return ''; }
  }).join(' ');
  const tudo = html + escondidos;
  return {
    script: nosso.length, script_codigo: codigo, checkouts: [...new Set(links.map((l) => { try { return new URL(l).hostname; } catch { return null; } }).filter(Boolean))].slice(0, 8), links: links.length,
    pixels: [...new Set([...html.matchAll(/fbq\(\s*['"]init['"]\s*,\s*['"]?(\d{8,20})/g)].map((m) => m[1]))], utmify: /utmify/i.test(tudo), utmify_pixel: /utmify[^"'\s]*\/pixel/i.test(tudo), gtm: /googletagmanager\.com\/gtm/i.test(html),
  };
}
// O último exame, com o que se sabe agora: de quem é o script que está na página, e se o endereço está bloqueado.
export const sobreTeste = (db) => sobrePaginas(db, 'teste_pagina');
export function verTeste(lidos, dash) {
  const lido = lerPaginas(lidos);
  const teste = deJson(lido.ajustes.teste_pagina, null);
  if (!teste || (dash && teste.dash !== dash)) return null; // o teste de uma dashboard não aparece na outra
  const dele = lido.sites.filter((s) => s.site === teste.site);
  return { ...teste, de: donoDoScript(lido, teste.script_codigo), conhecido: dele.length > 0, fora: dele.some((s) => s.fora) };
}
export async function testarPagina(env, endereco, painel, agora, dash = null) {
  let u;
  try { u = new URL(/^https?:\/\//i.test(endereco) ? endereco : 'https://' + endereco); } catch { throw new Recusa('Endereço inválido.'); }
  const { texto, final } = await baixar(u.href, env.BUSCAR ?? fetch);
  const codigo = crypto.randomUUID().slice(0, 13);
  const teste = { codigo, em: agora, dash, pagina: final.origin + final.pathname, site: final.hostname, ...examinar(texto, painel), passos: [] };
  await salvarAjuste(env.DB, 'teste_pagina', JSON.stringify(teste));
  // Os números são de mentira de propósito: não existe anúncio com eles.
  const abrirEm = new URL(teste.pagina);
  for (const [k, v] of Object.entries({ utm_source: 'FB', utm_campaign: 'Teste|100000000001', utm_medium: 'Teste|100000000002', utm_content: 'Teste|100000000003', utm_term: 'teste', clave_teste: codigo })) abrirEm.searchParams.set(k, v);
  return { ...verTeste(await juntas(env.DB, sobreTeste(env.DB)), dash), abrir: abrirEm.href };
}
