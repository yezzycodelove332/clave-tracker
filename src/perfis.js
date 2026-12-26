// Perfis da Meta: quem dá acesso às contas de anúncio. Entram pelo botão do Facebook ou por um código colado.
import { deJson, gravarVarias, lerAjuste, linhas, rodar, salvarAjuste, uma } from './banco.js';
import { abrir, trancar } from './cofre.js';
import { aplicar, dashboards } from './dashboards.js';
import { BASE, buscarContas, consultar, ErroMeta } from './meta.js';
import { Recusa } from './recusa.js';
import { hex } from './texto.js';
import { limpar } from './utm.js';

const PEDIDAS = ['ads_read', 'ads_management', 'business_management'];
const PRAZO = 10 * 60e3; // para ir ao Facebook e voltar
const CURTO = 7 * 864e5; // acesso que dura menos que isto pararia de ler as contas logo

// Conta que já existe não muda de dono. Devolve quantas são novas. inteira: a busca trouxe tudo que o perfil vê; sem ela, a lista dele só cresce.
export async function guardarContas(db, achadas, perfil = null, inteira = true) {
  const antes = (await uma(db, 'SELECT COUNT(*) AS n FROM contas')).n;
  await gravarVarias(db, 'contas', ['id'], ['id', 'nome', 'moeda', 'situacao', 'perfil_id'], achadas.map((c) => ({ ...c, perfil_id: perfil })), { soNovas: true });
  if (perfil) await rodar(db, `UPDATE perfis SET ve = (SELECT json_group_array(value) FROM (SELECT value FROM json_each(?1) UNION SELECT value FROM json_each(CASE WHEN ?2 THEN '[]' ELSE COALESCE(ve, '[]') END))) WHERE id = ?3`,
    JSON.stringify(achadas.map((c) => c.id)), Number(inteira), perfil);
  return (await uma(db, 'SELECT COUNT(*) AS n FROM contas')).n - antes;
}

// Cada dashboard tem os perfis dela. O acesso é guardado uma vez só: aqui ele entra ou sai de uma dashboard, sem mexer nas outras.
export async function usarPerfil(db, { id, dash, nela }) {
  const [lista, todas] = await Promise.all([linhas(db, 'SELECT id, ve FROM perfis'), dashboards(db)]);
  const [p, d] = [lista.find((x) => x.id === Number(id)), todas.find((x) => x.id === dash)];
  if (!p || !d) throw new Recusa(p ? 'Essa dashboard não existe mais.' : 'Esse perfil não existe mais.', 404);
  const outros = d.perfis.filter((x) => x !== p.id);
  if (nela) { await rodar(db, 'UPDATE dashboards SET perfis = ? WHERE id = ?', JSON.stringify([...outros, p.id]), d.id); return; }
  // Quem sai leva as contas que são lidas por ele, menos as que outro perfil desta dashboard também enxerga.
  const ficam = new Set(lista.filter((x) => outros.includes(x.id)).flatMap((x) => deJson(x.ve, [])));
  const dele = new Set((await linhas(db, 'SELECT id FROM contas WHERE perfil_id = ?', p.id)).map((c) => c.id));
  await rodar(db, 'UPDATE dashboards SET perfis = ?, contas = ? WHERE id = ?', JSON.stringify(outros), JSON.stringify(d.contas.filter((c) => !dele.has(c) || ficam.has(c))), d.id);
  await aplicar(db);
}

// A mesma pessoa de novo renova o perfil dela, em vez de criar outro. dash: a dashboard de onde ela entrou.
export async function guardarPerfil(env, acesso, { nome = null, vence_em = null, dash = null }, agora) {
  const db = env.DB;
  const quem = await consultar(acesso, 'me', { fields: 'id,name' }, env.BUSCAR);
  const perfil = await uma(db, `INSERT INTO perfis (id, nome, acesso, pessoa, vence_em, criado_em) VALUES ((SELECT id FROM perfis WHERE pessoa = ?3), ?1, ?2, ?3, ?4, ?5)
    ON CONFLICT (id) DO UPDATE SET nome = COALESCE(?6, nome), acesso = excluded.acesso, vence_em = excluded.vence_em RETURNING id, nome`,
  limpar(nome, 60) ?? limpar(quem.name, 60) ?? 'Perfil', await trancar(env, acesso), String(quem.id), vence_em, agora, limpar(nome, 60));
  await rodar(db, 'UPDATE contas SET erro = NULL WHERE perfil_id = ?', perfil.id);
  const achadas = await buscarContas(acesso, env.BUSCAR);
  const novas = await guardarContas(db, achadas, perfil.id);
  // Conta sem perfil que está desligada ou com erro passa a ser lida por este. A que já funciona fica como está.
  await rodar(db, `UPDATE contas SET perfil_id = ?1, erro = NULL WHERE perfil_id IS NULL AND (ativa = 0 OR erro IS NOT NULL OR ?3) AND id IN (SELECT value FROM json_each(?2))`,
    perfil.id, JSON.stringify(achadas.map((c) => c.id)), Number(!env.META_TOKEN));
  if (dash) await usarPerfil(db, { id: perfil.id, dash, nela: true });
  return { ...perfil, achadas: achadas.length, novas };
}

// ---------- Botão do Facebook ----------
// O app é do dono do painel, na Meta. A chave dele fica cifrada e nunca volta para a tela.
const lerApp = async (db) => deJson(await lerAjuste(db, 'facebook'), null);
export const appDoFacebook = async (db) => { const a = await lerApp(db); return a && { id: a.id, nome: a.nome }; };

// O app que gerou o acesso principal é o candidato natural: o número dele já vem preenchido.
export async function sugerirApp(env) {
  return await appDoFacebook(env.DB) ?? (env.META_TOKEN ? appDe(env, env.META_TOKEN) : null);
}
async function appDe(env, acesso) {
  const a = await consultar(acesso, 'app', { fields: 'id,name' }, env.BUSCAR).catch(() => ({}));
  return a.id ? { id: String(a.id), nome: limpar(a.name, 60) } : null;
}
function numeroDoApp(v) {
  const numero = String(v ?? '').trim();
  if (!/^\d{8,20}$/.test(numero)) throw new Recusa('O número do app só tem algarismos.');
  return numero;
}

// Tudo vai no corpo, e não no endereço: chave e código não aparecem em registro nenhum.
async function trocar(env, dados) {
  const r = await (env.BUSCAR ?? fetch)(BASE + 'oauth/access_token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(dados).toString() });
  const c = await r.json().catch(() => ({}));
  if (r.ok && c.access_token) return c;
  if ([1, 101].includes(c.error?.code)) throw new Recusa('O Facebook não aceitou o número ou a chave do app. Confira os dois.');
  throw new ErroMeta(`O Facebook não confirmou a entrada (${c.error?.code ?? r.status}). Tente de novo.`, 'outro');
}

export async function guardarApp(env, { id, segredo }) {
  const [numero, chave] = [numeroDoApp(id), String(segredo ?? '').trim()];
  if (!/^[0-9a-f]{32}$/i.test(chave)) throw new Recusa('A chave secreta tem 32 letras e números. Copie ela inteira.');
  const { access_token: doApp } = await trocar(env, { client_id: numero, client_secret: chave, grant_type: 'client_credentials' }); // par errado para aqui
  const { name } = await consultar(doApp, numero, { fields: 'name' }, env.BUSCAR).catch(() => ({}));
  await salvarAjuste(env.DB, 'facebook', JSON.stringify({ id: numero, nome: limpar(name, 60) ?? 'App', segredo: await trancar(env, chave) }));
}

// estado: um código sorteado que vai e volta. Sem ele, um link de outra pessoa poderia ligar o perfil dela no seu painel.
// prova: no lugar da chave do app. Vai só o resumo dela na ida; na volta, quem mostra a original é quem pediu (PKCE).
const sortear = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const resumir = async (t) => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

// Null: o painel ainda não sabe qual é o app. O número digitado só fica guardado depois de uma entrada que deu certo.
export async function irAoFacebook(env, origem, agora, { app: digitado = null, dash = null } = {}) {
  const numero = digitado ? numeroDoApp(digitado) : null;
  const guardado = await lerApp(env.DB);
  const app = numero && numero !== guardado?.id ? { id: numero } : guardado ?? await sugerirApp(env);
  if (!app) return null;
  const [estado, prova] = [sortear(24), app.segredo ? null : sortear(32)];
  await salvarAjuste(env.DB, 'facebook_ida', JSON.stringify({ estado, ate: agora + PRAZO, dash, app: app.id, prova }));
  return `https://www.facebook.com/${BASE.split('/')[3]}/dialog/oauth?` + new URLSearchParams({ client_id: app.id, redirect_uri: origem + '/', state: estado, response_type: 'code', scope: [...(prova ? ['openid'] : []), ...PEDIDAS].join(','), auth_type: 'rerequest',
    ...(prova ? { code_challenge: await resumir(prova), code_challenge_method: 'S256', nonce: sortear(16) } : {}) });
}

// falta: 'chave' quando a Meta não aceita sem ela, ou só libera por pouco tempo.
export async function voltarDoFacebook(env, { codigo, estado }, origem, agora) {
  // O pedido vale uma vez só: sai do banco antes de qualquer outra coisa.
  const ida = deJson((await uma(env.DB, "DELETE FROM ajustes WHERE chave = 'facebook_ida' RETURNING valor"))?.valor, null);
  if (!ida || ida.estado !== estado || ida.ate < agora) throw new Recusa('Esse pedido venceu. Clique em Adicionar perfil de novo.');
  const app = await lerApp(env.DB);
  const segredo = ida.prova ? null : app && await abrir(env, app.segredo);
  if (!ida.prova && !segredo) throw new Recusa('Falta a chave do app do Facebook.');
  const doApp = { client_id: ida.app, ...(ida.prova ? { code_verifier: ida.prova } : { client_secret: segredo }) };
  let dado = await trocar(env, { ...doApp, redirect_uri: origem + '/', code: String(codigo ?? '') }).catch((e) => { if (ida.prova && e instanceof Recusa) return null; throw e; });
  if (segredo) dado = await trocar(env, { ...doApp, grant_type: 'fb_exchange_token', fb_exchange_token: dado.access_token }); // vale uns 60 dias
  const vence_em = dado?.expires_in > 0 ? agora + dado.expires_in * 1000 : null;
  if (!dado || (ida.prova && vence_em && vence_em - agora < CURTO)) return { falta: 'chave', app: ida.app, ate: vence_em };
  const dadas = ((await consultar(dado.access_token, 'me/permissions', {}, env.BUSCAR)).data ?? []).filter((p) => p.status === 'granted').map((p) => p.permission);
  if (!dadas.includes('ads_read')) throw new Recusa('O Facebook não liberou a leitura dos anúncios. Clique em Adicionar perfil de novo e deixe tudo marcado.');
  if (app?.id !== ida.app) await salvarAjuste(env.DB, 'facebook', JSON.stringify({ id: ida.app, nome: (await appDe(env, dado.access_token))?.nome ?? null }));
  return guardarPerfil(env, dado.access_token, { vence_em, dash: ida.dash }, agora);
}
