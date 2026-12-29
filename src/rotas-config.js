// Telas de configuração: dashboards, integrações, taxas, despesas, metas, regras e notificações.
import { agir, liberado } from './agir.js';
import { chavePublica, guardarAparelho, lerPreferencias, mandarTeste, salvarPreferencias } from './avisar.js';
import { consulta, deJson, gravarVarias, juntas, lerAjuste, linhas, rodar, salvarAjuste, todas, uma } from './banco.js';
import { apagarDashboard, aplicar, dashboards, escolherProduto, ordenar, previa, salvarCartoes, salvarDashboard, situar } from './dashboards.js';
import { cobrar } from './dinheiro.js';
import { conferirPixel } from './conferir.js';
import { soltar, TRAVAS } from './envio.js';
import { buscarContas, lerConta, pixelsDaConta } from './meta.js';
import { appDoFacebook, guardarApp, guardarContas, guardarPerfil, irAoFacebook, sugerirApp, usarPerfil, voltarDoFacebook } from './perfis.js';
import { apagarPixel, EVENTOS, listarPixels, mudarModo, salvarPixel, umPixel } from './pixel.js';
import { PLATAFORMAS } from './plataformas.js';
import { Recusa } from './recusa.js';
import { METRICAS, rodarRegra, salvarRegra } from './regras.js';
import { bloquearSite, salvarIc, sobreTeste, testarPagina, verTeste } from './site.js';
import { acessoDa } from './tarefas.js';
import { diaDe, ehDia, fimDoMes, mesDe, somaDias } from './tempo.js';
import { limpar } from './utm.js';
import { apagarWebhook, conferirAviso, dispensar, ensinar, listarAvisos, listarWebhooks, reler, salvarWebhook } from './webhooks.js';

const numero = (v, min, max, mensagem) => { const n = Number(v); if (v === '' || v === null || !Number.isFinite(n) || n < min || n > max) throw new Recusa(mensagem); return n; };
const daLista = async (db, tabela, id, mensagem) => { const l = await uma(db, `SELECT * FROM ${tabela} WHERE id = ?`, Number(id) || 0); if (!l) throw new Recusa(mensagem, 404); return l; };
const dashOuNada = async (db, id) => (id && await uma(db, 'SELECT id FROM dashboards WHERE id = ?', String(id)) ? String(id) : null);

const taxas = (db) => todas({
  taxas: linhas(db, 'SELECT * FROM taxas ORDER BY tipo, id'),
  contas: linhas(db, 'SELECT id, nome, moeda, imposto_pct FROM contas WHERE ativa = 1 ORDER BY nome'),
  produtos: linhas(db, `SELECT p.nome, p.dash_id, p.como, (SELECT c.valor FROM custos c WHERE c.produto = p.nome ORDER BY c.desde DESC LIMIT 1) AS custo,
    (SELECT c.desde FROM custos c WHERE c.produto = p.nome ORDER BY c.desde DESC LIMIT 1) AS custo_desde FROM produtos p ORDER BY p.nome`),
});

export default {
  // ---------- Dashboards ----------
  'GET dashboards': ({ db }) => todas({ dashboards: dashboards(db), produtos: linhas(db, 'SELECT nome, dash_id, como FROM produtos ORDER BY nome') }),
  'POST dashboards': async ({ db, corpo, agora }) => ({ id: await salvarDashboard(db, corpo, agora) }),
  'POST dashboards/previa': ({ db, corpo }) => previa(db, corpo),
  'POST dashboards/apagar': async ({ db, corpo }) => { await apagarDashboard(db, String(corpo.id ?? '')); return { ok: true }; },
  'POST dashboards/ordem': async ({ db, corpo }) => { await ordenar(db, Array.isArray(corpo.ids) ? corpo.ids : []); return { ok: true }; },
  'POST dashboards/produto': async ({ db, corpo }) => { await escolherProduto(db, String(corpo.nome ?? ''), corpo.auto ? undefined : await dashOuNada(db, corpo.dash_id)); return { ok: true }; },
  'POST dashboards/cartoes': async ({ db, corpo }) => { await salvarCartoes(db, corpo); return { ok: true }; },

  // ---------- Anúncios ----------
  async 'GET contas'({ db, env }) {
    const r = await todas({ contas: linhas(db, 'SELECT * FROM contas ORDER BY nome COLLATE NOCASE'), perfis: linhas(db, 'SELECT id, nome, criado_em, vence_em, ve FROM perfis ORDER BY id'), facebook: appDoFacebook(db), tem_token: Boolean(env.META_TOKEN) });
    return { ...r, perfis: r.perfis.map((p) => ({ ...p, ve: deJson(p.ve, []) })) };
  },
  async 'POST contas/buscar'({ db, env, corpo }) {
    const perfil = corpo.perfil ? await daLista(db, 'perfis', corpo.perfil, 'Esse perfil não existe mais.') : null;
    const acesso = await acessoDa(env, perfil && { perfil_id: perfil.id, acesso: perfil.acesso });
    if (!acesso) throw new Recusa('Falta o acesso da Meta. Adicione um perfil.');
    const n = String(corpo.id ?? '').replace(/\D/g, '');
    const achadas = n ? [await lerConta(acesso, n, env.BUSCAR)] : await buscarContas(acesso, env.BUSCAR);
    return { achadas: achadas.length, novas: await guardarContas(db, achadas, perfil?.id, !n) };
  },
  async 'POST contas'({ db, corpo }) {
    // Uma conta (id) ou várias de uma vez (ids): é o "Ativar todas".
    const ids = [...new Set([corpo.ids ?? corpo.id ?? ''].flat().map(String))];
    const DELAS = 'id IN (SELECT value FROM json_each(?))';
    if (!ids.length || (await uma(db, `SELECT COUNT(*) AS n FROM contas WHERE ${DELAS}`, JSON.stringify(ids))).n < ids.length) throw new Recusa('Conta não encontrada.', 404);
    if (typeof corpo.ativa === 'boolean') await rodar(db, `UPDATE contas SET ativa = ?, erro = NULL WHERE ${DELAS}`, Number(corpo.ativa), JSON.stringify(ids));
    if (corpo.imposto_pct !== undefined) await rodar(db, `UPDATE contas SET imposto_pct = ? WHERE ${DELAS}`, numero(corpo.imposto_pct, 0, 100, 'O imposto vai de 0 a 100.'), JSON.stringify(ids));
    // Dentro de uma dashboard, a chavinha diz se a conta faz parte dela.
    if (corpo.dash && typeof corpo.nela === 'boolean') {
      const d = (await dashboards(db)).find((x) => x.id === corpo.dash);
      if (!d) throw new Recusa('Essa dashboard não existe mais.', 404);
      const contas = d.contas.filter((c) => !ids.includes(c));
      if (corpo.nela) { contas.push(...ids); await rodar(db, `UPDATE contas SET ativa = 1 WHERE ${DELAS}`, JSON.stringify(ids)); }
      await rodar(db, 'UPDATE dashboards SET contas = ? WHERE id = ?', JSON.stringify(contas), d.id);
      await aplicar(db);
    }
    return { ok: true };
  },
  async 'POST perfis'({ db, env, corpo, agora }) {
    const acesso = String(corpo.acesso ?? '').trim();
    if (!/^[\w|-]{40,600}$/.test(acesso)) throw new Recusa('Cole o código de acesso inteiro, sem espaços.');
    return guardarPerfil(env, acesso, { nome: corpo.nome, dash: await dashOuNada(db, corpo.dash) }, agora);
  },
  'POST perfis/dash': async ({ db, corpo }) => { await usarPerfil(db, corpo); return { ok: true }; },
  // Botão do Facebook. O endereço de volta é o próprio painel, e tem que ser igual ao cadastrado no app.
  'GET facebook': async ({ env, url }) => ({ app: await sugerirApp(env), volta: url.origin + '/' }),
  'POST facebook/app': async ({ env, corpo }) => { await guardarApp(env, corpo); return { ok: true }; },
  'POST facebook/ida': async ({ db, env, corpo, url, agora }) => ({ endereco: await irAoFacebook(env, url.origin, agora, { app: corpo.app, dash: await dashOuNada(db, corpo.dash) }) }),
  'POST facebook/volta': ({ env, corpo, url, agora }) => voltarDoFacebook(env, corpo, url.origin, agora),
  async 'POST perfis/apagar'({ db, corpo }) {
    const id = Number(corpo.id) || 0;
    // A conta que nunca foi lida sai junto: sem o perfil, ninguém a abre. A que já tem número fica, desligada.
    await db.batch([db.prepare('DELETE FROM contas WHERE perfil_id = ? AND gasto_em IS NULL').bind(id), db.prepare('UPDATE contas SET ativa = 0, perfil_id = NULL WHERE perfil_id = ?').bind(id), db.prepare('DELETE FROM perfis WHERE id = ?').bind(id),
      db.prepare(`UPDATE dashboards SET perfis = (SELECT json_group_array(j.value) FROM json_each(dashboards.perfis) j WHERE j.value <> ?),
        contas = (SELECT json_group_array(j.value) FROM json_each(dashboards.contas) j WHERE EXISTS (SELECT 1 FROM contas c WHERE c.id = j.value))`).bind(id)]);
    return { ok: true };
  },

  // ---------- Webhooks ----------
  'GET webhooks': async ({ db, url, p, agora }) => ({ plataformas: PLATAFORMAS, webhooks: (await listarWebhooks(db, p.dash, somaDias(diaDe(agora), -29))).map((w) => ({ ...w, mapa: deJson(w.mapa, {}), endereco: `${url.origin}/w/${w.chave}` })) }),
  'POST webhooks': async ({ db, corpo, agora }) => {
    const id = await salvarWebhook(db, corpo, agora);
    if (corpo.id && 'dash_id' in corpo) await situar(db);
    return { id };
  },
  'POST webhooks/apagar': async ({ db, corpo }) => { await apagarWebhook(db, Number(corpo.id) || 0); return { ok: true }; },
  'GET avisos': async ({ db, q }) => ({ avisos: await listarAvisos(db, Number(q('webhook')) || null, q('so')) }),
  async 'GET aviso'({ db, q, agora }) {
    const a = await conferirAviso(db, Number(q('id')) || 0, agora);
    if (!a) throw new Recusa('Aviso não encontrado.', 404);
    return a;
  },
  async 'POST aviso'({ db, corpo, agora }) {
    if (corpo.dispensar) { if (!(await dispensar(db, Number(corpo.id) || 0))) throw new Recusa('Este aviso não está mais esperando conferência.', 404); return { ok: true }; }
    if (corpo.ensaio) return await conferirAviso(db, Number(corpo.id) || 0, agora, corpo.ensaio) ?? (() => { throw new Recusa('Aviso não encontrado.', 404); })();
    if (!(await ensinar(db, Number(corpo.webhook) || 0, corpo.mapa ?? {}))) throw new Recusa('Esse webhook não existe mais.', 404);
    return { ok: true };
  },
  'POST aviso/reler': ({ db, corpo, agora }) => reler(db, Number(corpo.webhook) || 0, Number(corpo.depois_de) || 0, agora),

  // ---------- Página e pixel ----------
  // O script, os endereços em que ele apareceu e o que chegou desde ontem.
  async 'GET pagina'({ db, url, p, agora }) {
    const ontem = somaDias(diaDe(agora), -1);
    const { sites, outros, ...lido } = await todas({ sites: lerAjuste(db, 'sites'), outros: lerAjuste(db, 'outros'), pixels: linhas(db, 'SELECT nome, numero, dash_id, modo, livre FROM pixels ORDER BY id'),
      // botao: o do último IC. O banco pega os campos soltos da mesma linha do MAX.
      chegando: linhas(db, 'SELECT site, tipo, COUNT(*) AS n, SUM(anuncio_id IS NOT NULL) AS de_anuncio, MAX(em) AS em, botao FROM eventos WHERE dia >= ? GROUP BY site, tipo', ontem),
      vendas: uma(db, "SELECT COUNT(DISTINCT grupo) AS n, COUNT(DISTINCT CASE WHEN via = 'utm' THEN grupo END) AS com_utm FROM vendas WHERE dia >= ?1 AND situacao = 'paga' AND fora = 0 AND (?2 IS NULL OR dash_id = ?2)", ontem, p.dash) });
    return { ...lido, sites: deJson(sites, []), outros: deJson(outros, {}), script: `${url.origin}/t.js` };
  },
  'POST pagina/site': async ({ db, corpo }) => { await bloquearSite(db, corpo); return { ok: true }; },
  'POST pagina/ic': async ({ db, corpo }) => { await salvarIc(db, corpo); return { ok: true }; },
  // Separado do de cima porque a tela de Testes pergunta de novo a cada 3 segundos.
  async 'GET teste'({ db, p }) {
    const [ajustes, ofertas, { results: pixels }] = await juntas(db, [...sobreTeste(db), consulta(db, 'SELECT numero, nome, dash_id, modo FROM pixels ORDER BY id')]);
    return { teste: verTeste([ajustes, ofertas], p.dash), pixels };
  },
  'POST testar': async ({ db, env, corpo, url, agora }) => testarPagina(env, String(corpo.endereco ?? '').trim(), url.origin, agora, await dashOuNada(db, corpo.dash)),
  async 'GET pixels'({ db, p, agora }) {
    const { outros, sites, ...lido } = await todas({ pixels: listarPixels(db, agora), outros: lerAjuste(db, 'outros'), sites: lerAjuste(db, 'sites'),
      ultimos: linhas(db, `SELECT e.id, e.em, e.evento, e.situacao, e.motivo, e.detalhe, e.venda_id, e.quando, e.tentativas, e.pixel_id, p.nome, v.produto, v.bruto FROM pixel_eventos e JOIN pixels p ON p.id = e.pixel_id LEFT JOIN vendas v ON v.id = e.venda_id WHERE ?1 IS NULL OR p.dash_id = ?1 ORDER BY e.id DESC LIMIT 40`, p.dash) });
    const desde = Math.min(...lido.pixels.filter((x) => x.modo !== 'desligado').map((x) => x.desde));
    return { ...lido, sites: deJson(sites, []).filter((s) => !s.fora), eventos: EVENTOS, travas: Object.fromEntries(Object.entries(TRAVAS).map(([k, [texto, dura]]) => [k, { texto, dura }])), outros: deJson(outros, {}),
      // Venda sem dashboard não vai para pixel nenhum: não dá para saber de qual oferta ela é.
      sem_dash: Number.isFinite(desde) ? (await uma(db, "SELECT COUNT(DISTINCT grupo) AS n FROM vendas WHERE dia >= ? AND dash_id IS NULL AND situacao = 'paga' AND fora = 0 AND paga_em >= ?", somaDias(diaDe(agora), -7), Math.max(desde, agora - 7 * 864e5))).n : 0 };
  },
  'POST pixels': async ({ env, corpo, agora }) => ({ id: await salvarPixel(env, corpo, agora) }),
  'POST pixels/modo': async ({ env, corpo, agora }) => { await mudarModo(env, corpo, agora); return { ok: true }; },
  'POST pixels/apagar': async ({ db, corpo }) => { await apagarPixel(db, corpo.id); return { ok: true }; },
  'GET pixels/conferir': async ({ env, q, agora }) => conferirPixel(env, await umPixel(env.DB, q('id')), agora),
  async 'GET pixels/evento'({ db, q }) {
    const e = await uma(db, 'SELECT id, evento, situacao, motivo, detalhe, corpo FROM pixel_eventos WHERE id = ?', Number(q('id')) || 0);
    if (!e) throw new Recusa('Esse envio não existe mais.', 404);
    return { ...e, corpo: deJson(e.corpo, null) };
  },
  'POST pixels/evento': ({ env, corpo, agora }) => soltar(env, corpo.id, agora),
  // Os pixels que as contas de anúncio usam, para escolher sem copiar número. Dentro de uma dashboard, só os das contas dela.
  async 'GET pixels/lista'({ db, env, p }) {
    const achados = new Map();
    let erro = null;
    for (const c of (await linhas(db, `SELECT c.id, c.nome, c.perfil_id, p.acesso FROM contas c LEFT JOIN perfis p ON p.id = c.perfil_id
      WHERE c.ativa = 1 AND (?1 IS NULL OR c.id IN (SELECT j.value FROM dashboards d, json_each(d.contas) j WHERE d.id = ?1))`, p.dash)).slice(0, 25)) {
      try {
        for (const x of await pixelsDaConta(await acessoDa(env, c), c.id, env.BUSCAR)) {
          const ja = achados.get(x.id) ?? { numero: x.id, nome: x.name, ultimo: x.last_fired_time ?? null, perfil_id: c.perfil_id, contas: [] };
          ja.contas.push(c.nome);
          achados.set(x.id, ja);
        }
      } catch (e) { erro = e.message; }
    }
    return { achados: [...achados.values()], erro: achados.size ? null : erro };
  },

  // ---------- Dinheiro ----------
  'GET taxas': ({ db }) => taxas(db),
  async 'POST taxas'({ db, corpo: d, agora }) {
    if (d.apagar) await rodar(db, 'DELETE FROM taxas WHERE id = ?', Number(d.apagar));
    else {
      const linha = { nome: limpar(d.nome, 60) ?? (d.tipo === 'imposto' ? 'Imposto' : 'Taxa'), tipo: d.tipo === 'imposto' ? 'imposto' : 'taxa', base: d.base === 'liquido' ? 'liquido' : 'bruto', pct: numero(d.pct || 0, 0, 100, 'A porcentagem vai de 0 a 100.'),
        fixo: Math.round(numero(d.fixo || 0, 0, 1e7, 'Valor fixo inválido.')), metodo: limpar(d.metodo, 20), plataforma: limpar(d.plataforma, 40), dash_id: await dashOuNada(db, d.dash_id), desde: d.so_novas ? diaDe(agora) : '' };
      if (!linha.pct && !linha.fixo) throw new Recusa('Diga a porcentagem ou o valor por venda.');
      if (d.id) {
        const { desde, ...resto } = linha; // editar não muda a partir de quando ela vale
        await daLista(db, 'taxas', d.id, 'Essa taxa não existe mais.');
        await rodar(db, `UPDATE taxas SET ${Object.keys(resto).map((c) => c + ' = ?').join(', ')} WHERE id = ?`, ...Object.values(resto), Number(d.id));
      } else await rodar(db, `INSERT INTO taxas (${Object.keys(linha).join(', ')}) VALUES (${Object.keys(linha).map(() => '?').join(', ')})`, ...Object.values(linha));
    }
    await cobrar(db);
    return taxas(db);
  },
  async 'POST custos'({ db, corpo: d, agora }) {
    const produto = limpar(d.produto, 200);
    if (!produto) throw new Recusa('Escolha o produto.');
    const valor = Math.round(numero(d.valor, 0, 1e8, 'Custo inválido.'));
    if (d.so_novas) await rodar(db, 'INSERT INTO custos (produto, desde, valor) VALUES (?, ?, ?) ON CONFLICT (produto, desde) DO UPDATE SET valor = excluded.valor', produto, diaDe(agora), valor);
    else await db.batch([db.prepare('DELETE FROM custos WHERE produto = ?').bind(produto), db.prepare("INSERT INTO custos (produto, desde, valor) VALUES (?, '', ?)").bind(produto, valor)]);
    await cobrar(db);
    return taxas(db);
  },
  'GET despesas': async ({ db, p }) => ({ despesas: await linhas(db, 'SELECT * FROM despesas WHERE ?1 IS NULL OR dash_id = ?1 ORDER BY dia DESC, id DESC LIMIT 300', p.dash) }),
  async 'POST despesas'({ db, corpo: d, agora }) {
    if (d.apagar) return rodar(db, 'DELETE FROM despesas WHERE id = ?', Number(d.apagar)).then(() => ({ ok: true }));
    const atual = d.id ? await daLista(db, 'despesas', d.id, 'Essa despesa não existe mais.') : null;
    if (d.parar && atual) return rodar(db, 'UPDATE despesas SET ate = ? WHERE id = ?', diaDe(agora), atual.id).then(() => ({ ok: true }));
    const nome = limpar(d.nome, 80);
    if (!nome) throw new Recusa('Escreva o que é a despesa.');
    if (!ehDia(d.dia)) throw new Recusa('Escolha a data.');
    const linha = [await dashOuNada(db, d.dash_id), nome, limpar(d.categoria, 40) ?? 'Outros', Math.round(numero(d.valor, 1, 1e10, 'Diga o valor.')), d.dia, Number(d.mensal === true)];
    if (atual) await rodar(db, 'UPDATE despesas SET dash_id = ?, nome = ?, categoria = ?, valor = ?, dia = ?, mensal = ? WHERE id = ?', ...linha, atual.id);
    else await rodar(db, 'INSERT INTO despesas (dash_id, nome, categoria, valor, dia, mensal) VALUES (?, ?, ?, ?, ?, ?)', ...linha);
    return { ok: true };
  },
  async 'POST metas'({ db, corpo: d, agora }) {
    const [hoje, dash] = [diaDe(agora), await dashOuNada(db, d.dash_id) ?? 'geral'];
    if (!['receita', 'lucro'].includes(d.tipo)) throw new Recusa('Escolha faturamento ou lucro.');
    // A meta nova começa hoje; os dias que já passaram ficam com a meta que tinham.
    await db.batch([db.prepare('DELETE FROM metas WHERE dash_id = ? AND tipo = ? AND de >= ?').bind(dash, d.tipo, hoje), db.prepare('UPDATE metas SET ate = ? WHERE dash_id = ? AND tipo = ? AND ate >= ?').bind(somaDias(hoje, -1), dash, d.tipo, hoje)]);
    if (d.valor) await rodar(db, 'INSERT INTO metas (dash_id, tipo, valor, de, ate) VALUES (?, ?, ?, ?, ?)', dash, d.tipo, Math.round(numero(d.valor, 100, 1e10, 'Diga o valor da meta.')), hoje, somaDias(hoje, [1, 7, 15, 30].includes(Number(d.dias)) ? Number(d.dias) - 1 : 0));
    return { ok: true };
  },

  // ---------- Regras e mudanças na Meta ----------
  async 'GET regras'({ db }) {
    const r = await todas({ acoes: liberado(db), regras: linhas(db, 'SELECT * FROM regras ORDER BY id'), registros: linhas(db, 'SELECT g.*, r.nome AS regra FROM registros g LEFT JOIN regras r ON r.id = g.regra_id WHERE g.regra_id > 0 ORDER BY g.id DESC LIMIT 60') });
    return { ...r, metricas: METRICAS, regras: r.regras.map((x) => ({ ...x, regra: deJson(x.regra, {}) })) };
  },
  'POST regras': async ({ db, corpo, agora }) => {
    if (corpo.apagar) { await rodar(db, 'DELETE FROM regras WHERE id = ?', Number(corpo.apagar)); return { ok: true }; }
    if (corpo.id && typeof corpo.ativa === 'boolean' && !corpo.regra) { await rodar(db, 'UPDATE regras SET ativa = ? WHERE id = ?', Number(corpo.ativa), Number(corpo.id)); return { ok: true }; }
    return { id: await salvarRegra(db, corpo, agora) };
  },
  'POST regras/rodar': async ({ db, env, corpo, agora }) => rodarRegra(env, await daLista(db, 'regras', corpo.id, 'Essa regra não existe mais.'), agora),
  'POST acoes': async ({ db, corpo }) => { await salvarAjuste(db, 'acoes', corpo.ligar === true ? '1' : '0'); return { acoes: corpo.ligar === true }; },
  'POST objeto': ({ env, corpo, agora }) => agir(env, corpo, agora),

  // ---------- Notificações ----------
  async 'GET notificacoes'({ db }) {
    const r = await todas({ lista: linhas(db, 'SELECT * FROM notificacoes ORDER BY id DESC LIMIT 40'), lidas: lerAjuste(db, 'lidas'), preferencias: lerPreferencias(db), aparelhos: linhas(db, 'SELECT endereco, nome, criado_em FROM aparelhos ORDER BY criado_em') });
    return { ...r, lidas: Number(r.lidas ?? 0) };
  },
  'GET notificacoes/ultima': async ({ db }) => (await uma(db, 'SELECT * FROM notificacoes ORDER BY id DESC LIMIT 1')) ?? {},
  // Para o celular: o que ele ainda não mostrou, do mais antigo para o mais novo. Aparelho novo, ou que já mostrou tudo, recebe só o último.
  'GET notificacoes/novas': async ({ db, q, agora }) => {
    const depois = Number(q('depois')) || 0;
    const novas = depois > 0 ? await linhas(db, 'SELECT id, em, tipo, titulo, texto FROM notificacoes WHERE id > ? AND em > ? ORDER BY id DESC LIMIT 8', depois, agora - 864e5) : [];
    return { lista: novas.length ? novas.reverse() : await linhas(db, 'SELECT id, em, tipo, titulo, texto FROM notificacoes ORDER BY id DESC LIMIT 1') };
  },
  'GET notificacoes/chave': async ({ env }) => ({ chave: await chavePublica(env) }),
  'POST notificacoes/lidas': async ({ db }) => { await rodar(db, "INSERT INTO ajustes (chave, valor) SELECT 'lidas', CAST(COALESCE(MAX(id), 0) AS TEXT) FROM notificacoes WHERE true ON CONFLICT (chave) DO UPDATE SET valor = excluded.valor"); return { ok: true }; },
  'POST notificacoes': async ({ db, corpo }) => ({ preferencias: await salvarPreferencias(db, corpo) }),
  'POST notificacoes/teste': async ({ env, agora }) => { await mandarTeste(env, agora); return { ok: true }; },
  async 'POST aparelhos'({ db, corpo, url, agora }) {
    if (corpo.apagar) { await rodar(db, 'DELETE FROM aparelhos WHERE endereco = ?', String(corpo.apagar)); return { ok: true }; }
    if (url.protocol === 'https:') await salvarAjuste(db, 'endereco', url.origin);
    await guardarAparelho(db, corpo, agora);
    return { ok: true };
  },

  // ---------- Vendas de antes ----------
  // Cada linha é o total de um dia, de um mês fechado ou de um pedaço (dia + ate), com ou sem anúncio.
  // Repetir a importação troca os números, não soma de novo.
  async 'POST importar'({ db, corpo, agora }) {
    const lista = Array.isArray(corpo.linhas) ? corpo.linhas : [];
    const hoje = diaDe(agora);
    if (!lista.length || lista.length > 5000) throw new Recusa('Cole de 1 a 5.000 linhas por vez.');
    const registros = lista.map((l, i) => {
      const onde = 'linha ' + (i + 1);
      const inteiro = (v) => Math.round(numero(v ?? 0, 0, 1e12, `Número inválido em ${onde}.`));
      const objeto = (v) => { const id = String(v ?? ''); if (!/^\d{0,25}$/.test(id)) throw new Recusa(`Anúncio inválido na ${onde}.`); return id; };
      const mes = /^\d{4}-\d{2}$/.test(l.dia ?? '');
      if (mes && l.dia >= mesDe(hoje)) throw new Recusa('O mês atual ainda não fechou: importe os dias dele.');
      const de = mes ? l.dia + '-01' : l.dia;
      if (!ehDia(de)) throw new Recusa(`Data inválida na ${onde}.`);
      const ate = mes ? fimDoMes(l.dia) : l.ate ?? de;
      if (!ehDia(ate) || ate < de || ate > hoje) throw new Recusa(`Data inválida na ${onde}.`);
      const vendas = inteiro(l.vendas);
      return { de, ate, produto: limpar(l.produto, 200) ?? 'Vendas antigas', plataforma: limpar(l.plataforma, 40)?.toLowerCase() ?? 'antigas',
        campanha_id: objeto(l.campanha), conjunto_id: objeto(l.conjunto), anuncio_id: objeto(l.anuncio), pedidos: Math.max(inteiro(l.pedidos ?? vendas), vendas), vendas, unidades: inteiro(l.unidades ?? vendas),
        pendentes: inteiro(l.pendentes), devolvidas: inteiro(l.devolvidas), bruto: inteiro(l.bruto ?? l.receita), receita: inteiro(l.receita), valor_pendente: inteiro(l.valor_pendente), valor_devolvido: inteiro(l.valor_devolvido) };
    });
    const chaves = ['de', 'ate', 'produto', 'plataforma', 'campanha_id', 'conjunto_id', 'anuncio_id'];
    await gravarVarias(db, 'passado', chaves, Object.keys(registros[0]), registros);
    await gravarVarias(db, 'produtos', ['nome'], ['nome', 'visto_em'], [...new Set(registros.map((r) => r.produto))].map((nome) => ({ nome, visto_em: agora })), { soNovas: true });
    await aplicar(db);
    return { linhas: registros.length };
  },
  'GET importar': async ({ db }) => ({ blocos: await linhas(db, `SELECT plataforma, CASE WHEN de = ate THEN 'dia' ELSE 'periodo' END AS por, MIN(de) AS de, MAX(ate) AS ate, SUM(vendas) AS vendas, SUM(receita) AS receita, SUM(pedidos) AS pedidos FROM passado GROUP BY 1, 2 ORDER BY 3`) }),
  'POST importar/apagar': async ({ db, corpo }) => { await rodar(db, `DELETE FROM passado WHERE plataforma = ? AND (de = ate) = ?`, String(corpo.plataforma ?? ''), Number(corpo.por === 'dia')); return { ok: true }; },
};
