// O servidor do computador: só atende quem chama daqui, não entrega arquivo interno e não cai com pedido quebrado.
import assert from 'node:assert/strict';
import { connect } from 'node:net';
import { test } from 'node:test';
import { ligar } from '../local.mjs';

// Escreve o pedido à mão: o fetch arruma o endereço antes de mandar.
const cru = (porta, texto, cortar = false) => new Promise((ok) => {
  let saida = '';
  const c = connect(porta, '127.0.0.1', () => { c.write(texto); if (cortar) setTimeout(() => c.destroy(), 40); });
  c.setTimeout(2000, () => c.destroy()); // sem resposta: desiste, para o teste falhar em vez de travar
  c.on('data', (d) => { saida += d; }); c.on('error', () => {}); c.on('close', () => ok(saida));
});
const pedir = (caminho, { host = '127.0.0.1', metodo = 'GET', mais = '', corpo = '' } = {}) => `${metodo} ${caminho} HTTP/1.1\r\nHost: ${host}\r\nConnection: close\r\n${mais}\r\n${corpo}`;

test('servidor do computador: fechado para fora, sem arquivo interno e de pé depois de pedido quebrado', async () => {
  const s = await ligar({ porta: 0, banco: ':memory:', token: null, rotina: false, extra: { SEGREDO: 'teste' } });
  const porta = Number(new URL(s.endereco).port);
  const status = async (...a) => Number((await cru(porta, pedir(...a))).split(' ')[1]);
  try {
    assert.equal(await status('/'), 200);
    assert.equal(await status('/api/inicio'), 200);
    assert.equal(await status('/api/inicio', { host: 'site-malicioso.com' }), 403);
    assert.equal(await status('/', { host: '127.0.0.1.site-malicioso.com' }), 403);
    for (const c of ['/../src/app.js', '/..%2fsrc/app.js', '/..%5csrc%5capp.js', '/..\\src\\app.js', '/../dados/segredo.txt', '/%2e%2e/local.mjs', '/dados/clave.db']) {
      const r = await cru(porta, pedir(c));
      assert.ok(!r.startsWith('HTTP/1.1 200'), c);
    }
    const deFora = (tipo) => status('/api/acoes', { metodo: 'POST', mais: `Origin: https://outro.com\r\nContent-Type: ${tipo}\r\nContent-Length: 15\r\n`, corpo: '{"ligar": true}' });
    assert.equal(await deFora('text/plain'), 415, 'o que um site consegue mandar sem pedir licença é recusado');
    assert.doesNotMatch(await cru(porta, pedir('/api/acoes', { metodo: 'OPTIONS', mais: 'Origin: https://outro.com\r\nAccess-Control-Request-Method: POST\r\nAccess-Control-Request-Headers: content-type\r\n' })), /access-control-allow/i);
    assert.equal(await status('//'), 400);
    await cru(porta, pedir('/api/acoes', { metodo: 'POST', mais: 'Content-Type: application/json\r\nContent-Length: 500\r\n', corpo: '{"ligar"' }), true);
    await cru(porta, 'isto não é um pedido\r\n\r\n');
    assert.equal(await status('/'), 200, 'continua de pé');
  } finally { await s.desligar(); }
});
