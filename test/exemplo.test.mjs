// O exemplo é a primeira coisa que alguém vê: tem que abrir cheio, até logo depois da meia-noite, e sem falar com a internet.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { metaDeMentira, montarExemplo } from '../exemplo.mjs';
import { abrirBanco } from '../local-banco.mjs';
import { responder } from '../src/app.js';

const AGORA = Date.parse('2026-12-24T03:03:00Z'); // 0h03 em Brasília

test('exemplo: monta de madrugada, enche todas as telas e aceita mexer nas campanhas dele', async () => {
  const db = abrirBanco(':memory:');
  const { bordado, horta, pedidos } = await montarExemplo(db, AGORA);
  const env = { DB: db, LOCAL: '1', SEGREDO: 'exemplo', META_TOKEN: 'exemplo', BUSCAR: metaDeMentira() };
  const pedir = async (caminho, corpo) => {
    const r = await responder(new Request('http://127.0.0.1/api/' + caminho, corpo ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) } : {}), env, AGORA);
    const texto = await r.text();
    assert.equal(r.status, 200, `${caminho}: ${texto.slice(0, 200)}`);
    assert.doesNotMatch(texto, /NaN|Infinity|undefined/, caminho);
    return JSON.parse(texto);
  };
  assert.ok(pedidos > 300);
  const { resumo: mes } = await pedir('painel?de=2026-11-25&ate=2026-12-24');
  assert.ok(mes.vendas > 300 && mes.roas > 1 && mes.roas < 2.5, JSON.stringify([mes.vendas, mes.roas]));
  for (const c of ['inicio', 'painel', 'painel?dash=' + bordado, 'painel?dash=' + horta, 'tabela?nivel=anuncio', 'vendas', 'notificacoes', 'contas', 'webhooks', 'pixels', 'pagina', 'regras']) await pedir(c);
  const { linhas } = await pedir('tabela?nivel=campanha&de=2026-11-25&ate=2026-12-24');
  assert.ok(linhas.length >= 4);
  // Mexer na campanha vale só dentro do exemplo.
  const [{ id }] = linhas.filter((l) => l.ligado);
  await pedir('objeto', { id, tipo: 'pausar' });
  await pedir('objeto', { id, tipo: 'orcamento', reais: 8000 });
  const depois = (await pedir('tabela?nivel=campanha&parados=todos')).linhas.find((l) => l.id === id);
  assert.deepEqual([depois.ligado, depois.orcamento], [0, 8000]);
  await assert.rejects(async () => { const r = await env.BUSCAR('https://outro-lugar.com/1'); if (r.status === 400) throw new Error('recusado'); }, /recusado/);
  db.fechar();
});
