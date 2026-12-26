import { api, campo, conferido, confirmar, el, escolha, fazer, haQuanto, horaCerta, icone, janela, marcar, num, pct, pilulas, plural, reais, recado, tabela } from '../base.js';
import { dashAtual, est, naGeral, nomeDaDash, paginaDe, rota, salvar, soDela } from '../nucleo.js';

const MODOS = [['desligado', 'Desligado'], ['ensaio', 'Ensaio'], ['ligado', 'Ligado']];
const CAMPOS = { fbc: 'Clique do anúncio', fbp: 'Código do navegador', em: 'E-mail', ph: 'Telefone', fn: 'Nome', ln: 'Sobrenome', external_id: 'Código do visitante', client_ip_address: 'IP', client_user_agent: 'Aparelho',
  ct: 'Cidade', st: 'Estado', zp: 'CEP', country: 'País', db: 'Nascimento', ge: 'Sexo' };
const SO_NA_COMPRA = new Set(['em', 'ph', 'fn', 'ln', 'ct', 'st', 'zp', 'db', 'ge']); // a página não sabe quem é a pessoa, só o checkout
const DA_PAGINA = new Set(['PageView', 'ViewContent', 'InitiateCheckout']);
const SITUACAO = { enviado: ['A Meta recebeu', 'ganho'], ensaio: ['Só ensaio', ''], travado: ['Segurado', 'espera'], falhou: ['Falhou', 'perda'], esperando: ['Esperando', 'espera'] };
const hora = (ms) => horaCerta(ms).slice(-5);
const nota = (v) => (v ?? null) === null ? '–' : v.toFixed(1).replace('.', ',');

// ---------- O que conta como IC ----------
// Vale para a página da oferta inteira: o número do painel e o que vai para o pixel saem da mesma conta.
const COMO_IC = {
  auto: ['Automático (recomendado)', 'Conta quem sai mesmo para o checkout, de qualquer plataforma. Trocar o texto do botão não quebra a contagem.'],
  texto: ['Texto do botão', 'Conta no clique em botão com esta palavra. Mais de uma? Separe com vírgula. Maiúscula e acento não fazem diferença.', 'Adquirir'],
  link: ['Link do botão', 'Conta quem sai por um link que tem este pedaço.', 'pay.meucheckout.com.br'],
  css: ['Classe ou ID do botão', 'Conta no clique em quem tem esta classe ou este ID.', 'botao-comprar'],
};
export function dizerIc(ic) {
  const quais = (ic?.[1] ?? []).map((v) => `“${v}”`).join(' ou ');
  return { texto: `quem clica em botão com ${quais}`, link: `quem sai por link com ${quais}`, css: `quem clica em ${quais}` }[ic?.[0]] ?? 'quem sai mesmo para o checkout';
}
export const contaIc = (ic) => `${ic ? 'Conta' : 'Automático: conta'} ${dizerIc(ic)}`;
function camposDoIc(ic) {
  const como = escolha(Object.entries(COMO_IC).map(([k, [nome]]) => [k, nome]), ic?.[0] ?? 'auto');
  const valor = el('input', { type: 'text', maxlength: '400' });
  const [qual, explica] = [campo('O que procurar', valor), el('small', { class: 'fraco' })];
  const mostrar = () => {
    const [, texto, exemplo] = COMO_IC[como.value];
    explica.textContent = texto; qual.hidden = !exemplo; valor.required = Boolean(exemplo); valor.placeholder = exemplo ?? '';
    valor.value = como.value === ic?.[0] ? ic[1].join(', ') : '';
  };
  como.addEventListener('change', mostrar); mostrar();
  return { nos: [el('div', { class: 'lado-a-lado' }, campo('Contar o IC por', como), qual), explica], ler: () => ({ por: como.value, valor: valor.value }) };
}
export const mudarIc = (dash) => janela('Como o IC é contado', ({ d, desenhar }) => {
  const ic = camposDoIc(paginaDe(dash).ic);
  desenhar(el('form', { class: 'formulario', onsubmit: fazer(async () => { await salvar('pagina/ic', { dash, ...ic.ler() }); d.close(); recado('Pronto. Vale para quem abrir a página a partir de agora.'); }) }, ...ic.nos, el('footer', {}, el('button', { class: 'botao forte', type: 'submit' }, 'Salvar'))));
});

// O que mais manda eventos, visto na página no último dia: a UTMify, ou este mesmo pixel colado à mão. Com ele lá, o servidor segura tudo, para não contar em dobro.
export function estorvo(x, sites, outros) {
  const vistos = sites.filter((i) => !i.fora && (!x.dash_id || !i.dash_id || i.dash_id === x.dash_id)).flatMap(({ site }) => [['utmify', 'O pixel da UTMify'], [x.numero, `O código do ${x.nome}`]].map(([o, quem]) => ({ quem, site, em: outros[site]?.[o] ?? 0 })));
  const ultimo = vistos.sort((a, b) => b.em - a.em)[0];
  return ultimo && Date.now() - ultimo.em < 864e5 ? { onde: `${ultimo.quem} ainda está em ${ultimo.site}`, em: ultimo.em, segura: x.modo === 'ligado' && !x.livre } : null;
}
export const TIRE = 'Tire o código dele da página: enquanto estiver lá, nada sai daqui, para não contar em dobro.';

export async function abaPixel() {
  const dash = dashAtual();
  const [tudo, { produtos }] = await Promise.all([soDela('pixels'), api('dashboards')]);
  const { eventos, sem_dash: semDash, travas, ultimos } = tudo;
  // Dentro de uma dashboard, só os dela. O que recebe de todas as ofertas aparece como aviso, para ninguém ligar dois sem saber.
  const pixels = tudo.pixels.filter((x) => !dash || x.dash_id === dash.id);
  const deTodas = dash ? tudo.pixels.filter((x) => !x.dash_id && x.modo !== 'desligado') : [];
  // A soma de tudo não tem pixel: mostra o de cada oferta e leva até lá. Um pixel sem oferta só existe se foi criado antes da primeira dashboard.
  const ofertas = est.inicio.dashboards;
  if (!dash && ofertas.length) {
    const soltos = pixels.filter((x) => !x.dash_id);
    const linha = (d) => {
      const dela = pixels.filter((x) => x.dash_id === d.id);
      return el('li', { class: 'linha' }, el('div', { class: 'linha-texto' }, el('span', {}, d.nome), el('small', { class: 'fraco' }, dela.length ? dela.map((x) => `${x.nome}: ${MODOS.find(([m]) => m === x.modo)[1].toLowerCase()}`).join(' · ') : 'sem pixel')),
        el('a', { class: 'botao', href: rota('integracoes', d.id, 'pixel'), 'aria-label': `Pixel de ${d.nome}` }, dela.length ? 'Abrir' : 'Adicionar'));
    };
    return () => [
      semDash ? el('p', { class: 'aviso' }, `${plural(semDash, 'venda paga está', 'vendas pagas estão')} sem dashboard. Sem saber a oferta, ${semDash === 1 ? 'ela não vai' : 'elas não vão'} para pixel nenhum. `, el('a', { href: rota('dashboards', 'geral') }, 'Organizar')) : null,
      soltos.map((x) => [el('p', { class: 'aviso' }, `O ${x.nome} ainda recebe de todas as ofertas. Clique em Editar e escolha a dashboard dele.`), cartao(x, { ...tudo, editar: (i) => editarPixel(i, { eventos, produtos, todos: tudo.pixels }) })]),
      el('section', { class: 'painel' }, el('h2', {}, 'Um pixel para cada oferta'), el('p', { class: 'fraco' }, `${nomeDaDash('geral')} só soma os resultados e não manda nada para pixel nenhum.`), el('ul', { class: 'linhas' }, ofertas.map(linha))),
    ].flat(2);
  }
  return () => {
    const editar = (x) => editarPixel(x, { eventos, produtos, todos: tudo.pixels });
    const adicionar = el('button', { class: 'botao forte', type: 'button', onclick: () => editar(null) }, 'Adicionar pixel');
    return [
      deTodas.map((x) => el('p', { class: 'aviso' }, `O ${x.nome} (${x.numero}) recebe de todas as ofertas, e por isso também recebe as vendas de ${dash.nome}. `, el('a', { href: rota('integracoes', 'geral', 'pixel') }, `Mudar ${naGeral()}`))),
      pixels.length ? pixels.map((x) => cartao(x, { ...tudo, editar })) : el('section', { class: 'painel passo' }, el('h2', {}, dash ? `Pixel de ${dash.nome}` : 'Pixel da Meta'),
        el('ul', { class: 'conferencia' }, ['Manda visita, IC e compra pelo servidor: chega mesmo com bloqueador de anúncio.', 'Leva o clique do anúncio, e-mail, telefone e nome do comprador, conferidos e cifrados. É isso que ajuda a Meta a achar quem compra.',
          'Cada dashboard tem o pixel dela: a venda e a visita de uma oferta nunca vão para o pixel de outra.', 'Pix gerado nunca vai como compra, e cada pedido conta uma vez só.', 'Não precisa colar o código do pixel na página: o script da Clave Tracker carrega ele.', 'Começa em ensaio: você vê tudo o que seria enviado antes de ligar.'].map((t) => el('li', { class: 'certo' }, icone('certo'), el('span', {}, t)))), el('p', {}, adicionar)),
      pixels.length ? el('p', {}, adicionar) : null,
      ultimos.length ? el('section', { class: 'painel' }, el('div', { class: 'quadro-topo' }, el('h2', {}, 'Últimos eventos'), el('small', { class: 'fraco' }, 'Visita não aparece aqui, só soma nos totais')),
        tabela(['Quando', 'Evento', 'Venda', 'O que aconteceu', ''], ultimos.map((u) => [horaCerta(u.em), [el('b', {}, eventos[u.evento], pixels.length > 1 ? el('small', { class: 'fraco' }, ' ' + u.nome) : null)], u.venda_id ? [u.produto, u.bruto ? reais(u.bruto) : null].filter(Boolean).join(' · ') : '–',
          el('div', { class: 'linha-texto' }, el('span', { class: 'ficha ' + SITUACAO[u.situacao][1] }, SITUACAO[u.situacao][0]), el('small', { class: 'fraco' }, porque(u, travas))),
          el('button', { class: 'botao', type: 'button', onclick: () => verEvento(u, tudo) }, 'Ver')]), { classe: 'eventos em-cartao' })) : null,
    ].flat();
  };
}
const porque = (u, travas) => (u.situacao === 'travado' ? travas[u.motivo]?.texto : u.situacao === 'esperando' ? [u.detalhe, `Vai às ${hora(u.quando)}`].filter(Boolean).join(' ') : u.detalhe) ?? null;

function cartao(x, { eventos, editar, sites, outros }) {
  const mais = x.modo === 'desligado' ? null : estorvo(x, sites, outros);
  const estado = { desligado: 'Não guarda nem manda nada.', ensaio: `Desde ${horaCerta(x.desde)}. Monta e confere tudo, mas nada sai para a Meta.`, ligado: mais?.segura ? `Ligado desde ${horaCerta(x.desde)}, mas segurando tudo.` : `Mandando desde ${horaCerta(x.desde)}.` }[x.modo];
  const colunas = Object.keys(eventos).filter((e) => x.semana[e] || x.eventos.includes(e));
  const de = (e) => x.semana[e] ?? { enviado: 0, ensaio: 0, travado: 0, falhou: 0, campos: {} };
  const total = (k) => colunas.reduce((s, e) => s + de(e)[k], 0);
  const linha = (nome, valor) => [el('span', {}, nome), ...colunas.map(valor)];
  const soma = (k, nome, tom) => (total(k) ? linha(nome, (e) => [num(de(e)[k]), de(e)[k] ? tom : '']) : null);
  const parte = (e, k) => { const foram = de(e).enviado + de(e).ensaio; return !foram || (SO_NA_COMPRA.has(k) && DA_PAGINA.has(e)) ? '–' : [pct((de(e).campos[k] ?? 0) / foram, 0), (de(e).campos[k] ?? 0) / foram >= 0.9 ? 'ganho' : '']; };
  const temCampo = Object.keys(CAMPOS).filter((k) => colunas.some((e) => de(e).campos[k]));
  return el('section', { class: 'painel passo' },
    el('div', { class: 'quadro-topo' }, el('div', { class: 'linha-texto' }, el('h2', {}, x.nome), el('small', { class: 'fraco' }, [x.numero, x.dash_id ? nomeDaDash(x.dash_id) : 'Todas as ofertas'].join(' · '))),
      el('span', { class: 'linha-form' }, pilulas(`Modo do ${x.nome}`, MODOS, x.modo, (m) => m !== x.modo && mudarModo(x, m)), el('button', { class: 'botao', type: 'button', onclick: () => editar(x) }, 'Editar'))),
    el('p', { class: 'fraco' }, `IC: ${dizerIc(paginaDe(x.dash_id).ic)}`),
    el('p', { class: 'linha-form' }, el('span', { class: mais?.segura ? 'perda' : x.modo === 'ligado' ? 'ganho' : 'fraco' }, estado), el('button', { class: 'botao', type: 'button', onclick: () => conferir(x) }, 'Conferir com a Meta')),
    mais ? el('p', { class: 'aviso' }, `${mais.onde} (${haQuanto(mais.em, 'visto ')}). ${mais.segura ? TIRE : x.modo === 'ligado' ? 'Você escolheu mandar mesmo assim: se ele ainda funcionar, conta em dobro.' : 'Pode ficar até o dia em que você ligar o pixel daqui.'}`) : null,
    x.teste ? el('p', { class: 'aviso' }, `Com o código de teste ${x.teste}. Os eventos aparecem em Testar eventos e também contam de verdade: apague o código quando terminar.`) : null,
    x.modo === 'desligado' && !total('enviado') && !total('ensaio') ? null : temCampo.length || total('travado') + total('falhou')
      ? [el('h3', {}, 'Traqueamento avançado'), el('p', { class: 'fraco' }, 'Quais dados da pessoa vão junto, e em quantos dos eventos. É com eles que a Meta acha quem compra.'), tabela([['Últimos 7 dias', ''], ...colunas.map((e) => eventos[e])], [soma('enviado', 'Enviados', ''), soma('ensaio', 'No ensaio', ''), soma('travado', 'Segurados', 'atencao'), soma('falhou', 'Falharam', 'perda'),
        x.nota ? linha(['Nota da Meta ', el('small', { class: 'fraco' }, `0 a 10, lida em ${horaCerta(x.nota_em)}`)], (e) => nota(x.nota[e]?.nota)) : null,
        ...temCampo.map((k) => linha(CAMPOS[k], (e) => parte(e, k))),
        linha('Exemplo', (e) => (de(e).exemplo ? el('button', { class: 'ligacao', type: 'button', onclick: () => mostrarCorpo(`${eventos[e]}: último exemplo`, de(e).exemplo) }, 'Ver') : '–'))].filter(Boolean), { classe: 'qualidade' })]
      : el('p', { class: 'fraco' }, est.inicio.local ? 'Os eventos começam a aparecer quando a Clave Tracker for publicada e o script estiver na página.' : 'Nenhum evento ainda. Confira se o script está na página, em Testes.'));
}

// ---------- Ligar, ensaiar e desligar ----------
async function mudarModo(x, modo) {
  if (modo === 'ligado' && !(await querLigar(x))) return;
  if (x.modo === 'ligado' && !(await confirmar(`Parar de mandar pelo ${x.nome}?`, 'A Meta deixa de receber as compras daqui na mesma hora. Se nenhuma outra ferramenta estiver mandando, os anúncios ficam sem saber quem comprou.', modo === 'ensaio' ? 'Voltar para o ensaio' : 'Desligar', true))) return;
  if (await fazer(() => salvar('pixels/modo', { id: x.id, modo, confirmado: modo === 'ligado' }))()) recado({ ligado: `${x.nome} ligado.`, ensaio: `${x.nome} em ensaio: nada sai para a Meta.`, desligado: `${x.nome} desligado.` }[modo]);
}
const querLigar = (x) => new Promise((ok) => {
  let sim = false;
  janela(`Ligar o ${x.nome}`, ({ d, desenhar }) => {
    const numeros = el('div', { class: 'passo' }, el('p', { class: 'fraco' }, 'Lendo o que a Meta recebeu…'));
    const certo = marcar('Já tirei este pixel da UTMify e do checkout', false, (v) => { ligar.disabled = !v; });
    const ligar = el('button', { class: 'botao forte', type: 'button', disabled: true, onclick: () => { sim = true; d.close(); } }, 'Ligar');
    desenhar(el('p', { class: 'aviso' }, 'Se duas ferramentas mandarem a mesma compra, a Meta conta duas e o anúncio aprende errado. Por isso a troca é no mesmo dia: desliga lá, liga aqui.'), numeros,
      el('ol', { class: 'texto' }, el('li', {}, 'Na UTMify, apague este pixel em Integrações, Pixels, e tire da página o script do pixel dela. O script de UTMs pode ficar.'), el('li', {}, 'Se o checkout tem este pixel, ou se o código dele está colado na página, tire também.'), el('li', {}, 'Volte aqui e ligue. As vendas de antes deste momento não são mandadas de novo.')),
      certo, el('footer', {}, el('button', { class: 'botao', type: 'button', onclick: () => d.close() }, 'Cancelar'), ligar));
    d.addEventListener('close', () => ok(sim));
    api('pixels/conferir?id=' + x.id).then((r) => numeros.replaceChildren(...comparar(x, r))).catch((e) => numeros.replaceChildren(el('p', { class: 'erro' }, e.message)));
  }, { larga: true });
});
function conferir(x) {
  janela(`${x.nome}: conferência`, ({ desenhar }) => {
    desenhar(el('p', { class: 'fraco' }, 'Lendo o que a Meta recebeu…'));
    api('pixels/conferir?id=' + x.id).then((r) => desenhar(...comparar(x, r))).catch((e) => desenhar(el('p', { class: 'erro' }, e.message)));
  }, { larga: true });
}
function comparar(x, { dias, erro, nota: notas }) {
  const aMais = x.modo === 'ligado' && dias.some((d) => (d.meta ?? 0) > Math.max(d.enviado + 1, d.vendas));
  return [
    tabela(['Dia', 'Pagas', x.modo === 'ligado' ? 'Saíram' : 'Ensaio', 'Seguradas', 'Na Meta'], dias.map((d) => [`${d.dia.slice(8)}/${d.dia.slice(5, 7)}`, num(d.vendas), num(x.modo === 'ligado' ? d.enviado : d.ensaio), num(d.travado + d.falhou + d.esperando), num(d.meta)])),
    erro ? el('p', { class: 'erro' }, `Não consegui ler a Meta: ${erro}`) : null,
    aMais ? el('p', { class: 'aviso' }, 'A Meta recebeu mais compras do que saíram daqui. Outra ferramenta ainda está mandando.') : null,
    el('p', { class: 'fraco' }, x.modo === 'ligado' ? 'Conta no dia em que a venda foi paga. A Meta pode demorar alguns minutos para somar.' : '“Na Meta” é o que a outra ferramenta manda hoje. Quando “Ensaio” bater com “Pagas” por alguns dias, dá para trocar.'),
    notas && Object.keys(notas).length ? el('p', {}, 'Nota da Meta: ', Object.entries(notas).map(([e, n]) => `${{ Purchase: 'compra', InitiateCheckout: 'IC', PageView: 'visita', ViewContent: 'ficou na página', AddPaymentInfo: 'Pix gerado' }[e] ?? e} ${nota(n.nota)}`).join(' · ')) : null,
  ].filter(Boolean);
}

// ---------- O que foi (ou seria) enviado ----------
function partesDoCorpo(c) {
  const foi = Object.keys(CAMPOS).filter((k) => c.user_data[k]);
  const linha = (nome, valor) => (valor ? el('div', {}, el('dt', {}, nome), el('dd', {}, valor)) : null);
  return [
    el('dl', { class: 'contas' }, linha('Hora do evento', horaCerta(c.event_time * 1000)), c.custom_data ? linha('Valor', `${c.custom_data.currency} ${num(c.custom_data.value)}`) : null, linha('Produto', c.custom_data?.content_name), linha('Pedido', c.custom_data?.order_id), linha('Página', c.event_source_url), linha('Código do evento', c.event_id)),
    el('ul', { class: 'conferencia em-grade' }, Object.entries(CAMPOS).map(([k, nome]) => el('li', { class: foi.includes(k) ? 'certo' : 'espera' }, icone(foi.includes(k) ? 'certo' : 'fechar'), el('span', { class: foi.includes(k) ? null : 'fraco' }, nome)))),
    el('details', {}, el('summary', {}, 'Do jeito que a Meta recebe'), el('pre', {}, JSON.stringify(c, null, 2))),
  ];
}
const mostrarCorpo = (titulo, corpo) => janela(titulo, ({ desenhar }) => desenhar(...partesDoCorpo(corpo)), { larga: true });
function verEvento(u, { eventos, travas, pixels }) {
  janela(eventos[u.evento], ({ d, desenhar }) => {
    const x = pixels.find((i) => i.id === u.pixel_id);
    const podeSoltar = x.modo !== 'desligado' && (u.situacao === 'falhou' || (u.situacao === 'travado' && !travas[u.motivo]?.dura));
    const soltar = fazer(async () => {
      if (u.situacao === 'travado' && !(await confirmar('Enviar mesmo assim?', [travas[u.motivo].texto, 'Se você conferiu e está certo, pode mandar.'], 'Enviar'))) return;
      const r = await salvar('pixels/evento', { id: u.id });
      d.close();
      recado(r.situacao === 'enviado' ? 'A Meta recebeu.' : r.situacao === 'ensaio' ? 'Passou no ensaio.' : r.detalhe ?? travas[r.motivo]?.texto ?? 'Continua esperando.', !['enviado', 'ensaio'].includes(r.situacao));
    });
    desenhar(el('p', { class: 'fraco' }, 'Carregando…'));
    api('pixels/evento?id=' + u.id).then(({ corpo }) => desenhar(el('p', { class: 'trilha-topo' }, el('span', { class: 'ficha ' + SITUACAO[u.situacao][1] }, SITUACAO[u.situacao][0]), porque(u, travas)), ...(corpo ? partesDoCorpo(corpo) : [el('p', { class: 'fraco' }, 'O conteúdo deste evento não foi montado ou já foi apagado.')]),
      podeSoltar ? el('footer', {}, el('button', { class: 'botao forte', type: 'button', onclick: soltar }, u.situacao === 'falhou' ? 'Tentar de novo' : x.modo === 'ligado' ? 'Enviar mesmo assim' : 'Ensaiar mesmo assim')) : null)).catch((e) => { d.close(); recado(e.message, true); });
  }, { larga: true });
}

// ---------- Cadastro ----------
function editarPixel(x, { eventos, produtos, todos }) {
  janela(x ? `Editar ${x.nome}` : dashAtual() ? `Adicionar pixel em ${dashAtual().nome}` : 'Adicionar pixel', ({ d, desenhar }) => {
    const nome = el('input', { type: 'text', value: x?.nome ?? '', maxlength: '60', placeholder: 'Pixel da oferta' });
    const numero = el('input', { type: 'text', inputmode: 'numeric', value: x?.numero ?? '', required: true, placeholder: '1234567890123456' });
    const ofertas = est.inicio.dashboards.map((i) => [i.id, i.nome]);
    const aqui = dashAtual(); // aberto dentro de uma dashboard, o pixel é dela
    const dash = escolha(ofertas.length ? [...(x?.dash_id ? [] : [['', 'Escolha a dashboard']]), ...ofertas] : [['todas', 'Todas as ofertas']], ofertas.length ? x?.dash_id ?? aqui?.id ?? '' : 'todas', { required: true });
    const acesso = el('input', { type: 'password', autocomplete: 'off', placeholder: x?.tem_acesso ? 'Guardado. Escreva para trocar' : 'EAA…' });
    const teste = el('input', { type: 'text', value: x?.teste ?? '', placeholder: 'TEST12345' });
    const valor = escolha([['bruto', 'O que o cliente pagou'], ['liquido', 'O que cai para você']], x?.valor ?? 'bruto');
    const [ligados, dela] = [new Set(x?.eventos ?? Object.keys(eventos).filter((e) => e !== 'AddPaymentInfo')), new Set(x?.produtos ?? [])];
    const marca = (conjunto, k, texto) => marcar(texto, conjunto.has(k), (sim) => (sim ? conjunto.add(k) : conjunto.delete(k)));
    // Só os produtos da oferta escolhida.
    const quais = el('fieldset');
    const listarProdutos = () => {
      const l = produtos.filter((p) => dash.value === 'todas' || p.dash_id === dash.value);
      for (const nomeDele of dela) if (!l.some((p) => p.nome === nomeDele)) dela.delete(nomeDele);
      quais.hidden = l.length < 2;
      quais.replaceChildren(el('legend', {}, 'Só alguns produtos'), el('div', { class: 'marcas' }, l.map((p) => marca(dela, p.nome, p.nome))));
    };
    dash.addEventListener('change', listarProdutos);
    listarProdutos();
    const ic = aqui || !ofertas.length ? camposDoIc(paginaDe(aqui?.id).ic) : null; // na Geral ainda falta dizer a oferta
    const op = { navegador: x ? Boolean(x.navegador) : true, livre: Boolean(x?.livre) };
    let perfil;
    // Os pixels que as contas de anúncio ligadas já usam, para não copiar número.
    const lista = el('select', { 'aria-label': 'Pixel da Meta', onchange: () => {
      const a = achados.find((i) => i.numero === lista.value);
      numero.closest('.campo').hidden = Boolean(a);
      if (a) { numero.value = a.numero; perfil = a.perfil_id ?? null; if (!nome.value || achados.some((i) => i.nome === nome.value)) nome.value = a.nome; } else numero.value = '';
    } }, el('option', { value: '' }, 'Procurando nas suas contas…'));
    let achados = [];
    const erro = el('small', { class: 'erro' });
    if (!x) {
      soDela('pixels/lista').then((r) => {
        achados = r.achados;
        lista.replaceChildren(el('option', { value: '' }, achados.length ? 'Escolha ou digite o número' : 'Nenhum achado: digite o número'), ...achados.map((a) => el('option', { value: a.numero, disabled: todos.some((i) => i.numero === a.numero) }, `${a.nome} (${a.numero})`)));
        if (r.erro && !achados.length) erro.textContent = r.erro;
      }).catch((e) => { lista.replaceChildren(el('option', { value: '' }, 'Digite o número')); erro.textContent = e.message; });
    }
    const apagar = async () => { if (await confirmar(`Apagar o ${x.nome}?`, 'Só sai daqui, junto com o que ele anotou. O pixel continua na Meta.', 'Apagar', true)) { await fazer(() => salvar('pixels/apagar', { id: x.id }))(); d.close(); } };
    desenhar(el('form', { class: 'formulario', onsubmit: fazer(async () => {
      if (ic) await api('pagina/ic', { dash: aqui?.id, ...ic.ler() }); // antes do pixel: com a regra incompleta, nada é salvo
      await salvar('pixels', { id: x?.id, nome: nome.value, numero: numero.value, acesso: acesso.value || undefined, ...(perfil === undefined ? {} : { perfil_id: perfil }), eventos: [...ligados], valor: valor.value, dash_id: dash.value === 'todas' ? null : dash.value, produtos: [...dela], teste: teste.value, ...op });
      d.close(); if (!x) recado('Pixel em ensaio: nada sai para a Meta até você ligar.');
    }) },
    x ? null : el('label', { class: 'campo' }, el('span', {}, 'Pixel da Meta'), lista, erro),
    el('div', { class: 'lado-a-lado' }, campo('ID do pixel', numero), campo('Nome', nome), ofertas.length && !aqui ? campo('Dashboard', dash, 'Só as vendas e visitas dela vão para este pixel.') : null),
    aqui && !x ? el('p', { class: 'fraco' }, `Só as vendas e visitas de ${aqui.nome} vão para este pixel.`) : null,
    el('fieldset', {}, el('legend', {}, 'O que ele manda'), el('div', { class: 'marcas' }, Object.entries(eventos).map(([k, t]) => marca(ligados, k, t))), el('small', { class: 'fraco' }, 'Pix gerado vai como “AddPaymentInfo”, nunca como compra.')),
    ic ? el('fieldset', {}, el('legend', {}, 'Como contar o IC'), ...ic.nos) : null,
    el('div', { class: 'lado-a-lado' }, campo('Valor da compra', valor), campo('Código de acesso (opcional)', acesso, 'Vazio usa o acesso principal da Meta. O do pixel fica no Gerenciador de Eventos: Configurações, API de Conversões, Gerar token.')),
    el('details', { open: dela.size > 0 || Boolean(x?.teste) || op.livre }, el('summary', {}, 'Mais opções'), el('div', { class: 'passo' },
      el('div', { class: 'marcas' }, marcar('Enviar também pelo navegador', op.navegador, (v) => { op.navegador = v; }), marcar('Mandar mesmo com o script do pixel da UTMify na página', op.livre, (v) => { op.livre = v; })),
      el('small', { class: 'fraco' }, 'Pelo navegador e pelo servidor vai o mesmo código, e a Meta junta os dois em um. A segunda opção é só para quando este pixel já saiu da UTMify, mas o script dela ficou na página.'),
      quais,
      campo('Código de teste', teste, 'Evento com código de teste aparece em Testar eventos, mas também conta de verdade para a Meta. Use por poucos minutos e apague.'),
      el('small', { class: 'fraco' }, 'Diga na política de privacidade da página que você usa dados do visitante para medir anúncio.'))),
    el('footer', {}, x ? el('button', { class: 'botao', type: 'button', onclick: apagar }, 'Apagar pixel') : null, el('button', { class: 'botao forte', type: 'submit' }, 'Salvar'))));
  }, { larga: true });
}

// ---------- Testes ----------
export async function abaTestes() {
  const dash = dashAtual();
  const { teste, pixels: cadastrados } = await soDela('teste');
  const ligado = cadastrados.some((x) => x.modo === 'ligado' && (!dash || !x.dash_id || x.dash_id === dash.id));
  // O script que está na página é o desta oferta?
  const doScript = (t, visita) => {
    const de = visita?.de ?? t.de; // o que a página aberta disse vale mais: o script pode ter entrado pelo Google Tag Manager
    if (!t.script && !visita) return [false, 'Script da Clave Tracker não encontrado', 'Copie em UTMs e cole antes de </head>. Se ele entra pelo Google Tag Manager, abra a página para conferir.'];
    if (t.script > 1) return [false, `O script está ${t.script} vezes na página`, 'Deixe só um.'];
    if (de === 'outro') return [false, 'O código do script não é deste painel', 'Copie de novo em UTMs.'];
    if (de === 'antigo') return t.conhecido ? [true, 'Script da Clave Tracker na página', 'É o modelo antigo, que continua valendo nesta página.'] : [false, 'O script é do modelo antigo', 'Troque pelo que está em UTMs.'];
    if (de === 'geral' && est.inicio.dashboards.length) return [null, `O script é o de ${nomeDaDash('geral')}`, 'Funciona, mas a oferta sai do anúncio de cada visita. O de cada oferta está em UTMs, dentro da dashboard dela.'];
    if (dash && de !== dash.id) return [false, `O script é o de ${nomeDaDash(de)}, e não o de ${dash.nome}`, 'Troque pelo que está em UTMs, senão as visitas das duas ofertas se misturam.'];
    return [true, 'Script da Clave Tracker na página', dash || de === 'geral' ? null : `É o de ${nomeDaDash(de)}.`];
  };
  // Quem carrega o pixel é o nosso script. O colado na página só pode ficar enquanto o daqui não manda.
  const doPixel = (numero) => {
    const x = cadastrados.find((i) => i.numero === numero);
    if (x?.dash_id && dash && x.dash_id !== dash.id) return [false, `O pixel ${numero} é de ${nomeDaDash(x.dash_id)}, e não de ${dash.nome}`, 'Tire da página, senão as visitas das duas ofertas se misturam.'];
    return ligado ? [false, `O código do pixel ${x?.nome ?? numero} está colado na página`, 'Tire: o nosso script já carrega o pixel, e os dois juntos contariam em dobro. Enquanto estiver aí, os eventos daqui ficam segurados.']
      : [null, `O código do pixel ${x?.nome ?? numero} está colado na página`, 'Pode ficar por enquanto. Tire no dia em que ligar o pixel daqui, porque o nosso script já carrega ele.'];
  };
  return () => {
    const endereco = el('input', { type: 'text', placeholder: 'https://minhaoferta.com.br', value: teste?.pagina ?? '', required: true, 'aria-label': 'Endereço da página' });
    const saida = el('div', { class: 'passo' });
    const entreAspas = (l) => l.map((t) => `“${t}”`).join(', ');
    const mostrar = (t) => {
      const [visita, exame, ic] = ['visita', 'viu', 'ic'].map((tipo) => t.passos.filter((p) => p.tipo === tipo).at(-1));
      const vistos = [visita, exame, ic].filter(Boolean).flatMap((p) => p.outros);
      const pixels = [...new Set([...t.pixels, ...vistos.filter((p) => p !== 'utmify')])];
      const utmify = t.utmify_pixel || vistos.includes('utmify');
      const regra = contaIc(paginaDe(t.dash).ic);
      saida.replaceChildren(el('div', { class: 'duas-colunas' },
        el('section', {}, el('h3', {}, 'O que a página tem'), el('ul', { class: 'conferencia' },
          conferido(...doScript(t, visita)), t.fora ? conferido(false, `${t.site} está bloqueado`, 'Nada que vem dele conta. Para voltar, abra UTMs.') : null,
          pixels.length ? pixels.map((n) => conferido(...doPixel(n))) : conferido(true, 'Nenhum pixel da Meta colado na página', 'É assim mesmo: quem carrega o pixel é o nosso script.'),
          utmify ? conferido(ligado ? false : null, 'O pixel da UTMify está nesta página', ligado ? 'Tire: enquanto ele estiver aí, os eventos daqui ficam segurados para não contar em dobro.' : 'Pode ficar até você ligar o pixel daqui. Este teste conta lá como visita e IC de verdade. Aqui ele não conta em nada.')
            : t.utmify ? conferido(null, 'O script de UTMs da UTMify está nesta página', 'Pode ficar enquanto você compara as duas.') : null,
          t.checkouts.length ? conferido(true, `Checkout: ${t.checkouts.join(', ')}`) : null)),
        el('section', {}, el('h3', {}, 'Teste de verdade'), t.abrir ? el('a', { class: 'botao forte', href: t.abrir, target: '_blank', rel: 'noopener' }, 'Abrir a página em teste') : null, el('p', { class: 'fraco' }, 'Abra, clique no botão de compra e volte aqui. Nada disso entra nos seus números.'),
          el('ul', { class: 'conferencia' }, conferido(visita ? true : null, visita ? 'A visita chegou' : 'Esperando a visita'), conferido(visita ? visita.utm : null, visita ? (visita.utm ? 'A UTM foi lida' : 'A página abriu sem a UTM') : 'Esperando a UTM'),
            conferido(visita ? visita.navegador || null : null, visita ? (visita.navegador ? 'O código do navegador foi guardado' : 'O navegador não deixou guardar cookie') : 'Esperando o código do navegador'),
            !exame ? conferido(null, visita ? 'Olhando os botões…' : 'Esperando os botões') : exame.contam.length ? conferido(true, `Conta como IC: ${entreAspas(exame.contam)}`, regra) : conferido(null, 'Nenhum botão à vista conta como IC', `${regra}. Se o botão abre o checkout por programação, clique nele: se o IC não aparecer aqui embaixo, conte pelo texto do botão, em UTMs.`),
            exame?.faltam.length ? conferido(null, `Vai para o checkout e não conta: ${entreAspas(exame.faltam)}`, 'Pela regra que você escolheu. Se era para contar, mude em UTMs.') : null,
            exame?.saem.length && !exame.contam.length ? conferido(null, `A página manda para ${exame.saem.join(', ')}`, 'Se este é o seu checkout, escolha em UTMs contar o IC pelo link, com este endereço.') : null,
            exame?.links ? conferido(exame.com_utm === exame.links, `${exame.com_utm} de ${exame.links} links do checkout levam a UTM`) : null,
            conferido(ic ? true : null, ic ? `IC chegou${ic.botao ? `, pelo botão “${ic.botao}”` : ''}` : 'Esperando o clique no botão'),
            ic?.links ? conferido(ic.com_utm === ic.links, ic.com_utm === ic.links ? 'A UTM foi junto para o checkout' : 'O checkout abriu sem a UTM desta visita') : null))));
    };
    let atual = teste;
    if (teste && Date.now() - teste.em < 30 * 60e3) mostrar(teste);
    // Enquanto a tela estiver aberta, olha se chegou algo do teste.
    const relogio = setInterval(async () => {
      if (!saida.isConnected) return clearInterval(relogio);
      if (document.hidden || !saida.childElementCount) return undefined;
      const { teste: novo } = await soDela('teste').catch(() => ({}));
      if (novo && saida.isConnected && novo.codigo === atual?.codigo && novo.passos.length !== atual.passos.length) { atual = { ...atual, ...novo }; mostrar(atual); }
      return undefined;
    }, 3000);
    return [
      el('section', { class: 'painel passo' }, el('h2', {}, 'Testar página'), el('p', { class: 'fraco' }, 'Confere o script, os botões, a UTM e o pixel antes de você rodar anúncio.'),
        el('form', { class: 'linha-form cheia', onsubmit: fazer(async () => { atual = await api('testar', { endereco: endereco.value, dash: dash?.id }); mostrar(atual); }) }, endereco, el('button', { class: 'botao forte', type: 'submit' }, 'Testar')), saida),
      el('section', { class: 'painel passo' }, el('h2', {}, 'Testar venda'), el('p', { class: 'fraco' }, 'Ligue o Modo teste no webhook e dispare um aviso pelo checkout. Ele aparece em Avisos recebidos sem entrar nos números.'), el('p', {}, el('a', { class: 'botao', href: rota('integracoes', est.dash, 'webhooks') }, 'Ir para Webhooks'))),
    ];
  };
}
