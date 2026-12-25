// Tudo no horário de Brasília (o Brasil não tem mais horário de verão).
const FUSO = -3 * 3600e3;

export const diaDe = (ms) => new Date(ms + FUSO).toISOString().slice(0, 10);
export const horaDe = (ms) => new Date(ms + FUSO).getUTCHours();
export const minutoDe = (ms) => new Date(ms + FUSO).getUTCMinutes();
export const somaDias = (dia, n) =>
  new Date(Date.parse(dia + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);

export function ehDia(t) {
  if (typeof t !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(t)) return false;
  const ms = Date.parse(t + 'T12:00:00Z');
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === t;
}

export const mesDe = (dia) => dia.slice(0, 7);
export const somaMeses = (mes, n) => new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) - 1 + n, 1)).toISOString().slice(0, 7);
export const fimDoMes = (mes) => somaDias(somaMeses(mes, 1) + '-01', -1);
export const quantosDias = (de, ate) => Math.round((Date.parse(ate + 'T12:00:00Z') - Date.parse(de + 'T12:00:00Z')) / 864e5) + 1;

// Do primeiro ao último mês que cabe inteiro no período. Sem nenhum, devolve null.
export function mesesInteiros(de, ate) {
  const a = de.endsWith('-01') ? mesDe(de) : somaMeses(mesDe(de), 1);
  const b = ate === fimDoMes(mesDe(ate)) ? mesDe(ate) : somaMeses(mesDe(ate), -1);
  return a <= b ? [a, b] : null;
}
