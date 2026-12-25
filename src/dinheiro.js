// Impostos, taxas, custo de produto, despesas e metas.
import { consulta, juntas, linhas } from './banco.js';
import { fimDoMes, mesDe, somaMeses } from './tempo.js';

const soma = (tipo) => `CAST(ROUND(COALESCE((SELECT SUM(x.pct / 100.0 * CASE x.base WHEN 'liquido' THEN v.liquido ELSE v.bruto END + x.fixo) FROM taxas x
  WHERE x.tipo = '${tipo}' AND v.dia >= x.desde AND (x.metodo IS NULL OR x.metodo = v.metodo) AND (x.plataforma IS NULL OR x.plataforma = v.plataforma)
    AND (x.dash_id IS NULL OR x.dash_id = v.dash_id)), 0)) AS INTEGER)`;

// O que sai da venda além da taxa que a plataforma já descontou. Refaz só o que mudou.
export const quantoSai = (db, id = null) => consulta(db, `UPDATE vendas SET imposto = n.imposto, taxas = n.taxas, custo = n.custo FROM (
    SELECT v.id, ${soma('imposto')} AS imposto, ${soma('taxa')} AS taxas,
      COALESCE((SELECT SUM((SELECT c.valor FROM custos c WHERE c.produto = json_extract(i.value, '$.nome') AND c.desde <= v.dia ORDER BY c.desde DESC LIMIT 1))
        FROM json_each(v.itens) i), 0) AS custo
    FROM vendas v ${id ? 'WHERE v.id = ?1' : ''}) n
  WHERE n.id = vendas.id AND (n.imposto <> vendas.imposto OR n.taxas <> vendas.taxas OR n.custo <> vendas.custo)`, ...(id ? [id] : []));
export const cobrar = (db) => juntas(db, [quantoSai(db)]);

// Despesa mensal cai todo mês no mesmo dia. Dia 31 em mês curto cai no último dia.
export function noPeriodo(lista, de, ate) {
  const saida = [];
  for (const d of lista) {
    if (!d.mensal) { if (d.dia >= de && d.dia <= ate) saida.push(d); continue; }
    for (let m = mesDe(d.dia > de ? d.dia : de); m <= mesDe(ate); m = somaMeses(m, 1)) {
      const [certo, fim] = [`${m}-${d.dia.slice(8)}`, fimDoMes(m)];
      const dia = certo > fim ? fim : certo;
      if (dia >= d.dia && dia >= de && dia <= ate && (!d.ate || dia <= d.ate)) saida.push({ ...d, dia });
    }
  }
  return saida;
}
export async function despesasDe(db, dash, de, ate) {
  const lista = await linhas(db, 'SELECT * FROM despesas WHERE (?1 IS NULL OR dash_id = ?1) AND (mensal = 1 OR dia BETWEEN ?2 AND ?3)', dash ?? null, de, ate);
  return noPeriodo(lista, de, ate);
}

export const metasDoDia = (db, dash, dia) => linhas(db, 'SELECT tipo, valor, ate FROM metas WHERE dash_id = ?1 AND ?2 BETWEEN de AND ate ORDER BY de', dash ?? 'geral', dia);
