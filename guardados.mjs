// O que fica só neste computador, na pasta dados: qual é esta instalação, o segredo que cifra os acessos e, se houver, o acesso principal da Meta.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PASTA = dirname(fileURLToPath(import.meta.url));
const DADOS = join(PASTA, 'dados');
const INSTALACAO = join(DADOS, 'instalacao.json');
const lerJson = (arquivo) => JSON.parse(readFileSync(arquivo, 'utf8').replace(/^\uFEFF/, ''));

// painel, conta, banco e endereco são anotados pelo instalar.mjs. Opcionais, à mão: wrangler (se ele mora em outra pasta) e acesso_meta (arquivo com o acesso principal).
export const lerInstalacao = () => (existsSync(INSTALACAO) ? lerJson(INSTALACAO) : {});
export function anotarInstalacao(mudou) {
  mkdirSync(DADOS, { recursive: true });
  writeFileSync(INSTALACAO, JSON.stringify({ ...lerInstalacao(), ...mudou }, null, 2) + '\n');
}

// Chave que protege a senha e os acessos guardados no banco. A nuvem usa a mesma: quem perde esta pasta cria outra senha e entra de novo no Facebook.
export function lerSegredo() {
  const arquivo = join(DADOS, 'segredo.txt');
  if (!existsSync(arquivo)) { mkdirSync(DADOS, { recursive: true }); writeFileSync(arquivo, randomBytes(32).toString('hex'), { mode: 0o600 }); }
  return readFileSync(arquivo, 'utf8').trim();
}

// Acesso principal da Meta: opcional, porque o botão do Facebook dispensa. Continua só no arquivo onde já estava e é lido na hora de usar.
function acharToken(o) {
  if (!o || typeof o !== 'object') return null;
  if (typeof o.access_token === 'string' && o.access_token) return o.access_token;
  for (const v of Object.values(o)) { const t = acharToken(v); if (t) return t; }
  return null;
}
export function lerToken() {
  if (process.env.META_TOKEN) return process.env.META_TOKEN;
  const { acesso_meta: onde } = lerInstalacao();
  if (!onde || !existsSync(resolve(PASTA, onde))) return null;
  const c = lerJson(resolve(PASTA, onde));
  return acharToken(c.meta_business) ?? acharToken(c);
}

export function abrirNavegador(endereco) {
  const [programa, ...args] = process.platform === 'win32' ? ['cmd', '/c', 'start', '', endereco] : [process.platform === 'darwin' ? 'open' : 'xdg-open', endereco];
  spawn(programa, args, { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
}
