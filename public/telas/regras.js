import { $, api, campo, chavinha, confirmar, el, emCentavos, escolha, fazer, haQuanto, horaCerta, icone, janela, marcar, nada, num, pct, plural, reais, recado, semCentavos, tabela, vazio, vezes } from '../base.js';
import { est, nomeDaDash, paraDash, salvar } from '../nucleo.js';

const NIVEL = { campanha: 'campanhas', conjunto: 'conjuntos', anuncio: 'anúncios' };
const OP = { maior: 'maior que', menor: 'menor que', igual: 'igual a', diferente: 'diferente de' };
const PERIODO = [['hoje', 'Hoje'], ['ontem', 'Ontem'], ...[2, 3, 4, 5, 6, 7, 14, 30].map((n) => [String(n), `Últimos ${n} dias`]), ['maximo', 'Todo o período guardado']];
const CADA = { 5: '5 min', 10: '10 min', 15: '15 min', 30: '30 min', 60: '1 hora', 120: '2 horas', 180: '3 horas', 360: '6 horas' };
const ACAO = { pausar: 'Pausar', ligar: 'Ligar', aumentar: 'Aumentar', diminuir: 'Diminuir', definir: 'Definir em' };
const HORAS = Array.from({ length: 24 }, (_, h) => [h, `${h}h`]);

const ler = { dinheiro: reais, pct, vezes, numero: num };
// Na tela: 30,00 e 20%. Guardado: centavos e fração.
const paraTela = (v, tipo) => (nada(v) ? '' : tipo === 'dinheiro' ? semCentavos(v) : tipo === 'pct' ? num(v * 100) : num(v));
const daTela = (t, tipo) => { const n = emCentavos(t); return n === null ? '' : tipo === 'dinheiro' ? n : tipo === 'pct' ? n / 1e4 : n / 100; };

function frase(r, metricas) {
  const x = r.regra;
  const cond = x.condicoes.map((c) => `${metricas[c.metrica][0]}${c.de === 'dashboard' ? ' da dashboard' : ''} ${OP[c.op]} ${ler[metricas[c.metrica][1]](c.valor)}`).join(' e ');
  const a = x.acao;
  const oque = a.tipo === 'pausar' || a.tipo === 'ligar' ? `${ACAO[a.tipo]} ${NIVEL[x.nivel]}` : `${ACAO[a.tipo]} ${a.em === 'lance' ? 'o lance' : 'o orçamento'} ${a.tipo === 'definir' ? '' : 'em '}${a.modo === 'pct' ? `${num(a.valor)}%` : reais(a.valor)} de ${NIVEL[x.nivel]}${a.maximo ? `, até ${reais(a.maximo)}` : ''}`;
  const alvo = [x.alvo.nome ? `com “${x.alvo.nome}”` : null, x.alvo.naoContem ? `sem “${x.alvo.naoContem}”` : null].filter(Boolean).join(' e ');
  return `${oque.replace('  ', ' ')}${alvo ? ` ${alvo}` : ''} se ${cond} (${PERIODO.find(([k]) => k === x.periodo)?.[1].toLowerCase()}). ${x.as === null ? `A cada ${CADA[x.cada]}` : `Todo dia às ${x.as}h`}${x.entre ? `, das ${x.entre[0]}h às ${x.entre[1]}h` : ''}.`;
}

const base = (nivel, condicoes, acao, resto = {}) => ({ nivel, condicoes, acao, periodo: 'hoje', incluiHoje: true, cada: 30, as: null, entre: null, limite: 1, alvo: { situacao: 'ativas', contas: [], nome: '', naoContem: '' }, ...resto });
const c = (metrica, op, valor) => ({ metrica, op, valor, de: 'objeto' });
const MODELOS = [
  ['Anúncio gastou e não vendeu', 'Pausa o anúncio que passou de um gasto sem nenhuma venda.', base('anuncio', [c('custo', 'maior', 3000), c('vendas', 'igual', 0)], { tipo: 'pausar' })],
  ['Campanha no prejuízo', 'Pausa a campanha com gasto alto e ROAS abaixo de 1.', base('campanha', [c('custo', 'maior', 10000), c('roas', 'menor', 1)], { tipo: 'pausar' })],
  ['Subir o que dá lucro', 'Aumenta o orçamento de quem está vendendo bem, até um teto.', base('campanha', [c('vendas', 'maior', 2), c('roas', 'maior', 1.5)], { tipo: 'aumentar', em: 'orcamento', modo: 'pct', valor: 20, maximo: 30000 }, { cada: 120, entre: [8, 18] })],
  ['CPA acima do limite', 'Baixa o orçamento quando a venda fica cara.', base('campanha', [c('vendas', 'maior', 1), c('cpa', 'maior', 4000)], { tipo: 'diminuir', em: 'orcamento', modo: 'pct', valor: 20, minimo: 2000 }, { cada: 120 })],
];

export async function telaRegras() {
  const r = await api('regras');
  return () => {
    const trava = chavinha(r.acoes, 'Mudanças na Meta', async (sim) => {
      if (sim && !(await confirmar('Liberar mudanças na Meta?', ['A chavinha e o orçamento da tela Campanhas passam a mudar suas campanhas de verdade.', 'As regras em “Fazer na Meta” também passam a agir sozinhas. As que estão em “Só avisar” continuam só avisando.'], 'Liberar'))) return false;
      await salvar('acoes', { ligar: sim });
      return true;
    });
    const linha = (x) => el('li', { class: 'linha' }, chavinha(x.ativa, `${x.ativa ? 'Desligar' : 'Ligar'} a regra ${x.nome}`, (sim) => salvar('regras', { id: x.id, ativa: sim })),
      el('div', { class: 'linha-texto' }, el('span', {}, x.nome, ' ', el('span', { class: 'ficha ' + (x.modo === 'agir' ? 'ganho' : '') }, x.modo === 'agir' ? 'Faz na Meta' : 'Só avisa'), x.dash_id ? el('span', { class: 'ficha' }, nomeDaDash(x.dash_id)) : null), el('small', { class: 'fraco' }, frase(x, r.metricas)),
        x.ultima_em ? el('small', { class: 'fraco' }, `${haQuanto(x.ultima_em, 'Rodou ')}: ${x.resultado}`) : null),
      el('button', { class: 'botao', type: 'button', onclick: fazer(async () => {
        if (x.modo === 'agir' && r.acoes && !(await confirmar(`Rodar “${x.nome}” agora?`, 'Ela está em “Fazer na Meta”: o que cair na regra muda de verdade.', 'Rodar agora'))) return;
        const s = await salvar('regras/rodar', { id: x.id });
        if (s.parada) recado(s.parada, true); else janela(x.nome, ({ desenhar }) => desenhar(s.feitas.length ? el('ul', { class: 'linhas' }, s.feitas.map((f) => el('li', { class: 'linha' }, el('div', { class: 'linha-texto' }, el('span', {}, f.nome), el('small', { class: f.certo ? 'fraco' : 'erro' }, f.texto))))) : vazio(`Olhei ${s.olhados}. Nenhum caiu na regra agora.`)));
      }) }, 'Rodar agora'), el('button', { class: 'icone', type: 'button', 'aria-label': `Editar ${x.nome}`, onclick: () => editar(x, r.metricas) }, icone('lapis')),
      el('button', { class: 'icone', type: 'button', 'aria-label': `Apagar ${x.nome}`, onclick: async () => { if (await confirmar(`Apagar a regra ${x.nome}?`, 'O que ela já fez continua como está.', 'Apagar', true)) await fazer(() => salvar('regras', { apagar: x.id }))(); } }, icone('lixo')));
    $('acoes-tela').replaceChildren(el('button', { class: 'botao forte', type: 'button', onclick: () => editar(null, r.metricas) }, 'Nova regra'));
    $('tela').replaceChildren(...[
      el('section', { class: 'painel trava' }, icone(r.acoes ? 'aberto' : 'cadeado'), el('div', { class: 'linha-texto' }, el('b', {}, r.acoes ? 'Mudanças na Meta liberadas' : 'Mudanças na Meta trancadas'), el('small', { class: 'fraco' }, r.acoes ? 'A Clave Tracker pode ligar, pausar e mudar orçamento.' : 'Nada muda nas suas campanhas. As regras só avisam o que fariam.')), trava),
      r.regras.length ? el('section', { class: 'painel' }, el('div', { class: 'quadro-topo' }, el('h2', {}, 'Suas regras')), el('ul', { class: 'linhas' }, r.regras.map(linha))) : null,
      el('section', { class: 'painel' }, el('div', { class: 'quadro-topo' }, el('h2', {}, 'Começar por um modelo')), el('div', { class: 'modelos' }, MODELOS.map(([nome, texto, regra]) => el('button', { type: 'button', onclick: () => editar({ nome, modo: 'avisar', dash_id: est.dash === 'geral' || est.dash === 'sem' ? null : est.dash, regra }, r.metricas) }, el('b', {}, nome), el('span', { class: 'fraco' }, texto)))),
        el('p', { class: 'nota fraco' }, 'Os valores são só exemplo: troque pelos seus antes de salvar.')),
      r.registros.length ? el('section', { class: 'painel' }, el('div', { class: 'quadro-topo' }, el('h2', {}, 'O que já aconteceu')), tabela(['Quando', ['Onde', 'esq texto-longo'], ['O que foi feito', 'esq texto-longo'], 'Quem'], r.registros.map((g) => [horaCerta(g.em), g.nome ?? g.objeto_id, [g.texto, g.certo ? '' : 'perda'], g.regra_id ? g.regra ?? 'Regra apagada' : 'Você']))) : null].filter(Boolean));
  };
}

function editar(r, metricas) {
  janela(r?.id ? `Editar ${r.nome}` : 'Nova regra', ({ d, desenhar }) => {
    const x = structuredClone(r?.regra ?? base('campanha', [c('custo', 'maior', '')], { tipo: 'pausar' }));
    const [nome, dash, modo] = [el('input', { type: 'text', value: r?.nome ?? '', maxlength: '80', required: true }), escolha(paraDash('Todas'), r?.dash_id ?? ''), { v: r?.modo ?? 'avisar' }];
    const lista = (o) => Object.entries(o);
    const sel = (opcoes, atual, mudar, rotulo) => escolha(opcoes, String(atual), { 'aria-label': rotulo, onchange: (ev) => { mudar(ev.target.value); ver(); } });
    const txt = (valor, tipo, mudar, extra = {}) => el('input', { type: 'text', inputmode: 'decimal', value: paraTela(valor, tipo), ...extra, oninput: (ev) => mudar(daTela(ev.target.value, tipo)) });
    const condicao = (k, i) => {
      const tipo = metricas[k.metrica][1];
      return el('div', { class: 'condicao' }, sel(lista(metricas).map(([m, [n]]) => [m, n]), k.metrica, (v) => { if (metricas[v][1] !== tipo) k.valor = ''; k.metrica = v; }, 'Métrica'), sel(lista(OP), k.op, (v) => { k.op = v; }, 'Comparação'),
        el('span', { class: 'com-unidade' }, tipo === 'dinheiro' ? 'R$' : null, txt(k.valor, tipo, (v) => { k.valor = v; }, { required: true, 'aria-label': 'Valor' }), tipo === 'pct' ? '%' : null),
        sel([['objeto', `de cada ${{ campanha: 'campanha', conjunto: 'conjunto', anuncio: 'anúncio' }[x.nivel]}`], ['dashboard', 'da dashboard toda']], k.de, (v) => { k.de = v; }, 'De quem'),
        el('button', { class: 'icone', type: 'button', 'aria-label': 'Tirar condição', disabled: x.condicoes.length === 1, onclick: () => { x.condicoes.splice(i, 1); ver(); } }, icone('fechar')));
    };
    const ver = () => {
      const a = x.acao;
      const deValor = !['pausar', 'ligar'].includes(a.tipo);
      if (deValor) { a.em ??= 'orcamento'; a.modo ??= 'pct'; if (x.nivel !== 'conjunto') a.em = 'orcamento'; if (a.tipo === 'definir') a.modo = 'valor'; }
      const contas = est.inicio.contas.filter((k) => k.ativa);
      desenhar(el('form', { class: 'formulario', onsubmit: fazer(async () => {
        await salvar('regras', { id: r?.id, nome: nome.value, dash_id: dash.value || null, modo: modo.v, ativa: true, regra: x });
        d.close(); recado('Regra salva.');
      }) },
      el('div', { class: 'lado-a-lado' }, campo('Nome', nome), campo('Dashboard', dash)),
      el('fieldset', {}, el('legend', {}, 'Onde ela olha'), el('div', { class: 'lado-a-lado' }, campo('Em', sel(lista(NIVEL).map(([k, t]) => [k, t[0].toUpperCase() + t.slice(1)]), x.nivel, (v) => { x.nivel = v; if (v === 'anuncio' && deValor) x.acao = { tipo: 'pausar' }; })),
        campo('Situação', sel([['ativas', 'Ligados'], ['pausadas', 'Pausados'], ['todas', 'Todos']], x.alvo.situacao, (v) => { x.alvo.situacao = v; })),
        campo('Nome contém', el('input', { type: 'text', value: x.alvo.nome ?? '', oninput: (ev) => { x.alvo.nome = ev.target.value; } })), campo('Nome não contém', el('input', { type: 'text', value: x.alvo.naoContem ?? '', oninput: (ev) => { x.alvo.naoContem = ev.target.value; } }))),
      contas.length > 1 ? el('div', { class: 'marcas' }, contas.map((k) => marcar(k.nome, !x.alvo.contas.length || x.alvo.contas.includes(k.id), (sim) => { const atuais = new Set(x.alvo.contas.length ? x.alvo.contas : contas.map((y) => y.id)); if (sim) atuais.add(k.id); else atuais.delete(k.id); x.alvo.contas = atuais.size === contas.length ? [] : [...atuais]; }))) : null),
      el('fieldset', {}, el('legend', {}, 'Se todas forem verdade'), x.condicoes.map(condicao), el('div', { class: 'lado-a-lado' }, el('button', { class: 'botao', type: 'button', disabled: x.condicoes.length >= 8, onclick: () => { x.condicoes.push(c('vendas', 'igual', '')); ver(); } }, 'Adicionar condição'),
        campo('Período', sel(PERIODO, x.periodo, (v) => { x.periodo = v; })),
        ['hoje', 'ontem'].includes(x.periodo) ? null : marcar('Contar o dia de hoje', x.incluiHoje, (sim) => { x.incluiHoje = sim; }))),
      el('fieldset', {}, el('legend', {}, 'Então'), el('div', { class: 'lado-a-lado' }, campo('Fazer', sel(lista(ACAO).filter(([k]) => x.nivel !== 'anuncio' || ['pausar', 'ligar'].includes(k)).map(([k, t]) => [k, k === 'definir' ? 'Definir valor' : t]), a.tipo, (v) => { a.tipo = v; if (v === 'ligar') x.alvo.situacao = 'pausadas'; else if (v === 'pausar') x.alvo.situacao = 'ativas'; })),
        deValor && x.nivel === 'conjunto' ? campo('O quê', sel([['orcamento', 'Orçamento'], ['lance', 'Lance']], a.em, (v) => { a.em = v; })) : null,
        deValor && a.tipo !== 'definir' ? campo('Em', sel([['pct', 'Porcentagem'], ['valor', 'Valor']], a.modo, (v) => { a.modo = v; a.valor = ''; })) : null,
        deValor ? campo(a.modo === 'pct' ? 'Quanto (%)' : 'Quanto', txt(a.valor, a.modo === 'pct' ? 'numero' : 'dinheiro', (v) => { a.valor = v; }, { required: true })) : null,
        deValor && a.tipo === 'diminuir' ? campo('Nunca abaixo de', txt(a.minimo, 'dinheiro', (v) => { a.minimo = v; })) : null, deValor && a.tipo === 'aumentar' ? campo('Nunca acima de', txt(a.maximo, 'dinheiro', (v) => { a.maximo = v; }, { required: true })) : null)),
      el('fieldset', {}, el('legend', {}, 'Quando'), el('div', { class: 'lado-a-lado' }, campo('Rodar', sel([...lista(CADA).map(([k, t]) => ['c' + k, `A cada ${t}`]), ...HORAS.map(([h, t]) => ['h' + h, `Todo dia às ${t}`])], x.as === null ? 'c' + x.cada : 'h' + x.as, (v) => { const n = Number(v.slice(1)); [x.cada, x.as] = v[0] === 'c' ? [n, null] : [null, n]; })),
        x.as === null ? campo('Das', sel([['', 'O dia todo'], ...HORAS], x.entre?.[0] ?? '', (v) => { x.entre = v === '' ? null : [Number(v), x.entre?.[1] ?? 23]; })) : null, x.as === null && x.entre ? campo('Até', sel(HORAS, x.entre[1], (v) => { x.entre[1] = Number(v); })) : null,
        campo('No máximo, por dia, em cada um', sel([1, 2, 3, 5, 10].map((n) => [n, plural(n, 'vez', 'vezes')]), x.limite, (v) => { x.limite = Number(v); })))),
      el('fieldset', {}, el('legend', {}, 'O que fazer quando cair na regra'), el('div', { class: 'opcoes' }, [['avisar', 'Só avisar', 'Escreve no sino o que faria. Nada muda.'], ['agir', 'Fazer na Meta', est.inicio.acoes ? 'Muda a campanha sozinha.' : 'Muda sozinha, depois que você destrancar as mudanças na tela Regras.']].map(([k, t, ajuda]) => el('label', {}, el('input', { type: 'radio', name: 'modo', value: k, checked: modo.v === k, onchange: () => { modo.v = k; } }), el('b', {}, t), el('small', { class: 'fraco' }, ajuda))))),
      el('footer', {}, el('button', { class: 'botao forte', type: 'submit' }, 'Salvar regra'))));
    };
    ver();
  }, { larga: true });
}
