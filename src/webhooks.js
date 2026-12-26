// Recebe o aviso de venda de qualquer plataforma: abre o formato, confere, lê e guarda.
import { ajustesDe, consulta, deJson, juntas, linhas, rodar, uma } from './banco.js';
import { folhear, lerAviso, semDadosPessoais, SITUACOES } from './leitor.js';
import { lerPixels, quaisPixels } from './pixel.js';
import { DICAS, existe, nomeDa, PLATAFORMAS } from './plataformas.js';
import { Recusa } from './recusa.js';
import { hex, normal } from './texto.js';
import { limpar } from './utm.js';
import { codigoDa, registrarVenda } from './vendas.js';

const letras = new TextEncoder();
const base64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b)));
const deBase64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
const TOPICOS = ['x-webhook-event', 'x-shopify-topic', 'x-wc-webhook-topic', 'x-event-type', 'x-event-name', 'x-event'];

// ---------- Abrir o que chegou: JSON, formulário ou endereço com parâmetros ----------
const aberto = (v) => (/^\s*[[{]/.test(v) ? deJson(v, v) : v);
export function doFormulario(pares) {
  const saida = Object.create(null);
  for (const [nome, valor] of pares) {
    if (typeof valor !== 'string') continue;
    const passos = nome.replace(/\]/g, '').split('[').slice(0, 9); // venda[codigo], itens[0][nome]
    let alvo = saida;
    passos.forEach((p, i) => {
      if (!alvo || typeof alvo !== 'object') return;
      const chave = p === '' && i ? String(Object.keys(alvo).length) : p;
      if (i === passos.length - 1) alvo[chave] = aberto(valor);
      else alvo = alvo[chave] ??= Object.create(null);
    });
  }
  const listas = (o) => {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return o;
    const pares2 = Object.entries(o).map(([k, v]) => [k, listas(v)]);
    return pares2.length && pares2.every(([k], i) => k === String(i)) ? pares2.map(([, v]) => v) : Object.fromEntries(pares2);
  };
  return listas(saida);
}
export async function abrirCorpo(bytes, tipo, url) {
  const texto = new TextDecoder().decode(bytes).trim();
  if (!texto) return url.searchParams.size ? doFormulario(url.searchParams) : undefined;
  if (/multipart\/form-data/i.test(tipo)) {
    try { return doFormulario(await new Response(bytes, { headers: { 'content-type': tipo } }).formData()); } catch { return null; }
  }
  const j = deJson(texto, null);
  if (j !== null) return typeof j === 'string' ? deJson(j, null) : j;
  return /^[^=\s{<]{1,150}=/.test(texto) ? doFormulario(new URLSearchParams(texto)) : null;
}

// A ClickBank manda o aviso cifrado com a chave secreta da conta.
async function decifrar({ notification, iv }, segredo) {
  try {
    const chave = hex(await crypto.subtle.digest('SHA-1', letras.encode(segredo ?? ''))).slice(0, 32);
    const k = await crypto.subtle.importKey('raw', letras.encode(chave), 'AES-CBC', false, ['decrypt']);
    const claro = await crypto.subtle.decrypt({ name: 'AES-CBC', iv: deBase64(iv) }, k, deBase64(notification));
    return JSON.parse(new TextDecoder().decode(claro));
  } catch { return null; }
}

// Segunda trava, opcional: o código da plataforma, escrito no aviso, ou a assinatura feita com ele.
async function confere(codigo, bytes, corpo, cabecalhos, url) {
  const escritos = [...[...cabecalhos].map(([, v]) => v), ...url.searchParams.values()];
  if (escritos.some((v) => v === codigo || v === 'Bearer ' + codigo)) return true;
  if (folhear(corpo).some((f) => String(f.valor) === codigo)) return true;
  const assinar = async (hash, dados) => crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', letras.encode(codigo), { name: 'HMAC', hash }, false, ['sign']), dados);
  for (const hash of ['SHA-256', 'SHA-1']) {
    const s = await assinar(hash, bytes);
    if (escritos.some((v) => v === base64(s) || v.toLowerCase().replace(/^sha(1|256)=/, '') === hex(s))) return true;
  }
  const comHora = escritos.map((v) => /^t=(\d+),.*v1=([0-9a-f]{64})/.exec(v)).find(Boolean); // Stripe
  if (!comHora) return false;
  const junto = new Uint8Array([...letras.encode(comHora[1] + '.'), ...bytes]);
  return hex(await assinar('SHA-256', junto)) === comHora[2];
}

export const prefixoDa = (w) => (DICAS[w.plataforma]?.porLoja ? w.plataforma + w.id : w.plataforma);
const lerCom = (w, corpo, agora, topico) => lerAviso(w.plataforma, corpo, agora, { mapa: deJson(w.mapa, {}), unidade: w.unidade, topico });

// anotar: recebe a linha do aviso e devolve o que gravar junto com a última venda dele.
async function guardar(db, w, leituras, corpo, agora, topico, anotar = () => []) {
  const vendas = leituras.filter((x) => x.tipo === 'venda');
  const [l] = leituras;
  const duvidas = [...new Set(leituras.flatMap((x) => x.duvidas ?? []))];
  const tipo = leituras.find((x) => x.tipo === 'duvida')?.tipo ?? (vendas.length ? 'venda' : l.tipo);
  const copia = JSON.stringify({ topico, corpo: semDadosPessoais(corpo) });
  const linha = [limpar(l.evento, 80), vendas.length ? codigoDa(prefixoDa(w), vendas[0].venda.id) : null, leituras.find((x) => x.tipo === 'duvida')?.ignorar ?? l.venda?.situacao ?? l.ignorar, tipo,
    l.venda ? Number(Object.keys(l.venda.utms).some((k) => k.startsWith('utm_'))) : null, duvidas.join(',') || null, copia.length > 60_000 ? null : copia];
  // No formato de pedidos, quem manda diz o nome do próprio checkout.
  const dita = w.plataforma === 'api' ? normal(corpo?.platform).slice(0, 40) : '';
  const [feitas, notas] = [[], anotar(linha)];
  for (const x of vendas) feitas.push({ ...await registrarVenda(db, x.venda, agora, { plataforma: dita || w.plataforma, prefixo: prefixoDa(w), webhook: w.id, contato: x.contato, junto: x === vendas.at(-1) ? notas : [] }), contato: x.contato, duvidas: x.duvidas });
  if (!vendas.length && notas.length) await juntas(db, notas);
  return { feitas, linha };
}

// Devolve null se o endereço não existe; senão { texto, status, feitas, testes } e o que o pixel e o aviso no celular vão precisar: { pixels, ajustes }.
export async function receber(db, chave, { bytes, tipo, cabecalhos, url }, agora) {
  if (!/^[0-9a-f]{40}$/.test(chave)) return null;
  const [{ results: [w] }, pixels, ajustes] = await juntas(db, [consulta(db, 'SELECT * FROM webhooks WHERE chave = ?', chave), quaisPixels(db), consulta(db, "SELECT chave, valor FROM ajustes WHERE chave IN ('avisos', 'nome_geral') OR chave LIKE 'separa:%'")]);
  if (!w) return null;
  const dicas = DICAS[w.plataforma] ?? {};
  const certo = (extra = {}) => ({ status: 200, texto: dicas.resposta ?? JSON.stringify({ ok: true, ...extra }), feitas: [], testes: [] });
  let corpo = await abrirCorpo(bytes, tipo ?? '', url);
  if (corpo === undefined || !w.ativo) return certo(); // a plataforma só está vendo se o endereço existe
  const topico = TOPICOS.map((t) => cabecalhos.get(t)).find(Boolean) ?? null;
  const anotar = (linha) => [
    consulta(db, 'INSERT INTO avisos_recebidos (em, webhook_id, evento, venda_id, resultado, tipo, tem_utm, duvidas, corpo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', agora, w.id, ...linha),
    consulta(db, 'UPDATE webhooks SET ultimo_em = ? WHERE id = ?', agora, w.id)];
  if (dicas.cifrado && corpo?.notification) corpo = await decifrar(corpo, w.codigo);
  else if (w.codigo && !(await confere(w.codigo, bytes, corpo, cabecalhos, url))) {
    await juntas(db, anotar([null, null, 'O código de segurança não bateu. Confira se ele é o mesmo da plataforma.', 'erro', null, null, null]));
    return { status: 401, texto: JSON.stringify({ erro: 'Não autorizado.' }), feitas: [], testes: [] };
  }
  let leituras = lerCom(w, corpo, agora, topico);
  if (w.teste_ate > agora) leituras = leituras.map((l) => (l.tipo === 'venda' ? { ...l, tipo: 'teste' } : l));
  const { feitas } = await guardar(db, w, leituras, corpo, agora, topico, anotar);
  return { ...certo(feitas.length ? {} : { lido: leituras[0].tipo }), feitas, testes: leituras.filter((l) => l.tipo === 'teste' && l.venda).map((l) => l.venda), pixels: lerPixels(pixels), ajustes: ajustesDe(ajustes) };
}

// ---------- Tela de webhooks ----------
// Dentro de uma dashboard vêm os dela e os da Geral, com quantas vendas dela entraram por ali. alheias: chegou pelo endereço de uma oferta, mas a campanha é de outra.
export const listarWebhooks = (db, dash, desde) => linhas(db, `SELECT w.id, w.nome, w.plataforma, w.chave, w.codigo IS NOT NULL AS tem_codigo, w.dash_id, w.ativo, w.unidade, w.mapa, w.criado_em, w.ultimo_em, w.teste_ate,
    (SELECT COUNT(*) FROM avisos_recebidos a WHERE a.webhook_id = w.id AND a.tipo = 'duvida') AS duvidas,
    (SELECT COUNT(*) FROM avisos_recebidos a WHERE a.webhook_id = w.id AND a.tipo = 'venda' AND a.duvidas IS NOT NULL AND a.duvidas LIKE '%valor%') AS valores,
    (SELECT COUNT(DISTINCT +v.grupo) FROM vendas v WHERE v.dia >= ?2 AND v.webhook_id = w.id AND v.dash_id = ?1 AND v.situacao = 'paga') AS vendas_aqui,
    (SELECT COUNT(DISTINCT +v.grupo) FROM vendas v JOIN objetos o ON o.id = v.campanha_id WHERE v.dia >= ?2 AND v.webhook_id = w.id AND o.dash_id <> w.dash_id) AS alheias
  FROM webhooks w WHERE ?1 IS NULL OR w.dash_id IS NULL OR w.dash_id = ?1 ORDER BY w.criado_em`, dash, desde);

export async function salvarWebhook(db, d, agora) {
  const nome = limpar(d.nome, 60);
  const codigo = limpar(d.codigo, 200);
  const dash = limpar(d.dash_id, 40);
  if (dash && !(await uma(db, 'SELECT id FROM dashboards WHERE id = ?', dash))) throw new Recusa('Essa dashboard não existe mais.');
  if (!d.id) {
    if (!existe(d.plataforma)) throw new Recusa('Escolha a plataforma.');
    const chave = hex(crypto.getRandomValues(new Uint8Array(20)));
    const { id } = await uma(db, 'INSERT INTO webhooks (nome, plataforma, chave, codigo, dash_id, criado_em) VALUES (?, ?, ?, ?, ?, ?) RETURNING id', nome ?? nomeDa(d.plataforma), d.plataforma, chave, codigo, dash, agora);
    return id;
  }
  const w = await uma(db, 'SELECT * FROM webhooks WHERE id = ?', Number(d.id) || 0);
  if (!w) throw new Recusa('Esse webhook não existe mais.', 404);
  const novo = { nome: nome ?? w.nome, codigo: d.tirar_codigo ? null : codigo ?? w.codigo, dash_id: 'dash_id' in d ? dash : w.dash_id, ativo: typeof d.ativo === 'boolean' ? Number(d.ativo) : w.ativo,
    teste_ate: typeof d.teste === 'boolean' ? (d.teste ? agora + 10 * 60e3 : null) : w.teste_ate };
  await rodar(db, 'UPDATE webhooks SET nome = ?, codigo = ?, dash_id = ?, ativo = ?, teste_ate = ? WHERE id = ?', ...Object.values(novo), w.id);
  return w.id;
}
// As vendas que entraram por ele continuam.
export const apagarWebhook = (db, id) => db.batch([db.prepare('DELETE FROM avisos_recebidos WHERE webhook_id = ?').bind(id), db.prepare('DELETE FROM webhooks WHERE id = ?').bind(id)]);

export const listarAvisos = (db, webhook, so) => linhas(db, `SELECT a.id, a.em, a.evento, a.resultado, a.tipo, a.tem_utm, a.duvidas, a.venda_id, w.nome AS webhook, w.plataforma FROM avisos_recebidos a LEFT JOIN webhooks w ON w.id = a.webhook_id
  WHERE (?1 IS NULL OR a.webhook_id = ?1) AND (?2 IS NULL OR a.tipo = ?2) ORDER BY a.id DESC LIMIT 40`, webhook, so);

// "Conferir aviso": o que foi entendido, de onde saiu e todos os campos, para apontar o certo.
export async function conferirAviso(db, id, agora, ensaio = null) {
  const a = await uma(db, 'SELECT a.*, w.plataforma, w.mapa, w.unidade, w.nome AS webhook FROM avisos_recebidos a JOIN webhooks w ON w.id = a.webhook_id WHERE a.id = ?', id);
  if (!a) return null;
  const { topico = null, corpo = null } = deJson(a.corpo, {}) ?? {};
  const w = { id: a.webhook_id, plataforma: a.plataforma, mapa: ensaio ? JSON.stringify(limparMapa(ensaio)) : a.mapa, unidade: ensaio && 'unidade' in ensaio ? ensaio.unidade : a.unidade };
  return { id: a.id, em: a.em, tipo: a.tipo, webhook: a.webhook, webhook_id: a.webhook_id, plataforma: a.plataforma, mapa: deJson(w.mapa, {}), unidade: w.unidade, formato: PLATAFORMAS.find((p) => p.id === a.plataforma)?.formato,
    leituras: corpo ? lerCom(w, corpo, a.em || agora, topico).map(({ contato, ...l }) => l) : [], campos: corpo ? folhear(corpo).slice(0, 300).map(({ caminho, valor }) => ({ caminho, valor: String(valor).slice(0, 120) })) : [] };
}

const CAMPOS = ['id', 'grupo', 'bruto', 'liquido', 'situacao', 'evento', 'produto', 'metodo', 'criada', 'paga', 'moeda', 'oferta'];
function limparMapa(m) {
  const campos = Object.fromEntries(Object.entries(m?.campos ?? {}).filter(([c, v]) => CAMPOS.includes(c) && typeof v === 'string' && v).map(([c, v]) => [c, v.slice(0, 200)]));
  const situacoes = Object.fromEntries(Object.entries(m?.situacoes ?? {}).filter(([k, v]) => k && [...SITUACOES, 'ignorar'].includes(v)).slice(0, 40).map(([k, v]) => [k.slice(0, 80), v]));
  return { campos, situacoes };
}
export async function ensinar(db, id, m) {
  const unidade = ['reais', 'centavos'].includes(m.unidade) ? m.unidade : null;
  return (await rodar(db, 'UPDATE webhooks SET mapa = ?, unidade = ? WHERE id = ?', JSON.stringify(limparMapa(m)), unidade, id)).meta.changes > 0;
}

// "Não é de venda": só este aviso. Ensinar o evento inteiro poderia calar uma venda de verdade que chegasse com o mesmo nome.
export const dispensar = async (db, id) => (await rodar(db, "UPDATE avisos_recebidos SET tipo = 'dispensado', resultado = 'Você marcou que não é de venda.', duvidas = NULL WHERE id = ? AND tipo = 'duvida'", id)).meta.changes > 0;

// Lê de novo os avisos guardados, poucos por vez para caber no limite de uma chamada.
export async function reler(db, webhookId, depoisDe, agora) {
  const w = await uma(db, 'SELECT * FROM webhooks WHERE id = ?', webhookId);
  if (!w) throw new Recusa('Esse webhook não existe mais.', 404);
  // Começa do zero nos pedidos que serão relidos, para uma situação lida errado poder ser corrigida.
  if (!depoisDe) await rodar(db, "UPDATE vendas SET peso = 0 WHERE webhook_id = ?1 AND id IN (SELECT venda_id FROM avisos_recebidos WHERE webhook_id = ?1 AND corpo IS NOT NULL AND tipo <> 'teste')", webhookId);
  const lote = await linhas(db, "SELECT id, em, tipo, venda_id, corpo FROM avisos_recebidos WHERE webhook_id = ? AND id > ? AND corpo IS NOT NULL AND tipo <> 'teste' ORDER BY id LIMIT 2", webhookId, depoisDe);
  for (const a of lote) {
    const { topico = null, corpo = null } = deJson(a.corpo, {}) ?? {};
    const leituras = lerCom(w, corpo, a.em, topico);
    const { linha } = await guardar(db, w, leituras, corpo, agora, topico);
    if (a.tipo === 'dispensado' && linha[3] === 'duvida') continue; // continua sem dizer nada: fica dispensado
    // O código do pedido foi corrigido: a venda criada com o código errado sai.
    if (a.venda_id && a.venda_id !== linha[1]) await rodar(db, 'DELETE FROM vendas WHERE id = ? AND webhook_id = ?', a.venda_id, webhookId);
    await rodar(db, 'UPDATE avisos_recebidos SET evento = ?, venda_id = ?, resultado = ?, tipo = ?, tem_utm = ?, duvidas = ? WHERE id = ?', ...linha.slice(0, 6), a.id);
  }
  return { ultimo: lote.at(-1)?.id ?? null, lidos: lote.length };
}

