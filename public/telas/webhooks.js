// Checkouts: endereço de cada um, avisos que chegaram, conferência de campo e vendas de antes.
import { api, campo, chavinha, confirmar, copiar, copiavel, el, emCentavos, escolha, fazer, haQuanto, horaCerta, icone, janela, marcar, menu, num, PLATAFORMA, plural, reais, recado, selo, tabela, vazio } from '../base.js';
import { app, dashAtual, est, naGeral, nomeDaDash, paraDash, rota, salvar, soDela } from '../nucleo.js';

const FORMATO = { conferido: 'Formato conferido', conhecido: 'Formato conhecido', automatico: 'Leitura automática' };
const EXPLICA = { conferido: 'O formato veio da documentação oficial dela.', conhecido: 'Conheço o formato dela, mas falta ver uma venda de verdade chegar. Confira a primeira aqui na tela.', automatico: 'Leio pelo nome dos campos. Confira a primeira venda aqui na tela; se algo vier trocado, você aponta o campo certo uma vez só.' };
const SITUACOES = { paga: 'Aprovada', pendente: 'Pendente', expirada: 'Expirada', recusada: 'Recusada', reembolsada: 'Reembolsada', contestada: 'Chargeback', ignorar: 'Não conta' };
const DUVIDA = { valor: 'o valor pode estar em reais ou em centavos', id: 'não achei o código do pedido', situacao: 'não entendi a situação', formato: 'não reconheci o formato' };

export async function abaWebhooks() {
  const dash = dashAtual();
  const [{ plataformas, webhooks: todos }, { blocos }] = await Promise.all([soDela('webhooks'), dash ? { blocos: [] } : api('importar')]);
  const [webhooks, gerais] = dash ? [todos.filter((w) => w.dash_id), todos.filter((w) => !w.dash_id)] : [todos, []];
  for (const p of plataformas) PLATAFORMA.nomes[p.id] = p.nome;
  return () => {
    const linha = (w) => {
      const testando = w.teste_ate > Date.now();
      return el('li', { class: 'linha' }, chavinha(w.ativo, `${w.ativo ? 'Desligar' : 'Ligar'} ${w.nome}`, (sim) => salvar('webhooks', { id: w.id, ativo: sim })), selo(w.plataforma),
        el('div', { class: 'linha-texto' }, el('button', { class: 'ligacao', type: 'button', onclick: () => avisosDe(w) }, w.nome), el('small', { class: 'fraco' }, [PLATAFORMA.de(w.plataforma), dash ? null : w.dash_id ? `só ${nomeDaDash(w.dash_id)}` : est.inicio.dashboards.length ? 'todas as ofertas' : null, w.ultimo_em ? haQuanto(w.ultimo_em, 'último aviso ') : 'nenhum aviso ainda'].filter(Boolean).join(' · '))),
        testando ? el('span', { class: 'ficha espera' }, 'Modo teste') : null, w.duvidas ? el('button', { class: 'ficha espera', type: 'button', onclick: () => avisosDe(w, 'duvida') }, plural(w.duvidas, 'aviso para conferir', 'avisos para conferir')) : null,
        w.alheias ? el('button', { class: 'ficha espera', type: 'button', onclick: () => deOutra(w) }, plural(w.alheias, 'venda de outra oferta', 'vendas de outra oferta')) : null,
        el('button', { class: 'botao', type: 'button', onclick: () => endereco(w) }, 'Endereço'),
        el('button', { class: 'icone', type: 'button', 'aria-label': `Mais opções de ${w.nome}`, 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: (ev) => menu(ev.currentTarget, [
          { nome: 'Avisos recebidos', icone: 'notificacoes', fazer: () => avisosDe(w) }, { nome: testando ? 'Sair do modo teste' : 'Modo teste por 10 min', icone: 'rodar', fazer: fazer(async () => { await salvar('webhooks', { id: w.id, teste: !testando }); if (!testando) recado('O que chegar nos próximos 10 minutos aparece em Avisos recebidos e não entra nos números.'); }) },
          { nome: 'Editar', icone: 'lapis', fazer: () => editar(w) }, '-', { nome: 'Apagar', icone: 'lixo', fazer: async () => { if (await confirmar(`Apagar o webhook ${w.nome}?`, 'As vendas que entraram por ele continuam. Lembre de tirar o endereço lá no checkout também.', 'Apagar', true)) await fazer(() => salvar('webhooks/apagar', { id: w.id }))(); } }]) }, icone('mais')));
    };
    // O da Geral serve todas as ofertas: aqui ele só aparece, para ficar claro por onde a venda chega.
    const daGeral = (w) => el('li', { class: 'linha' }, selo(w.plataforma), el('div', { class: 'linha-texto' }, el('span', {}, w.nome), el('small', { class: 'fraco' },
      [PLATAFORMA.de(w.plataforma), w.vendas_aqui ? `${plural(w.vendas_aqui, 'venda', 'vendas')} de ${dash.nome} em 30 dias` : `nenhuma venda de ${dash.nome} em 30 dias`, w.ativo ? null : 'desligado'].filter(Boolean).join(' · '))),
    el('a', { class: 'botao', href: rota('integracoes', 'geral', 'webhooks') }, 'Abrir'));
    return [
      est.inicio.local ? el('p', { class: 'aviso' }, 'Enquanto a Clave Tracker estiver só no seu computador, nenhum checkout consegue entregar avisos aqui. Você já pode deixar tudo criado; o endereço passa a valer quando ela for publicada.') : null,
      el('section', { class: 'painel' }, el('div', { class: 'quadro-topo' }, el('h2', {}, dash ? `Checkouts de ${dash.nome}` : 'Checkouts ligados'), el('button', { class: 'botao forte', type: 'button', onclick: () => novo(plataformas) }, 'Adicionar webhook')),
        webhooks.length ? el('ul', { class: 'linhas' }, webhooks.map(linha)) : vazio(gerais.length ? `Nenhum só de ${dash.nome}. As vendas chegam pelo que está ${naGeral()}, aqui embaixo.` : `Cada venda chega por um endereço só seu. Escolha a plataforma: tem ${plataformas.length} na lista.`)),
      gerais.length ? el('section', { class: 'painel' }, el('div', { class: 'quadro-topo' }, el('h2', {}, `Também servem ${dash.nome}`), el('small', { class: 'fraco' }, `Estão ${naGeral()} e recebem de todas as ofertas`)), el('ul', { class: 'linhas' }, gerais.map(daGeral)),
        el('p', { class: 'fraco' }, `A venda entra em ${dash.nome} pelo anúncio ou pelo produto dela. Quer separar de vez? Adicione um webhook aqui e, no checkout, marque só os produtos desta oferta.`)) : null,
      dash ? null : el('section', { class: 'painel' }, el('div', { class: 'quadro-topo' }, el('h2', {}, 'Vendas de antes'), el('button', { class: 'botao', type: 'button', onclick: importar }, 'Colar vendas')), el('p', { class: 'fraco' }, 'Totais por dia ou por mês, para o histórico começar de onde você já estava.'),
        blocos.length ? el('ul', { class: 'linhas' }, blocos.map((b) => el('li', { class: 'linha' }, selo(b.plataforma), el('div', { class: 'linha-texto' }, el('span', {}, `${PLATAFORMA.de(b.plataforma)}, ${b.por === 'dia' ? 'dia a dia' : 'por período'}`), el('small', { class: 'fraco' }, `${b.de.split('-').reverse().join('/')} a ${b.ate.split('-').reverse().join('/')} · ${b.vendas ? `${plural(b.vendas, 'venda', 'vendas')} · ${reais(b.receita)}` : plural(b.pedidos, 'pedido não pago', 'pedidos não pagos')}`)),
          el('button', { class: 'icone', type: 'button', 'aria-label': 'Apagar estas vendas', onclick: async () => { if (await confirmar('Apagar estas vendas de antes?', `Sai ${b.vendas ? plural(b.vendas, 'venda', 'vendas') : plural(b.pedidos, 'pedido', 'pedidos')} do histórico. Vendas que chegaram por webhook não mudam.`, 'Apagar', true)) await fazer(() => salvar('importar/apagar', { plataforma: b.plataforma, por: b.por }))(); } }, icone('lixo'))))) : null),
    ];
  };
}

// Chegou pelo endereço de uma oferta, mas a campanha é de outra: quase sempre é produto marcado a mais lá no checkout.
const deOutra = (w) => janela('Vendas de outra oferta', ({ d, desenhar }) => desenhar(el('p', {}, `${plural(w.alheias, 'venda que chegou', 'vendas que chegaram')} por este endereço nos últimos 30 dias ${w.alheias === 1 ? 'é' : 'são'} de campanha de outra dashboard, mas ${w.alheias === 1 ? 'entrou' : 'entraram'} em ${nomeDaDash(w.dash_id)}.`),
  el('ol', { class: 'texto' }, el('li', {}, `No painel da ${PLATAFORMA.de(w.plataforma)}, abra este webhook e deixe marcados só os produtos de ${nomeDaDash(w.dash_id)}.`), el('li', {}, 'Se ele tem que receber de todas as ofertas, abra Editar aqui e escolha “Pela campanha de cada venda”.')),
  el('footer', {}, el('button', { class: 'botao', type: 'button', onclick: () => { d.close(); editar(w); } }, 'Editar'), el('button', { class: 'botao forte', type: 'button', onclick: () => d.close() }, 'Entendi'))));

// ---------- Adicionar e editar ----------
function novo(plataformas) {
  const dela = dashAtual();
  janela(dela ? `Adicionar webhook em ${dela.nome}` : 'Adicionar webhook', ({ d, desenhar }) => {
    const passo1 = () => {
      const lista = el('div', { class: 'plataformas' });
      const ver = (termo) => {
        const t = termo.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
        const achadas = plataformas.filter((p) => p.nome.toLowerCase().replace(/[^a-z0-9]/g, '').includes(t) && !['api', 'outra'].includes(p.id));
        lista.replaceChildren(...[...achadas, ...plataformas.filter((p) => ['api', 'outra'].includes(p.id))].map((p) => el('button', { type: 'button', onclick: () => passo2(p) }, selo(p.id), el('span', {}, p.nome), p.formato === 'conferido' ? icone('certo') : null)));
      };
      ver('');
      desenhar(el('input', { type: 'search', placeholder: 'Qual é o checkout?', 'aria-label': 'Buscar plataforma', autofocus: true, oninput: (ev) => ver(ev.target.value) }), lista, el('p', { class: 'fraco' }, 'Não achou? Use “Outra plataforma”: a leitura é pelo nome dos campos.'));
    };
    const passo2 = (p) => {
      const nome = el('input', { type: 'text', value: p.id === 'outra' ? '' : p.nome, maxlength: '60' });
      const codigo = el('input', { type: 'text', autocomplete: 'off' });
      const dash = escolha(paraDash('Pela campanha de cada venda'), '');
      desenhar(el('form', { class: 'formulario', onsubmit: fazer(async () => {
        const { id } = await salvar('webhooks', { plataforma: p.id, nome: nome.value, codigo: codigo.value, dash_id: dela?.id ?? (dash.value || null) });
        const { webhooks } = await api('webhooks');
        d.close();
        endereco(webhooks.find((w) => w.id === id), true);
      }) }, el('p', { class: 'trilha-topo' }, selo(p.id), el('b', {}, p.nome), el('span', { class: 'ficha ' + (p.formato === 'conferido' ? 'ganho' : 'espera') }, FORMATO[p.formato])), el('p', { class: 'fraco' }, EXPLICA[p.formato]),
      campo('Nome', nome), campo('Código de segurança (opcional)', codigo, 'Se a plataforma mostrar um token, segredo ou chave do webhook, cole aqui. Aviso sem ele é recusado.'),
      dela ? el('p', { class: 'aviso' }, `Tudo o que chegar por este endereço entra em ${dela.nome}. `, p.por_loja ? `A ${p.nome} avisa de todos os produtos da loja: se ela vende mais de uma oferta, crie este webhook ${naGeral()}.` : 'No checkout, marque só os produtos desta oferta.')
        : est.inicio.dashboards.length ? campo('Vendas entram em', dash, 'Escolha uma dashboard só se este checkout vende uma oferta só.') : null,
      el('footer', {}, el('button', { class: 'botao', type: 'button', onclick: passo1 }, 'Voltar'), el('button', { class: 'botao forte', type: 'submit' }, 'Criar endereço'))));
      nome.focus();
    };
    passo1();
  }, { larga: true });
}
function endereco(w, recente = false) {
  janela(recente ? 'Webhook criado' : `Endereço de ${w.nome}`, ({ d, desenhar }) => {
    const api2 = w.plataforma === 'api';
    desenhar(api2 ? [el('p', {}, 'No sistema que envia, use este endereço e esta chave:'), copiavel(new URL(w.endereco).origin + '/api-credentials/orders'), copiavel(w.chave), el('p', { class: 'fraco' }, 'A chave vai no cabeçalho x-api-token. É o mesmo formato de pedidos que muitos checkouts já sabem enviar.')]
      : [el('p', {}, `No painel da ${PLATAFORMA.de(w.plataforma)}, abra Webhooks (ou Integrações) e cole este endereço:`), copiavel(w.endereco), el('p', { class: 'fraco' }, `Marque os eventos de Pix ou boleto gerado, compra aprovada, recusada, reembolso e chargeback, ${w.dash_id ? `só nos produtos de ${nomeDaDash(w.dash_id)}` : 'em todos os produtos'}.`)],
    el('p', { class: 'aviso' }, 'Este endereço é como uma senha: quem tem ele consegue mandar venda falsa para cá. Não mostre em vídeo nem print.'), el('footer', {}, el('button', { class: 'botao forte', type: 'button', onclick: () => d.close() }, 'Pronto')));
  });
}
function editar(w) {
  janela(`Editar ${w.nome}`, ({ d, desenhar }) => {
    const nome = el('input', { type: 'text', value: w.nome, maxlength: '60' });
    const codigo = el('input', { type: 'text', autocomplete: 'off', placeholder: w.tem_codigo ? 'Guardado. Escreva para trocar' : '' });
    const dash = escolha(paraDash('Pela campanha de cada venda'), w.dash_id ?? '');
    let tirar = false;
    desenhar(el('form', { class: 'formulario', onsubmit: fazer(async () => { await salvar('webhooks', { id: w.id, nome: nome.value, codigo: codigo.value || undefined, tirar_codigo: tirar, dash_id: dash.value || null }); d.close(); }) },
      campo('Nome', nome), campo('Código de segurança', codigo), w.tem_codigo ? marcar('Tirar o código guardado', false, (sim) => { tirar = sim; }) : null, campo('Vendas entram em', dash), el('footer', {}, el('button', { class: 'botao forte', type: 'submit' }, 'Salvar'))));
  });
}

// ---------- Avisos recebidos ----------
const resultadoDe = (a) => (a.tipo === 'venda' ? SITUACOES[a.resultado] ?? a.resultado : a.tipo === 'teste' ? 'Teste, não entrou nos números' : a.resultado ?? 'Não é venda');
function avisosDe(w, so = null) {
  janela(`Avisos de ${w.nome}`, ({ desenhar }) => {
    const ver = async () => {
      const { avisos } = await api('avisos?' + new URLSearchParams({ webhook: w.id, ...(so ? { so } : {}) }));
      desenhar(el('p', { class: 'linha-form' }, el('span', { class: 'fraco' }, so ? 'Só os que precisam da sua conferência.' : 'Os 40 mais recentes.'), el('button', { class: 'botao', type: 'button', onclick: fazer(ver) }, 'Atualizar')),
        avisos.length ? tabela(['Quando', ['O que chegou', 'esq'], ['O que entendi', 'esq texto-longo'], 'UTM', ''], avisos.map((a) => [horaCerta(a.em), a.evento ?? '–', el('span', { class: a.tipo === 'duvida' || a.tipo === 'erro' ? 'erro' : '' }, resultadoDe(a), a.duvidas && a.tipo === 'venda' ? el('small', { class: 'fraco' }, ` (${a.duvidas.split(',').map((x) => DUVIDA[x] ?? x).join('; ')})`) : null),
          a.tem_utm === null ? '–' : a.tem_utm ? 'Sim' : 'Não', el('button', { class: 'botao', type: 'button', onclick: () => conferir(a.id, ver) }, 'Conferir')])) : vazio('Nenhum aviso ainda.'));
    };
    desenhar(el('p', { class: 'fraco' }, 'Carregando…'));
    ver().catch((e) => desenhar(el('p', { class: 'erro' }, e.message)));
  }, { larga: true });
}

const CAMPOS = { id: 'Código do pedido', situacao: 'Situação', evento: 'Evento', bruto: 'Valor pago', liquido: 'Quanto cai para você', produto: 'Produto', metodo: 'Pagamento', criada: 'Data da compra', paga: 'Data do pagamento', oferta: 'Oferta', moeda: 'Moeda', grupo: 'Pedido principal (order bump)' };
// Mostra o que foi entendido. Se algo veio trocado, a pessoa aponta o campo certo e isso vale para todos os avisos.
function conferir(id, depois) {
  janela('Conferir aviso', ({ d, desenhar }) => {
    let mapa = null;
    const mostrar = (a) => {
      mapa ??= { campos: { ...a.mapa.campos }, situacoes: { ...a.mapa.situacoes }, unidade: a.unidade };
      const testar = fazer(async () => mostrar(await api('aviso', { id, ensaio: mapa })));
      const opcoes = [['', 'Deixar comigo'], ...a.campos.map((c) => [c.caminho, `${c.valor.slice(0, 40)}  (${c.caminho})`])];
      const l = a.leituras[0];
      const x = l?.venda;
      const dl = (pares) => el('dl', { class: 'contas' }, pares.map(([k, valor, campoLido]) => el('div', {}, el('dt', {}, k, l.de?.[campoLido] ? el('small', {}, l.de[campoLido]) : null), el('dd', { class: valor ? '' : 'erro' }, valor || 'não achei'))));
      const duvidas = [...new Set(a.leituras.flatMap((y) => y.duvidas ?? []))];
      const codigos = [...new Set(a.leituras.flatMap((y) => [y.estado, y.evento]).filter(Boolean).map(String))];
      desenhar(el('div', { class: 'duas-colunas' },
        el('section', {}, el('h3', {}, 'O que entendi'), !a.campos.length ? el('p', { class: 'fraco' }, 'O conteúdo deste aviso não foi guardado.') : x ? dl([['Situação', SITUACOES[x.situacao], 'situacao'], ['Produto', x.produto, 'produto'], ['Valor pago', reais(x.bruto), 'bruto'], ['Quanto cai para você', x.liquido === null ? '' : reais(x.liquido), 'liquido'], ['Data', horaCerta(x.criada_em), 'criada'], ['Código do pedido', x.id, 'id'], ['Anúncio', x.utms.utm_content ?? x.utms.utm_campaign]])
          : el('p', {}, l?.ignorar ?? 'Não é um aviso de venda.'), a.leituras.length > 1 ? el('p', { class: 'fraco' }, `Este aviso trouxe ${a.leituras.length} vendas. Aqui está a primeira.`) : null, duvidas.length ? el('p', { class: 'aviso' }, `Em dúvida: ${duvidas.map((k) => DUVIDA[k] ?? k).join('; ')}.`) : null),
        el('section', { class: 'formulario' }, el('h3', {}, 'Corrigir'), campo('O valor vem em', escolha([['', 'Deixar comigo'], ['reais', 'Reais (19.90)'], ['centavos', 'Centavos (1990)']], mapa.unidade ?? '', { onchange: (ev) => { mapa.unidade = ev.target.value || null; testar(); } })),
          codigos.length ? codigos.map((c) => campo(`Quando vier “${c}”, é`, escolha([['', 'Deixar comigo'], ...Object.entries(SITUACOES)], mapa.situacoes[c] ?? '', { onchange: (ev) => { if (ev.target.value) mapa.situacoes[c] = ev.target.value; else delete mapa.situacoes[c]; testar(); } }))) : null,
          el('details', { open: Object.keys(mapa.campos).length > 0 || a.leituras.some((y) => y.tipo === 'duvida') }, el('summary', {}, 'Apontar os campos'), Object.entries(CAMPOS).map(([k, nome]) => campo(nome, escolha(opcoes, mapa.campos[k] ?? '', { onchange: (ev) => { if (ev.target.value) mapa.campos[k] = ev.target.value; else delete mapa.campos[k]; testar(); } })))))),
      el('footer', {}, a.tipo === 'duvida' ? el('button', { class: 'botao', type: 'button', onclick: fazer(async () => { await api('aviso', { id, dispensar: true }); d.close(); await depois(); await app.reiniciar(); }) }, 'Não é de venda') : null,
        el('button', { class: 'botao', type: 'button', onclick: () => copiar(a.campos.map((c) => `${c.caminho}: ${c.valor}`).join('\n')) }, 'Copiar os campos'),
        el('button', { class: 'botao forte', type: 'button', onclick: fazer(async () => {
          await api('aviso', { webhook: a.webhook_id, mapa });
          let [depois_de, n] = [0, 0];
          for (let i = 0; i < 600; i++) { const r = await api('aviso/reler', { webhook: a.webhook_id, depois_de }); n += r.lidos; if (!r.ultimo) break; depois_de = r.ultimo; }
          d.close(); recado(`Salvo. ${plural(n, 'aviso lido', 'avisos lidos')} de novo.`);
          await depois(); await app.reiniciar();
        }) }, 'Salvar e ler tudo de novo')));
    };
    desenhar(el('p', { class: 'fraco' }, 'Carregando…'));
    api('aviso?' + new URLSearchParams({ id })).then(mostrar).catch((e) => { d.close(); recado(e.message, true); });
  }, { larga: true });
}

// ---------- Vendas de antes ----------
// Aceita o que se copia de uma planilha: data, produto, vendas, líquido e, se tiver, pedidos e bruto.
const lerDia = (t) => { const s = t.trim(); let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; m = /^(\d{1,2})\/(\d{4})$/.exec(s); if (m) return `${m[2]}-${m[1].padStart(2, '0')}`; return /^\d{4}-\d{2}(-\d{2})?$/.test(s) ? s : null; };
export function lerColado(texto) {
  const erros = [];
  const linhas = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l, i) => {
    const c = l.includes('\t') ? l.split('\t') : l.split(';');
    const dia = lerDia(c[0] ?? '');
    if (!dia) { if (i) erros.push(`Linha ${i + 1}: não entendi a data “${c[0]}”.`); return null; } // a primeira pode ser o título
    const [vendas, receita, pedidos, bruto] = [Number(c[2]), emCentavos(c[3]), c[4]?.trim() ? Number(c[4]) : undefined, c[5]?.trim() ? emCentavos(c[5]) : undefined];
    if (!Number.isInteger(vendas) || receita === null || Number.isNaN(pedidos) || bruto === null) { erros.push(`Linha ${i + 1}: confira a quantidade e o valor.`); return null; }
    return { dia, produto: c[1]?.trim(), vendas, receita, pedidos, bruto };
  }).filter(Boolean);
  return { linhas, erros };
}
function importar() {
  janela('Colar vendas de antes', ({ d, desenhar }) => {
    const texto = el('textarea', { rows: '8', placeholder: '05/11/2026\tCurso de Bordado\t10\t350,00\n10/2026\tCurso de Bordado\t200\t7.000,00', required: true });
    const plataforma = el('input', { type: 'text', value: 'antigas', maxlength: '40' });
    const saida = el('div', { role: 'status' });
    let lido = { linhas: [], erros: [] };
    texto.addEventListener('input', () => {
      lido = lerColado(texto.value);
      const soma = (k) => lido.linhas.reduce((s, l) => s + l[k], 0);
      saida.replaceChildren(...[lido.linhas.length ? el('p', {}, `${plural(lido.linhas.length, 'linha', 'linhas')}: ${num(soma('vendas'))} vendas, ${reais(soma('receita'))} líquidos.`) : null, ...lido.erros.slice(0, 5).map((e) => el('p', { class: 'erro' }, e))].filter(Boolean));
    });
    desenhar(el('form', { class: 'formulario', onsubmit: fazer(async () => {
      if (lido.erros.length) throw new Error('Corrija as linhas em vermelho.');
      const r = await salvar('importar', { linhas: lido.linhas.map((l) => ({ ...l, plataforma: plataforma.value.trim() || 'antigas' })) });
      d.close(); recado(`${plural(r.linhas, 'linha guardada', 'linhas guardadas')}.`);
    }) }, el('p', {}, 'Copie da planilha nesta ordem: ', el('b', {}, 'data, produto, vendas, valor líquido'), '. Se tiver, depois vêm pedidos e valor bruto.'), el('p', { class: 'fraco' }, 'A data pode ser o dia (23/12/2026) ou o mês fechado (11/2026). Colar de novo o mesmo dia e produto troca o valor, não soma.'),
    campo('Vendas', texto), saida, campo('De onde são', plataforma), el('footer', {}, el('button', { class: 'botao forte', type: 'submit' }, 'Guardar'))));
  }, { larga: true });
}
