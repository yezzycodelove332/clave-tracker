// O que vem da página de vendas: a visita, quem ficou nela e a ida ao checkout.
import { ajustesDe, consulta, deJson, juntas, lerAjuste, porAjuste, salvarAjuste } from './banco.js';
import { enviarDaPagina, outraManda, serve } from './envio.js';
import { fbc, fbp } from './pessoa.js';
import { DA_PAGINA, lerPixels, quaisPixels } from './pixel.js';
import { donaDoSite, sitesLiberados } from './site.js';
import { diaDe } from './tempo.js';
import { limpar, origem } from './utm.js';

const ROBO = /bot|crawl|spider|slurp|facebookexternalhit|headless|preview|lighthouse/i;
const CODIGO = /^[\w-]{8,64}$/;
const TIPOS = new Map([['visita', 'PageView'], ['viu', 'ViewContent'], ['ic', 'InitiateCheckout']]);

// Devolve { status, corpo }. O navegador da pessoa nunca vê erro nem detalhe.
export async function anotarEvento(env, c, { origemDoPedido, navegador, ip, pais }, agora) {
  const nada = { status: 204 };
  if (ROBO.test(navegador ?? '') && !c?.k) return nada;
  const db = env.DB;
  let site = null;
  try { site = new URL(origemDoPedido ?? '').hostname; } catch { /* sem origem */ }
  const doSite = (lista) => lista.find((s) => s.site === site);
  const inteiro = c && CODIGO.test(c.id ?? '') && CODIGO.test(c.v ?? '') && TIPOS.has(c.t);
  // Quem mais manda eventos nesta página: outros pixels e a UTMify.
  const outros = [...new Set((Array.isArray(c?.x) ? c.x : []).map(String))].filter((o) => o === 'utmify' || /^\d{8,20}$/.test(o)).slice(0, 8);
  if (!site || !inteiro || c.k) {
    if (!site || !doSite(await sitesLiberados(db))) return { status: 403 };
    if (!inteiro) return { status: 400 };
    await anotarTeste(db, c, outros, agora);
    return nada;
  }

  // Uma ida só ao banco: grava, se o site estiver liberado, e já lê o que vem depois.
  const o = origem(c.u && typeof c.u === 'object' ? c.u : {});
  const [guardados, ativos, novo, { results: [campanha] }] = await juntas(db, [
    consulta(db, "SELECT chave, valor FROM ajustes WHERE chave IN ('sites', 'outros')"), quaisPixels(db),
    c.t === 'viu' ? consulta(db, "UPDATE eventos SET viu = 1 WHERE id = ? AND visitante = ? AND tipo = 'visita' AND viu IS NULL", c.id, c.v)
      : consulta(db, `INSERT INTO eventos (id, site, visitante, tipo, em, dia, pagina, oferta, botao, fonte, campanha_id, conjunto_id, anuncio_id, aparelho)
        SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14 WHERE EXISTS (SELECT 1 FROM ajustes a, json_each(a.valor) s WHERE a.chave = 'sites' AND json_extract(s.value, '$.site') = ?2) ON CONFLICT (id) DO NOTHING`,
      c.id, site, c.v, c.t, agora, diaDe(agora), limpar(c.p, 200), limpar(c.o, 60), limpar(c.b, 80), o.fonte, o.campanha_id, o.conjunto_id, o.anuncio_id, c.m ? 'celular' : 'computador'),
    consulta(db, 'SELECT dash_id FROM objetos WHERE id = ?', o.campanha_id)]);
  const ajustes = ajustesDe(guardados);
  const sites = deJson(ajustes.sites, []);
  if (!doSite(sites)) return { status: 403 };
  const pixels = lerPixels(ativos);
  if (!novo.meta.changes || !pixels.length) return nada; // com o pixel desligado, nada sobre o aparelho da pessoa é guardado

  const pagina = `https://${site}${String(c.p ?? '/').split(/[?#]/)[0].slice(0, 200)}`;
  // Na chegada a página ainda está carregando: lista vazia ali não quer dizer que não tem mais ninguém.
  const p = { fbp: fbp(c.fbp, agora), fbc: fbc(c.fbc, agora), ip: ip ?? null, navegador: limpar(navegador, 500), pais: /^[A-Z]{2}$/.test(pais ?? '') && !['XX', 'T1'].includes(pais) ? pais.toLowerCase() : null, outros: outros.length || c.t !== 'visita' ? outros.join(',') : null };
  const visita = consulta(db, `INSERT INTO visitantes (id, fbp, fbc, ip, navegador, pais, outros, pagina, em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (id) DO UPDATE SET fbp = COALESCE(excluded.fbp, fbp), fbc = COALESCE(excluded.fbc, fbc), ip = excluded.ip, navegador = excluded.navegador, pais = excluded.pais,
      outros = COALESCE(excluded.outros, outros), pagina = excluded.pagina, em = excluded.em`, c.v, ...Object.values(p), pagina, agora);

  const dash = donaDoSite(sites, site) ?? campanha?.dash_id ?? null;
  await env.ESPERAR(enviarDaPagina(env, pixels, { nome: TIPOS.get(c.t), chave: c.t === 'viu' ? c.id + '-v' : c.id, pagina, dash, visitante: c.v, p }, [visita, ...lembrarOutros(db, deJson(ajustes.outros, {}), site, outros, agora)], agora));
  // A resposta da visita diz quais pixels a página também dispara no navegador, com o mesmo código do servidor.
  const x = c.t !== 'visita' ? [] : pixels.filter((i) => i.modo === 'ligado' && i.navegador && !outraManda(i, p.outros)).map((i) => [i.numero, DA_PAGINA.filter((n) => serve(i, n, dash))]).filter(([, n]) => n.length);
  return x.length ? { status: 200, corpo: { x } } : nada;
}

// Para a tela dizer "a UTMify ainda está na página". Grava de meia em meia hora, não a cada visita.
const lembrarOutros = (db, visto, site, outros, agora) => (outros.every((o) => agora - (visto[site]?.[o] ?? 0) < 30 * 60e3) ? []
  : [porAjuste(db, 'outros', JSON.stringify({ ...visto, [site]: { ...visto[site], ...Object.fromEntries(outros.map((o) => [o, agora])) } }))]);

// Modo de teste: mostra o que aconteceu na tela de testes e não entra nos números nem no pixel.
async function anotarTeste(db, c, outros, agora) {
  const teste = deJson(await lerAjuste(db, 'teste_pagina'), null);
  if (teste?.codigo !== c.k || agora - teste.em > 30 * 60e3 || c.t === 'viu') return;
  const l = c.l && typeof c.l === 'object' ? c.l : {};
  const n = (v) => Math.max(0, Math.min(999, Number(v) || 0));
  teste.passos = [...(teste.passos ?? []), { em: agora, tipo: c.t, botao: limpar(c.b, 80), oferta: limpar(c.o, 60), utm: Boolean(origem(c.u ?? {}).anuncio_id),
    links: n(l.links), com_utm: n(l.utm), clique: Boolean(fbc(c.fbc, agora)), navegador: Boolean(fbp(c.fbp, agora)), outros }].slice(-20);
  await salvarAjuste(db, 'teste_pagina', JSON.stringify(teste));
}
