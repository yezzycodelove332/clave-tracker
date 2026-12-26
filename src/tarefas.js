// Decide o que atualizar em cada rodada. Uma tarefa curta por vez cabe no plano grátis da Cloudflare.
import { consulta, juntas, lerAjuste, linhas, rodar, salvarAjuste, uma } from './banco.js';
import { abrir } from './cofre.js';
import { aplicar } from './dashboards.js';
import { consultar, ErroMeta, lerConta, puxarCotacao, puxarGasto, puxarHoras, puxarMeses, puxarObjetos } from './meta.js';
import { diaDe, mesDe, somaDias, somaMeses } from './tempo.js';
import { completarPeloAnuncio, converterPendentes } from './vendas.js';

const MIN = 60e3;
const PRAZOS = { gasto: 5 * MIN, hora: 15 * MIN, objetos: 30 * MIN, passado: 180 * MIN };
// Quem troca de tela no painel vê número novo, mas trocar várias vezes seguidas não gasta à toa o que a Meta deixa consultar. A lista de campanhas é a que mais pesa.
const NA_TROCA = { ...PRAZOS, gasto: MIN, objetos: 2 * MIN, hora: 5 * MIN };
// Nem quem clica em Atualizar pede de novo o que acabou de ser lido: vários cliques seguidos batiam no limite da Meta, e aí ela não responde nada por uns minutos.
const PISO = { gasto: MIN / 4, objetos: MIN, hora: MIN };
// Dia a dia desde o começo de três meses atrás; antes disso, o total de cada mês.
export const inicioDiario = (hoje) => somaMeses(mesDe(hoje), -3) + '-01';

const AS_CONTAS = 'SELECT c.*, p.acesso, p.vence_em FROM contas c LEFT JOIN perfis p ON p.id = c.perfil_id WHERE c.ativa = 1';

export async function pendentes(db, agora, desde = null, prazos = PRAZOS) {
  const [contas, cotada, semCambio] = await Promise.all([linhas(db, AS_CONTAS), lerAjuste(db, 'cotacao_em'), uma(db, 'SELECT 1 AS sim FROM vendas WHERE cambio IS NULL LIMIT 1')]);
  const hoje = diaDe(agora);
  const lista = [];
  if ((semCambio || contas.some((c) => c.moeda !== 'BRL')) && agora - Number(cotada ?? 0) >= 360 * MIN) lista.push({ tipo: 'cotacao', atraso: Infinity }); // sem ela não dá para converter o gasto
  for (const conta of contas) {
    for (const [tipo, prazo] of Object.entries(prazos)) {
      const em = conta[tipo + '_em'] ?? 0;
      const venceu = desde && tipo !== 'passado' ? em < desde && agora - em >= PISO[tipo] : agora - em >= prazo;
      if (venceu) lista.push({ tipo, conta, atraso: (agora - em) / prazo });
    }
    if (agora - (conta.historico_falha_em ?? 0) < 30 * MIN) continue;
    if (!conta.historico_dia || conta.historico_dia > inicioDiario(hoje)) lista.push({ tipo: 'historico', conta, atraso: 2 });
    if (!conta.meses_em) lista.push({ tipo: 'meses', conta, atraso: 1.5 });
  }
  return lista.sort((a, b) => b.atraso - a.atraso);
}

async function executar(env, token, { tipo, conta }, agora) {
  const [db, buscar] = [env.DB, env.BUSCAR];
  const hoje = diaDe(agora);
  if (tipo === 'cotacao') {
    const moedas = await linhas(db, "SELECT moeda FROM contas WHERE ativa = 1 AND moeda <> 'BRL' UNION SELECT moeda FROM vendas WHERE cambio IS NULL");
    for (const { moeda } of moedas) await puxarCotacao(db, moeda, somaDias(inicioDiario(hoje), -10), hoje, buscar);
    await converterPendentes(db);
    return salvarAjuste(db, 'cotacao_em', agora);
  }
  // Marca negativa é de quem mudou algo depois que esta leitura começou: ela fica, para a conta ser lida de novo.
  const feita = () => consulta(db, `UPDATE contas SET ${tipo}_em = CASE WHEN ${tipo}_em < 0 AND ${tipo}_em IS NOT ?3 THEN ${tipo}_em ELSE ?1 END, erro = NULL WHERE id = ?2`, agora, conta.id, conta[tipo + '_em'] ?? null);
  // O gasto é o que você espera na tela quando clica em Atualizar: grava tudo em uma ida só.
  if (tipo === 'gasto') {
    // Anúncio novo gastando sem nome conhecido: adianta a leitura dos nomes.
    const nomes = agora - (conta.objetos_em ?? 0) > 10 * MIN ? [consulta(db, `UPDATE contas SET objetos_em = NULL WHERE id = ?1 AND objetos_em > 0 AND EXISTS (SELECT 1 FROM anuncio_dia a
        WHERE a.dia = ?2 AND a.conta_id = ?1 AND NOT EXISTS (SELECT 1 FROM objetos o WHERE o.id = a.anuncio_id))`, conta.id, hoje)] : [];
    return puxarGasto(db, token, conta, hoje, hoje, buscar, [...nomes, feita()]);
  }
  if (tipo === 'hora') await puxarHoras(db, token, conta, somaDias(hoje, -1), hoje, buscar);
  if (tipo === 'objetos') {
    const mudou = await puxarObjetos(db, token, conta, buscar);
    if (mudou === null) return null; // alguém mexeu no meio: já ficou pedida outra leitura
    // Na primeira leitura da conta olha todas as vendas; depois, só as do último mês.
    const { changes } = (await completarPeloAnuncio(db, conta.objetos_em ? somaDias(hoje, -30) : '')).meta;
    if (mudou || changes) await aplicar(db); // campanha nova ou renomeada pode mudar de dashboard
    const { nome, situacao } = await lerConta(token, conta.id, buscar);
    await rodar(db, 'UPDATE contas SET nome = ?, situacao = ? WHERE id = ?', nome, situacao, conta.id);
    if (conta.vence_em && conta.permanente === null && env.META_TOKEN) {
      const le = await consultar(env.META_TOKEN, `act_${conta.id}/insights`, { date_preset: 'yesterday', limit: '1' }, buscar).then(() => 1, (e) => (e.tipo === 'limite' ? null : 0));
      await rodar(db, 'UPDATE contas SET permanente = ? WHERE id = ?', le, conta.id);
    }
  }
  // Um IC de hoje pode vir de um clique de até 7 dias atrás, e a Meta soma no dia do clique. Por isso relê a semana.
  if (tipo === 'passado') await puxarGasto(db, token, conta, somaDias(hoje, -7), somaDias(hoje, -1), buscar);
  if (tipo === 'historico') {
    const ate = conta.historico_dia ? somaDias(conta.historico_dia, -1) : hoje;
    const [semana, limite] = [somaDias(ate, -6), inicioDiario(hoje)];
    const de = semana < limite ? limite : semana; // para no dia 1º, onde começa o total por mês
    await puxarGasto(db, token, conta, de, ate, buscar);
    await puxarHoras(db, token, conta, de, ate, buscar);
    await rodar(db, 'UPDATE contas SET historico_dia = ?, erro = NULL WHERE id = ?', de, conta.id);
    return null;
  }
  if (tipo === 'meses') { await puxarMeses(db, token, conta, buscar); await aplicar(db); }
  return juntas(db, [feita()]);
}

// Conta de um perfil extra usa o acesso daquele perfil; as outras, o acesso principal. Vencido o do perfil, fica o principal, se ele lê a conta.
export async function acessoDa(env, conta, agora = Date.now()) {
  if (!conta?.perfil_id || (conta.permanente && env.META_TOKEN && conta.vence_em < agora)) return env.META_TOKEN ?? null;
  const acesso = conta.acesso ? await abrir(env, conta.acesso) : null;
  if (!acesso) throw new ErroMeta('Conecte de novo o perfil desta conta.', 'perfil');
  return acesso;
}

export async function rodada(env, { agora = Date.now(), desde = null, naTroca = false, maximo = 1, conta = null, tipo = null } = {}) {
  const db = env.DB;
  const [pausa, tudo] = await Promise.all([lerAjuste(db, 'meta_pausa_ate'), pendentes(db, agora, desde, naTroca ? NA_TROCA : PRAZOS)]);
  // A tela pede uma conta e um assunto por vez, vários pedidos juntos: cada um cabe no plano grátis e nenhum espera pelo outro.
  const fila = tudo.filter((t) => (!conta || t.conta?.id === conta) && (!tipo || t.tipo === tipo));
  if (Number(pausa ?? 0) > agora) return { feitas: 0, faltam: 0, erro: 'A Meta pediu para esperar um pouco.' };
  if (fila.length && !env.META_TOKEN && !fila.some((t) => t.conta?.acesso)) return { feitas: 0, faltam: 0, erro: 'Falta o acesso da Meta.' };
  let feitas = 0;
  let erro = null;
  for (const tarefa of fila.slice(0, maximo)) {
    try {
      await executar(env, tarefa.conta ? await acessoDa(env, tarefa.conta, agora) : null, tarefa, agora);
      feitas++;
    } catch (e) {
      erro = e instanceof ErroMeta ? e.message : 'Falha ao atualizar.';
      if (!(e instanceof ErroMeta)) console.error('tarefa', tarefa.tipo, e);
      if (e.tipo === 'limite') await salvarAjuste(db, 'meta_pausa_ate', agora + 10 * MIN);
      // A Meta derrubou o acesso do perfil antes da hora (troca de senha, por exemplo): a próxima leitura já vai pelo principal.
      if (e.tipo === 'token' && tarefa.conta?.permanente && tarefa.conta.vence_em > agora) { await rodar(db, 'UPDATE perfis SET vence_em = ? WHERE id = ?', agora - 1, tarefa.conta.perfil_id); erro = null; break; }
      // Marca como tentada mesmo com erro, para uma conta com problema não travar as outras.
      if (tarefa.tipo === 'cotacao') await salvarAjuste(db, 'cotacao_em', agora - 350 * MIN);
      else if (['historico', 'meses'].includes(tarefa.tipo)) await rodar(db, 'UPDATE contas SET historico_falha_em = ?, erro = ? WHERE id = ?', agora, erro, tarefa.conta.id);
      else await rodar(db, `UPDATE contas SET ${tarefa.tipo}_em = ?, erro = ? WHERE id = ?`, agora, erro, tarefa.conta.id);
      if (e.tipo === 'limite' || e.tipo === 'token') break;
    }
  }
  return { feitas, faltam: Math.max(0, fila.length - Math.min(fila.length, maximo)), erro };
}

// Uma vez por dia, às 0h10: quem entrou na página nos últimos segundos do dia já está guardado.
export async function limpeza(db, agora) {
  const hoje = diaDe(agora - 10 * MIN);
  if (await lerAjuste(db, 'limpeza_dia') === hoje) return;
  await salvarAjuste(db, 'limpeza_dia', hoje); // antes de começar: se falhar, tenta amanhã, e não a cada minuto
  // Fecha os dias que passaram. Se falhar, o painel continua lendo esses dias visita por visita.
  await db.batch([db.prepare(`INSERT INTO pagina_dia (dia, tipo, campanha_id, conjunto_id, anuncio_id, pessoas)
      SELECT dia, tipo, COALESCE(campanha_id, ''), COALESCE(conjunto_id, ''), COALESCE(anuncio_id, ''), COUNT(DISTINCT visitante) FROM eventos
      WHERE dia >= COALESCE((SELECT valor FROM ajustes WHERE chave = 'pagina_aberta'), '') AND dia < ?1 GROUP BY 1, 2, 3, 4, 5
      UNION ALL SELECT dia, 'clique', campanha_id, COALESCE(conjunto_id, ''), COALESCE(anuncio_id, ''), COUNT(*) FROM eventos
      WHERE dia >= COALESCE((SELECT valor FROM ajustes WHERE chave = 'pagina_aberta'), '') AND dia < ?1 AND clique IS NOT NULL GROUP BY 1, 2, 3, 4, 5
      ON CONFLICT (dia, tipo, campanha_id, conjunto_id, anuncio_id) DO UPDATE SET pessoas = excluded.pessoas`).bind(hoje),
    db.prepare("INSERT INTO ajustes (chave, valor) VALUES ('pagina_aberta', ?1) ON CONFLICT (chave) DO UPDATE SET valor = ?1").bind(hoje)]);
  const antes = (dias) => agora - dias * 864e5;
  await db.batch([['avisos_recebidos', 15], ['contatos', 8], ['visitantes', 10], ['pixel_eventos', 30], ['notificacoes', 30], ['registros', 90], ['tentativas', 1]]
    .map(([tabela, dias]) => db.prepare(`DELETE FROM ${tabela} WHERE em < ?`).bind(antes(dias)))
    .concat(['eventos', 'pixel_dia'].map((tabela) => db.prepare(`DELETE FROM ${tabela} WHERE dia < ?`).bind(somaDias(hoje, -90))))
    .concat([db.prepare('DELETE FROM campanha_hora WHERE dia < ?').bind(somaDias(hoje, -400)), db.prepare('UPDATE pixel_eventos SET corpo = NULL WHERE em < ? AND corpo IS NOT NULL').bind(antes(8)),
      db.prepare('UPDATE contas SET permanente = NULL WHERE permanente = 0'),
      db.prepare('UPDATE vendas SET comprador = NULL WHERE dia BETWEEN ? AND ? AND comprador IS NOT NULL').bind(somaDias(hoje, -20), somaDias(hoje, -3))]));
  await aplicar(db); // a campanha que só o que ela vendeu diz de quem é
}
