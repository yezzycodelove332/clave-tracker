// Dados de quem comprou, do jeito que a Meta pede: conferidos, arrumados e cifrados (SHA-256).
// O que parece inventado ou está pela metade fica de fora: dado errado atrapalha mais do que dado que falta.
import { hex, semAcento } from './texto.js';
import { ehDia } from './tempo.js';

export const cifra = async (t) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));

const VAZIO = /^(none|null|undefined|unknown|false|true|nan|other|outr[oa]|n\/?a|-+|nao (tem|informad[oa])|sem (nome|cidade|e-?mail)|(select|choose|please|selecione)\b.*)$/;
const texto = (v) => { const t = ['string', 'number'].includes(typeof v) ? String(v).normalize('NFC').trim() : ''; return VAZIO.test(semAcento(t)) ? '' : t; };
const letras = (v) => semAcento(texto(v)).replace(/[^a-z]/g, '');
const digitos = (v) => texto(v).replace(/\D/g, '');
const repetido = (n) => /^(\d)\1*$/.test(n);

const EMAIL_FALSO = /^(teste?\d*|nao[-_.]?tem\w*|sem[-_.]?e?-?mail|no-?(reply|mail)|e-?mail|cliente|comprador|usuario|user|a+|x+|0+|1+|123\d*|asd\w*|abc)@|@(teste?|exemplo|example|dominio|domain|naotem|sememail)\.|@email\.com(\.br)?$|\.(test|invalid|local|example)$/;
export function email(v) {
  const t = texto(v).toLowerCase();
  if (t.length > 120 || !/^[a-z0-9._%+'-]+@([a-z0-9-]+\.)+[a-z]{2,24}$/.test(t)) return null;
  const [conta, site] = t.split('@');
  return EMAIL_FALSO.test(t) || conta === site.split('.')[0] ? null : t;
}

// Código do país e quantos números vêm depois dele.
const DDI = new Map(Object.entries({ BR: ['55', 10, 11], PT: ['351', 9, 9], US: ['1', 10, 10], CA: ['1', 10, 10], ES: ['34', 9, 9], MX: ['52', 10, 10], AR: ['54', 10, 11], CL: ['56', 9, 9],
  CO: ['57', 10, 10], PE: ['51', 8, 9], UY: ['598', 8, 8], PY: ['595', 9, 9], EC: ['593', 8, 9], BO: ['591', 8, 8], AO: ['244', 9, 9], MZ: ['258', 9, 9] }));
const DDD = /^(1[1-9]|2[12478]|3[1-578]|4[1-9]|5[1345]|6[1-9]|7[134579]|8[1-9]|9[1-9])/;
function brasileiro(n) {
  if (!DDD.test(n) || repetido(n.slice(-8))) return null;
  if (n.length === 10 && /^..[6-9]/.test(n)) return `55${n.slice(0, 2)}9${n.slice(2)}`; // celular escrito sem o 9 da frente
  return (n.length === 10 && /^..[2-5]/.test(n)) || (n.length === 11 && n[2] === '9') ? '55' + n : null;
}
export function telefone(v, { ddi = '', ddd = '', pais: onde = null } = {}) {
  const inteiro = /^\s*(\+|00)/.test(String(v ?? '')); // já veio com o código do país
  const area = digitos(ddd).replace(/^0+/, '');
  let n = digitos(v).replace(/^0+/, '');
  if (area && n.length <= 9) n = area + n;
  if (n.length < 8 || n.length > 15) return null;
  if (inteiro) return n.startsWith('55') ? brasileiro(n.slice(2)) : repetido(n.slice(-7)) ? null : n;
  if (onde === 'BR' || digitos(ddi) === '55') return brasileiro(n.length > 11 && n.startsWith('55') ? n.slice(2) : n);
  const [codigo, menos, mais] = DDI.get(onde) ?? [digitos(ddi), 7, 12];
  const cabe = (t) => t.length >= menos && t.length <= mais;
  if (!codigo || repetido(n.slice(-7))) return null;
  return cabe(n) ? codigo + n : n.startsWith(codigo) && cabe(n.slice(codigo.length)) ? n : null;
}

// A pessoa pode ter escrito o nome com ou sem acento, e o sobrenome no Facebook pode ser um ou todos: vão as formas possíveis.
const NOME_FALSO = /^(teste?s?|cliente|comprador|customer|buyer|usuario|user|nome|sobrenome|admin|visitante|aluno|fulan[oa]|abc|asd\w*|x+|a+)$/;
export function nomes({ nome, primeiro, ultimo }) {
  const palavras = (v) => { const t = texto(v); return /[\d@]|\b(ltda|eireli|mei|s\/a)\b/i.test(t) ? [] : t.toLowerCase().split(/\s+/).map((p) => p.replace(/[^\p{L}]/gu, '')).filter(Boolean); };
  const [todo, um, resto] = [palavras(nome), palavras(primeiro), palavras(ultimo)];
  const lista = resto.length ? [um[0] ?? todo[0], ...resto] : todo.length > 1 || !um.length ? todo : um;
  if (!lista[0] || NOME_FALSO.test(semAcento(lista[0]))) return { fn: [], ln: [] };
  const formas = (l) => [...new Set(l.filter((p) => p?.length > 1).flatMap((p) => [p, semAcento(p)]))];
  return { fn: formas([lista[0]]), ln: formas([lista.slice(1).at(-1), lista.slice(1).join('')]) };
}

const PAISES = new Map(Object.entries({ brasil: 'BR', brazil: 'BR', bra: 'BR', portugal: 'PT', prt: 'PT', estadosunidos: 'US', unitedstates: 'US', usa: 'US', espanha: 'ES', espana: 'ES', spain: 'ES', esp: 'ES',
  mexico: 'MX', mex: 'MX', argentina: 'AR', arg: 'AR', chile: 'CL', chl: 'CL', colombia: 'CO', col: 'CO', peru: 'PE', per: 'PE', angola: 'AO', mocambique: 'MZ' }));
export const pais = (v) => { const t = letras(v); return PAISES.get(t) ?? (t.length === 2 ? t.toUpperCase() : null); };
export const cidade = (v) => { const t = letras(v); return t.length > 1 ? t : null; };
const UFS = new Map(`ac acre,al alagoas,ap amapa,am amazonas,ba bahia,ce ceara,df distritofederal,es espiritosanto,go goias,ma maranhao,mt matogrosso,ms matogrossodosul,mg minasgerais,pa para,pb paraiba,pr parana,pe pernambuco,
pi piaui,rj riodejaneiro,rn riograndedonorte,rs riograndedosul,ro rondonia,rr roraima,sc santacatarina,sp saopaulo,se sergipe,to tocantins`.split(',').flatMap((x) => { const [uf, nome] = x.trim().split(' '); return [[uf, uf], [nome, uf]]; }));
export const estado = (v, onde) => { const t = letras(v); return onde === 'BR' ? UFS.get(t) ?? null : t.length === 2 ? t : null; };
export function cep(v, onde) {
  const n = digitos(v);
  if (onde === 'BR') return /^\d{7,8}$/.test(n) && !repetido(n) ? n.padStart(8, '0') : null; // número sem o zero da frente
  if (onde === 'US') return n.length >= 5 ? n.slice(0, 5) : null;
  const t = texto(v).toLowerCase().replace(/[\s-]/g, '');
  return /^(?=.*\d)[a-z0-9]{3,10}$/.test(t) ? t : null;
}
export function nascimento(v, agora) {
  const t = texto(v);
  const iso = /^(\d{4})-?(\d\d)-?(\d\d)(?!\d)/.exec(t);
  const br = /^(\d\d)[/.-](\d\d)[/.-](\d{4})/.exec(t);
  const dia = iso ? iso.slice(1, 4).join('-') : br ? [br[3], br[2], br[1]].join('-') : '';
  const idade = new Date(agora).getUTCFullYear() - Number(dia.slice(0, 4));
  return ehDia(dia) && idade >= 13 && idade <= 100 && !/^(1970|1900|2000)-01-01$/.test(dia) ? dia.replaceAll('-', '') : null; // essas três são data em branco
}
export const sexo = (v) => { const t = letras(v); return /^(m|masculino|male|homem)$/.test(t) ? 'm' : /^(f|feminino|female|mulher)$/.test(t) ? 'f' : null; };

// Só endereço de internet de verdade: rede interna e endereço de servidor não dizem quem é a pessoa.
export function ip(v) {
  const t = String(v ?? '').trim().toLowerCase().replace(/^::ffff:(?=\d+\.)/, '');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(t)) {
    const [a, b, ...resto] = t.split('.').map(Number);
    return [a, b, ...resto].some((n) => n > 255) || [0, 10, 127].includes(a) || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b < 128) ? null : t;
  }
  return /^(?=.*:.*:)[0-9a-f:]{3,45}$/.test(t) && !/^(f[cdef]|::1?$)/.test(t) ? t : null;
}
export const navegador = (v) => { const t = String(v ?? '').trim(); return /^Mozilla\/\d/.test(t) && t.length > 30 ? t.slice(0, 500) : null; };

// Códigos da Meta. O do clique nunca é cortado nem mexido: pela metade ele não vale nada.
const recente = (ms, agora) => Number(ms) > Date.UTC(2019, 0) && Number(ms) < agora + 864e5;
export const fbp = (v, agora) => { const [, ms] = /^fb\.\d\.(\d{13})\.\d{6,20}(\.[\w-]{1,20})?$/.exec(String(v ?? '')) ?? []; return ms && recente(ms, agora) ? String(v) : null; };
export const fbc = (v, agora) => { const [, ms] = /^fb\.\d\.(\d{13})\.[\w-]{20,800}(\.[\w-]{1,20})?$/.exec(String(v ?? '')) ?? []; return ms && recente(ms, agora) ? String(v) : null; };
export const doClique = (fbclid, quando) => (/^[\w-]{20,800}$/.test(String(fbclid ?? '')) ? `fb.1.${quando}.${fbclid}` : null);

// Recebe o que o checkout mandou e devolve só o que pode ser guardado e enviado.
export async function cifrar(c, { moeda = 'BRL', agora }) {
  const deFora = /^\s*(\+|00)(?!0*55)/.test(String(c.telefone ?? ''));
  const onde = pais(c.pais) ?? (moeda === 'BRL' && !deFora ? 'BR' : null);
  const claro = { em: [email(c.email)], ph: [telefone(c.telefone, { ddi: c.ddi, ddd: c.ddd, pais: onde })], ...nomes(c), ct: [cidade(c.cidade)], st: [estado(c.estado, onde)], zp: [cep(c.cep, onde)],
    country: [onde?.toLowerCase()], db: [nascimento(c.nascimento, agora)], ge: [sexo(c.sexo)] };
  const saida = {};
  for (const [k, lista] of Object.entries(claro)) { const l = lista.filter(Boolean); if (l.length) saida[k] = await Promise.all(l.map(cifra)); }
  return saida;
}
