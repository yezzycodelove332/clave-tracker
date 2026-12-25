import { $, api, campo, confirmar, diaInteiro, el, emCentavos, escolha, fazer, hoje, icone, janela, marcar, METODO, nada, num, PLATAFORMA, reais, recado, semCentavos, vazio } from '../base.js';
import { campoDeDia } from '../calendario.js';
import { est, naGeral, nomeDaDash, paraDash, salvar } from '../nucleo.js';

const numero = (t) => (emCentavos(t) ?? NaN) / 100;
const lixeira = (nome, apagar) => el('button', { class: 'icone', type: 'button', 'aria-label': `Apagar ${nome}`, onclick: async () => { if (await confirmar(`Apagar ${nome}?`, 'Os números são refeitos sem ela.', 'Apagar', true)) await fazer(apagar)(); } }, icone('lixo'));

// ---------- Taxas ----------
export async function telaTaxas() {
  const [{ taxas, contas, produtos }, { plataformas }] = await Promise.all([api('taxas'), api('opcoes')]);
  return () => {
    const linha = (t) => el('li', { class: 'linha' }, el('div', { class: 'linha-texto' }, el('span', {}, t.nome), el('small', { class: 'fraco' }, [[t.pct ? `${num(t.pct)}%` : null, t.fixo ? reais(t.fixo) : null].filter(Boolean).join(' + ') + ` sobre o ${t.base === 'liquido' ? 'líquido' : 'bruto'}`, t.metodo ? METODO[t.metodo] : null, t.plataforma ? PLATAFORMA.de(t.plataforma) : null, t.dash_id ? nomeDaDash(t.dash_id) : null, t.desde ? `desde ${diaInteiro(t.desde)}` : null].filter(Boolean).join(' · '))),
      el('button', { class: 'icone', type: 'button', 'aria-label': `Editar ${t.nome}`, onclick: () => editarTaxa(t, plataformas) }, icone('lapis')), lixeira(t.nome, () => salvar('taxas', { apagar: t.id })));
    const bloco = (tipo, titulo, texto, botao) => el('section', { class: 'painel' }, el('div', { class: 'quadro-topo' }, el('h2', {}, titulo), el('button', { class: 'botao', type: 'button', onclick: () => editarTaxa({ tipo }, plataformas) }, botao)), taxas.some((t) => t.tipo === tipo) ? el('ul', { class: 'linhas' }, taxas.filter((t) => t.tipo === tipo).map(linha)) : vazio(texto));
    const doAnuncio = (c) => {
      const entrada = el('input', { type: 'text', inputmode: 'decimal', value: c.imposto_pct ? num(c.imposto_pct) : '', placeholder: '0', 'aria-label': `Imposto de ${c.nome}` });
      entrada.addEventListener('change', fazer(async () => { const n = entrada.value.trim() ? numero(entrada.value) : 0; if (!(n >= 0 && n <= 100)) { entrada.value = num(c.imposto_pct); throw new Error('O imposto vai de 0 a 100.'); } await salvar('contas', { id: c.id, imposto_pct: n }); recado('Imposto salvo.'); }));
      return el('li', { class: 'linha' }, el('div', { class: 'linha-texto' }, el('span', {}, c.nome), el('small', { class: 'fraco' }, c.moeda)), el('span', { class: 'com-unidade' }, entrada, '%'));
    };
    const doProduto = (p) => el('li', { class: 'linha' }, el('div', { class: 'linha-texto' }, el('span', {}, p.nome), p.custo_desde ? el('small', { class: 'fraco' }, `desde ${diaInteiro(p.custo_desde)}`) : null), el('button', { class: 'editavel', type: 'button', onclick: () => editarCusto(p) }, nada(p.custo) ? 'Sem custo' : reais(p.custo), icone('lapis')));
    $('tela').replaceChildren(
      bloco('imposto', 'Imposto sobre vendas', 'Paga imposto sobre o que vende? Coloque a porcentagem e ela sai do faturamento.', 'Adicionar imposto'),
      bloco('taxa', 'Outras taxas da venda', 'A taxa do checkout já vem descontada quando a plataforma informa. Use aqui só o que ela não conta: antecipação, coprodução, gateway à parte.', 'Adicionar taxa'),
      el('section', { class: 'painel' }, el('div', { class: 'quadro-topo' }, el('h2', {}, 'Imposto do anúncio')), el('p', { class: 'fraco' }, 'O que a Meta cobra por cima do gasto. Conta em dólar costuma ter IOF; conta em real, o imposto que vem na fatura.'), contas.length ? el('ul', { class: 'linhas' }, contas.map(doAnuncio)) : vazio('Nenhuma conta de anúncio ligada.')),
      el('section', { class: 'painel' }, el('div', { class: 'quadro-topo' }, el('h2', {}, 'Custo dos produtos')), produtos.length ? el('ul', { class: 'linhas' }, produtos.map(doProduto)) : vazio('Os produtos aparecem aqui depois da primeira venda.')));
  };
}
const deQuando = (sim) => { const s = escolha([['todas', 'Todas as vendas, inclusive as antigas'], ['novas', 'Só as vendas de hoje em diante']], sim ? 'novas' : 'todas'); return [s, () => s.value === 'novas']; };
function editarTaxa(t, plataformas) {
  janela(t.id ? `Editar ${t.nome}` : t.tipo === 'imposto' ? 'Imposto sobre vendas' : 'Outra taxa', ({ d, desenhar }) => {
    const nome = el('input', { type: 'text', maxlength: '60', value: t.nome ?? '', placeholder: t.tipo === 'imposto' ? 'Simples Nacional' : 'Antecipação' });
    const [pct, fixo] = [el('input', { type: 'text', inputmode: 'decimal', value: t.pct ? num(t.pct) : '' }), el('input', { type: 'text', inputmode: 'decimal', value: t.fixo ? semCentavos(t.fixo) : '' })];
    const base = escolha([['bruto', 'O que o cliente pagou'], ['liquido', 'O que cai para você']], t.base ?? 'bruto');
    const metodo = escolha([['', 'Todos'], ...Object.entries(METODO)], t.metodo ?? '');
    const plataforma = escolha([['', 'Todas'], ...plataformas.map((p) => [p, PLATAFORMA.de(p)])], t.plataforma ?? '');
    const dash = escolha(paraDash('Todas'), t.dash_id ?? '');
    const [vale, soNovas] = deQuando(false);
    desenhar(el('form', { class: 'formulario', onsubmit: fazer(async () => {
      await salvar('taxas', { id: t.id, tipo: t.tipo, nome: nome.value, pct: pct.value.trim() ? numero(pct.value) : 0, fixo: emCentavos(fixo.value) ?? 0, base: base.value, metodo: metodo.value || null, plataforma: plataforma.value || null, dash_id: dash.value || null, so_novas: soNovas() });
      d.close();
    }) }, campo('Nome', nome), el('div', { class: 'lado-a-lado' }, campo('Porcentagem (%)', pct), campo('Mais, por venda (R$)', fixo), campo('Sobre', base), campo('Pagamento', metodo), campo('Plataforma', plataforma), campo('Dashboard', dash)), t.id ? null : campo('Vale para', vale), el('footer', {}, el('button', { class: 'botao forte', type: 'submit' }, 'Salvar'))));
  });
}
function editarCusto(p) {
  janela(`Custo de ${p.nome}`, ({ d, desenhar }) => {
    const valor = el('input', { type: 'text', inputmode: 'decimal', value: semCentavos(p.custo), required: true, autofocus: true });
    const [vale, soNovas] = deQuando(false);
    desenhar(el('form', { class: 'formulario', onsubmit: fazer(async () => { await salvar('custos', { produto: p.nome, valor: emCentavos(valor.value), so_novas: soNovas() }); d.close(); }) }, campo('Quanto custa cada venda (R$)', valor), campo('Vale para', vale), el('footer', {}, el('button', { class: 'botao forte', type: 'submit' }, 'Salvar'))));
  });
}

// ---------- Despesas ----------
const CATEGORIAS = ['Tráfego', 'Ferramentas', 'Funcionários', 'Contabilidade', 'Outros'];
export async function telaDespesas() {
  const daqui = est.dash === 'geral' || est.dash === 'sem' ? null : est.dash;
  const { despesas } = await api('despesas' + (daqui ? '?dash=' + daqui : ''));
  return () => {
    const h = hoje();
    const mensais = despesas.filter((d) => d.mensal && (!d.ate || d.ate >= h));
    const linha = (d) => el('li', { class: 'linha' }, el('div', { class: 'linha-texto' }, el('span', {}, d.nome), el('small', { class: 'fraco' }, [d.categoria, d.mensal ? `todo mês no dia ${Number(d.dia.slice(8))}, desde ${diaInteiro(d.dia)}${d.ate ? ` até ${diaInteiro(d.ate)}` : ''}` : diaInteiro(d.dia), d.dash_id ? nomeDaDash(d.dash_id) : null].filter(Boolean).join(' · '))), el('b', {}, reais(d.valor)),
      d.mensal && !d.ate ? el('button', { class: 'botao', type: 'button', onclick: async () => { if (await confirmar(`Parar ${d.nome}?`, 'Os meses que já passaram continuam contando.', 'Parar de repetir')) await fazer(() => salvar('despesas', { id: d.id, parar: true }))(); } }, 'Parar') : null,
      el('button', { class: 'icone', type: 'button', 'aria-label': `Editar ${d.nome}`, onclick: () => editarDespesa(d) }, icone('lapis')), lixeira(d.nome, () => salvar('despesas', { apagar: d.id })));
    $('acoes-tela').replaceChildren(el('button', { class: 'botao forte', type: 'button', onclick: () => editarDespesa(null) }, 'Nova despesa'));
    $('tela').replaceChildren(el('section', { class: 'painel' }, el('div', { class: 'quadro-topo' }, el('h2', {}, 'Despesas'), mensais.length ? el('span', { class: 'fraco' }, `${reais(mensais.reduce((s, d) => s + d.valor, 0))} fixos por mês`) : null),
      despesas.length ? el('ul', { class: 'linhas' }, despesas.map(linha)) : vazio('Ferramenta, editor, contador: o que você cadastrar aqui sai do lucro no dia certo. O gasto da Meta já entra sozinho.')));
  };
}
function editarDespesa(d) {
  janela(d ? `Editar ${d.nome}` : 'Nova despesa', ({ d: caixa, desenhar }) => {
    const nome = el('input', { type: 'text', maxlength: '80', value: d?.nome ?? '', required: true, placeholder: 'ElevenLabs', autofocus: true });
    const valor = el('input', { type: 'text', inputmode: 'decimal', value: semCentavos(d?.valor), required: true });
    const dia = campoDeDia(d?.dia ?? hoje());
    const categoria = escolha(CATEGORIAS.map((c) => [c, c]), d?.categoria ?? 'Ferramentas');
    const dash = escolha(paraDash(nomeDaDash('geral')), d ? d.dash_id ?? '' : est.dash === 'geral' || est.dash === 'sem' ? '' : est.dash);
    let mensal = Boolean(d?.mensal);
    desenhar(el('form', { class: 'formulario', onsubmit: fazer(async () => { await salvar('despesas', { id: d?.id, nome: nome.value, valor: emCentavos(valor.value), dia: dia.value, categoria: categoria.value, dash_id: dash.value || null, mensal }); caixa.close(); }) },
      campo('O que é', nome), el('div', { class: 'lado-a-lado' }, campo('Valor (R$)', valor), campo('Data', dia), campo('Categoria', categoria), campo('Sai do lucro de', dash, `Todas contam ${naGeral()}.`)), marcar('Repete todo mês', mensal, (sim) => { mensal = sim; }), el('footer', {}, el('button', { class: 'botao forte', type: 'submit' }, 'Salvar'))));
  });
}
