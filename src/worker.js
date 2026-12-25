// Entrada na Cloudflare.
import { responder } from './app.js';
import { relatorioDoDia } from './avisar.js';
import { anotarLidas, preparar } from './banco.js';
import { girarPixel } from './envio.js';
import { rodarRegras } from './regras.js';
import { limpeza, rodada } from './tarefas.js';

// A cada minuto. Uma falha não impede as outras.
export async function rotina(env, { agora = Date.now(), maximo = 1 } = {}) {
  await preparar(env.DB);
  const fazer = async (nome, f) => { try { return await f(); } catch (e) { console.error('rotina', nome, e); return false; } };
  // Quando há evento na fila do pixel, a leitura da Meta espera o minuto seguinte: as duas juntas passariam do limite do plano grátis.
  const mandou = await fazer('pixel', () => girarPixel(env, agora));
  if (!mandou || maximo > 1) await fazer('meta', () => rodada(env, { agora, maximo }));
  await Promise.all([fazer('regras', () => rodarRegras(env, agora)), fazer('relatorio', () => relatorioDoDia(env, agora)), fazer('limpeza', () => limpeza(env.DB, agora))]);
  await fazer('consumo', () => anotarLidas(env.DB, agora));
}

export default {
  fetch: (pedido, env, ctx) => responder(pedido, { ...env, ESPERAR: (p) => ctx.waitUntil(p) }),
  scheduled: (_evento, env) => rotina(env),
};
