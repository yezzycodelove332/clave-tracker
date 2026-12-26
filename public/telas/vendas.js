import { $, api, confirmar, copiar, diaCurto, el, fazer, FONTES, horaCerta, icone, janela, mais, METODO, nada, num, pilulas, planilha, PLATAFORMA, plural, reais, recado, selo, tabela, vazio } from '../base.js';
import { app, avisar, consulta, est, nomeDaDash } from '../nucleo.js';

const FILTROS = [['todas', 'Todas'], ['pagas', 'Aprovadas'], ['esperando', 'Pendentes'], ['sem_anuncio', 'Sem anúncio'], ['devolvidas', 'Devolvidas'], ['recusadas', 'Recusadas'], ['fora', 'Fora das contas']];
const SITUACAO = { paga: ['Aprovada', 'ganho'], pendente: ['Pendente', 'espera'], expirada: ['Expirada', 'espera'], recusada: ['Recusada', ''], reembolsada: ['Reembolsada', 'perda'], contestada: ['Chargeback', 'perda'] };
const VIA = { utm: 'pela UTM', clique: 'pelo clique na página', provavel: 'provável, pelo clique na página', manual: 'você escolheu' };
const v = { filtro: 'todas', busca: '' };
export const soSemAnuncio = () => Object.assign(v, { filtro: 'sem_anuncio', busca: '' });
const UTMS = ['utm_source', 'utm_campaign', 'utm_medium', 'utm_content', 'utm_term', 'src', 'sck'];
const utmCurta = (x) => UTMS.map((k) => x[k]).filter(Boolean).join(' · ');
const ficha = (s) => el('span', { class: 'ficha ' + (SITUACAO[s]?.[1] ?? '') }, SITUACAO[s]?.[0] ?? s);
const nomes = (x) => x.itens.map((i) => i.nome).filter(Boolean).join(' + ') || x.produto || 'Produto sem nome';

export async function telaVendas() {
  const pedir = (pagina = est.pagina ?? 0) => api('vendas?' + consulta({ filtro: v.filtro, pagina, ...(v.busca ? { busca: v.busca } : {}) }));
  let r = await pedir();
  return () => {
    avisar(null, r.somadas && ['todas', 'pagas', 'sem_anuncio'].includes(v.filtro) ? [`${plural(r.somadas, 'venda', 'vendas')} deste período ${r.somadas === 1 ? 'veio' : 'vieram'} da importação, só como total do dia: ${r.somadas === 1 ? 'ela conta' : 'elas contam'} nos números, mas não ${r.somadas === 1 ? 'aparece' : 'aparecem'} nesta lista.`] : []);
    const caixa = el('div');
    const recarregar = fazer(async () => { r = await pedir(); desenhar(); });
    const abrirVenda = (id) => trilha(id, recarregar);
    const linha = (x) => [
      el('button', { class: 'ligacao', type: 'button', onclick: () => abrirVenda(x.id) }, el('b', { title: nomes(x) }, nomes(x)), el('small', {}, [horaCerta(x.criada_em), x.cliente, x.id !== x.grupo ? 'junto com a compra principal' : null].filter(Boolean).join(' · '))),
      ficha(x.situacao), [reais(x.receita), x.sem_taxa && x.situacao === 'paga' ? 'marcado' : ''], METODO[x.metodo] ?? x.metodo ?? '–',
      [x.via ? el('span', { class: 'duas', title: [x.campanha, x.anuncio].filter(Boolean).join(' › ') }, el('span', {}, x.anuncio ?? x.campanha ?? 'Anúncio apagado'), el('small', { class: 'fraco' }, x.via === 'utm' ? x.campanha : VIA[x.via])) : el('span', { class: 'duas', title: UTMS.map((k) => x[k] && `${k}: ${x[k]}`).filter(Boolean).join('\n') }, el('span', { class: 'fraco' }, x.motivo), utmCurta(x) ? el('small', { class: 'fraco' }, utmCurta(x)) : null)],
      el('span', { class: 'com-selo' }, selo(x.plataforma), PLATAFORMA.de(x.plataforma))];
    const desenhar = () => {
      const paginas = Math.ceil(r.total / 50);
      const ir = (p) => { est.pagina = p; recarregar(); };
      caixa.replaceChildren(...(r.itens.length ? [tabela(['Venda', 'Situação', 'Líquido', 'Pagamento', ['Anúncio', 'esq'], ['Plataforma', 'esq']], r.itens.map(linha), { classe: 'em-cartao vendas' }),
        el('p', { class: 'paginas' }, el('span', { class: 'fraco' }, plural(r.total, 'pedido', 'pedidos')), paginas > 1 ? [el('button', { class: 'botao', type: 'button', disabled: !r.pagina, onclick: () => ir(r.pagina - 1) }, 'Anterior'),
          el('span', {}, `${r.pagina + 1} de ${paginas}`), el('button', { class: 'botao', type: 'button', disabled: r.pagina + 1 >= paginas, onclick: () => ir(r.pagina + 1) }, 'Próxima')] : null)]
        : [vazio(v.busca ? 'Nada encontrado com esse texto.' : v.filtro === 'sem_anuncio' ? 'Toda venda aprovada deste período tem anúncio.' : 'Nenhum pedido neste período.')]));
    };
    let espera;
    $('acoes-tela').replaceChildren(el('button', { class: 'botao', type: 'button', onclick: fazer(exportar) }, icone('baixar'), el('span', { class: 'so-computador' }, 'Exportar')));
    $('tela').replaceChildren(el('section', { class: 'painel', 'aria-label': 'Vendas' }, el('div', { class: 'cabeca' }, pilulas('Situação', FILTROS, v.filtro, (f) => { v.filtro = f; est.pagina = 0; app.abrir(); }),
      el('input', { type: 'search', value: v.busca, placeholder: 'Produto, cliente, anúncio ou código', 'aria-label': 'Buscar venda', oninput: (ev) => { clearTimeout(espera); espera = setTimeout(() => { v.busca = ev.target.value.trim(); est.pagina = 0; recarregar(); }, 350); } })), caixa));
    desenhar();
  };
}

async function exportar() {
  const linhas = [['Data', 'Pedido', 'Situação', 'Produtos', 'Cliente', 'Bruto', 'Líquido', 'Pagamento', 'Plataforma', 'Dashboard', 'Fonte', 'Campanha', 'Anúncio', 'utm_source', 'utm_campaign', 'utm_medium', 'utm_content', 'utm_term', 'src', 'sck']];
  for (let pagina = 0; pagina < 100; pagina++) {
    const r = await api('vendas?' + consulta({ filtro: v.filtro, pagina, ...(v.busca ? { busca: v.busca } : {}) }));
    for (const x of r.itens) linhas.push([horaCerta(x.criada_em), x.id, SITUACAO[x.situacao]?.[0], nomes(x), x.cliente, x.bruto / 100, x.receita / 100, METODO[x.metodo] ?? x.metodo, PLATAFORMA.de(x.plataforma), x.dash_id ? nomeDaDash(x.dash_id) : '', FONTES[x.utm_source] ?? x.utm_source, x.campanha, x.anuncio, x.utm_source, x.utm_campaign, x.utm_medium, x.utm_content, x.utm_term, x.src, x.sck]);
    if ((pagina + 1) * 50 >= r.total) break;
  }
  planilha(`vendas ${est.de} a ${est.ate}`, linhas);
}

// ---------- Trilha: do anúncio até o pagamento ----------
const NO_PIXEL = { enviado: 'A Meta recebeu', ensaio: 'Só ensaio, não foi enviado', travado: 'Segurado', falhou: 'Falhou', esperando: 'Esperando a vez' };
function trilha(id, depois) {
  janela('Trilha da venda', ({ d, desenhar }) => {
    const mudou = async (dados) => { mostrar(await api('venda', { id, ...dados })); depois(); };
    const mostrar = (x) => {
      const passo = (em, titulo, ...resto) => ({ em, no: el('li', {}, el('time', {}, em ? horaCerta(em) : ''), el('div', {}, el('b', {}, titulo), ...resto.filter(Boolean).map((t) => (typeof t === 'string' ? el('span', { class: 'fraco' }, t) : t)))) });
      const passos = [
        ...x.passos.map((p) => passo(p.em, p.tipo === 'ic' ? `Foi para o checkout${p.botao ? ` pelo botão “${p.botao}”` : ''}` : 'Abriu a página', [p.site + (p.pagina ?? ''), p.aparelho].filter(Boolean).join(' · '))),
        passo(x.criada_em, `Pedido criado: ${METODO[x.metodo] ?? x.metodo ?? 'pagamento não informado'}`), x.paga_em ? passo(x.paga_em, 'Pagamento aprovado') : null,
        ...x.avisos.filter((a) => a.resultado && !['paga', 'pendente'].includes(a.resultado)).map((a) => passo(a.em, SITUACAO[a.resultado]?.[0] ?? a.resultado, a.evento))].filter(Boolean).sort((a, b) => a.em - b.em);
      const linhaDe = (nome, valor, classe) => (nada(valor) || valor === '' ? null : el('div', { class: classe }, el('dt', {}, nome), el('dd', {}, valor)));
      const descontos = [['Taxa da plataforma', x.bruto - x.liquido], ['Imposto', x.imposto], ['Outras taxas', x.taxas], ['Custo do produto', x.custo]].filter(([, c]) => c);
      const utms = UTMS.filter((k) => x[k]);
      desenhar(el('p', { class: 'trilha-topo' }, ficha(x.situacao), el('b', {}, nomes(x)), x.fora ? el('span', { class: 'ficha' }, x.fora === 2 ? 'Nos totais de antes' : 'Fora das contas') : null),
        x.fora === 2 ? el('p', { class: 'fraco' }, 'Este pedido é de um dia que você importou: ele já conta no total daquele dia. Reembolso é descontado de lá.') : null, x.aviso ? el('p', { class: 'aviso' }, x.aviso) : null,
        el('div', { class: 'duas-colunas' },
          el('section', {}, el('h3', {}, 'Caminho'), el('ol', { class: 'passos' },
            el('li', { class: x.via ? 'origem' : 'origem sem' }, el('time', {}, ''), el('div', {}, el('b', {}, x.via ? (x.anuncio ?? x.campanha ?? 'Anúncio apagado') : 'Origem desconhecida'),
              el('span', { class: 'fraco' }, x.via ? [x.campanha, x.conjunto].filter(Boolean).join(' › ') : x.motivo), x.via ? el('small', { class: 'fraco' }, VIA[x.via]) : null,
              x.dividida && !x.via ? el('small', { class: 'fraco' }, 'Este dia foi importado já dividido por campanha: a venda está na conta de uma delas, mas o total não diz de qual.') : el('span', { class: 'linha-form' }, el('button', { class: 'botao', type: 'button', onclick: () => escolherAnuncio(x, mudou) }, x.via ? 'Trocar' : 'Dizer de onde veio'), x.via === 'manual' ? el('button', { class: 'botao', type: 'button', onclick: fazer(() => mudou({ objeto: null })) }, 'Desfazer') : null))), passos.map((p) => p.no))),
          el('section', {}, el('h3', {}, 'Dinheiro'), el('dl', { class: 'contas' }, linhaDe('Cliente pagou', reais(x.bruto)), descontos.map(([n, c]) => linhaDe(n, '−' + reais(c))), linhaDe('Você recebe', reais(x.receita), 'total')),
            x.sem_taxa ? el('p', { class: 'fraco' }, 'A plataforma não disse a taxa dela neste aviso.') : null, x.moeda !== 'BRL' ? el('p', { class: 'fraco' }, x.cambio ? `Vendido em ${x.moeda}, convertido a ${num(x.cambio)}.` : `Vendido em ${x.moeda}. Esperando a cotação para converter.`) : null,
            el('h3', {}, 'Pedido'), el('dl', { class: 'contas' }, linhaDe('Cliente', x.cliente), linhaDe('Plataforma', x.webhook ?? PLATAFORMA.de(x.plataforma)), linhaDe('Oferta', x.oferta), linhaDe('Dashboard', x.dashboard ?? 'Nenhuma'), x.pixel.map((e) => linhaDe(e.evento === 'Purchase' ? 'Pixel, compra' : 'Pixel, Pix gerado', [NO_PIXEL[e.situacao], e.detalhe].filter(Boolean).join('. '))), linhaDe('Código', x.id.slice(x.id.indexOf(':') + 1))),
            x.juntas.length ? el('p', { class: 'fraco' }, `Mesma compra: ${x.juntas.map((j) => `${j.produto} (${reais(j.liquido)})`).join(', ')}`) : null)),
        utms.length ? el('section', {}, el('h3', {}, 'UTMs que chegaram'), el('dl', { class: 'contas utms' }, utms.map((k) => linhaDe(k, x[k])))) : x.via ? null : el('section', {}, el('h3', {}, 'UTMs que chegaram'), el('p', { class: 'fraco' }, 'Nenhuma. O checkout não recebeu UTM nesta venda: pode ser orgânica, ou de um link sem UTM.')),
        el('footer', {}, el('button', { class: 'botao', type: 'button', onclick: () => copiar(x.id.slice(x.id.indexOf(':') + 1)) }, 'Copiar código'),
          x.fora === 2 ? null : el('button', { class: 'botao', type: 'button', onclick: fazer(async () => { if (x.fora || await confirmar('Tirar esta venda das contas?', 'Use para compra de teste. Ela sai de todos os números e continua guardada em “Fora das contas”.', 'Tirar')) await mudou({ fora: !x.fora }); }) }, x.fora ? 'Voltar para as contas' : 'Tirar das contas')));
    };
    desenhar(el('p', { class: 'fraco' }, 'Carregando…'));
    api('venda?' + new URLSearchParams({ id })).then(mostrar).catch((e) => { d.close(); recado(e.message, true); });
  }, { larga: true });
}

// Campanhas que gastaram na semana da venda. Dá para parar na campanha ou descer até o anúncio.
function escolherAnuncio(x, mudou) {
  janela('De qual anúncio ela veio?', ({ d, desenhar }) => {
    const periodo = { de: mais(x.dia, -7), ate: x.dia };
    const usar = (id) => fazer(async () => { await mudou({ objeto: id }); d.close(); });
    const listar = async (campanha = null) => {
      desenhar(el('p', { class: 'fraco' }, 'Carregando…'));
      const { linhas } = await api('tabela?' + new URLSearchParams({ nivel: campanha ? 'anuncio' : 'campanha', ...periodo, ...(campanha ? { campanha: campanha.id } : {}) }));
      const itens = el('ul', { class: 'linhas' });
      // Colou o ID: serve campanha, conjunto ou anúncio, mesmo que não tenha gastado nesta semana.
      const peloId = (id) => el('li', { class: 'linha' }, el('div', { class: 'linha-texto' }, el('span', {}, `ID ${id}`), el('small', { class: 'fraco' }, 'Campanha, conjunto ou anúncio')), el('button', { class: 'botao forte', type: 'button', onclick: usar(id) }, 'Ligar a este'));
      const ver = (termo) => itens.replaceChildren(...(/^\d{10,25}$/.test(termo) ? [peloId(termo)] : []), ...linhas.filter((l) => `${l.nome ?? ''} ${l.id}`.toLowerCase().includes(termo)).slice(0, 60).map((l) => el('li', { class: 'linha' }, el('div', { class: 'linha-texto' }, el('span', {}, l.nome ?? l.id), el('small', { class: 'fraco' }, [campanha ? l.conjunto : null, `${reais(l.custo)} gasto na semana`].filter(Boolean).join(' · '))),
        campanha ? null : el('button', { class: 'botao', type: 'button', onclick: () => listar(l) }, 'Ver anúncios'), el('button', { class: 'botao forte', type: 'button', onclick: usar(l.id) }, campanha ? 'É este' : 'É esta'))));
      ver('');
      desenhar(campanha ? el('p', { class: 'trilha' }, el('button', { class: 'botao', type: 'button', onclick: () => listar() }, icone('voltar'), 'Campanhas'), campanha.nome) : el('p', { class: 'fraco' }, `Campanhas com gasto de ${diaCurto(periodo.de)} a ${diaCurto(periodo.ate)}.`),
        el('input', { type: 'search', placeholder: 'Nome, ou cole o ID', 'aria-label': 'Nome ou ID', oninput: (ev) => ver(ev.target.value.trim().toLowerCase()) }), linhas.length ? null : el('p', { class: 'fraco' }, 'Nenhum gasto nessa semana. Você ainda pode colar o ID.'), itens);
    };
    listar().catch((e) => desenhar(el('p', { class: 'erro' }, e.message)));
  }, { larga: true });
}
