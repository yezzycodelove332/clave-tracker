// O único arquivo que muda alguma coisa na Meta. Nasce trancado: só age depois que você liga a chave "acoes".
import { consulta, juntas, lerAjuste, rodar, uma } from './banco.js';
import { BASE, cambios, consultar, escala, falhou, naConta } from './meta.js';
import { Recusa } from './recusa.js';
import { acessoDa } from './tarefas.js';
import { diaDe } from './tempo.js';
import { emDinheiro } from './texto.js';

export const liberado = async (db) => (await lerAjuste(db, 'acoes')) === '1';

export const anotar = (db, agora, regra, objeto, texto, certo = true) =>
  rodar(db, 'INSERT INTO registros (em, dia, regra_id, objeto_id, nome, texto, certo) VALUES (?, ?, ?, ?, ?, ?, ?)', agora, diaDe(agora), regra, objeto.id, objeto.nome ?? null, texto, Number(certo));

// mudanca = { id, tipo: 'ligar' | 'pausar' | 'orcamento' | 'lance', reais em centavos }. A conta em dólar recebe em dólar.
// "original", na moeda da conta, é só para desfazer: volta ao valor exato que estava lá, sem passar pelo câmbio.
export async function agir(env, { id, tipo, reais, original }, agora, regra = 0) {
  const db = env.DB;
  if (!(await liberado(db))) throw new Recusa('As mudanças na Meta estão trancadas. Destranque em Regras.', 403);
  const [o, trocas] = await Promise.all([uma(db, `SELECT o.*, c.moeda, c.perfil_id, c.permanente, p.acesso, p.vence_em FROM objetos o JOIN contas c ON c.id = o.conta_id
    LEFT JOIN perfis p ON p.id = c.perfil_id WHERE o.id = ?`, String(id ?? '')), cambios(db)]);
  if (!o) throw new Recusa('Não achei esse item. Atualize a tela.', 404);
  let campos, texto, novo, naTela;
  if (tipo === 'ligar' || tipo === 'pausar') {
    novo = { ligado: Number(tipo === 'ligar'), situacao: tipo === 'ligar' ? 'ACTIVE' : 'PAUSED' };
    campos = { status: novo.situacao };
    texto = tipo === 'ligar' ? 'Ligado' : 'Pausado';
  } else if (tipo === 'orcamento' || tipo === 'lance') {
    const [antes, nome] = tipo === 'orcamento' ? [o.orcamento, 'Orçamento'] : [o.lance, 'Lance'];
    if (!antes) throw new Recusa(`Este item não tem ${nome.toLowerCase()} próprio. Mude no nível onde ele está.`);
    const volta = original !== undefined;
    if (!volta && reais === undefined) throw new Recusa('Esta tela é de uma versão antiga. Recarregue a página e tente de novo.');
    const cambio = trocas.get(o.moeda);
    if (!cambio) throw new Recusa(`Ainda não tenho a cotação de ${o.moeda} para converter. Tente de novo em alguns minutos.`);
    const valor = volta ? naConta(original, 1, o.moeda) : naConta(reais, cambio, o.moeda);
    if (!(valor >= 100)) throw new Recusa('Valor baixo demais.');
    // Só para a regra automática. O que você digita vale como está.
    if (regra && valor > antes * 5) throw new Recusa(`Trava de segurança: uma regra muda de uma vez, no máximo 5 vezes o valor atual (${emDinheiro(antes * 5 * cambio)}).`);
    novo = { [tipo]: valor };
    naTela = { [tipo]: Math.round(valor * cambio), [tipo + '_original']: valor };
    campos = { [tipo === 'orcamento' ? 'daily_budget' : 'bid_amount']: String(valor / escala(o.moeda)) };
    texto = `${nome} de ${emDinheiro(antes * cambio)} para ${emDinheiro(valor * cambio)}${o.moeda === 'BRL' ? '' : ` (${emDinheiro(valor, o.moeda)})`}`;
  } else throw new Recusa('Mudança desconhecida.');

  const acesso = await acessoDa(env, o, agora);
  try {
    const r = await (env.BUSCAR ?? fetch)(BASE + o.id, { method: 'POST', body: new URLSearchParams(campos), headers: { Authorization: 'Bearer ' + acesso } });
    const corpo = await r.json().catch(() => ({}));
    if (!r.ok || corpo.error || !corpo.success) falhou(corpo.error ?? {}, r.status);
  } catch (e) {
    if (regra) await anotar(db, agora, regra, o, `Não consegui: ${texto[0].toLowerCase() + texto.slice(1)}. ${e.message}`, false);
    throw e;
  }
  // Pergunta à Meta como ficou: um anúncio ligado pode seguir parado porque a campanha dele está parada.
  const real = await consultar(acesso, o.id, { fields: 'status,effective_status' }, env.BUSCAR).catch(() => null);
  if (real?.effective_status) Object.assign(novo, { ligado: Number(real.status === 'ACTIVE'), situacao: real.effective_status });
  // Relê a conta logo, para o que está dentro dela também aparecer certo. A marca é negativa e nunca se repete: é assim que a leitura que já estava no meio percebe que ficou velha.
  await juntas(db, [consulta(db, `UPDATE objetos SET ${Object.keys(novo).map((c) => c + ' = ?').join(', ')} WHERE id = ?`, ...Object.values(novo), o.id), consulta(db, 'UPDATE contas SET objetos_em = MIN(?1, COALESCE(objetos_em, 0) - 1) WHERE id = ?2', -agora, o.conta_id)]);
  if (regra) await anotar(db, agora, regra, o, texto); // é por aqui que a regra respeita o limite do dia; o que você muda à mão não fica guardado
  return { id: o.id, nome: o.nome, texto, ...novo, ...naTela };
}
