// Manda os eventos para o pixel pelo servidor (API de Conversões da Meta).
// Todo evento é montado, conferido e anotado. Só sai daqui com o pixel ligado e sem nenhuma trava segurando.
import { avisar } from './avisar.js';
import { consulta, deJson, juntas, lerAjuste, linhas, rodar, salvarAjuste, uma } from './banco.js';
import { vigiar } from './conferir.js';
import { BASE } from './meta.js';
import { cifra, cifrar, doClique, fbc, fbp, ip, navegador } from './pessoa.js';
import { acessoDoPixel, pixelsAtivos, umPixel } from './pixel.js';
import { DICAS } from './plataformas.js';
import { Recusa } from './recusa.js';
import { diaDe, somaDias } from './tempo.js';

const MIN = 60e3;
const HORA = 60 * MIN;
const PRAZO = 7 * 864e5 - HORA; // a Meta não aceita evento com mais de 7 dias
const ESPERAS = [1, 5, 30, 120, 360, 1440]; // minutos até tentar de novo; o último se repete
const ESPERA_DO_EXTRA = 150e3; // tempo para chegar o order bump que vem como pedido separado
const MOEDAS = new Set('BRL USD EUR GBP CAD AUD NZD CHF MXN ARS CLP COP PEN UYU PYG BOB CRC GTQ HNL NIO DOP JPY SEK NOK DKK PLN CZK HUF RON TRY ZAR INR ILS AED SGD HKD'.split(' '));

// Por que um evento ficou segurado. Com true, não adianta insistir; os outros você pode soltar na tela.
export const TRAVAS = {
  desfeita: ['A venda deixou de estar paga antes do envio.', true],
  antiga: ['Foi paga há mais de 7 dias, e a Meta não aceita mais.', true],
  sem_valor: ['A venda está sem valor.', true],
  moeda: ['Não conheço a moeda desta venda.', true],
  anonima: ['Nada neste evento diz para a Meta quem é a pessoa.', true],
  modo: ['O pixel mudou antes do envio.', true],
  valor: ['O valor chegou sem dizer se é em reais ou em centavos. Confira em Webhooks.', false],
  diferente: ['O valor está muito longe do normal deste produto.', false],
  repetida: ['A mesma pessoa pagou o mesmo valor em outra plataforma há poucos minutos. Parece a mesma venda.', false],
  extra: ['A compra principal já tinha sido enviada. Mandar o extra contaria mais uma compra.', false],
  outra: ['A página desta pessoa ainda tinha outra ferramenta mandando eventos. Enviar contaria em dobro.', false],
};

// ---------- Montar ----------
// A Meta recusa evento que só tem dados que servem para muita gente ao mesmo tempo.
const AMPLOS = [['ct', 'country', 'st', 'zp', 'ge', 'client_user_agent'], ['db', 'client_user_agent'], ['fn', 'ge'], ['ln', 'ge']];
const identifica = (u) => { const tem = Object.keys(u); return tem.length > 0 && !AMPLOS.some((l) => tem.every((k) => l.includes(k))); };
const CIFRADOS = ['em', 'ph', 'fn', 'ln', 'ct', 'st', 'zp', 'country', 'db', 'ge'];
const DADOS = [...CIFRADOS, 'external_id', 'client_ip_address', 'client_user_agent', 'fbp', 'fbc'];

// p: a visita da pessoa. c: o que o checkout contou dela, já cifrado.
async function quemE(visitante, p, c = {}) {
  // Endereço e aparelho saem juntos do mesmo lugar: misturar os dois descreveria alguém que não existe.
  const aparelho = p?.ip && p.navegador ? p : c.ip && c.navegador ? c : p ?? c;
  const u = { ...Object.fromEntries(CIFRADOS.map((k) => [k, c[k]])), country: c.country ?? (p?.pais ? [await cifra(p.pais)] : null), external_id: visitante ? [await cifra(visitante)] : null,
    client_ip_address: aparelho.ip, client_user_agent: aparelho.navegador, fbp: p?.fbp ?? c.fbp, fbc: p?.fbc ?? c.fbc };
  return Object.fromEntries(Object.entries(u).filter(([, v]) => v?.length));
}
const evento = ({ nome, chave, em, pagina, u, dados }) => ({ event_name: nome, event_time: Math.floor(em / 1000), event_id: chave, action_source: 'website', ...(pagina ? { event_source_url: pagina } : {}), user_data: u, ...(dados ? { custom_data: dados } : {}) });
// A UTMify, ou o mesmo pixel posto na mão, já mandou os eventos desta pessoa.
export const outraManda = (x, outros) => !x.livre && String(outros ?? '').split(',').some((o) => o === 'utmify' || o === x.numero);
export const serve = (x, nome, dash, produtos = null) => x.eventos.includes(nome) && (!x.dash_id || x.dash_id === dash) && (!produtos || !x.produtos.length || produtos.some((p) => x.produtos.includes(p)));

// ---------- Mandar ----------
// O fim de um evento que não sai daqui. Vazio, que é mandar, só com o pixel ligado e nenhuma trava segurando.
const fimDe = (x, motivo) => (motivo ? 'travado' : x.modo !== 'ligado' ? 'ensaio' : null);
const PASSAGEIROS = new Set([1, 2, 4, 17, 32, 341, 613, 80004]);
async function postar(env, x, corpo) {
  const acesso = await acessoDoPixel(env, x);
  if (!acesso) return { acesso: true, detalhe: 'Falta o código de acesso do pixel.' };
  try {
    const r = await (env.BUSCAR ?? fetch)(`${BASE}${x.numero}/events`, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({ data: [corpo], access_token: acesso, ...(x.teste ? { test_event_code: x.teste } : {}) }) });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.events_received > 0) return { certo: true, detalhe: (j.messages ?? []).join(' ').slice(0, 300) || null };
    const e = j.error ?? {};
    return { acesso: [10, 102, 190, 200].includes(e.code), passa: r.status >= 500 || r.status === 429 || PASSAGEIROS.has(e.code), detalhe: String(e.error_user_msg ?? e.message ?? `A Meta não aceitou (${r.status}).`).slice(0, 300) };
  } catch { return { passa: true, detalhe: 'A Meta não respondeu.' }; }
}

function contar(db, x, nome, situacao, corpo, agora) {
  const foram = ['enviado', 'ensaio'].includes(situacao) ? DADOS.filter((k) => corpo.user_data[k]) : [];
  const campos = foram.length ? `json_set(pixel_dia.campos${foram.map((k) => `, '$.${k}', COALESCE(json_extract(pixel_dia.campos, '$.${k}'), 0) + 1`).join('')})` : 'pixel_dia.campos';
  return consulta(db, `INSERT INTO pixel_dia (pixel_id, dia, evento, ${situacao}, campos, exemplo) VALUES (?, ?, ?, 1, ?, ?)
    ON CONFLICT (pixel_id, dia, evento) DO UPDATE SET ${situacao} = pixel_dia.${situacao} + 1, campos = ${campos}, exemplo = COALESCE(excluded.exemplo, pixel_dia.exemplo)`,
  x.id, diaDe(agora), nome, JSON.stringify(Object.fromEntries(foram.map((k) => [k, 1]))), foram.length ? JSON.stringify(corpo) : null);
}
const terminar = (db, x, l, situacao, { motivo = null, detalhe = null, corpo = null }, agora) => juntas(db, [
  consulta(db, 'UPDATE pixel_eventos SET situacao = ?, quando = NULL, motivo = ?, detalhe = ?, corpo = ? WHERE id = ?', situacao, motivo, detalhe, corpo ? JSON.stringify(corpo) : null, l.id),
  contar(db, x, l.evento, situacao, corpo, agora)]);

// Antes de mandar, a próxima tentativa já está marcada: se o servidor cair no meio, ela acontece, e a Meta ignora o código repetido.
const proximaDe = (tentativas, agora) => agora + ESPERAS[Math.min(tentativas, ESPERAS.length - 1)] * MIN;
async function tentar(env, x, l, agora) {
  const db = env.DB;
  const proxima = proximaDe(l.tentativas, agora);
  const [minha, ...lido] = await juntas(db, [consulta(db, "UPDATE pixel_eventos SET quando = ?, tentativas = tentativas + 1 WHERE id = ? AND situacao = 'esperando' AND quando = ?", proxima, l.id, l.quando),
    ...(l.venda_id ? sobreAVenda(db, x, l) : [])]);
  if (!minha.meta.changes) return;
  const { corpo, motivo = null } = l.venda_id ? await montarVenda(x, l, lido.map((r) => r.results), agora) : { corpo: deJson(l.corpo, null) };
  const fim = fimDe(x, motivo);
  if (fim) await terminar(db, x, l, fim, { motivo, corpo }, agora);
  else await mandar(env, x, l, corpo, proxima, agora);
}
async function mandar(env, x, l, corpo, proxima, agora) {
  const db = env.DB;
  const r = await postar(env, x, corpo);
  if (r.certo) { await terminar(db, x, l, 'enviado', { corpo, detalhe: r.detalhe }, agora); return; }
  if ((r.passa || r.acesso) && proxima < corpo.event_time * 1000 + PRAZO) {
    await rodar(db, 'UPDATE pixel_eventos SET detalhe = ? WHERE id = ?', r.detalhe, l.id);
    if (r.acesso) await avisarParado(env, x, r.detalhe, agora);
  } else await terminar(db, x, l, 'falhou', { corpo, detalhe: r.detalhe }, agora);
}
async function avisarParado(env, x, detalhe, agora) {
  const marca = 'pixel_parado:' + x.id;
  if (agora - Number(await lerAjuste(env.DB, marca) ?? 0) < 12 * HORA) return;
  await salvarAjuste(env.DB, marca, agora);
  await avisar(env, { tipo: 'pixel', titulo: `O ${x.nome} parou de receber`, texto: `${detalhe}\nTroque o código de acesso em Integrações, Pixel. O que ficou parado vai sozinho depois.` }, agora);
}

// ---------- Eventos da página ----------
// Visita só soma no total do dia; IC ganha linha própria e, se falhar, tenta de novo. junto: o que gravar na mesma ida ao banco.
export async function enviarDaPagina(env, pixels, { nome, chave, pagina, dash, visitante, p }, junto, agora) {
  const db = env.DB;
  const u = await quemE(visitante, p);
  const corpo = evento({ nome, chave, em: agora, pagina, u });
  const proxima = proximaDe(0, agora);
  const lista = pixels.filter((i) => serve(i, nome, dash)).map((x) => {
    const motivo = !identifica(u) ? 'anonima' : x.modo === 'ligado' && outraManda(x, p.outros) ? 'outra' : null;
    return { x, motivo, fim: fimDe(x, motivo) };
  });
  const ic = nome === 'InitiateCheckout';
  const gravou = await juntas(db, [...junto, ...lista.filter((i) => i.fim).map(({ x, fim }) => contar(db, x, nome, fim, corpo, agora)),
    ...(ic ? lista.map(({ x, motivo, fim }) => consulta(db, `INSERT INTO pixel_eventos (em, pixel_id, evento, chave, situacao, motivo, quando, tentativas, corpo) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?) ON CONFLICT DO NOTHING RETURNING id, pixel_id, evento`,
      agora, x.id, nome, chave, fim ?? 'esperando', motivo, fim ? null : proxima, JSON.stringify(corpo))) : [])]);
  for (const { x } of lista.filter((i) => !i.fim)) {
    if (!ic) { await juntas(db, [contar(db, x, nome, (await postar(env, x, corpo)).certo ? 'enviado' : 'falhou', corpo, agora)]); continue; }
    const l = gravou.flatMap((r) => r.results).find((r) => r.pixel_id === x.id);
    if (l) await mandar(env, x, l, corpo, proxima, agora);
  }
}

// ---------- Vendas ----------
const nomesDe = (v) => deJson(v.itens, []).map((i) => i.nome);
const mesmaPessoa = (a, b) => (a?.em && b?.em ? a.em[0] === b.em[0] : a?.ph && b?.ph ? a.ph[0] === b.ph[0] : true);

async function contatoDe(v, agora) {
  const c = v.contato ?? {};
  return { ...await cifrar(c, { moeda: v.moeda, agora }), ip: ip(c.ip), navegador: navegador(c.navegador), fbp: fbp(c.fbp, agora), fbc: fbc(c.fbc, agora) ?? doClique(c.fbclid, v.criada_em), duvida: v.duvidas?.includes('valor') || null };
}
// Um aviso completa o outro: o que veio vazio não apaga o que já se sabia.
const guardarContato = (db, v, dados, agora) => consulta(db, 'INSERT INTO contatos (venda_id, dados, em) VALUES (?1, json_patch(\'{}\', ?2), ?3) ON CONFLICT (venda_id) DO UPDATE SET dados = json_patch(contatos.dados, ?4), em = ?3',
  v.id, JSON.stringify(dados), agora, JSON.stringify(Object.fromEntries(Object.entries(dados).filter(([k, x]) => x !== null || k === 'duvida'))));

const entrar = (db, x, v, { nome, chave, quando, motivo = null }, agora) => consulta(db, 'INSERT INTO pixel_eventos (em, pixel_id, evento, chave, venda_id, situacao, motivo, quando) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING *',
  agora, x.id, nome, chave, v.id, motivo ? 'travado' : 'esperando', motivo, motivo ? null : quando);

// Uma compra por pedido, com o principal e os extras somados.
export async function enviarVenda(env, v, { pixels, ajustes }, agora) {
  const nome = v.situacao === 'paga' ? 'Purchase' : v.situacao === 'pendente' ? 'AddPaymentInfo' : null;
  if (!v.mudou || !nome || v.fora || (v.upsell && nome !== 'Purchase')) return;
  const db = env.DB;
  const daOferta = pixels.filter((x) => !v.dash_id || !x.dash_id || x.dash_id === v.dash_id);
  if (!daOferta.length) return; // sem pixel para esta oferta, nada sobre a pessoa é guardado
  const dados = await contatoDe(v, agora);
  const quando = agora + (nome === 'Purchase' && (DICAS[v.plataforma]?.grupo || ajustes['separa:' + v.plataforma]) ? ESPERA_DO_EXTRA : 0);
  const lista = daOferta.filter((i) => serve(i, nome, v.dash_id, nomesDe(v)));
  const [, ...novas] = await juntas(db, [guardarContato(db, v, dados, agora), ...lista.map((x) => entrar(db, x, v, { nome, chave: v.grupo, quando }, agora))]);
  for (const [i, x] of lista.entries()) {
    const l = novas[i].results[0] ?? (nome === 'Purchase' ? await outraDoPedido(db, x, v, dados, quando, agora) : null);
    if (l && l.quando <= agora) await tentar(env, x, l, agora);
  }
}

// O pedido já tinha uma compra: pode ser a mesma de novo, um extra dela, ou outra pessoa com o mesmo código.
async function outraDoPedido(db, x, v, dados, quando, agora) {
  const dona = await uma(db, "SELECT e.situacao, e.venda_id, c.dados FROM pixel_eventos e LEFT JOIN contatos c ON c.venda_id = e.venda_id WHERE e.pixel_id = ? AND e.evento = 'Purchase' AND e.chave = ?", x.id, v.grupo);
  if (dona.venda_id === v.id) return null; // a mesma venda de novo
  const por = async (motivo = null) => (await juntas(db, [entrar(db, x, v, { nome: 'Purchase', chave: v.id === v.grupo ? v.id + ':2' : v.id, quando, motivo }, agora)]))[0].results[0] ?? null;
  if (!mesmaPessoa(deJson(dona.dados, {}), dados)) return por(); // duas pessoas com o mesmo código de pedido são duas compras
  if (dona.situacao === 'esperando') return null; // vai somado
  if (!v.upsell) await salvarAjuste(db, 'separa:' + v.plataforma, '1'); // da próxima vez, a compra desta plataforma espera o extra. O upsell vem minutos depois: esperar não adiantaria
  await por('extra');
  return null;
}

// Tudo o que montarVenda precisa saber, na ordem em que ela recebe.
const sobreAVenda = (db, x, { id, venda_id: venda, em, evento: nome }) => [
  consulta(db, 'SELECT v.*, c.dados FROM vendas v LEFT JOIN contatos c ON c.venda_id = v.id WHERE v.id = ?', venda),
  // A visita ligada a ela e a última vez que a pessoa passou pela página.
  consulta(db, 'SELECT p.*, (SELECT MAX(em) FROM eventos WHERE visitante = v.visitante AND em <= ?2) AS ida FROM vendas v LEFT JOIN visitantes p ON p.id = v.visitante WHERE v.id = ?1', venda, em),
  // Quantos nomes diferentes já usaram este e-mail e este telefone.
  consulta(db, `WITH eu AS (SELECT json_extract(dados, '$.em[0]') AS em, json_extract(dados, '$.ph[0]') AS ph FROM contatos WHERE venda_id = ?),
      todos AS (SELECT json_extract(dados, '$.em[0]') AS em, json_extract(dados, '$.ph[0]') AS ph, json_extract(dados, '$.fn[0]') || COALESCE(json_extract(dados, '$.ln[0]'), '') AS nome FROM contatos)
    SELECT COUNT(DISTINCT CASE WHEN t.em = eu.em THEN t.nome END) AS em, COUNT(DISTINCT CASE WHEN t.ph = eu.ph THEN t.nome END) AS ph FROM todos t, eu`, venda),
  consulta(db, "SELECT json_extract(s.value, '$.site') AS site FROM vendas v, ajustes a, json_each(a.valor) s WHERE v.id = ? AND a.chave = 'sites' AND json_extract(s.value, '$.dash_id') = v.dash_id AND json_extract(s.value, '$.fora') IS NULL LIMIT 1", venda),
  ...(nome === 'Purchase' ? [
    // Os extras que vieram como pedido separado e não foram sozinhos.
    consulta(db, `SELECT o.*, c.dados FROM vendas v JOIN vendas o ON o.grupo = v.grupo AND o.id <> v.id AND o.dia IN (v.dia, date(v.dia, '+1 day')) AND o.situacao = 'paga' AND o.fora = 0
        AND NOT EXISTS (SELECT 1 FROM pixel_eventos e WHERE e.pixel_id = ?2 AND e.evento = 'Purchase' AND e.chave = o.id AND e.id <> ?3)
      LEFT JOIN contatos c ON c.venda_id = o.id WHERE v.id = ?1`, venda, x.id, id),
    // Por quanto este produto costuma sair.
    consulta(db, "SELECT o.bruto FROM vendas v JOIN vendas o ON o.dia BETWEEN date(v.dia, '-30 days') AND v.dia AND o.produto = v.produto AND o.situacao = 'paga' AND o.id <> v.id WHERE v.id = ? ORDER BY o.dia DESC LIMIT 15", venda),
    // A mesma venda chegando por dois webhooks: vale a que entrou primeiro.
    consulta(db, `SELECT 1 AS sim FROM vendas v JOIN contatos cv ON cv.venda_id = v.id JOIN vendas o ON o.dia BETWEEN date(v.dia, '-1 day') AND date(v.dia, '+1 day') AND o.situacao = 'paga' AND o.webhook_id IS NOT v.webhook_id
        AND o.bruto = v.bruto AND ABS(o.criada_em - v.criada_em) <= 600000 JOIN contatos c ON c.venda_id = o.id AND json_extract(c.dados, '$.em[0]') = json_extract(cv.dados, '$.em[0]')
      JOIN pixel_eventos e ON e.pixel_id = ?2 AND e.evento = 'Purchase' AND e.chave IN (o.id, o.grupo) AND e.id < ?3 WHERE v.id = ?1 LIMIT 1`, venda, x.id, id)] : [])];

async function montarVenda(x, l, [[v], [visita], [n], [site], doPedido = [], usuais = [], iguais = []], agora) {
  const compra = l.evento === 'Purchase';
  if (!v || v.fora || !(v.situacao === 'paga' || (!compra && v.situacao === 'pendente'))) return { motivo: 'desfeita' };
  const c = deJson(v.dados, {});
  const extras = l.chave === v.grupo ? doPedido.filter((o) => o.moeda === v.moeda && mesmaPessoa(c, deJson(o.dados, {}))) : [];
  const valorDe = (o) => (x.valor === 'liquido' ? o.liquido_moeda ?? o.liquido : o.bruto_moeda ?? o.bruto);
  const valor = [v, ...extras].reduce((s, o) => s + valorDe(o), 0);

  // Só a visita ligada com certeza. A que é palpite poderia misturar os dados de duas pessoas.
  const visitante = v.via === 'provavel' ? null : v.visitante;
  const [p, ida] = visitante ? [visita.id ? visita : null, visita.ida] : [null, null];
  // O mesmo e-mail ou telefone com três nomes diferentes não é de ninguém: é o que alguém digita só para passar.
  for (const k of ['em', 'ph']) if (n[k] >= 3) delete c[k];
  const u = await quemE(visitante, p, c);
  const paga = Math.min((compra ? v.paga_em : v.criada_em) ?? l.em, l.em);
  // Com o relógio da plataforma errado, a compra pareceria vir antes do clique, e a Meta não a ligaria ao anúncio.
  const em = ida > paga ? l.em : paga;
  const pagina = p?.pagina ?? (site ? `https://${site.site}/` : null);
  const corpo = evento({ nome: l.evento, chave: l.chave, em, pagina, u, dados: { currency: v.moeda, value: valor / 100, order_id: l.chave, content_name: ([v, ...extras].find((o) => o.id === l.chave) ?? v).produto ?? undefined } });

  const motivo = agora - em > PRAZO ? 'antiga' : !(valor > 0) ? 'sem_valor' : !MOEDAS.has(v.moeda) ? 'moeda' : !identifica(u) ? 'anonima' : l.motivo === 'solto' ? null : suspeita();
  return { corpo, motivo };

  function suspeita() {
    if (c.duvida) return 'valor';
    if (x.modo === 'ligado' && outraManda(x, p?.outros)) return 'outra';
    const precos = usuais.map((o) => o.bruto).sort((a, b) => a - b);
    const meio = precos[Math.floor(precos.length / 2)];
    if (precos.length >= 5 && v.bruto && (v.bruto > meio * 20 || v.bruto < meio / 20)) return 'diferente';
    return c.em && iguais.length ? 'repetida' : null;
  }
}

// ---------- A cada minuto ----------
// Devolve se fez alguma coisa.
export async function girarPixel(env, agora) {
  const db = env.DB;
  // Uma vez por hora procura o que faltou; a fila espera esse minuto. Os dois juntos passariam do limite de consultas do plano grátis.
  const [procurou, esperando] = await Promise.all([lerAjuste(db, 'pixel_em'), linhas(db, 'SELECT * FROM pixel_eventos WHERE quando <= ? ORDER BY quando LIMIT 3', agora)]);
  const deHora = agora - Number(procurou ?? 0) >= HORA;
  const fila = deHora ? [] : esperando;
  if (!fila.length && !deHora) return false;
  const pixels = await pixelsAtivos(db);
  for (const l of fila) { const x = pixels.find((i) => i.id === l.pixel_id); if (x) await tentar(env, x, l, agora); }
  if (!deHora) return true;
  await salvarAjuste(db, 'pixel_em', agora);
  for (const x of pixels.filter((i) => i.eventos.includes('Purchase'))) await acharPerdidas(db, x, agora);
  await vigiar(env, pixels, agora);
  return true;
}
// Venda paga que ficou sem evento: a dashboard dela só foi arrumada depois, ou o servidor caiu no meio. Entra na fila, uma por minuto.
// O + antes de grupo faz o banco começar pelo dia; sem ele, leria todas as vendas para agrupar.
const acharPerdidas = (db, x, agora) => {
  const desde = Math.max(x.desde, agora - PRAZO + HORA);
  return rodar(db, `INSERT INTO pixel_eventos (em, pixel_id, evento, chave, venda_id, quando)
    SELECT ?1, ?2, 'Purchase', v.grupo, COALESCE(MAX(CASE WHEN v.id = v.grupo THEN v.id END), MIN(v.id)), ?1 + 60000 * ROW_NUMBER() OVER (ORDER BY MIN(v.paga_em)) FROM vendas v
    WHERE v.dia >= ?3 AND v.situacao = 'paga' AND v.fora = 0 AND v.paga_em >= ?4 AND v.atualizada_em < ?5 AND (?6 IS NULL OR v.dash_id = ?6)
      AND (?7 = '[]' OR EXISTS (SELECT 1 FROM json_each(v.itens) i WHERE json_extract(i.value, '$.nome') IN (SELECT value FROM json_each(?7))))
      AND NOT EXISTS (SELECT 1 FROM pixel_eventos e WHERE e.pixel_id = ?2 AND e.evento = 'Purchase' AND e.chave IN (v.id, v.grupo))
    GROUP BY +v.grupo LIMIT 30 ON CONFLICT DO NOTHING`, agora, x.id, somaDias(diaDe(desde), -4), desde, agora - 5 * MIN, x.dash_id, JSON.stringify(x.produtos));
};

// Você viu o motivo na tela e mandou assim mesmo. As travas de verdade continuam valendo.
export async function soltar(env, id, agora) {
  const db = env.DB;
  const l = await uma(db, 'SELECT * FROM pixel_eventos WHERE id = ?', Number(id) || 0);
  if (!l) throw new Recusa('Esse envio não existe mais.', 404);
  if (!['travado', 'falhou'].includes(l.situacao)) throw new Recusa('Esse envio não está parado.');
  if (TRAVAS[l.motivo]?.[1]) throw new Recusa(TRAVAS[l.motivo][0]);
  const x = await umPixel(db, l.pixel_id);
  if (x.modo === 'desligado') throw new Recusa('Este pixel está desligado.');
  // O que ficou de antes já foi mandado pela outra ferramenta, ou foi só ensaio.
  if (l.em < x.desde) throw new Recusa('Este evento é de antes de o pixel entrar neste modo.');
  await db.batch([db.prepare("UPDATE pixel_eventos SET situacao = 'esperando', motivo = 'solto', quando = ?, tentativas = 0 WHERE id = ?").bind(agora, l.id),
    db.prepare(`UPDATE pixel_dia SET ${l.situacao} = MAX(0, ${l.situacao} - 1) WHERE pixel_id = ? AND dia = ? AND evento = ?`).bind(x.id, diaDe(l.em), l.evento)]);
  await tentar(env, x, { ...l, situacao: 'esperando', motivo: 'solto', quando: agora, tentativas: 0 }, agora);
  return uma(db, 'SELECT situacao, motivo, detalhe FROM pixel_eventos WHERE id = ?', l.id);
}
