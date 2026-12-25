// Som de dinheiro quando cai venda, com o painel aberto. Cada aparelho guarda a própria escolha.
import { lembrar } from './base.js';

export const SONS = [['caixa', 'Caixa registradora'], ['moedas', 'Moedas caindo'], ['nenhum', 'Sem som']];
export const somEscolhido = () => lembrar.ler('clave_som') ?? 'caixa';
let saida = null;
const prontos = new Map();
const carregar = (nome) => { if (!prontos.has(nome)) prontos.set(nome, fetch(`sons/${nome}.mp3`).then((r) => r.arrayBuffer()).then((b) => saida.decodeAudioData(b)).catch(() => { prontos.delete(nome); return null; })); return prontos.get(nome); };

// O navegador só libera som depois de um toque ou de uma tecla. O primeiro já deixa tudo pronto.
function liberar() {
  saida ??= new AudioContext();
  if (saida.state !== 'running') saida.resume().catch(() => {});
  if (somEscolhido() !== 'nenhum') carregar(somEscolhido());
}
for (const e of ['pointerdown', 'pointerup', 'keydown']) addEventListener(e, liberar, { passive: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden) saida?.resume().catch(() => {}); }); // o iPhone corta o som quando você sai do app

export async function tocar(nome = somEscolhido()) {
  if (nome === 'nenhum' || !saida) return false;
  const som = await carregar(nome);
  // Sem permissão, o navegador deixa este pedido esperando para sempre: por isso o limite.
  if (saida.state !== 'running') await Promise.race([saida.resume().catch(() => {}), new Promise((r) => setTimeout(r, 300))]);
  if (!som || saida.state !== 'running') return false;
  const fonte = saida.createBufferSource();
  fonte.buffer = som;
  fonte.connect(saida.destination);
  fonte.start();
  return true;
}

// Cada venda toca uma vez, venha a notícia do aviso no celular ou da pergunta que o painel faz de tempos em tempos.
let ultima = null;
export function vendaNova(em) {
  if (ultima !== null && em > ultima) tocar();
  ultima = Math.max(ultima ?? 0, em ?? 0);
}
