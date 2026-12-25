// O que a própria Meta diz que recebeu em cada pixel: a nota de qualidade e a contagem. Aqui só se lê.
import { avisar } from './avisar.js';
import { deJson, linhas, rodar, uma } from './banco.js';
import { consultar } from './meta.js';
import { acessoDoPixel } from './pixel.js';
import { diaDe, horaDe, somaDias } from './tempo.js';

const HORA = 3600e3;
const seg = (ms) => Math.floor(ms / 1000);
const comecoDo = (dia) => Date.parse(dia + 'T03:00:00Z'); // meia-noite de Brasília

// Nota de 0 a 10 de cada evento e em quantos deles cada dado foi junto. É a mesma do Gerenciador de Eventos.
async function lerNota(env, x, acesso) {
  const r = await consultar(acesso, 'dataset_quality', { dataset_id: x.numero, fields: 'web{event_name,event_match_quality{composite_score,match_key_feedback{identifier,coverage{percentage}}}}' }, env.BUSCAR);
  return Object.fromEntries((r.web ?? []).filter((e) => e.event_match_quality).map((e) => [e.event_name, { nota: e.event_match_quality.composite_score ?? null,
    campos: Object.fromEntries((e.event_match_quality.match_key_feedback ?? []).map((k) => [k.identifier, k.coverage?.percentage ?? null])) }]));
}

// Quantas compras o pixel recebeu, de qualquer ferramenta, pelo servidor e pelo navegador. A Meta conta por hora cheia.
async function comprasNaMeta(env, x, acesso, de, ate) {
  let n = 0;
  for (const fonte of ['SERVER_ONLY', 'WEB_ONLY']) {
    let after = null;
    for (let i = 0; i < 4; i++) {
      const r = await consultar(acesso, `${x.numero}/stats`, { aggregation: 'event', event_source: fonte, start_time: seg(de), end_time: seg(ate), ...(after ? { after } : {}) }, env.BUSCAR);
      for (const bloco of r.data ?? []) for (const d of bloco.data ?? []) if (d.value === 'Purchase') n += Number(d.count) || 0;
      after = r.paging?.next ? r.paging.cursors?.after : null;
      if (!after) break;
    }
  }
  return n;
}

// Para a tela: a nota da Meta e, nos últimos três dias, vendas pagas, compras que saíram daqui e compras que o pixel recebeu.
export async function conferirPixel(env, x, agora) {
  const db = env.DB;
  const hoje = diaDe(agora);
  const dias = [0, -1, -2].map((n) => somaDias(hoje, n));
  const [desde, dash] = [comecoDo(dias[2]), x.dash_id];
  const [vendas, nossas] = await Promise.all([
    linhas(db, "SELECT MIN(paga_em) AS em FROM vendas WHERE dia >= ?1 AND situacao = 'paga' AND fora = 0 AND paga_em >= ?2 AND (?3 IS NULL OR dash_id = ?3) GROUP BY +grupo", somaDias(dias[2], -4), desde, dash),
    linhas(db, "SELECT em, situacao FROM pixel_eventos WHERE pixel_id = ? AND evento = 'Purchase' AND em >= ?", x.id, desde)]);
  const saida = { nota: deJson(x.nota, null), erro: null, dias: dias.map((dia) => ({ dia, vendas: vendas.filter((v) => diaDe(v.em) === dia).length, meta: null,
    ...Object.fromEntries(['enviado', 'ensaio', 'travado', 'falhou', 'esperando'].map((s) => [s, nossas.filter((e) => diaDe(e.em) === dia && e.situacao === s).length])) })) };
  try {
    const acesso = await acessoDoPixel(env, x, { leitura: true });
    if (!acesso) throw new Error('Falta o código de acesso do pixel.');
    const lidos = await Promise.all([lerNota(env, x, acesso), ...dias.map((d) => comprasNaMeta(env, x, acesso, comecoDo(d), Math.min(comecoDo(d) + 864e5, agora)))]);
    [saida.nota] = lidos;
    saida.dias.forEach((d, i) => { d.meta = lidos[i + 1]; });
    await rodar(db, 'UPDATE pixels SET nota = ?, nota_em = ? WHERE id = ?', JSON.stringify(lidos[0]), agora, x.id);
  } catch (e) { saida.erro = e.message; }
  return saida;
}

// Com o pixel ligado, a Meta não pode receber mais compras do que as que saíram daqui. Se receber, tem outra ferramenta mandando.
export async function vigiar(env, pixels, agora) {
  for (const x of pixels.filter((i) => i.modo === 'ligado' && agora - (i.vigia_em ?? 0) > 12 * HORA)) {
    const de = Math.max(Math.ceil(x.desde / HORA) * HORA, comecoDo(diaDe(agora)));
    const ate = Math.floor(agora / HORA) * HORA;
    const acesso = ate > de ? await acessoDoPixel(env, x, { leitura: true }) : null;
    if (!acesso) continue;
    const meta = await comprasNaMeta(env, x, acesso, de, ate).catch(() => null);
    const { n: nossas } = await uma(env.DB, "SELECT COUNT(*) AS n FROM pixel_eventos WHERE pixel_id = ? AND evento = 'Purchase' AND situacao = 'enviado' AND em >= ?", x.id, de);
    if (meta === null || meta - nossas < Math.max(2, nossas * 0.2)) continue;
    await rodar(env.DB, 'UPDATE pixels SET vigia_em = ? WHERE id = ?', agora, x.id);
    await avisar(env, { tipo: 'pixel', titulo: `Compras a mais no ${x.nome}`, texto: `Hoje, até as ${horaDe(agora)}h, o pixel recebeu ${meta} compras e daqui saíram ${nossas}. Outra ferramenta ainda está mandando: desligue lá ou aqui.` }, agora);
  }
}
