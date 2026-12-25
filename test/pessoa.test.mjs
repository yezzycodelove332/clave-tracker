import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cep, cifra, cifrar, cidade, doClique, email, estado, fbc, fbp, ip, nascimento, navegador, nomes, pais, sexo, telefone } from '../src/pessoa.js';
import { AGORA, amostra, ler, wiven } from './apoio.mjs';

test('cifra igual à dos exemplos oficiais da Meta', async () => {
  // Código e valor copiados da documentação da API de Conversões.
  for (const [dado, valor, certo] of [
    ['em', 'john_smith@gmail.com', '62a14e44f765419d10fea99367361a727c12365e2520f32218d505ed9aa0f62f'], ['ph', '16505551212', 'e323ec626319ca94ee8bff2e4c87cf613be6ea19919ed1364124e16807ab3176'],
    ['fn', 'mary', '6915771be1c5aa0c886870b6951b03d7eafc121fea0e80a5ea83beb7c449f4ec'], ['fn', 'valéry', '08e1996b5dd49e62a4b4c010d44e4345592a863bb9f8e3976219bac29417149c'], ['fn', '정', '8fa8cd9c440be61d0151429310034083132b35975c4bea67fdd74158eb51db14'],
    ['db', '19970216', '01acdbf6ec7b4f478a225f1a246e5d6767eeab1a7ffa17f025265b5b94f40f0c'], ['country', 'us', '79adb2a2fce5c6ba215fe5f27f532d4e7edbac4b6a5e09e1ef3a08084a904621']]) assert.equal(await cifra(valor), certo, dado);
  const c = await cifrar({ email: '  John_Smith@gmail.com ', telefone: '+1 (650) 555-1212', nome: 'Mary Valéry', nascimento: '16/02/1997', pais: 'US' }, { agora: AGORA });
  assert.equal(c.em[0], '62a14e44f765419d10fea99367361a727c12365e2520f32218d505ed9aa0f62f');
  assert.equal(c.ph[0], 'e323ec626319ca94ee8bff2e4c87cf613be6ea19919ed1364124e16807ab3176');
  assert.equal(c.fn[0], '6915771be1c5aa0c886870b6951b03d7eafc121fea0e80a5ea83beb7c449f4ec');
  assert.equal(c.ln[0], '08e1996b5dd49e62a4b4c010d44e4345592a863bb9f8e3976219bac29417149c');
  assert.equal(c.db[0], '01acdbf6ec7b4f478a225f1a246e5d6767eeab1a7ffa17f025265b5b94f40f0c');
  assert.equal(c.country[0], '79adb2a2fce5c6ba215fe5f27f532d4e7edbac4b6a5e09e1ef3a08084a904621');
  assert.ok(!JSON.stringify(c).includes('ohn'), 'nada sai sem cifra');
});

test('telefone: vira número internacional, e o inventado fica de fora', () => {
  const br = (v, x = {}) => telefone(v, { pais: 'BR', ...x });
  for (const [v, certo] of [['11999990000', '5511999990000'], ['(11) 99999-0000', '5511999990000'], ['+55 11 99999-0000', '5511999990000'], ['5511999990000', '5511999990000'], ['005511999990000', '5511999990000'], ['011999990000', '5511999990000'],
    ['1187654321', '5511987654321'], ['1133334444', '551133334444'], ['5532123456', '555532123456'], [11999990000, '5511999990000'],
    ['999990000', null], ['11111111111', null], ['00000000000', null], ['20999990000', null], ['11899990000', null], ['123', null], ['', null], [null, null], [{}, null], ['não informado', null], ['119999900001234567', null]]) assert.equal(br(v), certo, String(v));
  assert.equal(br('99999-0000', { ddd: '011' }), '5511999990000');
  assert.equal(telefone('988887777', { ddi: '55', ddd: '11' }), '5511988887777');
  assert.equal(telefone('912345678', { pais: 'PT' }), '351912345678');
  assert.equal(telefone('351912345678', { pais: 'PT' }), '351912345678');
  assert.equal(telefone('+351 912 345 678', { pais: 'BR' }), '351912345678', 'o código do país no número vale mais');
  assert.equal(telefone('912345678', {}), null, 'sem saber o país não dá para completar');
  assert.equal(telefone('+1 0000000000'), null);
});

test('e-mail, nome, cidade, estado, CEP e nascimento: só o que é de verdade', () => {
  assert.equal(email(' Maria.Silva@GMAIL.com '), 'maria.silva@gmail.com');
  for (const ruim of ['teste@teste.com', 'naotem@gmail.com', 'sem-email@gmail.com', 'a@a.com', 'aaa@gmail.com', 'cliente@loja.com.br', 'x@y', 'maria@gmail', 'maria gmail.com', 'maria@gmail.com, jose@gmail.com', 'fulano@exemplo.com', 'gmail@gmail.com', '', null, 12, 'maria@gmail..com']) assert.equal(email(ruim), null, String(ruim));

  assert.deepEqual(nomes({ nome: 'José da Silva Araújo' }), { fn: ['josé', 'jose'], ln: ['araújo', 'araujo', 'dasilvaaraújo', 'dasilvaaraujo'] });
  assert.deepEqual(nomes({ nome: 'Maria' }), { fn: ['maria'], ln: [] });
  assert.deepEqual(nomes({ primeiro: 'Ana Paula', ultimo: "D'Ávila" }), { fn: ['ana'], ln: ['dávila', 'davila'] });
  for (const ruim of ['Teste da Silva', 'cliente', '11999990000', 'fulano@gmail.com', 'Obras do João LTDA', 'null', '', null]) assert.deepEqual(nomes({ nome: ruim }), { fn: [], ln: [] }, String(ruim));

  assert.deepEqual([cidade('São José do Rio Preto'), cidade('null'), cidade('  ')], ['saojosedoriopreto', null, null]);
  assert.deepEqual([estado('SP', 'BR'), estado('São Paulo', 'BR'), estado('Rio Grande do Sul', 'BR'), estado('XX', 'BR'), estado('California', 'US'), estado('CA', 'US')], ['sp', 'sp', 'rs', null, null, 'ca']);
  assert.deepEqual([cep('01310-200', 'BR'), cep(1310200, 'BR'), cep('00000-000', 'BR'), cep('123', 'BR'), cep('94025-1234', 'US'), cep('4000-123', 'PT')], ['01310200', '01310200', null, null, '94025', '4000123']);
  assert.deepEqual([nascimento('1990-05-31', AGORA), nascimento('31/05/1990', AGORA), nascimento('1990-05-31T00:00:00Z', AGORA), nascimento('1970-01-01', AGORA), nascimento('31/02/1990', AGORA), nascimento('2025-01-01', AGORA), nascimento('1990-01-01', AGORA)], ['19900531', '19900531', '19900531', null, null, null, '19900101']);
  assert.deepEqual([pais('Brasil'), pais('BR'), pais('United States'), pais('Marte'), sexo('Feminino'), sexo('M'), sexo('?')], ['BR', 'BR', 'US', null, 'f', 'm', null]);
});

test('aparelho e códigos da Meta: rede interna, robô e código cortado ficam de fora', () => {
  assert.deepEqual([ip('203.0.113.9'), ip('::ffff:203.0.113.9'), ip('2804:14D::1')], ['203.0.113.9', '203.0.113.9', '2804:14d::1']);
  for (const ruim of ['10.0.0.1', '192.168.0.1', '127.0.0.1', '172.20.1.1', '100.64.0.1', '169.254.1.1', '0.0.0.0', '999.1.1.1', '::1', 'fe80::1', 'fd00::1', 'x', '', null]) assert.equal(ip(ruim), null, String(ruim));
  assert.equal(navegador('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)');
  for (const ruim of ['axios/1.6', 'GuzzleHttp/7', 'Mozilla/5.0', '', null]) assert.equal(navegador(ruim), null);

  const clique = 'IwAR3xK9mP2qL8nR5vT7wY1zA4bC6dE8fG0hI2jK4lM6nO8pQ';
  assert.equal(fbc(`fb.2.1766000000000.${clique}`, AGORA), `fb.2.1766000000000.${clique}`);
  assert.equal(fbc(`fb.2.1766000000000.${clique}.AQYBAQIA`, AGORA), `fb.2.1766000000000.${clique}.AQYBAQIA`);
  for (const ruim of [`fb.1.0000000000000.${clique}`, `fb.1.1766000000.${clique}`, 'fb.1.1766000000000.EXEMPLO', `fb.1.1866000000000.${clique}`, clique, null]) assert.equal(fbc(ruim, AGORA), null, String(ruim));
  assert.equal(fbp('fb.1.1766000000000.1234567890', AGORA), 'fb.1.1766000000000.1234567890');
  for (const ruim of ['fb.1.0000000000000.0000000000', 'fb.1.123.456', '', null]) assert.equal(fbp(ruim, AGORA), null);
  assert.deepEqual([doClique(clique, 1766000000000), doClique('curto', 1766000000000), doClique(null, 1)], [`fb.1.1766000000000.${clique}`, null, null]);
});

test('comprador: lido no aviso de cada plataforma, sem pegar o e-mail de outra pessoa', () => {
  const de = (nome, plataforma = nome) => Object.fromEntries(Object.entries(ler(amostra(nome), plataforma).contato).filter(([, v]) => v));
  assert.deepEqual(de('hubla-paga', 'hubla'), { email: 'johndoe.payer@example.com', telefone: '+5511999999999', primeiro: 'John', ultimo: 'Doe', cidade: 'São Paulo', estado: 'São Paulo', cep: '01310-200', pais: 'BR', ip: '220.172.165.140' });
  assert.deepEqual(de('cakto'), { email: 'john.doe@example.com', telefone: '5534999999999', nome: 'John Doe', pais: 'BR' });
  assert.deepEqual([de('perfectpay').telefone, de('perfectpay').ddd, de('perfectpay').ddi, de('monetizze').nascimento], ['988887777', '11', '55', '1990-01-01']);

  const dono = { name: 'Dono da Loja', email: 'dono@loja.com.br', phone: '21988887777' };
  const c = ler(wiven('TRANSACTION_PAID', { producer: dono, affiliate: { ...dono, email: 'afiliado@loja.com.br' }, checkoutUrl: 'https://x.com/c?fbclid=IwAR3xK9mP2qL8nR5vT7wY1zA4bC6dE8fG0hI2' })).contato;
  assert.deepEqual([c.email, c.telefone, c.nome, c.fbclid], ['fulano@loja.com.br', '11999990000', 'Fulano de Tal', 'IwAR3xK9mP2qL8nR5vT7wY1zA4bC6dE8fG0hI2']);
  // Aviso que só traz o dono: melhor nada do que mandar a pessoa errada.
  const semCliente = wiven('TRANSACTION_PAID', { producer: dono });
  delete semCliente.client;
  const s = ler(semCliente).contato;
  assert.ok(![s.email, s.telefone, s.nome, s.primeiro].some(Boolean), JSON.stringify(s));
});
