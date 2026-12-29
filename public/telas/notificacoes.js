import { $, api, campo, el, escolha, fazer, horaCerta, icone, lembrar, marcar, recado, vazio } from '../base.js';
import { app, est, nomeDaDash } from '../nucleo.js';
import { somEscolhido, SONS, tocar } from '../som.js';

const TIPO = { paga: 'vendas', venda: 'vendas', regra: 'regras', relatorio: 'relatorios', teste: 'notificacoes' };
const paraBytes = (t) => Uint8Array.from(atob(t.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
const nomeDoAparelho = () => { const u = navigator.userAgent; return `${/iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : 'Computador'}, ${/Edg\//.test(u) ? 'Edge' : /Firefox/.test(u) ? 'Firefox' : /Chrome|CriOS/.test(u) ? 'Chrome' : 'Safari'}`; };

const [IPHONE, ANDROID] = [/iPhone|iPad/.test(navigator.userAgent), /Android/.test(navigator.userAgent)];
const salvo = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

// ---------- Ícone na tela do celular ----------
function cartaoDoIcone() {
  if (salvo() || !(IPHONE || est.instalar)) return null;
  return el('section', { class: 'painel passo' }, el('h2', {}, 'Salvar na tela do celular'),
    IPHONE ? el('ol', { class: 'texto' }, el('li', {}, 'No Safari, toque em Compartilhar, o quadrado com a seta para cima.'), el('li', {}, 'Toque em Adicionar à Tela de Início.'), el('li', {}, 'Abra a Clave Tracker pelo ícone e entre com a sua senha. É por ele que os avisos chegam.'))
      : el('div', { class: 'linha-form' }, el('button', { class: 'botao forte', type: 'button', onclick: fazer(async () => { await est.instalar.prompt(); est.instalar = null; await app.abrir({ sozinho: true }); }) }, 'Salvar')));
}

// ---------- Som de venda ----------
const FECHADO = IPHONE ? 'Com o app fechado, toca o som padrão do iPhone: a Apple não deixa um site trocar. No silencioso, ele não toca nenhum dos dois.'
  : ANDROID ? 'Com o app fechado, quem toca é o Android. Para usar este som, baixe e escolha ele nas configurações do celular, em Apps, Clave Tracker, Notificações.'
    : 'Com o painel fechado, toca o som padrão do computador.';
function cartaoDoSom() {
  const baixar = el('a', { class: 'botao', download: '' }, 'Baixar o som');
  const ouvir = el('button', { class: 'botao', type: 'button', onclick: fazer(async () => { if (!(await tocar())) throw new Error('Este navegador bloqueou o som. Toque de novo.'); }) }, 'Ouvir');
  const mostrar = () => { const s = somEscolhido(); ouvir.hidden = baixar.hidden = s === 'nenhum'; baixar.href = `sons/${s}.mp3`; };
  mostrar();
  return el('section', { class: 'painel passo' }, el('h2', {}, 'Som de venda'), campo('Neste aparelho', escolha(SONS, somEscolhido(), { onchange: (ev) => { lembrar.guardar('clave_som', ev.target.value); mostrar(); tocar(); } })),
    el('div', { class: 'linha-form' }, ouvir, ANDROID ? baixar : null), el('p', { class: 'fraco' }, 'Toca a cada venda aprovada, com o painel aberto. ' + FECHADO));
}

export async function telaNotificacoes() {
  const r = await api('notificacoes');
  const registro = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration().catch(() => null) : null;
  const aqui = await registro?.pushManager?.getSubscription().catch(() => null);
  if (est.inicio.avisos.novas) api('notificacoes/lidas', {}).then(() => { est.inicio.avisos.novas = 0; $('sino').replaceChildren(icone('notificacoes')); }).catch(() => {});
  return () => {
    const p = r.preferencias;
    const guardar = fazer(async () => { await api('notificacoes', p); recado('Salvo.'); });
    const opcao = (k, nome) => marcar(nome, p[k], (sim) => { p[k] = sim; guardar(); });
    const lista = (k, opcoes) => escolha(opcoes, p[k], { onchange: (ev) => { p[k] = ev.target.value; guardar(); } });
    // Todas marcadas fica guardado como "todas": a dashboard que você criar depois também avisa.
    const ids = ['geral', ...est.inicio.dashboards.map((d) => d.id)];
    const marcadas = new Set(p.dashboards ?? ids);
    const daDash = (id) => marcar(nomeDaDash(id), marcadas.has(id), (sim) => { if (sim) marcadas.add(id); else marcadas.delete(id); p.dashboards = ids.every((x) => marcadas.has(x)) ? null : ids.filter((x) => marcadas.has(x)); guardar(); });
    const ligado = aqui && r.aparelhos.some((a) => a.endereco === aqui.endpoint);
    const ligar = fazer(async () => {
      if (!('PushManager' in window) || !('serviceWorker' in navigator)) throw new Error(/iPhone|iPad/.test(navigator.userAgent) ? 'No iPhone: toque em Compartilhar, Adicionar à Tela de Início, e abra por lá.' : 'Este navegador não aceita avisos.');
      if (await Notification.requestPermission() !== 'granted') throw new Error('O navegador bloqueou os avisos. Libere nas configurações deste site.');
      const { chave } = await api('notificacoes/chave');
      const reg = await navigator.serviceWorker.ready;
      const inscrever = () => reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: paraBytes(chave) });
      // Com o navegador recém-aberto, o serviço de avisos dele pode ainda não estar pronto: tenta mais uma vez.
      const s = await inscrever().catch(() => new Promise((ok) => setTimeout(ok, 2500)).then(inscrever))
        .catch(() => { throw new Error('O serviço de avisos deste navegador não respondeu. Tente de novo em um minuto.'); });
      await api('aparelhos', { endereco: s.endpoint, chaves: s.toJSON?.().keys, nome: nomeDoAparelho() });
      recado('Pronto. Este aparelho vai receber os avisos.');
      await app.abrir({ sozinho: true });
    });
    const tirar = (a) => fazer(async () => { if (a.endereco === aqui?.endpoint) await aqui.unsubscribe().catch(() => {}); await api('aparelhos', { apagar: a.endereco }); await app.abrir({ sozinho: true }); });
    $('tela').replaceChildren(el('div', { class: 'duas-colunas' },
      el('section', { class: 'painel' }, el('div', { class: 'quadro-topo' }, el('h2', {}, 'Avisos')), r.lista.length ? el('ul', { class: 'linhas' }, r.lista.map((n) => el('li', { class: 'linha' + (n.id > r.lidas ? ' nova' : '') }, icone(TIPO[n.tipo] ?? 'notificacoes'), el('div', { class: 'linha-texto' }, el('span', {}, n.titulo), n.texto.split('\n').map((t) => el('small', { class: 'fraco' }, t))), el('time', { class: 'fraco' }, horaCerta(n.em))))) : vazio('Nenhum aviso ainda. Venda aprovada, regra que agiu e o resumo do dia aparecem aqui.')),
      el('div', { class: 'coluna' }, cartaoDoIcone(),
        el('section', { class: 'painel passo' }, el('h2', {}, 'Aparelhos que recebem'), r.aparelhos.length ? el('ul', { class: 'linhas' }, r.aparelhos.map((a) => el('li', { class: 'linha' }, el('div', { class: 'linha-texto' }, el('span', {}, a.nome), a.endereco === aqui?.endpoint ? el('small', { class: 'fraco' }, 'este aparelho') : null), el('button', { class: 'icone', type: 'button', 'aria-label': `Tirar ${a.nome}`, onclick: tirar(a) }, icone('lixo'))))) : null,
          el('div', { class: 'linha-form' }, ligado ? null : el('button', { class: 'botao forte', type: 'button', onclick: ligar }, 'Receber neste aparelho'), el('button', { class: 'botao', type: 'button', onclick: fazer(async () => { await api('notificacoes/teste', {}); await app.perguntar(); await app.reiniciar(); }) }, 'Mandar um teste')),
          est.inicio.local ? el('p', { class: 'fraco' }, 'Para o celular, a Clave Tracker precisa estar publicada. Por enquanto dá para receber só neste computador.') : null), cartaoDoSom(),
        el('section', { class: 'painel passo' }, el('h2', {}, 'Avisar quando'), opcao('paga', 'Venda aprovada'), opcao('pendente', 'Pix ou boleto gerado'), opcao('devolvida', 'Reembolso ou chargeback'),
          ids.length > 1 ? [el('h3', {}, 'De quais dashboards'), el('div', { class: 'grupo', role: 'group', 'aria-label': 'Dashboards que avisam' }, ids.map(daDash)), el('p', { class: 'fraco' }, `Cada venda avisa uma vez, com o nome da dashboard dela. Para todas chegarem como ${nomeDaDash('geral')}, deixe só ${nomeDaDash('geral')} marcada.`)] : null,
          el('h3', {}, 'Mostrar no aviso'), campo('Valor', lista('valor', [['bruto', 'O que o cliente pagou'], ['liquido', 'O que cai para você'], ['esconder', 'Não mostrar']])), opcao('dashboard', 'Nome da dashboard'), opcao('produto', 'Produto'), opcao('campanha', 'Campanha')),
        el('section', { class: 'painel passo' }, el('h2', {}, 'Resumo do dia'), el('p', { class: 'fraco' }, 'Escolha os horários. Vazio não manda.'), el('div', { class: 'horas', role: 'group', 'aria-label': 'Horários do resumo' }, Array.from({ length: 24 }, (_, h) => el('button', { type: 'button', 'aria-pressed': String(p.horas.includes(h)), onclick: (ev) => { p.horas = p.horas.includes(h) ? p.horas.filter((x) => x !== h) : [...p.horas, h]; ev.currentTarget.setAttribute('aria-pressed', String(p.horas.includes(h))); guardar(); } }, `${h}h`))),
          campo('O que mandar', lista('relatorio', [['curto', 'Líquido, gasto e lucro'], ['completo', 'Completo, com vendas, ROAS, CPA e IC'], ['dashboards', 'Lucro de cada dashboard']]))))));
  };
}
