// Conversa com a Cloudflare: entrar na conta, criar o banco, publicar e gerar o link da senha. Quem chama é o instalar.mjs.
// O programa dela (wrangler) só faz a entrada pelo navegador e a publicação. O resto é pergunta direta, com o mesmo acesso.
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { promises as dns } from 'node:dns';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { abrirNavegador, anotarInstalacao, lerInstalacao, lerSegredo, lerToken, PASTA } from './guardados.mjs';

// Só o que a instalação usa: ver a conta, publicar o painel, ler os erros dele e mexer no banco. Nada de cobrança, domínio ou e-mail.
export const PERMISSOES = ['account:read', 'user:read', 'workers:write', 'workers_scripts:write', 'workers_tail:read', 'd1:write'];
const BASE = process.env.CLOUDFLARE_API_BASE_URL ?? 'https://api.cloudflare.com/client/v4';
const BANCO = 'clave-tracker';
const NOME = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
const PRAZO = 24 * 3600e3;
const MIN = 60e3;

// Falta uma escolha ou um gesto da pessoa. O recado diz qual, e depois é só rodar de novo: o que já ficou pronto não se repete.
export class Parada extends Error {}

// ---------- Falar com a Cloudflare ----------
const programa = () => lerInstalacao().wrangler ?? join(PASTA, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const wrangler = (args, mais = {}) => spawnSync(process.execPath, [programa(), ...args], {
  cwd: PASTA, encoding: 'utf8', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' }, ...mais });

let acesso = null; // vale para esta rodada e nunca aparece na tela
async function api(metodo, caminho, corpo) {
  acesso ??= JSON.parse(wrangler(['auth', 'token', '--json']).stdout).token;
  const r = await fetch(BASE + caminho, { method: metodo, headers: { authorization: 'Bearer ' + acesso, 'content-type': 'application/json' }, body: corpo && JSON.stringify(corpo), signal: AbortSignal.timeout(30e3) });
  const c = await r.json().catch(() => ({}));
  if (r.ok && c.success) return c.result;
  const { code = r.status, message = 'sem explicação' } = c.errors?.[0] ?? {};
  throw Object.assign(new Error(`A Cloudflare recusou (${code}): ${message}`), { codigo: code });
}

// Pergunta direto a quem cuida do nome. O servidor da internet de casa guardaria um "não existe" por meia hora, e o painel pareceria fora do ar.
async function existe(host) {
  try {
    const [dono] = await dns.resolveNs('workers.dev');
    const direto = new dns.Resolver({ timeout: 4000, tries: 2 });
    direto.setServers(await dns.resolve4(dono));
    return await direto.resolve4(host).then((l) => l.length > 0, (e) => (['ENOTFOUND', 'ENODATA'].includes(e.code) ? false : null));
  } catch { return null; } // rede que não deixa perguntar
}

// Do molde sai o recado do alto e entram os nomes desta instalação.
export const preencher = (molde, valores) => '# Escrito pelo instalar.mjs a partir do wrangler.modelo.toml. Mude lá.\n'
  + molde.replaceAll('\r\n', '\n').replace(/^(#.*\n)+/, '').replace(/\{\{(\w+)\}\}/g, (_, nome) => valores[nome]);

export const DE_VERDADE = {
  api, existe, esperar, agora: () => Date.now(), dizer: (t) => console.log(t), abrir: abrirNavegador,
  ler: lerInstalacao, anotar: anotarInstalacao, segredo: lerSegredo,
  temPrograma: () => existsSync(programa()),
  baixar() {
    const r = spawnSync('npm ci --ignore-scripts --no-audit --no-fund', { cwd: PASTA, shell: true, stdio: 'inherit' });
    if (r.status !== 0) throw new Error('Não consegui baixar o programa da Cloudflare. Confira a internet e rode de novo.');
  },
  quem() {
    const r = wrangler(['whoami', '--json']);
    if (r.status === 0) {
      const { accounts, tokenPermissions } = JSON.parse(r.stdout);
      return { contas: accounts.map(({ id, name }) => ({ id, nome: name })), completo: !tokenPermissions || PERMISSOES.every((p) => tokenPermissions.includes(p)) };
    }
    if (/fetch failed|ENOTFOUND|ETIMEDOUT|ECONNRE/.test(r.stdout + r.stderr)) throw new Error('Não consegui falar com a Cloudflare. Confira a internet e rode de novo.');
    return null; // ninguém entrou ainda
  },
  entrar: () => wrangler(['login', '--scopes', ...PERMISSOES], { stdio: 'inherit' }),
  publicar(valores) {
    writeFileSync(join(PASTA, 'wrangler.toml'), preencher(readFileSync(join(PASTA, 'wrangler.modelo.toml'), 'utf8'), valores));
    const r = wrangler(['deploy']);
    return { certo: r.status === 0, recado: `${r.stdout ?? ''}\n${r.stderr ?? ''}`.replace(/\x1b\[[0-9;]*m/g, '').trim() }; // sem os códigos de cor
  },
  // 'nova': no ar e sem senha. 'pronta': no ar e com senha. null: ainda não responde.
  async responde(endereco) {
    try {
      const r = await fetch(endereco + '/api/pulso', { signal: AbortSignal.timeout(8000) });
      const { erro } = await r.json();
      return typeof erro !== 'string' ? null : r.status === 503 ? 'nova' : r.status === 401 ? 'pronta' : null;
    } catch { return null; }
  },
};

// ---------- Passos ----------
async function entrarNaConta(o, antes, m) {
  let q = m.quem();
  if (!q?.completo) {
    m.dizer('O navegador vai abrir na Cloudflare. A pessoa confere se é a conta dela e clica para autorizar. A página vale 2 minutos; se vencer, abro outra.');
    for (let i = 0; i < 3 && !q?.completo; i++) { m.entrar(); q = m.quem(); }
    if (!q?.completo) throw new Parada('Faltou autorizar na Cloudflare. Com a conta criada e o e-mail confirmado, rode de novo:\n  node instalar.mjs');
  }
  const pedida = o.conta ?? antes.conta;
  if (pedida && !q.contas.some((c) => c.id === pedida)) throw new Parada(`Quem entrou na Cloudflare não tem a conta ${pedida}. Para entrar com outra pessoa, rode:\n  npx wrangler logout\n  node instalar.mjs`);
  if (!pedida && q.contas.length > 1) throw new Parada(['Há mais de uma conta da Cloudflare neste acesso. Pergunte em qual instalar:', ...q.contas.map((c) => `  ${c.nome}: ${c.id}`), 'Depois rode:\n  node instalar.mjs --conta=ID'].join('\n'));
  return pedida ?? q.contas[0].id;
}

// O nome do endereço é da conta inteira e se escolhe uma vez.
async function escolherEndereco(o, conta, m) {
  const atual = await m.api('GET', `/accounts/${conta}/workers/subdomain`).then((r) => r.subdomain, (e) => { if (e.codigo === 10007) return null; throw e; });
  if (atual) {
    if (o.endereco && o.endereco !== atual) m.dizer(`Esta conta já usa o nome ${atual}. Fico com ele.`);
    return { nome: atual, novo: false };
  }
  const comoRodar = 'Depois rode:\n  node instalar.mjs --endereco=NOME';
  if (!o.endereco) throw new Parada(`Falta escolher o nome do endereço. O painel vai abrir em https://painel.NOME.workers.dev\nPergunte à pessoa que nome ela quer: letras sem acento, números e traço. Ele aparece no código da página de vendas, então é melhor não usar o nome dela.\n${comoRodar}`);
  const nome = o.endereco.toLowerCase();
  if (!NOME.test(nome)) throw new Parada(`O nome "${o.endereco}" não serve: use só letras sem acento, números e traço no meio.\n${comoRodar}`);
  const ocupado = (e) => { if (e.codigo === 10031) throw new Parada(`O nome "${nome}" já é de outra pessoa. Pergunte outro.\n${comoRodar}`); };
  await m.api('GET', `/accounts/${conta}/workers/subdomains/${nome}`).catch(ocupado); // livre também responde com erro, de outro número
  await m.api('PUT', `/accounts/${conta}/workers/subdomain`, { subdomain: nome }).catch((e) => {
    ocupado(e);
    throw new Parada(`${e.message}\nDá para escolher o nome na página da Cloudflare e rodar de novo:\n  https://dash.cloudflare.com/${conta}/workers/onboarding\n  node instalar.mjs`);
  });
  return { nome, novo: true };
}

const acharBanco = async (conta, m) => (await m.api('GET', `/accounts/${conta}/d1/database?name=${BANCO}`)).find((b) => b.name === BANCO)?.uuid ?? null;
// Na costa leste dos Estados Unidos: é o lugar mais perto do Brasil que a Cloudflare oferece.
const criarBanco = async (conta, m) => (await m.api('POST', `/accounts/${conta}/d1/database`, { name: BANCO, primary_location_hint: 'enam' })).uuid;

// Um programa com este nome que não é a Clave Tracker seria trocado por ela. O nosso é o que usa o nosso banco.
async function conferirNome(painel, conta, banco, m) {
  if (!(await m.api('GET', `/accounts/${conta}/workers/scripts`)).some((s) => s.id === painel)) return;
  const { bindings = [] } = await m.api('GET', `/accounts/${conta}/workers/scripts/${painel}/settings`);
  if (!banco || !bindings.some((b) => b.type === 'd1' && [b.id, b.database_id].includes(banco))) throw new Parada(`Já existe um programa chamado "${painel}" nesta conta da Cloudflare, e ele não é a Clave Tracker. Nada foi mudado. Escolha outro nome:\n  node instalar.mjs --painel=OUTRO`);
}

async function publicar(valores, m) {
  const { certo, recado } = m.publicar(valores);
  if (certo) return;
  if (/verif\w* your (account's )?email|email_verification/i.test(recado)) throw new Parada('A Cloudflare só publica depois de confirmar o e-mail. A pessoa abre o e-mail que a Cloudflare mandou, clica no link e você roda de novo:\n  node instalar.mjs');
  throw new Error(`A publicação falhou. O que a Cloudflare disse:\n${recado.split('\n').slice(-25).join('\n')}`);
}

async function esperarNoAr(endereco, novo, m) {
  const inicio = m.agora();
  let nome = novo ? false : true;
  for (let volta = 0; m.agora() - inicio < 6 * MIN; volta++) {
    if (!nome) { const r = await m.existe(new URL(endereco).hostname); nome = r ?? m.agora() - inicio > 3 * MIN; } // sem como perguntar, espera três minutos antes de tentar
    const situacao = nome ? await m.responde(endereco) : null;
    if (situacao) return situacao;
    if (volta === 0) m.dizer(novo ? 'Endereço novo leva alguns minutos para acender. Não abra ele ainda: o navegador guardaria o "não existe" por meia hora.' : 'Esperando o painel responder…');
    await m.esperar(8000);
  }
  throw new Parada(`O endereço ainda não respondeu, e está tudo publicado. Espere uns minutos e rode de novo:\n  node instalar.mjs\nO painel vai abrir em ${endereco}`);
}

// O código vai só no link. Para o banco vai o resumo dele, que não serve para entrar.
export function novoConvite(agora) {
  const codigo = randomBytes(16).toString('hex');
  const resumo = createHash('sha256').update(codigo).digest('hex');
  return { codigo, sql: `INSERT OR REPLACE INTO ajustes (chave, valor) VALUES ('convite', '${resumo}.${agora + PRAZO}')` };
}
export async function linkDaSenha(o, m) {
  const { conta, banco, endereco } = m.ler();
  if (!conta || !banco || !endereco) throw new Parada('A Clave Tracker ainda não foi instalada por esta pasta. Rode antes:\n  node instalar.mjs');
  const { codigo, sql } = novoConvite(m.agora());
  await m.api('POST', `/accounts/${conta}/d1/database/${banco}/query`, { sql });
  const link = `${endereco}/#criar=${codigo}`;
  m.dizer(`\nA pessoa cria a senha neste link. Ele vale uma vez, por 24 horas:\n\n${link}\n`);
  if (!o.link) m.abrir(link);
}
const guardarSegredo = (nome, text, { conta, painel }, m) => m.api('PUT', `/accounts/${conta}/workers/scripts/${painel}/secrets`, { name: nome, text, type: 'secret_text' });

export async function instalar(o, m) {
  const antes = m.ler();
  const passo = (n, texto) => m.dizer(`[${n}/6] ${texto}`);
  const painel = o.painel?.toLowerCase() ?? antes.painel ?? 'painel';
  if (!NOME.test(painel)) throw new Parada('O nome do painel só aceita letras sem acento, números e traço no meio.');

  passo(1, 'Programa da Cloudflare');
  if (!m.temPrograma()) { m.dizer('Baixando. Leva perto de um minuto, conforme a internet.'); m.baixar(); }
  passo(2, 'Conta da Cloudflare');
  const conta = await entrarNaConta(o, antes, m);
  passo(3, 'Endereço');
  const { nome, novo } = await escolherEndereco(o, conta, m);
  const endereco = `https://${painel}.${nome}.workers.dev`;
  passo(4, 'Banco de dados');
  const jaTem = await acharBanco(conta, m);
  await conferirNome(painel, conta, jaTem, m);
  const banco = jaTem ?? await criarBanco(conta, m);
  m.anotar({ painel, conta, banco, endereco });
  passo(5, 'Publicar');
  await publicar({ painel, conta, banco }, m);
  // O segredo vai uma vez só: com outro no lugar, a senha e os acessos guardados não abririam mais.
  if (!(await m.api('GET', `/accounts/${conta}/workers/scripts/${painel}/secrets`)).some((s) => s.name === 'SEGREDO')) await guardarSegredo('SEGREDO', m.segredo(), { conta, painel }, m);
  passo(6, 'Conferir o endereço');
  const situacao = await esperarNoAr(endereco, novo, m);
  m.dizer(`\nNo ar: ${endereco}`);
  if (situacao === 'pronta') { m.dizer('Atualizada. Os dados e a senha continuam os mesmos.'); return; }
  await linkDaSenha(o, m);
  m.dizer('Falta ligar o Facebook, o checkout e a página: siga o INSTALAR.md a partir do passo 4.');
}

// Só para quem usa o acesso principal (acesso_meta, em dados/instalacao.json).
async function guardarMeta(m) {
  const token = lerToken();
  if (!token) throw new Error('Não achei o acesso principal da Meta.');
  await guardarSegredo('META_TOKEN', token, m.ler(), m);
  m.dizer('Acesso principal da Meta guardado.');
}

export function lerOpcoes(args) {
  const o = { comando: 'instalar' };
  for (const a of args) {
    const [, nome, valor] = /^--(endereco|conta|painel|link)(?:=(.+))?$/.exec(a) ?? [];
    if (nome && (nome === 'link') === (valor === undefined)) o[nome] = valor ?? true;
    else if (['instalar', 'senha', 'meta'].includes(a)) o.comando = a;
    else throw new Parada(`Não entendi "${a}". Use: node instalar.mjs [senha] [--endereco=NOME] [--conta=ID] [--painel=NOME] [--link]`);
  }
  return o;
}
// Devolve o número de saída: 0 certo, 2 falta a pessoa fazer algo, 1 deu errado.
export async function comandar(args, m = DE_VERDADE) {
  try {
    const o = lerOpcoes(args);
    await (o.comando === 'senha' ? linkDaSenha(o, m) : o.comando === 'meta' ? guardarMeta(m) : instalar(o, m));
    return 0;
  } catch (e) {
    m.dizer(`\n${e instanceof Parada ? 'PAREI AQUI: ' : 'ERRO: '}${e.message}`);
    return e instanceof Parada ? 2 : 1;
  }
}
