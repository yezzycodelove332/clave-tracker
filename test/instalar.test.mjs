// O instalador, contra uma Cloudflare de mentira: nada sai deste computador.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { comandar, novoConvite, PERMISSOES, preencher } from '../nuvem.mjs';

const MIN = 60e3;
const recusa = (codigo, texto = 'recusado') => { throw Object.assign(new Error(`A Cloudflare recusou (${codigo}): ${texto}`), { codigo }); };

// Uma conta nova da Cloudflare. mais: o que muda nela antes de instalar.
function cloudflare(mais = {}) {
  const n = {
    contas: [{ id: 'conta1', nome: 'Conta da pessoa' }], entrou: true, completo: true, subdominio: null, tomados: ['tomado'], recusaNome: null, bancos: [], programas: {}, semSenha: true,
    acende: 0, publica: { certo: true, recado: '' }, baixado: true, instalacao: {}, relogio: 1000, // acende: minutos até o endereço novo existir
    dito: [], abertos: [], pedidos: [], entradas: 0, visitas: [], publicacoes: [], ...mais };
  const rotas = [
    ['GET', /^\/workers\/subdomain$/, () => (n.subdominio ? { subdomain: n.subdominio } : recusa(10007))],
    ['GET', /^\/workers\/subdomains\/(.+)$/, (nome) => recusa(n.tomados.includes(nome) ? 10031 : 10032)],
    ['PUT', /^\/workers\/subdomain$/, (_, c) => { if (n.recusaNome) recusa(n.recusaNome); n.subdominio = c.subdomain; return c; }],
    ['GET', /^\/d1\/database\?name=clave-tracker$/, () => n.bancos],
    ['POST', /^\/d1\/database$/, (_, c) => { const b = { uuid: 'banco' + (n.bancos.length + 1), ...c }; n.bancos.push(b); return b; }],
    ['POST', /^\/d1\/database\/(.+)\/query$/, (banco, c) => { n.convite = { banco, sql: c.sql }; return []; }],
    ['GET', /^\/workers\/scripts$/, () => Object.keys(n.programas).map((id) => ({ id }))],
    ['GET', /^\/workers\/scripts\/(.+)\/settings$/, (p) => ({ bindings: n.programas[p].ligacoes })],
    ['GET', /^\/workers\/scripts\/(.+)\/secrets$/, (p) => Object.keys(n.programas[p].segredos).map((name) => ({ name }))],
    ['PUT', /^\/workers\/scripts\/(.+)\/secrets$/, (p, c) => { n.programas[p].segredos[c.name] = c.text; return c; }],
  ];
  n.m = {
    async api(metodo, caminho, corpo) {
      const resto = caminho.replace(/^\/accounts\/(\w+)/, (_, c) => { assert.ok(n.contas.some((x) => x.id === c), 'conta de quem entrou'); n.conta = c; return ''; });
      n.pedidos.push(`${metodo} ${resto}`);
      for (const [m, qual, fazer] of rotas) { const achou = m === metodo && qual.exec(resto); if (achou) return fazer(achou[1], corpo); }
      return assert.fail(`pedido que ninguém esperava: ${metodo} ${resto}`);
    },
    existe: async (host) => { assert.match(host, /^[\w-]+\.[\w-]+\.workers\.dev$/); return n.acende === null ? null : n.relogio >= 1000 + n.acende * MIN; },
    esperar: async (ms) => { n.relogio += ms; }, agora: () => n.relogio,
    dizer: (t) => n.dito.push(t), abrir: (l) => n.abertos.push(l),
    ler: () => n.instalacao, anotar: (x) => Object.assign(n.instalacao, x), segredo: () => 'segredo-deste-computador',
    temPrograma: () => n.baixado, baixar: () => { n.baixado = true; n.baixou = true; },
    quem: () => (n.entrou ? { contas: n.contas, completo: n.completo } : null),
    entrar: () => { n.entradas++; if (n.autoriza === n.entradas) [n.entrou, n.completo] = [true, true]; },
    publicar(valores) {
      if (n.publica.certo) { n.publicacoes.push(valores); n.programas[valores.painel] ??= { segredos: {} }; n.programas[valores.painel].ligacoes = [{ type: 'd1', name: 'DB', id: valores.banco }]; }
      return n.publica;
    },
    responde: async (endereco) => { n.visitas.push(n.relogio); assert.equal(endereco, n.instalacao.endereco); return n.mudo ? null : n.semSenha ? 'nova' : 'pronta'; },
  };
  n.rodar = async (...args) => { n.dito.length = 0; n.pedidos.length = 0; const saida = await comandar(args, n.m); return [saida, n.dito.join('\n')]; };
  return n;
}
const nadaFeito = (n) => assert.deepEqual([n.bancos.length, n.publicacoes.length, n.instalacao], [0, 0, {}]);

test('conta nova: pede o nome do endereço antes de criar qualquer coisa, e depois instala inteira', async () => {
  const n = cloudflare({ baixado: false, acende: 2 });
  let [saida, dito] = await n.rodar();
  assert.equal(saida, 2);
  assert.match(dito, /PAREI AQUI: Falta escolher o nome do endereço[\s\S]*--endereco=NOME/);
  assert.ok(n.baixou);
  nadaFeito(n);

  [saida, dito] = await n.rodar('--endereco=Loja-Boa');
  assert.equal(saida, 0, dito);
  assert.deepEqual(n.instalacao, { painel: 'painel', conta: 'conta1', banco: 'banco1', endereco: 'https://painel.loja-boa.workers.dev' }, 'só o que não é segredo');
  assert.deepEqual([n.bancos[0].name, n.bancos[0].primary_location_hint], ['clave-tracker', 'enam']);
  assert.deepEqual(n.publicacoes, [{ painel: 'painel', conta: 'conta1', banco: 'banco1' }]);
  assert.deepEqual(n.programas.painel.segredos, { SEGREDO: 'segredo-deste-computador' });
  assert.ok(n.visitas[0] >= 1000 + 2 * MIN, 'não chama o endereço antes de ele existir: o "não existe" ficaria guardado');
  const [link] = dito.match(/https:\/\/painel\.loja-boa\.workers\.dev\/#criar=[0-9a-f]{32}/);
  assert.deepEqual(n.abertos, [link]);
  const resumo = createHash('sha256').update(link.split('=')[1]).digest('hex');
  assert.ok(n.convite.banco === 'banco1' && n.convite.sql.includes(resumo) && !n.convite.sql.includes(link.split('=')[1]));
  assert.match(dito, /INSTALAR\.md a partir do passo 4/);
  assert.ok(!dito.includes('segredo-deste-computador'));
});

test('rodar de novo atualiza: mesmo banco, mesmo segredo e a senha de sempre', async () => {
  const n = cloudflare();
  await n.rodar('--endereco=loja');
  Object.assign(n, { semSenha: false, abertos: [], convite: null });
  n.programas.painel.segredos.SEGREDO = 'o da primeira vez';
  const [saida, dito] = await n.rodar();
  assert.equal(saida, 0, dito);
  assert.match(dito, /No ar: https:\/\/painel\.loja\.workers\.dev\nAtualizada\./);
  assert.deepEqual([n.bancos.length, n.publicacoes.length, n.programas.painel.segredos, n.abertos, n.convite], [1, 2, { SEGREDO: 'o da primeira vez' }, [], null]);
  assert.ok(!n.pedidos.some((p) => p.startsWith('PUT') || p.startsWith('POST')), n.pedidos.join());
  assert.match((await n.rodar('--endereco=outro'))[1], /já usa o nome loja\. Fico com ele/);
  assert.equal(n.subdominio, 'loja', 'o nome é da conta inteira: não troca');
  // Pasta perdida: acha o que já está na conta, sem criar outro.
  n.instalacao = {};
  assert.equal((await n.rodar())[0], 0);
  assert.deepEqual([n.bancos.length, n.instalacao.banco, n.programas.painel.segredos.SEGREDO], [1, 'banco1', 'o da primeira vez']);
});

test('nome que não serve, já tomado ou recusado: para antes de criar', async () => {
  const n = cloudflare();
  for (const [nome, recado] of [['Minha Loja', /não serve/], ['promoção', /não serve/], ['-loja', /não serve/], ['a'.repeat(64), /não serve/], ['tomado', /já é de outra pessoa/]]) {
    const [saida, dito] = await n.rodar('--endereco=' + nome);
    assert.equal(saida, 2, nome);
    assert.match(dito, recado);
  }
  n.recusaNome = 10036;
  assert.match((await n.rodar('--endereco=loja'))[1], /dash\.cloudflare\.com\/conta1\/workers\/onboarding/, 'sobra o caminho pela página deles');
  nadaFeito(n);
});

test('programa de outra coisa com o mesmo nome: não passa por cima', async () => {
  const n = cloudflare({ subdominio: 'loja', programas: { painel: { segredos: { CHAVE: 'x' }, ligacoes: [{ type: 'd1', name: 'DB', id: 'outro-banco' }, { type: 'kv_namespace', id: 'banco1' }] } } });
  const [saida, dito] = await n.rodar();
  assert.equal(saida, 2);
  assert.match(dito, /Nada foi mudado[\s\S]*--painel=OUTRO/);
  nadaFeito(n);
  assert.deepEqual(n.programas.painel.segredos, { CHAVE: 'x' });
  assert.equal((await n.rodar('--painel=tracker'))[0], 0);
  assert.deepEqual([n.instalacao.endereco, n.programas.painel.segredos], ['https://tracker.loja.workers.dev', { CHAVE: 'x' }]);
  assert.equal((await n.rodar())[0], 0);
  assert.equal(n.publicacoes.at(-1).painel, 'tracker', 'na atualização, fica o nome escolhido');
  assert.equal((await n.rodar('--painel=com espaço'))[0], 2);
  assert.equal((await n.rodar('--painel=painel'))[0], 2, 'com o nosso banco já criado, o de outra coisa continua protegido');
});

test('duas contas: pergunta em qual, e depois lembra', async () => {
  const n = cloudflare({ subdominio: 'loja', contas: [{ id: 'conta1', nome: 'Da agência' }, { id: 'conta2', nome: 'Dela' }] });
  const [saida, dito] = await n.rodar();
  assert.equal(saida, 2);
  assert.match(dito, /Da agência: conta1\n {2}Dela: conta2[\s\S]*--conta=ID/);
  nadaFeito(n);
  assert.equal((await n.rodar('--conta=conta2'))[0], 0);
  assert.deepEqual([n.instalacao.conta, n.conta], ['conta2', 'conta2']);
  assert.equal((await n.rodar())[0], 0, 'da segunda vez não pergunta');
  n.contas = [{ id: 'conta9', nome: 'De outra pessoa' }];
  assert.match((await n.rodar())[1], /não tem a conta conta2[\s\S]*wrangler logout/, 'entrou com a conta errada: não instala outra por engano');
  assert.equal(n.publicacoes.length, 2);
});

test('entrada na Cloudflare: tenta três vezes, e só segue com todas as permissões', async () => {
  const n = cloudflare({ entrou: false, subdominio: 'loja' });
  const [saida, dito] = await n.rodar();
  assert.deepEqual([saida, n.entradas], [2, 3]);
  assert.match(dito, /Faltou autorizar/);
  nadaFeito(n);
  assert.equal((await cloudflare({ entrou: false, subdominio: 'loja', autoriza: 2 }).rodar())[0], 0, 'a página venceu uma vez');
  const pouca = cloudflare({ completo: false, subdominio: 'loja' });
  assert.deepEqual([(await pouca.rodar())[0], pouca.entradas, pouca.publicacoes.length], [2, 3, 0], 'entrada antiga, sem mexer no banco');
});

test('publicação recusada: e-mail por confirmar é com a pessoa, o resto mostra o que a Cloudflare disse', async () => {
  const n = cloudflare({ subdominio: 'loja', publica: { certo: false, recado: "Please verify your account's email address and try again. [code: 10034]" } });
  let [saida, dito] = await n.rodar();
  assert.equal(saida, 2);
  assert.match(dito, /confirmar o e-mail/);
  n.publica.recado = 'linha\n'.repeat(60) + 'motivo no fim';
  [saida, dito] = await n.rodar();
  assert.equal(saida, 1);
  assert.match(dito, /ERRO: A publicação falhou[\s\S]*motivo no fim$/);
  assert.ok(dito.split('\n').length < 35);
  n.publica = { certo: true, recado: '' };
  assert.deepEqual([(await n.rodar())[0], n.bancos.length], [0, 1], 'continua de onde parou');
});

test('endereço que demora: não fica esperando para sempre, e sem como perguntar pelo nome dá três minutos', async () => {
  const n = cloudflare({ acende: 60 });
  let [saida, dito] = await n.rodar('--endereco=loja');
  assert.deepEqual([saida, n.visitas], [2, []]);
  assert.match(dito, /está tudo publicado/);
  assert.ok(n.relogio < 1000 + 7 * MIN);
  [saida, dito] = await n.rodar();
  assert.equal(saida, 0, 'depois é só rodar de novo');
  assert.match(dito, /#criar=/);
  const cego = cloudflare({ acende: null });
  assert.equal((await cego.rodar('--endereco=loja'))[0], 0);
  assert.ok(cego.visitas[0] > 1000 + 3 * MIN);
  const mudo = cloudflare({ subdominio: 'loja', mudo: true });
  assert.deepEqual([(await mudo.rodar())[0], mudo.abertos], [2, []]);
});

test('link da senha: vale uma vez por um dia, e para o banco vai só o resumo do código', async () => {
  const [a, b] = [novoConvite(1000), novoConvite(1000)];
  assert.match(a.codigo, /^[0-9a-f]{32}$/);
  assert.notEqual(a.codigo, b.codigo);
  assert.ok(!a.sql.includes(a.codigo));
  assert.ok(a.sql.includes(`${createHash('sha256').update(a.codigo).digest('hex')}.${1000 + 24 * 3600e3}`));

  const n = cloudflare({ subdominio: 'loja' });
  assert.match((await n.rodar('senha'))[1], /ainda não foi instalada/);
  await n.rodar();
  n.abertos.length = 0;
  const [saida, dito] = await n.rodar('senha', '--link');
  assert.deepEqual([saida, n.abertos, n.pedidos], [0, [], ['POST /d1/database/banco1/query']]);
  assert.match(dito, /#criar=/);
  await n.rodar('senha');
  assert.equal(n.abertos.length, 1);
});

test('o que não entende, não adivinha', async () => {
  const n = cloudflare({ subdominio: 'loja' });
  for (const a of ['--endereco', '--link=sim', '--conta=', 'apagar', '--forcar']) assert.equal((await n.rodar(a))[0], 2, a);
  nadaFeito(n);
});

test('a autorização pede só o que a publicação usa, e o molde sai inteiro', () => {
  assert.deepEqual(PERMISSOES.filter((p) => /billing|zone|email|pages|dns|ssl/.test(p)), []);
  assert.ok(PERMISSOES.includes('d1:write') && PERMISSOES.includes('workers_scripts:write'));
  const molde = readFileSync(new URL('../wrangler.modelo.toml', import.meta.url), 'utf8');
  const pronto = preencher(molde.replaceAll('\n', '\r\n'), { painel: 'painel', conta: 'conta1', banco: 'banco1' });
  assert.ok(!/[{}\r]|undefined/.test(pronto));
  for (const parte of ['name = "painel"', 'account_id = "conta1"', 'main = "src/worker.js"', 'crons = ["* * * * *"]', 'binding = "VERSAO"', 'binding = "DB"', 'database_id = "banco1"']) assert.equal(pronto.split(parte).length, 2, parte);
  assert.match(pronto, /^# Escrito pelo instalar\.mjs.*\nname = /);
});
