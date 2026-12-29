// O que vem da página de vendas: a visita, quem ficou nela e a ida ao checkout.
import { consulta, deJson, juntas, porAjuste, salvarAjuste } from './banco.js';
import { enviarDaPagina, outraManda, serve } from './envio.js';
import { fbc, fbp } from './pessoa.js';
import { DA_PAGINA, lerPixels, quaisPixels } from './pixel.js';
import { aprenderSite, donaDaPagina, donoDoScript, lerPaginas, regraDoIc, sobrePaginas, sobreTeste } from './site.js';
import { diaDe } from './tempo.js';
import { limpar, origem } from './utm.js';

const ROBO = /bot|crawl|spider|slurp|facebookexternalhit|headless|preview|lighthouse/i;
// A Meta abre a página de cada anúncio, para revisar, com navegador igual ao de gente, e aperta os botões. O que entrega é a rede: sai sempre da dela.
const REDES_DA_META = new Set([32934, 54115, 63293]);
const daMeta = (rede, ip) => REDES_DA_META.has(rede) || /^2a03:288[0-7]:/i.test(ip ?? '');
const codigoCerto = (v, menos = 8, mais = 64) => typeof v === 'string' && v.length >= menos && v.length <= mais && /^[\w-]+$/.test(v);
const TIPOS = new Map([['visita', 'PageView'], ['viu', 'ViewContent'], ['ic', 'InitiateCheckout']]);
const EM_CASA = /^(localhost|[\d.]+|\[.*\])$/; // a página aberta no computador de quem a monta: só conta no teste

// Devolve { status, corpo }. O navegador da pessoa nunca vê erro nem detalhe.
export async function anotarEvento(env, c, { origemDoPedido, navegador, ip, pais, rede }, agora) {
  const nada = { status: 204 };
  if ((ROBO.test(navegador ?? '') || daMeta(rede, ip)) && !c?.k) return nada;
  const db = env.DB;
  let site = null;
  try { site = new URL(origemDoPedido ?? '').hostname; } catch { /* sem origem */ }
  if (!site) return { status: 403 };
  if (!c || !codigoCerto(c.id) || !codigoCerto(c.v) || !TIPOS.has(c.t)) return { status: 400 };
  // Quem mais manda eventos nesta página: outros pixels e a UTMify.
  const outros = [...new Set((Array.isArray(c.x) ? c.x : []).map(String))].filter((o) => o === 'utmify' || /^\d{8,20}$/.test(o)).slice(0, 8);
  const codigo = codigoCerto(c.c, 6, 40) ? c.c : null;
  if (c.k) return await anotarTeste(db, c, codigo, site, outros, agora);

  // Uma ida só ao banco: grava, se a página for nossa (as mesmas contas de donaDaPagina), e já lê o que vem depois.
  const vale = EM_CASA.test(site) ? null : codigo;
  const o = origem(c.u && typeof c.u === 'object' ? c.u : {});
  // O clique no anúncio que abriu a página: o fim do código dele ou, sem código, a pessoa e o dia.
  // Recarregar, voltar depois ou abrir o mesmo clique em outro navegador (do Instagram para o Safari) é o mesmo clique, e a visita não conta de novo.
  const doClique = c.t === 'visita' && o.campanha_id ? `${o.anuncio_id ?? o.campanha_id}:${fbc(c.fbc, agora)?.split('.')[3].slice(-12) ?? `${diaDe(agora)}:${c.v}`}` : null;
  const [guardados, ofertas, ativos, novo, { results: [campanha] }] = await juntas(db, [...sobrePaginas(db), quaisPixels(db),
    c.t === 'viu' ? consulta(db, "UPDATE eventos SET viu = 1 WHERE id = ? AND visitante = ? AND tipo = 'visita' AND viu IS NULL", c.id, c.v)
      : consulta(db, `INSERT INTO eventos (id, site, visitante, tipo, em, dia, pagina, oferta, botao, fonte, campanha_id, conjunto_id, anuncio_id, aparelho, clique)
        SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, IIF(EXISTS (SELECT 1 FROM eventos WHERE clique = ?16), NULL, ?16)
        FROM (SELECT MAX(COALESCE(json_extract(s.value, '$.fora'), 0)) AS fora FROM ajustes a, json_each(a.valor) s WHERE a.chave = 'sites' AND json_extract(s.value, '$.site') = ?2)
        WHERE COALESCE(fora, ?15 NOT IN (SELECT codigo FROM dashboards WHERE codigo IS NOT NULL UNION ALL SELECT valor FROM ajustes WHERE chave = 'codigo_geral')) = 0 ON CONFLICT (id) DO NOTHING`,
      c.id, site, c.v, c.t, agora, diaDe(agora), limpar(c.p, 200), limpar(c.o, 60), limpar(c.b, 80), o.fonte, o.campanha_id, o.conjunto_id, o.anuncio_id, c.m ? 'celular' : 'computador', vale, doClique),
    consulta(db, 'SELECT dash_id FROM objetos WHERE id = ?', o.campanha_id)]);
  const lido = lerPaginas([guardados, ofertas]);
  const dona = donaDaPagina(lido, vale, site);
  if (!dona) return { status: 403 };
  const dash = dona.dash ?? campanha?.dash_id ?? null;
  // A resposta da visita diz à página o que conta como IC, quando não é o automático, e quais pixels ela também dispara no navegador.
  const regra = c.t === 'visita' ? regraDoIc(lido, dash) : null;
  const responder = (x = []) => (x.length || regra ? { status: 200, corpo: { ...(x.length ? { x } : {}), ...(regra ? { ic: regra } : {}) } } : nada);
  const aprender = dona.aprender ? [aprenderSite(db, dona.aprender)] : [];
  const pixels = lerPixels(ativos);
  if (!novo.meta.changes || !pixels.length) { // com o pixel desligado, nada sobre o aparelho da pessoa é guardado
    if (aprender.length) await juntas(db, aprender);
    return responder();
  }

  const pagina = `https://${site}${String(c.p ?? '/').split(/[?#]/)[0].slice(0, 200)}`;
  // Na chegada a página ainda está carregando: lista vazia ali não quer dizer que não tem mais ninguém.
  const p = { fbp: fbp(c.fbp, agora), fbc: fbc(c.fbc, agora), ip: ip ?? null, navegador: limpar(navegador, 500), pais: /^[A-Z]{2}$/.test(pais ?? '') && !['XX', 'T1'].includes(pais) ? pais.toLowerCase() : null, outros: outros.length || c.t !== 'visita' ? outros.join(',') : null };
  const visita = consulta(db, `INSERT INTO visitantes (id, fbp, fbc, ip, navegador, pais, outros, pagina, em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (id) DO UPDATE SET fbp = COALESCE(excluded.fbp, fbp), fbc = COALESCE(excluded.fbc, fbc), ip = excluded.ip, navegador = excluded.navegador, pais = excluded.pais,
      outros = COALESCE(excluded.outros, outros), pagina = excluded.pagina, em = excluded.em`, c.v, ...Object.values(p), pagina, agora);

  await env.ESPERAR(enviarDaPagina(env, pixels, { nome: TIPOS.get(c.t), chave: c.t === 'viu' ? c.id + '-v' : c.id, pagina, dash, visitante: c.v, p }, [visita, ...aprender, ...lembrarOutros(db, deJson(lido.ajustes.outros, {}), site, outros, agora, c.t !== 'visita')], agora));
  // No navegador vai com o mesmo código do servidor.
  return responder(c.t !== 'visita' ? [] : pixels.filter((i) => i.modo === 'ligado' && i.navegador && !outraManda(i, p.outros)).map((i) => [i.numero, DA_PAGINA.filter((n) => serve(i, n, dash))]).filter(([, n]) => n.length));
}

// Para a tela dizer "a UTMify ainda está na página". Grava de meia em meia hora, não a cada visita, e apaga quando a página, já carregada, não tem mais.
function lembrarOutros(db, visto, site, outros, agora, carregada) {
  const antes = Object.entries(visto[site] ?? {});
  const ficam = carregada ? antes.filter(([o]) => outros.includes(o)) : antes;
  if (ficam.length === antes.length && outros.every((o) => agora - (visto[site]?.[o] ?? 0) < 30 * 60e3)) return [];
  return [porAjuste(db, 'outros', JSON.stringify({ ...visto, [site]: Object.fromEntries([...ficam, ...outros.map((o) => [o, agora])]) }))];
}

// Modo de teste: mostra o que aconteceu na tela de testes e não entra nos números nem no pixel.
// O "viu" do teste é o exame dos botões, que a página faz depois de carregar: quais contam como IC, e quais vão ao checkout sem contar.
async function anotarTeste(db, c, codigo, site, outros, agora) {
  const lido = lerPaginas(await juntas(db, sobreTeste(db)));
  const teste = deJson(lido.ajustes.teste_pagina, null);
  if (teste?.codigo !== c.k || agora - teste.em > 30 * 60e3) return { status: 403 };
  const l = c.l && typeof c.l === 'object' ? c.l : {};
  const n = (v) => Math.max(0, Math.min(999, Number(v) || 0));
  const nomes = (v) => (Array.isArray(v) ? v : []).slice(0, 8).map((t) => limpar(t, 60)).filter(Boolean);
  teste.passos = [...(teste.passos ?? []), { em: agora, tipo: c.t, de: donoDoScript(lido, codigo), botao: limpar(c.b, 80), oferta: limpar(c.o, 60), utm: Boolean(origem(c.u ?? {}).anuncio_id),
    links: n(l.links), com_utm: n(l.utm), ...(c.t === 'viu' ? { contam: nomes(l.contam), faltam: nomes(l.faltam), saem: nomes(l.saem) } : {}), clique: Boolean(fbc(c.fbc, agora)), navegador: Boolean(fbp(c.fbp, agora)), outros }].slice(-20);
  await salvarAjuste(db, 'teste_pagina', JSON.stringify(teste));
  const regra = c.t === 'visita' ? regraDoIc(lido, donaDaPagina(lido, codigo, site)?.dash ?? teste.dash) : null;
  return regra ? { status: 200, corpo: { ic: regra } } : { status: 204 };
}
