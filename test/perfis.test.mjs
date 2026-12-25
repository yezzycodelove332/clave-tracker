// Botão do Facebook: ida, volta, contas novas e o que não pode passar.
import assert from 'node:assert/strict';
import test from 'node:test';
import { preparar, rodar, uma } from '../src/banco.js';
import { AGORA, ambiente, conta, novo, TOKEN } from './apoio.mjs';

const CHAVE = 'ab'.repeat(16);
const DIA = 864e5;
// Uma Meta de mentira. contas: o que o perfil enxerga. liberou: as permissões que a pessoa deixou marcadas.
async function comFacebook({ contas = [], liberou = ['ads_read', 'ads_management'], pessoa = '55', prazo = 60 * 86400, ...extra } = {}) {
  const meta = { contas, liberou, pessoa, prazo, pedidos: [] };
  const responder = (o, status = 200) => ({ ok: status < 400, status, json: async () => o });
  const a = await ambiente({ BUSCAR: async (endereco, op = {}) => {
    const [u, corpo, quem] = [new URL(endereco), Object.fromEntries(new URLSearchParams(op.body)), op.headers?.Authorization?.slice(7)];
    meta.pedidos.push({ endereco, corpo, quem });
    const id = u.pathname.split('/').at(-1);
    if (id === 'access_token') {
      if (corpo.client_secret !== CHAVE) return responder({ error: { code: 1, message: 'Error validating client secret.' } }, 400);
      if (corpo.code === 'usado') return responder({ error: { code: 100, message: 'This authorization code has been used.' } }, 400);
      return responder({ access_token: { client_credentials: 'do-app', fb_exchange_token: 'EAAlongo' + meta.pedidos.length }[corpo.grant_type] ?? 'EAAcurto', expires_in: corpo.grant_type === 'fb_exchange_token' ? meta.prazo : 5000 });
    }
    if (id === 'app') return responder({ id: '911000000000001', name: 'App do acesso principal' });
    if (id === 'me') return responder({ id: meta.pessoa, name: 'Perfil B' });
    if (id === 'permissions') return responder({ data: ['ads_read', 'ads_management'].map((permission) => ({ permission, status: meta.liberou.includes(permission) ? 'granted' : 'declined' })) });
    if (id === 'adaccounts') return responder({ data: meta.contas.map((n) => ({ account_id: n, name: 'Conta ' + n, currency: 'BRL', account_status: 1 })) });
    if (id === 'businesses') return responder({ data: [] });
    return responder({ name: 'Meu app' });
  }, ...extra });
  const ligar = () => a.mandar('facebook/app', { id: '911000000000001', segredo: CHAVE });
  const ir = async (o) => new URL((await a.mandar('facebook/ida', {}, o)).endereco);
  const voltar = async (mais = {}, o) => a.post('facebook/volta', { codigo: 'certo', estado: (await ir()).searchParams.get('state'), ...mais }, {}, o);
  return { ...a, meta, ligar, ir, voltar };
}
const dono = async (a, id) => { const c = await uma(a.db, 'SELECT ativa, perfil_id, erro FROM contas WHERE id = ?', id); return c && [c.ativa, c.perfil_id, c.erro]; };

test('ligar o app: confere o par na Meta antes de guardar, e a chave não volta para a tela', async () => {
  const a = await comFacebook();
  assert.deepEqual(await a.pegar('facebook'), { app: { id: '911000000000001', nome: 'App do acesso principal' }, volta: 'https://clave.test/' }, 'o número já vem preenchido');
  for (const [id, segredo] of [['', CHAVE], ['abc', CHAVE], ['911000000000001', 'curta'], ['911000000000001', 'cd'.repeat(16)]]) assert.equal((await a.post('facebook/app', { id, segredo })).status, 400);
  assert.equal((await a.pegar('contas')).facebook, null);
  assert.equal((await a.post('facebook/ida', {})).status, 400, 'sem app não tem para onde ir');
  await a.ligar();
  assert.deepEqual((await a.pegar('contas')).facebook, { id: '911000000000001', nome: 'Meu app' });
  assert.ok(!(await uma(a.db, "SELECT valor FROM ajustes WHERE chave = 'facebook'")).valor.includes(CHAVE), 'cifrada no banco');
  for (const c of ['facebook', 'contas', 'inicio']) assert.doesNotMatch(await (await a.get(c)).text(), new RegExp(`segredo|${CHAVE}|${TOKEN}`));
});

test('ir e voltar: guarda o acesso longo, cifrado, com o prazo, e traz as contas', async () => {
  const a = await comFacebook({ contas: ['1', '2', '3', '4'] });
  await a.ligar();
  await conta(a.db, '1'); // já funciona com o acesso principal
  await conta(a.db, '2', 'Dois', { ativa: 0 });
  await conta(a.db, '3', 'Três', { erro: 'Sem permissão nesta conta.' });
  await conta(a.db, '9', 'De fora', { ativa: 0 });
  const ida = await a.ir();
  assert.equal(ida.origin + ida.pathname, 'https://www.facebook.com/v26.0/dialog/oauth');
  const { state, ...resto } = Object.fromEntries(ida.searchParams);
  assert.match(state, /^[0-9a-f]{48}$/);
  assert.deepEqual(resto, { client_id: '911000000000001', redirect_uri: 'https://clave.test/', response_type: 'code', scope: 'ads_read,ads_management,business_management', auth_type: 'rerequest' });
  a.meta.pedidos.length = 0;
  const { id, ...r } = await a.mandar('facebook/volta', { codigo: 'certo', estado: state });
  assert.deepEqual(r, { nome: 'Perfil B', achadas: 4, novas: 1 });
  const [codigo, longo] = a.meta.pedidos.map((p) => p.corpo);
  assert.deepEqual([codigo.code, codigo.redirect_uri, longo.fb_exchange_token], ['certo', 'https://clave.test/', 'EAAcurto'], 'o endereço de volta é igual ao da ida');
  for (const p of a.meta.pedidos) assert.doesNotMatch(p.endereco, new RegExp(`${CHAVE}|certo|EAA`), 'nada de segredo no endereço');
  assert.ok(a.meta.pedidos.slice(2).every((p) => p.quem === 'EAAlongo2'), 'só o acesso longo é usado');
  const p = await uma(a.db, 'SELECT * FROM perfis');
  assert.equal(p.vence_em, AGORA + 60 * DIA);
  assert.ok(!p.acesso.includes('EAA'));
  assert.deepEqual((await a.pegar('contas')).perfis, [{ id, nome: 'Perfil B', criado_em: AGORA, vence_em: AGORA + 60 * DIA, ve: ['1', '2', '3', '4'] }], 'inclusive a conta que outro acesso lê');
  assert.deepEqual([await dono(a, '1'), await dono(a, '2'), await dono(a, '3'), await dono(a, '4'), await dono(a, '9')], [[1, null, null], [0, id, null], [1, id, null], [0, id, null], [0, null, null]]);
  assert.deepEqual((await a.pegar('inicio')).contas.filter((c) => c.perfil_id).map((c) => [c.id, c.perfil, c.vence_em]), [['3', 'Perfil B', AGORA + 60 * DIA], ['4', 'Perfil B', AGORA + 60 * DIA], ['2', 'Perfil B', AGORA + 60 * DIA]]);
});

test('o pedido de ida vale uma vez, por dez minutos, e só com o código que saiu daqui', async () => {
  const a = await comFacebook({ contas: ['1'] });
  await a.ligar();
  const nada = async () => assert.equal(await uma(a.db, 'SELECT 1 FROM perfis'), null);
  assert.equal((await a.post('facebook/volta', { codigo: 'certo', estado: 'x' })).status, 400, 'ninguém pediu');
  assert.equal((await a.post('facebook/volta', { codigo: 'certo' })).status, 400);
  assert.equal((await a.voltar({ estado: 'de-outra-pessoa' })).status, 400);
  assert.equal((await a.voltar({ estado: undefined })).status, 400);
  assert.equal((await a.voltar({}, { agora: AGORA + 11 * 60e3 })).status, 400, 'venceu');
  assert.equal((await a.voltar({ codigo: 'usado' })).status, 502);
  await nada();
  const estado = (await a.ir()).searchParams.get('state');
  await a.mandar('facebook/volta', { codigo: 'certo', estado });
  assert.equal((await a.post('facebook/volta', { codigo: 'certo', estado })).status, 400, 'segunda vez não vale');
  assert.equal((await uma(a.db, 'SELECT COUNT(*) AS n FROM perfis')).n, 1);
});

test('sem a permissão de ler anúncios, ou com a chave do app trocada, nada é guardado', async () => {
  const a = await comFacebook({ contas: ['1'], liberou: ['ads_management'] });
  await a.ligar();
  const r = await a.voltar();
  assert.deepEqual([r.status, /deixe tudo marcado/.test((await r.json()).erro)], [400, true]);
  a.env.SEGREDO = 'trocado';
  assert.equal((await a.voltar()).status, 400);
  assert.equal(await uma(a.db, 'SELECT 1 FROM perfis'), null);
});

test('conectar de novo renova o mesmo perfil; outra pessoa vira outro perfil', async () => {
  const a = await comFacebook({ contas: ['1'] });
  await a.ligar();
  await a.voltar();
  await rodar(a.db, "UPDATE perfis SET nome = 'Meu nome'");
  await a.mandar('contas', { id: '1', ativa: true });
  await rodar(a.db, "UPDATE contas SET erro = 'O acesso à Meta venceu ou foi trocado.'");
  const antes = await uma(a.db, 'SELECT * FROM perfis');
  a.meta.prazo = 0; // acesso que não vence
  const r = await (await a.voltar()).json();
  const depois = await uma(a.db, 'SELECT * FROM perfis');
  assert.deepEqual([r.id, r.nome, r.novas, depois.vence_em], [antes.id, 'Perfil B', 0, null].map((v, i) => (i === 1 ? 'Meu nome' : v)));
  assert.notEqual(depois.acesso, antes.acesso);
  assert.deepEqual(await dono(a, '1'), [1, antes.id, null], 'o erro antigo sai');
  a.meta.pessoa = '56';
  a.meta.contas = ['1', '7'];
  const outro = await (await a.voltar()).json();
  assert.notEqual(outro.id, antes.id);
  assert.deepEqual([await dono(a, '1'), await dono(a, '7')], [[1, antes.id, null], [0, outro.id, null]], 'conta que já tem perfil fica com ele');
  a.meta.contas.push('8');
  assert.deepEqual(await a.mandar('contas/buscar', { perfil: outro.id }), { achadas: 3, novas: 1 });
  assert.deepEqual(await dono(a, '8'), [0, outro.id, null]);
  assert.equal((await a.post('contas/buscar', { perfil: 99 })).status, 404);
});

test('o que cada perfil enxerga: a busca inteira refaz a lista, e a conta posta pelo número só soma', async () => {
  const a = await comFacebook({ contas: ['1', '2'] });
  await a.ligar();
  const { id } = await (await a.voltar()).json();
  const ve = async () => (await a.pegar('contas')).perfis[0].ve;
  assert.deepEqual(await ve(), ['1', '2']);
  a.env.BUSCAR = ((real) => async (u, op) => (/act_9\?/.test(u) ? { ok: true, status: 200, json: async () => ({ account_id: '9', name: 'De fora', currency: 'BRL', account_status: 1 }) } : real(u, op)))(a.env.BUSCAR);
  await a.mandar('contas/buscar', { perfil: id, id: 'act_9' });
  assert.deepEqual(await ve(), ['1', '2', '9']);
  a.meta.contas = ['2', '3'];
  await a.mandar('contas/buscar', { perfil: id });
  assert.deepEqual(await ve(), ['2', '3'], 'a conta que a Meta não mostra mais sai');
});

test('perfil por dashboard: entra na que estava aberta, é usado em outra sem entrar de novo e sai de uma sem mexer nas demais', async () => {
  const a = await comFacebook({ contas: ['1', '2', '3'] });
  await a.ligar();
  await conta(a.db, '5'); // do acesso principal
  const [um, dois] = [(await a.mandar('dashboards', { nome: 'Um', contas: ['5'] })).id, (await a.mandar('dashboards', { nome: 'Dois' })).id];
  const de = async () => Object.fromEntries((await a.pegar('dashboards')).dashboards.map((d) => [d.id, [d.perfis, d.contas]]));
  const entrar = async (dash) => { const { endereco } = await a.mandar('facebook/ida', { dash }); return a.mandar('facebook/volta', { codigo: 'certo', estado: new URL(endereco).searchParams.get('state') }); };
  const { id } = await entrar(um);
  assert.deepEqual(await de(), { um: [[id], ['5']], dois: [[], []] }, 'só na dashboard de onde a pessoa saiu, e sem ligar conta nenhuma');
  await entrar(um);
  assert.deepEqual((await de()).um[0], [id], 'entrar de novo não repete');
  await a.mandar('perfis/dash', { id, dash: dois, nela: true });
  await a.mandar('contas', { ids: ['1', '2'], dash: um, nela: true });
  await a.mandar('contas', { ids: ['1'], dash: dois, nela: true });
  a.meta.pessoa = '56'; a.meta.contas = ['2'];
  const outro = await entrar(um);
  await a.mandar('perfis/dash', { id, dash: um, nela: false });
  assert.deepEqual(await de(), { um: [[outro.id], ['5', '2']], dois: [[id], ['1']] }, 'fica a conta de outro acesso e a que o outro perfil também vê');
  assert.equal((await a.pegar('contas')).perfis.length, 2, 'sair da dashboard não apaga o perfil');
  assert.deepEqual([(await a.post('perfis/dash', { id: 99, dash: um, nela: true })).status, (await a.post('perfis/dash', { id, dash: 'x', nela: true })).status], [404, 404]);
  await entrar('nao-existe');
  assert.deepEqual((await de()).um[0], [outro.id], 'dashboard que não existe: o perfil fica só na Geral');
  await a.mandar('perfis/apagar', { id });
  assert.deepEqual(await de(), { um: [[outro.id], ['5']], dois: [[], []] }, 'apagado, sai de todas, com as contas que só ele abria e que nunca foram lidas');
});

test('conta escolhida na tela de dashboards traz junto o perfil que a lê', async () => {
  const a = await comFacebook({ contas: ['1', '2'] });
  await a.ligar();
  const { id } = await (await a.voltar()).json();
  await conta(a.db, '5');
  const criar = async (nome, contas) => { const d = await a.mandar('dashboards', { nome, contas }); return (await a.pegar('dashboards')).dashboards.find((x) => x.id === d.id).perfis; };
  assert.deepEqual([await criar('Com', ['1', '5']), await criar('Sem', ['5'])], [[id], []]);
  // A outra pessoa também vê a conta 1, e já está ligada: o primeiro perfil não entra sozinho.
  a.meta.pessoa = '56';
  const dois = await a.mandar('dashboards', { nome: 'Dois' });
  const { endereco } = await a.mandar('facebook/ida', { dash: dois.id });
  const outro = await a.mandar('facebook/volta', { codigo: 'certo', estado: new URL(endereco).searchParams.get('state') });
  await a.mandar('dashboards', { id: dois.id, nome: 'Dois', contas: ['1'] });
  assert.deepEqual((await a.pegar('dashboards')).dashboards.find((x) => x.id === dois.id).perfis, [outro.id]);
});

test('sem o acesso principal, o perfil assume até a conta que estava ligada', async () => {
  const a = await comFacebook({ contas: ['1'], META_TOKEN: null });
  assert.equal((await a.pegar('facebook')).app, null);
  await conta(a.db, '1');
  await a.ligar();
  const { id } = await (await a.voltar()).json();
  assert.deepEqual(await dono(a, '1'), [1, id, null]);
});

test('duas chamadas ao mesmo tempo atualizam as tabelas sem uma derrubar a outra', async () => {
  const db = await novo();
  for (const c of ['pessoa', 'vence_em', 've']) await rodar(db, 'ALTER TABLE perfis DROP COLUMN ' + c);
  await rodar(db, 'ALTER TABLE dashboards DROP COLUMN perfis');
  await rodar(db, "UPDATE ajustes SET valor = '1' WHERE chave = 'esquema'");
  // As duas leem a versão antiga antes de qualquer uma mudar.
  const esperando = [];
  const junto = () => {
    let primeira = true;
    return { ...db, batch: async (l) => {
      const r = await db.batch(l);
      if (primeira) { primeira = false; await new Promise((ok) => { if (esperando.push(ok) === 2) esperando.forEach((f) => f()); }); }
      return r;
    } };
  };
  await Promise.all([preparar(junto()), preparar(junto())]);
  assert.equal((await uma(db, "SELECT valor FROM ajustes WHERE chave = 'esquema'")).valor, '3');
  await uma(db, 'SELECT pessoa, vence_em, ve FROM perfis');
  await uma(db, 'SELECT perfis FROM dashboards');
});
