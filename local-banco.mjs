// Imita o banco da Cloudflare (D1) usando o SQLite que já vem no Node.
import { DatabaseSync } from 'node:sqlite';

const LEITURA = /^\s*(select|with|explain)\b/i;
const DEVOLVE = /\breturning\b/i;

export function abrirBanco(caminho = ':memory:') {
  const sqlite = new DatabaseSync(caminho);
  if (caminho !== ':memory:') sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL');
  const comando = (sql, args = []) => {
    const ler = () => {
      const results = sqlite.prepare(sql).all(...args).map((l) => ({ ...l }));
      return { success: true, results, meta: { changes: LEITURA.test(sql) ? 0 : Number(sqlite.prepare('SELECT changes() AS n').get().n) } };
    };
    const gravar = () => ({ success: true, results: [], meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) } });
    return {
      sql,
      bind(...valores) {
        // O D1 recusa undefined. Recusar aqui também faz o erro aparecer no teste, e não no ar.
        if (valores.some((v) => v === undefined)) throw new TypeError('D1: valor undefined em ' + sql.slice(0, 80));
        return comando(sql, valores);
      },
      ja: () => (LEITURA.test(sql) || DEVOLVE.test(sql) ? ler() : gravar()),
      async all() { return ler(); },
      async first() { const l = sqlite.prepare(sql).get(...args); return l ? { ...l } : null; },
      async run() { return gravar(); },
    };
  };
  return {
    prepare: (sql) => comando(sql),
    async batch(lista) {
      sqlite.exec('BEGIN');
      try {
        const saida = lista.map((c) => c.ja()); // sem pausa no meio: outro pedido não pode entrar nesta gravação
        sqlite.exec('COMMIT');
        return saida;
      } catch (e) { sqlite.exec('ROLLBACK'); throw e; }
    },
    fechar: () => sqlite.close(),
  };
}
