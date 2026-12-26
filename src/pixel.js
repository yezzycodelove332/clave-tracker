// Pixels da Meta: de que oferta é cada um, o que ele manda e em que modo está. Quem monta e manda os eventos é envio.js.
import { consulta, deJson, juntas, linhas, rodar, uma } from './banco.js';
import { abrir, trancar } from './cofre.js';
import { Recusa } from './recusa.js';
import { diaDe, somaDias } from './tempo.js';

// Pix gerado é um evento só dele: nunca entra como compra.
export const EVENTOS = { PageView: 'Visita', ViewContent: 'Ficou na página', InitiateCheckout: 'IC', AddPaymentInfo: 'Pix ou boleto gerado', Purchase: 'Compra paga' };
export const DA_PAGINA = ['PageView', 'ViewContent', 'InitiateCheckout'];
const PADRAO = [...DA_PAGINA, 'Purchase'];

const abrirListas = (x) => ({ ...x, eventos: deJson(x.eventos, []), produtos: deJson(x.produtos, []) });
// A pergunta e a leitura vão separadas para a pergunta poder viajar junto com outras.
export const quaisPixels = (db) => consulta(db, "SELECT x.*, p.acesso AS do_perfil FROM pixels x LEFT JOIN perfis p ON p.id = x.perfil_id WHERE x.modo <> 'desligado'");
export const lerPixels = ({ results }) => results.map(abrirListas);
export const pixelsAtivos = async (db) => lerPixels((await juntas(db, [quaisPixels(db)]))[0]);
export const umPixel = async (db, id) => {
  const x = await uma(db, 'SELECT x.*, p.acesso AS do_perfil FROM pixels x LEFT JOIN perfis p ON p.id = x.perfil_id WHERE x.id = ?', Number(id) || 0);
  if (!x) throw new Recusa('Esse pixel não existe mais.', 404);
  return abrirListas(x);
};
// Para mandar, vale primeiro o código do próprio pixel. Para ler as notas da Meta, o do perfil, que enxerga mais.
export async function acessoDoPixel(env, x, { leitura = false } = {}) {
  const lista = [x.acesso ? await abrir(env, x.acesso) : null, x.do_perfil ? await abrir(env, x.do_perfil) : env.META_TOKEN].filter(Boolean);
  return (leitura ? lista.at(-1) : lista[0]) ?? null;
}

// Os últimos sete dias de cada um: quanto saiu e quais dados foram junto.
export async function listarPixels(db, agora) {
  const [dias, pixels] = await Promise.all([linhas(db, 'SELECT * FROM pixel_dia WHERE dia >= ? ORDER BY dia', somaDias(diaDe(agora), -6)), linhas(db, 'SELECT * FROM pixels ORDER BY id')]);
  return pixels.map(({ acesso, ...x }) => {
    const semana = {};
    for (const d of dias.filter((l) => l.pixel_id === x.id)) {
      const s = semana[d.evento] ??= { enviado: 0, ensaio: 0, travado: 0, falhou: 0, campos: {} };
      for (const k of ['enviado', 'ensaio', 'travado', 'falhou']) s[k] += d[k];
      for (const [k, n] of Object.entries(deJson(d.campos, {}))) s.campos[k] = (s.campos[k] ?? 0) + n;
      if (d.exemplo) s.exemplo = deJson(d.exemplo, null);
    }
    return { ...abrirListas(x), nota: deJson(x.nota, null), tem_acesso: acesso !== null, semana };
  });
}

export async function salvarPixel(env, d, agora) {
  const db = env.DB;
  const atual = d.id ? await umPixel(db, d.id) : null;
  const numero = String(d.numero ?? atual?.numero ?? '').replace(/\D/g, '');
  if (!/^\d{8,20}$/.test(numero)) throw new Recusa('O ID do pixel tem só números. Copie do Gerenciador de Eventos.');
  // Dois cadastros do mesmo pixel mandariam cada compra duas vezes.
  const igual = await uma(db, 'SELECT x.id, d.nome AS dash FROM pixels x LEFT JOIN dashboards d ON d.id = x.dash_id WHERE x.numero = ? AND x.id IS NOT ?', numero, atual?.id ?? null);
  if (igual) throw new Recusa(`Esse pixel já está cadastrado${igual.dash ? ` em ${igual.dash}` : ''}. Cada pixel fica em um lugar só.`);
  let dash = atual?.dash_id ?? null;
  if ('dash_id' in d) {
    dash = d.dash_id ? String(d.dash_id) : null;
    if (dash && !(await uma(db, 'SELECT id FROM dashboards WHERE id = ?', dash))) throw new Recusa('Essa dashboard não existe mais.');
  }
  // A soma de tudo não tem pixel: ele receberia as vendas de todas as ofertas misturadas. Só vale enquanto não há dashboard de oferta.
  if (!dash && await uma(db, 'SELECT id FROM dashboards LIMIT 1')) throw new Recusa('Diga de qual oferta é este pixel. Sem isso, ele misturaria as vendas de todas.');
  const acesso = String(d.acesso ?? '').trim();
  if (acesso && !/^[\w|-]{40,600}$/.test(acesso)) throw new Recusa('Cole o código de acesso inteiro, sem espaços.');
  const perfil = 'perfil_id' in d ? (await uma(db, 'SELECT id FROM perfis WHERE id = ?', Number(d.perfil_id) || 0))?.id ?? null : atual?.perfil_id ?? null;
  const linha = {
    nome: String(d.nome ?? atual?.nome ?? '').trim().slice(0, 60) || 'Pixel ' + numero.slice(-4), numero, acesso: acesso ? await trancar(env, acesso) : atual?.acesso ?? null, perfil_id: perfil, dash_id: dash,
    navegador: Number(typeof d.navegador === 'boolean' ? d.navegador : atual?.navegador ?? 1), livre: Number(typeof d.livre === 'boolean' ? d.livre : atual?.livre ?? 0),
    eventos: JSON.stringify(Array.isArray(d.eventos) ? Object.keys(EVENTOS).filter((e) => d.eventos.includes(e)) : atual?.eventos ?? PADRAO), valor: (d.valor ?? atual?.valor) === 'liquido' ? 'liquido' : 'bruto',
    produtos: JSON.stringify(Array.isArray(d.produtos) ? d.produtos.map(String).slice(0, 100) : atual?.produtos ?? []), teste: 'teste' in d ? String(d.teste ?? '').trim().slice(0, 40) || null : atual?.teste ?? null,
  };
  if (!atual) {
    const nova = { ...linha, modo: 'ensaio', desde: agora };
    return (await uma(db, `INSERT INTO pixels (${Object.keys(nova).join(', ')}) VALUES (${Object.keys(nova).map(() => '?').join(', ')}) RETURNING id`, ...Object.values(nova))).id;
  }
  await rodar(db, `UPDATE pixels SET ${Object.keys(linha).map((c) => c + ' = ?').join(', ')} WHERE id = ?`, ...Object.values(linha), atual.id);
  // Trocou o número ou a oferta: o que estava na fila era para o pixel de antes. Trocou só o acesso: tenta de novo o que ficou parado.
  if (numero !== atual.numero || dash !== atual.dash_id) await fecharFila(db, atual.id);
  else if (acesso || perfil !== atual.perfil_id) await rodar(db, "UPDATE pixel_eventos SET quando = ? WHERE pixel_id = ? AND situacao = 'esperando' AND tentativas > 0", agora, atual.id);
  return atual.id;
}

const fecharFila = (db, id) => rodar(db, "UPDATE pixel_eventos SET situacao = 'travado', motivo = 'modo', quando = NULL WHERE pixel_id = ? AND situacao = 'esperando'", id);

// Mudar de modo começa do zero: nada do que foi ensaiado ou ficou esperando é mandado depois.
export async function mudarModo(env, { id, modo, confirmado }, agora) {
  const x = await umPixel(env.DB, id);
  if (!['desligado', 'ensaio', 'ligado'].includes(modo)) throw new Recusa('Escolha desligado, ensaio ou ligado.');
  if (modo === x.modo) return;
  if (modo === 'ligado') {
    if (confirmado !== true) throw new Recusa('Confirme que a outra ferramenta já foi desligada deste pixel.', 409);
    if (!x.eventos.length) throw new Recusa('Escolha o que este pixel vai mandar.');
    if (!(await acessoDoPixel(env, x))) throw new Recusa('Falta o código de acesso do pixel.');
  }
  await rodar(env.DB, 'UPDATE pixels SET modo = ?, desde = ? WHERE id = ?', modo, agora, x.id);
  await fecharFila(env.DB, x.id);
}

export const apagarPixel = (db, id) => db.batch(['pixel_eventos WHERE pixel_id', 'pixel_dia WHERE pixel_id', 'pixels WHERE id'].map((t) => db.prepare(`DELETE FROM ${t} = ?`).bind(Number(id) || 0)));
