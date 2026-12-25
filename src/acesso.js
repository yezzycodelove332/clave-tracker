// Quem entra no painel. A senha é uma só, criada num link que vale uma vez. No banco fica um resumo dela, feito com o segredo
// que mora fora do banco: quem levar só o banco não consegue nem testar senhas. Trocar a senha derruba as sessões abertas.
import { lerAjuste, rodar, uma } from './banco.js';
import { cifra } from './pessoa.js';
import { Recusa } from './recusa.js';
import { hex } from './texto.js';

const texto = new TextEncoder();
const DURACAO = 30 * 864e5;
const MINIMO = 8;

async function assinar(segredo, mensagem) {
  const chave = await crypto.subtle.importKey('raw', texto.encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', chave, texto.encode(mensagem)));
}

// Compara as assinaturas, não os textos, para o tempo de resposta não dar pista.
async function iguais(a, b) {
  const sal = crypto.randomUUID();
  const [x, y] = await Promise.all([assinar(sal, String(a)), assinar(sal, String(b))]);
  let diferenca = 0;
  for (let i = 0; i < x.length; i++) diferenca |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diferenca === 0;
}

// ---------- Senha ----------
const resumir = (env, sal, senha) => assinar(env.SEGREDO, `senha:${sal}:${senha.normalize('NFC')}`);
// 'sal.resumo', ou null enquanto ela não foi criada.
export const lerSenha = async (env) => (env.SEGREDO ? lerAjuste(env.DB, 'senha') : null);
export async function senhaCerta(env, guardada, senha) {
  const [sal, certo] = guardada.split('.');
  return iguais(certo, await resumir(env, sal, String(senha ?? '')));
}

// Do link, o banco só tem 'resumo do código.prazo'. Devolve a senha guardada, ou null quando o link não vale mais.
export async function criarSenha(env, { codigo, senha }, agora) {
  const convite = env.SEGREDO ? await lerAjuste(env.DB, 'convite') : null;
  const [certo, prazo] = convite?.split('.') ?? [];
  if (!(Number(prazo) > agora) || !(await iguais(certo, await cifra(String(codigo))))) return null;
  if (typeof senha !== 'string' || [...senha].length < MINIMO) throw new Recusa(`Use pelo menos ${MINIMO} letras ou números.`);
  if (senha !== senha.trim()) throw new Recusa('Tire o espaço do começo ou do fim da senha.');
  const sal = hex(crypto.getRandomValues(new Uint8Array(16)));
  const nova = `${sal}.${await resumir(env, sal, senha)}`;
  // Guardar e gastar o link é uma gravação só: dois pedidos ao mesmo tempo não criam duas senhas.
  const [gravou] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO ajustes (chave, valor) SELECT 'senha', ?1 FROM ajustes WHERE chave = 'convite' AND valor = ?2
      ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor`).bind(nova, convite),
    env.DB.prepare("DELETE FROM ajustes WHERE chave = 'convite' AND valor = ?").bind(convite)]);
  return gravou.meta.changes ? nova : null;
}

// ---------- Sessão ----------
const assinarSessao = (env, guardada, ate) => assinar(`${env.SEGREDO}.${guardada}`, 'sessao:' + ate);
export async function criarSessao(env, guardada, agora, seguro) {
  const ate = agora + DURACAO;
  return `clave=${ate}.${await assinarSessao(env, guardada, ate)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${DURACAO / 1000}${seguro ? '; Secure' : ''}`;
}
export async function sessaoValida(pedido, env, guardada, agora) {
  const [, ate, assinatura] = /(?:^|;\s*)clave=(\d{10,16})\.([0-9a-f]{64})(?:;|$)/.exec(pedido.headers.get('cookie') ?? '') ?? [];
  if (!ate || Number(ate) < agora) return false;
  return iguais(assinatura, await assinarSessao(env, guardada, ate));
}

export async function podeTentar(db, ip, agora) {
  return (await uma(db, 'SELECT COUNT(*) AS n FROM tentativas WHERE ip = ? AND em > ?', ip, agora - 15 * 60e3)).n < 8;
}
export const anotarFalha = (db, ip, agora) => rodar(db, 'INSERT INTO tentativas (ip, em) VALUES (?, ?)', ip, agora);
