import { api, campo, confirmar, el, escolha, fazer, haQuanto, horaCerta, icone, janela, marcar, num, pct, pilulas, plural, reais, recado, tabela } from '../base.js';
import { dashAtual, est, naGeral, nomeDaDash, rota, salvar, soDela } from '../nucleo.js';

const MODOS = [['desligado', 'Desligado'], ['ensaio', 'Ensaio'], ['ligado', 'Ligado']];
const CAMPOS = { fbc: 'Clique do anúncio', fbp: 'Código do navegador', em: 'E-mail', ph: 'Telefone', fn: 'Nome', ln: 'Sobrenome', external_id: 'Código do visitante', client_ip_address: 'IP', client_user_agent: 'Aparelho',
  ct: 'Cidade', st: 'Estado', zp: 'CEP', country: 'País', db: 'Nascimento', ge: 'Sexo' };
const SO_NA_COMPRA = new Set(['em', 'ph', 'fn', 'ln', 'ct', 'st', 'zp', 'db', 'ge']); // a página não sabe quem é a pessoa, só o checkout
const DA_PAGINA = new Set(['PageView', 'ViewContent', 'InitiateCheckout']);
const SITUACAO = { enviado: ['A Meta recebeu', 'ganho'], ensaio: ['Só ensaio', ''], travado: ['Segurado', 'espera'], falhou: ['Falhou', 'perda'], esperando: ['Esperando', 'espera'] };
const hora = (ms) => horaCerta(ms).slice(-5);
const nota = (v) => (v ?? null) === null ? '–' : v.toFixed(1).replace('.', ',');

export async function abaPixel() {
  const dash = dashAtual();
  const [tudo, { produtos }] = await Promise.all([soDela('pixels'), api('dashboards')]);
  const { eventos, outros, sites, sem_dash: semDash, travas, ultimos } = tudo;
  // Dentro de uma dashboard, só os dela. O que recebe de todas as ofertas aparece como aviso, para ninguém ligar dois sem saber.
  const pixels = tudo.pixels.filter((x) => !dash || x.dash_id === dash.id);
  const deTodas = dash ? tudo.pixels.filter((x) => !x.dash_id && x.modo !== 'desligado') : [];
  // Onde a UTMify foi vista mandando eventos no último dia.
  const comUtmify = Object.entries(outros).filter(([s, quem]) => sites.some((i) => i.site === s && (!dash || !i.dash_id || i.dash_id === dash.id)) && Date.now() - (quem.utmify ?? 0) < 864e5);
  return () => {
    const editar = (x) => editarPixel(x, { eventos, produtos, todos: tudo.pixels });
    const adicionar = el('button', { class: 'botao forte', type: 'button', onclick: () => editar(null) }, 'Adicionar pixel');
    return [
      deTodas.map((x) => el('p', { class: 'aviso' }, `O ${x.nome} (${x.numero}) recebe de todas as ofertas, e por isso também recebe as vendas de ${dash.nome}. `, el('a', { href: rota('integracoes', 'geral', 'pixel') }, `Mudar ${naGeral()}`))),
      semDash && !dash ? el('p', { class: 'aviso' }, `${plural(semDash, 'venda paga está', 'vendas pagas estão')} sem dashboard. Sem saber a oferta, ${semDash === 1 ? 'ela não vai' : 'elas não vão'} para pixel nenhum. `, el('a', { href: rota('dashboards', 'geral') }, 'Organizar')) : null,
      comUtmify.map(([s, quem]) => el('p', { class: 'aviso' }, `A UTMify ainda manda eventos em ${s} (${haQuanto(quem.utmify, 'vista ')}). Enquanto isso, com o pixel ligado aqui, os eventos dessas pessoas ficam segurados para não contar em dobro.`)),
      pixels.length ? pixels.map((x) => cartao(x, { ...tudo, editar })) : el('section', { class: 'painel passo' }, el('h2', {}, dash ? `Pixel de ${dash.nome}` : 'Pixel da Meta'),
        el('ul', { class: 'conferencia' }, ['Manda visita, IC e compra pelo servidor: chega mesmo com bloqueador de anúncio.', 'Leva o clique do anúncio, e-mail, telefone e nome do comprador, conferidos e cifrados. É isso que ajuda a Meta a achar quem compra.',
          'Cada dashboard tem o pixel dela: a venda e a visita de uma oferta nunca vão para o pixel de outra.', 'Pix gerado nunca vai como compra, e cada pedido conta uma vez só.', 'Começa em ensaio: você vê tudo o que seria enviado antes de ligar.'].map((t) => el('li', { class: 'certo' }, icone('certo'), el('span', {}, t)))), el('p', {}, adicionar)),
      pixels.length ? el('p', {}, adicionar) : null,
      ultimos.length ? el('section', { class: 'painel' }, el('div', { class: 'quadro-topo' }, el('h2', {}, 'Últimos eventos'), el('small', { class: 'fraco' }, 'Visita não aparece aqui, só soma nos totais')),
        tabela(['Quando', 'Evento', 'Venda', 'O que aconteceu', ''], ultimos.map((u) => [horaCerta(u.em), [el('b', {}, eventos[u.evento], pixels.length > 1 ? el('small', { class: 'fraco' }, ' ' + u.nome) : null)], u.venda_id ? [u.produto, u.bruto ? reais(u.bruto) : null].filter(Boolean).join(' · ') : '–',
          el('div', { class: 'linha-texto' }, el('span', { class: 'ficha ' + SITUACAO[u.situacao][1] }, SITUACAO[u.situacao][0]), el('small', { class: 'fraco' }, porque(u, travas))),
          el('button', { class: 'botao', type: 'button', onclick: () => verEvento(u, tudo) }, 'Ver')]), { classe: 'eventos em-cartao' })) : null,
    ].flat();
  };
}
const porque = (u, travas) => (u.situacao === 'travado' ? travas[u.motivo]?.texto : u.situacao === 'esperando' ? [u.detalhe, `Vai às ${hora(u.quando)}`].filter(Boolean).join(' ') : u.detalhe) ?? null;

function cartao(x, { eventos, editar }) {
  const estado = { desligado: 'Não guarda nem manda nada.', ensaio: `Desde ${horaCerta(x.desde)}. Monta e confere tudo, mas nada sai para a Meta.`, ligado: `Mandando desde ${horaCerta(x.desde)}.` }[x.modo];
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
    el('p', { class: 'linha-form' }, el('span', { class: x.modo === 'ligado' ? 'ganho' : 'fraco' }, estado), el('button', { class: 'botao', type: 'button', onclick: () => conferir(x) }, 'Conferir com a Meta')), x.teste ? el('p', { class: 'aviso' }, `Com o código de teste ${x.teste}. Os eventos aparecem em Testar eventos e também contam de verdade: apague o código quando terminar.`) : null,
    x.modo === 'desligado' && !total('enviado') && !total('ensaio') ? null : temCampo.length || total('travado') + total('falhou')
      ? tabela([['Últimos 7 dias', ''], ...colunas.map((e) => eventos[e])], [soma('enviado', 'Enviados', ''), soma('ensaio', 'No ensaio', ''), soma('travado', 'Segurados', 'atencao'), soma('falhou', 'Falharam', 'perda'),
        x.nota ? linha(['Nota da Meta ', el('small', { class: 'fraco' }, `0 a 10, lida em ${horaCerta(x.nota_em)}`)], (e) => nota(x.nota[e]?.nota)) : null,
        ...temCampo.map((k) => linha(CAMPOS[k], (e) => parte(e, k))),
        linha('Exemplo', (e) => (de(e).exemplo ? el('button', { class: 'ligacao', type: 'button', onclick: () => mostrarCorpo(`${eventos[e]}: último exemplo`, de(e).exemplo) }, 'Ver') : '–'))].filter(Boolean), { classe: 'qualidade' })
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
      el('ol', { class: 'texto' }, el('li', {}, 'Na UTMify, apague este pixel em Integrações, Pixels, e tire da página o script do pixel dela. O script de UTMs pode ficar.'), el('li', {}, 'Se o checkout também tem este pixel, tire de lá.'), el('li', {}, 'Volte aqui e ligue. As vendas de antes deste momento não são mandadas de novo.')),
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
    const dash = escolha([...(x || !ofertas.length ? [] : [['', 'Escolha a dashboard']]), ...ofertas, ['todas', ofertas.length ? 'Todas (mistura as ofertas)' : 'Todas as ofertas']], x ? x.dash_id ?? 'todas' : aqui?.id ?? (ofertas.length ? '' : 'todas'), { required: true });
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
      await salvar('pixels', { id: x?.id, nome: nome.value, numero: numero.value, acesso: acesso.value || undefined, ...(perfil === undefined ? {} : { perfil_id: perfil }), eventos: [...ligados], valor: valor.value, dash_id: dash.value === 'todas' ? null : dash.value, produtos: [...dela], teste: teste.value, ...op });
      d.close(); if (!x) recado('Pixel em ensaio: nada sai para a Meta até você ligar.');
    }) },
    x ? null : el('label', { class: 'campo' }, el('span', {}, 'Pixel da Meta'), lista, erro),
    el('div', { class: 'lado-a-lado' }, campo('ID do pixel', numero), campo('Nome', nome), ofertas.length && !aqui ? campo('Dashboard', dash, 'Só as vendas e visitas dela vão para este pixel.') : null),
    aqui && !x ? el('p', { class: 'fraco' }, `Só as vendas e visitas de ${aqui.nome} vão para este pixel.`) : null,
    el('fieldset', {}, el('legend', {}, 'O que ele manda'), el('div', { class: 'marcas' }, Object.entries(eventos).map(([k, t]) => marca(ligados, k, t))), el('small', { class: 'fraco' }, 'Pix gerado vai como “AddPaymentInfo”, nunca como compra.')),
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
  const { teste, pixels: cadastrados } = await soDela('pagina');
  // O pixel que está na página é o desta oferta? Só dá para dizer quando ele, ou o da oferta, está cadastrado aqui.
  const doPixel = (numero) => {
    const x = cadastrados.find((i) => i.numero === numero);
    if (x && (!dash || !x.dash_id || x.dash_id === dash.id)) return [true, `O pixel ${numero} é o ${x.nome}${x.dash_id ? `, de ${nomeDaDash(x.dash_id)}` : ''}`];
    if (x) return [false, `O pixel ${numero} é de ${nomeDaDash(x.dash_id)}, e não de ${dash.nome}`, 'Troque o pixel da página, senão as visitas das duas ofertas se misturam.'];
    return dash && cadastrados.some((i) => i.dash_id === dash.id) ? [null, `O pixel ${numero} não é o que está em ${dash.nome}`, 'Confira qual dos dois está certo.'] : null;
  };
  return () => {
    const endereco = el('input', { type: 'text', placeholder: 'https://minhaoferta.com.br', value: teste?.pagina ?? '', required: true, 'aria-label': 'Endereço da página' });
    const saida = el('div', { class: 'passo' });
    const mostrar = (t) => {
      const item = (certo, texto, ajuda) => el('li', { class: certo ? 'certo' : certo === null ? 'espera' : 'errado' }, icone(certo ? 'certo' : certo === null ? 'mais' : 'fechar'), el('span', {}, texto, ajuda ? el('small', { class: 'fraco' }, ajuda) : null));
      const visita = t.passos.find((p) => p.tipo === 'visita');
      const ic = t.passos.find((p) => p.tipo === 'ic');
      const links = [visita, ic].filter(Boolean).at(-1);
      const vistos = links?.outros ?? [];
      const pixels = [...new Set([...t.pixels, ...vistos.filter((p) => p !== 'utmify')])];
      const utmify = t.utmify_pixel || vistos.includes('utmify');
      saida.replaceChildren(el('div', { class: 'duas-colunas' },
        el('section', {}, el('h3', {}, 'O que a página tem'), el('ul', { class: 'conferencia' },
          item(t.script === 1, t.script > 1 ? `O script está ${t.script} vezes na página` : t.script ? 'Script da Clave Tracker na página' : 'Script da Clave Tracker não encontrado', t.script === 1 ? null : t.script ? 'Deixe só um.' : 'Copie em UTMs. Se ele entra pelo Google Tag Manager, abra a página para conferir.'),
          item(t.liberado, t.liberado ? `${t.site} está liberado` : `${t.site} não está liberado`, t.liberado ? null : 'Libere em UTMs, Sites liberados.'), item(t.checkouts.length > 0 || null, t.checkouts.length ? `Checkout: ${t.checkouts.join(', ')}` : 'Nenhum link de checkout no código', t.checkouts.length ? null : 'O botão pode abrir por código. Abra a página para conferir.'),
          item(pixels.length === 1 || null, pixels.length ? `${plural(pixels.length, 'pixel', 'pixels')} da Meta: ${pixels.join(', ')}` : 'Pixel da Meta não aparece no código', pixels.length > 1 ? 'Mais de um pixel pode ser de propósito. Confira.' : null), pixels.map(doPixel).filter(Boolean).map((i) => item(...i)), utmify ? item(null, 'O pixel da UTMify está nesta página', 'Este teste conta lá como visita e IC de verdade. Aqui ele não conta em nada.') : t.utmify ? item(null, 'O script de UTMs da UTMify está nesta página', 'Pode ficar enquanto você compara as duas.') : null)),
        el('section', {}, el('h3', {}, 'Teste de verdade'), t.abrir ? el('a', { class: 'botao forte', href: t.abrir, target: '_blank', rel: 'noopener' }, 'Abrir a página em teste') : null, el('p', { class: 'fraco' }, 'Abra, clique no botão de compra e volte aqui. Nada disso entra nos seus números.'),
          el('ul', { class: 'conferencia' }, item(visita ? true : null, visita ? 'A visita chegou' : 'Esperando a visita'), item(visita ? visita.utm : null, visita ? (visita.utm ? 'A UTM foi lida' : 'A página abriu sem a UTM') : 'Esperando a UTM'),
            item(ic ? true : null, ic ? `IC chegou${ic.botao ? `, pelo botão “${ic.botao}”` : ''}` : 'Esperando o clique no botão'), item(visita ? visita.navegador || null : null, visita ? (visita.navegador ? 'O código do navegador foi guardado' : 'O navegador não deixou guardar cookie') : 'Esperando o código do navegador'),
            item(links?.links ? links.com_utm === links.links : null, links?.links ? `${links.com_utm} de ${links.links} links de checkout levam a UTM` : 'Esperando os links do checkout')))));
    };
    let atual = teste;
    if (teste && Date.now() - teste.em < 30 * 60e3) mostrar(teste);
    // Enquanto a tela estiver aberta, olha se chegou algo do teste.
    const relogio = setInterval(async () => {
      if (!saida.isConnected) return clearInterval(relogio);
      if (document.hidden || !saida.childElementCount) return undefined;
      const { teste: novo } = await soDela('pagina').catch(() => ({}));
      if (novo && saida.isConnected && novo.codigo === atual?.codigo && novo.passos.length !== atual.passos.length) { atual = { ...atual, ...novo }; mostrar(atual); }
      return undefined;
    }, 3000);
    return [
      el('section', { class: 'painel passo' }, el('h2', {}, 'Testar página'), el('p', { class: 'fraco' }, 'Confere o script, os links do checkout e o pixel antes de você rodar anúncio.'),
        el('form', { class: 'linha-form cheia', onsubmit: fazer(async () => { atual = await api('testar', { endereco: endereco.value, dash: dash?.id }); mostrar(atual); }) }, endereco, el('button', { class: 'botao forte', type: 'submit' }, 'Testar')), saida),
      el('section', { class: 'painel passo' }, el('h2', {}, 'Testar venda'), el('p', { class: 'fraco' }, 'Ligue o Modo teste no webhook e dispare um aviso pelo checkout. Ele aparece em Avisos recebidos sem entrar nos números.'), el('p', {}, el('a', { class: 'botao', href: rota('integracoes', est.dash, 'webhooks') }, 'Ir para Webhooks'))),
    ];
  };
}
