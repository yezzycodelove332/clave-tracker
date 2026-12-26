import { $, api, datas, el, fazer, FONTES, haQuanto, hoje, icone, lembrar, marcar, menu, PLATAFORMA, plural, recado, sessao } from './base.js';
import { calendario, datasEscritas } from './calendario.js';
import { app, dashAtual, escolhidos, est, FILTROS, nomeDaDash, rota, salvar } from './nucleo.js';
import { somEscolhido, vendaNova } from './som.js';
import { telaCampanhas } from './telas/campanhas.js';
import { editarDashboard, telaDashboards } from './telas/dashboards.js';
import { telaDespesas, telaTaxas } from './telas/dinheiro.js';
import { sairDaEdicao } from './telas/editar.js';
import { pedirChave, telaIntegracoes } from './telas/integracoes.js';
import { telaNotificacoes } from './telas/notificacoes.js';
import { telaRegras } from './telas/regras.js';
import { telaRelatorios, telaUtms } from './telas/relatorios.js';
import { telaResumo } from './telas/resumo.js';
import { telaVendas } from './telas/vendas.js';

// filtros: quais aparecem na barra de cima. Sem filtros, a tela é de configuração e não se atualiza sozinha.
const TELAS = {
  resumo: { titulo: 'Dashboard', menu: 'Resumo', filtros: FILTROS, montar: telaResumo },
  campanhas: { titulo: 'Campanhas', filtros: ['conta', 'produto'], montar: telaCampanhas, inteira: true }, // cabe na janela: só a lista rola
  vendas: { titulo: 'Vendas', filtros: FILTROS, montar: telaVendas },
  utms: { titulo: 'UTMs', filtros: ['conta', 'plataforma', 'produto'], montar: telaUtms },
  relatorios: { titulo: 'Relatórios', filtros: FILTROS, montar: telaRelatorios },
  integracoes: { titulo: 'Integrações', montar: telaIntegracoes },
  regras: { titulo: 'Regras', montar: telaRegras },
  taxas: { titulo: 'Taxas', montar: telaTaxas },
  despesas: { titulo: 'Despesas', montar: telaDespesas },
  notificacoes: { titulo: 'Notificações', montar: telaNotificacoes },
  dashboards: { titulo: 'Dashboards', montar: telaDashboards },
};
const NO_MENU = [['resumo', 'campanhas', 'vendas', 'utms', 'relatorios'], ['integracoes', 'regras', 'taxas', 'despesas', 'notificacoes']];
const NO_CELULAR = ['resumo', 'campanhas', 'vendas'];
const tela = () => TELAS[est.tela];

function lerEndereco() {
  const [dash, nome, aba] = location.hash.slice(1).split('/').map(decodeURIComponent);
  est.tela = Object.hasOwn(TELAS, nome ?? '') ? nome : 'resumo';
  est.aba = aba ?? null;
  const antes = est.dash;
  est.dash = dash === 'sem' || est.inicio.dashboards.some((d) => d.id === dash) ? dash : 'geral';
  return antes !== est.dash;
}

// ---------- Menu ----------
const nomeDaTela = (t) => TELAS[t].menu ?? TELAS[t].titulo;
// No computador, as telas ficam dentro de cada dashboard. Só remonta quando as dashboards mudam: o mouse pode estar em cima.
let [molde, recolhida] = ['', false];
function desenharArvore() {
  const { dashboards, nome_geral, local } = est.inicio;
  const novo = JSON.stringify([est.dash, nome_geral, dashboards.map((d) => [d.id, d.nome])]);
  if (novo !== molde) {
    molde = novo; recolhida = false;
    const ramo = (id) => {
      const nome = nomeDaDash(id);
      const dentro = [el('i', { 'aria-hidden': 'true' }, [...nome.replace(/[^\p{L}\p{N}]/gu, '')][0]?.toUpperCase() ?? '•'), el('span', {}, nome)];
      if (id !== est.dash) return el('a', { class: 'galho', 'data-dash': id }, dentro);
      const folhas = el('div', { class: 'folhas' }, el('div', {}, NO_MENU.map((grupo) => el('div', {}, grupo.map((t) => el('a', { href: rota(t), 'data-tela': t }, icone(t), el('span', {}, nomeDaTela(t))))))));
      const b = el('button', { class: 'galho aberto', type: 'button', 'aria-expanded': 'true', onclick: () => { recolhida = !recolhida; b.setAttribute('aria-expanded', String(!recolhida)); folhas.inert = recolhida; } }, dentro);
      return [b, folhas];
    };
    $('arvore').replaceChildren(...['geral', ...dashboards.map((d) => d.id), ...(est.dash === 'sem' ? ['sem'] : [])].flatMap(ramo),
      el('div', { class: 'pe' }, el('button', { type: 'button', onclick: () => editarDashboard(null) }, icone('somar'), el('span', {}, 'Nova dashboard')), el('a', { href: rota('dashboards', 'geral'), 'data-tela': 'dashboards' }, icone('ajustes'), el('span', {}, 'Gerenciar')),
        local ? null : el('button', { type: 'button', onclick: sair }, icone('sair'), el('span', {}, 'Sair deste aparelho'))));
  }
  for (const a of $('arvore').querySelectorAll('[data-tela]')) { if (a.dataset.tela === est.tela) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  for (const a of $('arvore').querySelectorAll('[data-dash]')) a.href = rota(est.tela === 'dashboards' ? 'resumo' : est.tela, a.dataset.dash); // a outra dashboard abre na mesma tela
}
const sair = fazer(async () => { await api('sair', {}); location.reload(); });
function desenharMenu() {
  $('logo').href = rota('resumo');
  $('troca-nome').textContent = nomeDaDash(est.dash);
  desenharArvore();
  const resto = el('button', { type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-current': NO_CELULAR.includes(est.tela) ? null : 'page', onclick: () => menu(resto, NO_MENU.flat().filter((t) => !NO_CELULAR.includes(t)).map((t) => ({ nome: TELAS[t].titulo, icone: t, href: rota(t), atual: est.tela === t }))) }, icone('mais'), el('span', {}, 'Mais'));
  $('menu').replaceChildren(...NO_CELULAR.map((t) => el('a', { href: rota(t), 'aria-current': est.tela === t ? 'page' : null }, icone(t), el('span', {}, nomeDaTela(t)))), resto);
  const { novas } = est.inicio.avisos;
  $('sino').href = rota('notificacoes');
  $('sino').replaceChildren(icone('notificacoes'), novas ? el('b', {}, novas > 99 ? '99+' : String(novas)) : '');
  $('sino').setAttribute('aria-label', novas ? `Notificações: ${novas} novas` : 'Notificações');
  $('menu').style.setProperty('--onde', NO_CELULAR.includes(est.tela) ? NO_CELULAR.indexOf(est.tela) : NO_CELULAR.length); // onde fica a pílula do menu de baixo
  document.title = `${tela().titulo} · ${nomeDaDash(est.dash)} · Clave Tracker`;
}
$('troca').addEventListener('click', () => menu($('troca'), [
  { nome: nomeDaDash('geral'), icone: 'resumo', href: rota(est.tela, 'geral'), atual: est.dash === 'geral' },
  ...est.inicio.dashboards.map((d) => ({ nome: d.nome, icone: 'dash', href: rota(est.tela === 'dashboards' ? 'resumo' : est.tela, d.id), atual: est.dash === d.id })),
  '-', { nome: 'Nova dashboard', icone: 'somar', fazer: () => editarDashboard(null) }, { nome: 'Gerenciar', icone: 'ajustes', href: rota('dashboards', 'geral') },
  ...(est.inicio.local ? [] : ['-', { nome: 'Sair deste aparelho', icone: 'sair', fazer: sair }]),
]));

// ---------- Filtros ----------
// Conta de anúncio: dá para marcar quantas quiser. O valor do botão são os IDs separados por vírgula.
let contasDoFiltro = [];
const contasMarcadas = () => { const ids = $('f-conta').value.split(','); return contasDoFiltro.filter((c) => ids.includes(c.id)); };
function escreverContas() {
  const nomes = contasMarcadas().map((c) => c.nome);
  $('f-conta').firstElementChild.textContent = nomes.length > 1 ? `${nomes.length} contas` : nomes[0] ?? 'Qualquer';
  $('f-conta').title = nomes.length > 1 ? nomes.join(', ') : '';
}
$('f-conta').addEventListener('click', () => {
  const b = $('f-conta');
  if (b.getAttribute('aria-expanded') === 'true') { document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); return; } // clicar de novo fecha
  let espera;
  const usar = (ids) => { b.value = ids.join(); escreverContas(); clearTimeout(espera); espera = setTimeout(mudar, 350); }; // marcou várias seguidas: busca uma vez só
  const caixas = contasDoFiltro.map((c) => marcar(c.nome, contasMarcadas().includes(c), () => { ver(); usar(contasDoFiltro.filter((_, i) => caixas[i].firstElementChild.checked).map((x) => x.id)); }));
  const todas = marcar('Qualquer', false, () => { for (const x of caixas) x.firstElementChild.checked = false; ver(); usar([]); });
  const ver = () => { todas.firstElementChild.checked = !caixas.some((x) => x.firstElementChild.checked); };
  ver();
  menu(b, [el('div', { class: 'contas-filtro', role: 'group', 'aria-label': 'Contas de anúncio' }, todas, caixas)], { fica: true });
});
async function carregarFiltros() {
  const o = await api('opcoes' + (est.dash === 'geral' ? '' : '?dash=' + encodeURIComponent(est.dash)));
  contasDoFiltro = o.contas;
  $('f-conta').value = contasMarcadas().map((c) => c.id).join();
  escreverContas();
  const listas = {
    fonte: [...o.fontes.map((f) => [f, FONTES[f] ?? f]), ...(o.sem_fonte ? [['sem', 'Sem origem']] : [])],
    plataforma: o.plataformas.map((p) => [p, PLATAFORMA.de(p)]),
    produto: o.produtos.map((p) => [p, p]),
  };
  for (const [f, lista] of Object.entries(listas)) {
    const campo = $('f-' + f);
    const antes = campo.value;
    campo.replaceChildren(el('option', { value: '' }, 'Qualquer'), ...lista.map(([v, nome]) => el('option', { value: v }, nome)));
    campo.value = lista.some(([v]) => v === antes) ? antes : '';
  }
}
const minhasContas = () => { const dela = dashAtual(); return est.inicio.contas.filter((c) => c.ativa && (!dela || dela.contas.includes(c.id))); };
function escreverQuando() {
  const lidas = minhasContas().map((c) => c.gasto_em).filter(Boolean);
  $('quando').textContent = est.nova ? 'Versão nova: clique em Atualizar' : est.economia ? 'Atualização automática pausada até as 21h' : lendo ? 'Atualizando…' : lidas.length ? haQuanto(Math.min(...lidas)) : '';
  $('quando').title = est.economia ? 'O banco grátis da Cloudflare está perto do limite de hoje. As vendas continuam entrando. Para ver números novos, clique em Atualizar.' : '';
}
function desenharBarra() {
  const { filtros } = tela();
  est.filtros = filtros ?? [];
  $('barra').hidden = !filtros;
  document.querySelectorAll('[data-filtro]').forEach((l) => { l.hidden = !filtros?.includes(l.dataset.filtro); });
  const usados = escolhidos().length; // filtro ligado nunca fica escondido sem aviso
  $('mais-filtros').textContent = usados ? `Filtros (${usados})` : 'Filtros';
  $('f-periodo').value = est.periodo;
  escreverContas();
  $('datas').hidden = est.periodo !== 'livre';
  $('f-datas').firstElementChild.textContent = datasEscritas(est.de, est.ate);
  $('chave-imposto').hidden = !minhasContas().some((c) => c.imposto_pct > 0);
  escreverQuando();
}

// No celular, o olho e o sino moram na barra de cima, ao lado do nome da dashboard.
const estreita = matchMedia('(max-width: 760px)');
const arrumar = () => { if (estreita.matches) $('troca').after($('olho'), $('sino')); else { $('titulo').after($('olho')); $('acoes-tela').after($('sino')); } };
estreita.addEventListener('change', () => { arrumar(); if (est.inicio && !$('sistema').hidden) abrir({ sozinho: true }); }); // algumas telas têm um desenho para cada tamanho
arrumar();
addEventListener('touchstart', () => {}, { passive: true }); // sem alguém ouvindo o toque, o iPhone não mostra o botão apertado

// ---------- Abrir uma tela ----------
// Tela nova entra suave. Atualizar os números da mesma tela não: eles só trocam.
let [ondeEstava, apagar] = [null, 0];
function animar() {
  clearTimeout(apagar);
  $('tela').classList.remove('entra');
  void $('tela').offsetWidth;
  $('tela').classList.add('entra');
  apagar = setTimeout(() => $('tela').classList.remove('entra'), 1100);
}
document.addEventListener('intro-saiu', animar);
let pedidoAtual = 0;
// automatico: ninguém pediu, os números novos é que chegaram.
async function abrir({ sozinho = false, automatico = false } = {}) {
  const [meu, pedido] = [++pedidoAtual, Date.now()];
  const t = tela();
  desenharMenu();
  desenharBarra();
  if (!sozinho) $('tela').setAttribute('aria-busy', 'true');
  let desenhar;
  try { desenhar = await t.montar({ automatico }); } catch (e) {
    if (e.message === 'entrar' || meu !== pedidoAtual) return;
    // Na atualização automática, melhor manter os últimos números do que apagar a tela.
    if (sozinho) { $('quando').textContent = `Não atualizou: ${e.message}`; return; }
    console.error(e);
    desenhar = () => { $('avisos').replaceChildren(); $('tela').replaceChildren(el('p', { class: 'aviso', role: 'alert' }, `Não deu para carregar. ${e.message}`)); };
  }
  if (meu !== pedidoAtual) return; // já pediram outra tela ou outro período
  const antes = document.querySelector('main .rolagem');
  const onde = antes ? [antes.scrollLeft, sozinho ? antes.scrollTop : 0] : null; // atualizar sozinho não tira a lista do lugar
  const nome = est.tela === 'resumo' && est.dash !== 'geral' ? nomeDaDash(est.dash) : null;
  $('titulo').replaceChildren(...(t.menu ? [el('span', { class: 'so-computador' }, t.titulo), el('span', { class: 'so-celular' }, t.menu)] : [t.titulo]), ...(est.dash === 'geral' && est.tela !== 'resumo' ? [] : [el('small', {}, nome ?? nomeDaDash(est.dash))]));
  $('acoes-tela').replaceChildren();
  if (!t.filtros) $('avisos').replaceChildren();
  document.body.classList.toggle('inteira', Boolean(t.inteira));
  sairDaEdicao();
  if (sozinho) $('tela').classList.remove('entra'); // chegaram com a tela ainda entrando: só trocam, sem entrar outra vez
  desenhar();
  desenhadoEm = pedido;
  $('tela').removeAttribute('aria-busy');
  mostrar('sistema');
  if (ondeEstava !== (ondeEstava = `${est.dash}/${est.tela}/${est.aba}`)) animar();
  if (onde) document.querySelector('main .rolagem')?.scrollTo(...onde);
}
app.abrir = abrir;
// soNumeros: nada mudou de lugar, só os números. Os pedidos vão juntos, e a versão guardada continua a de antes: se algo entrou no meio, a próxima pergunta busca de novo.
app.reiniciar = async ({ sozinho = true, automatico = false, filtros = true, soNumeros = false } = {}) => {
  if (soNumeros) {
    const { versao } = est.inicio;
    await Promise.all([api('inicio').then((i) => { est.inicio = { ...i, versao }; }), filtros ? carregarFiltros().catch(() => {}) : null, abrir({ sozinho, automatico })]);
    desenharMenu(); escreverQuando();
    return;
  }
  est.inicio = await api('inicio');
  lerEndereco();
  await Promise.all([filtros ? carregarFiltros().catch(() => {}) : null, abrir({ sozinho, automatico })]);
};
const mudar = () => { est.pagina = 0; abrir(); };
$('mais-filtros').addEventListener('click', (ev) => ev.currentTarget.setAttribute('aria-expanded', String(document.querySelector('.filtros').classList.toggle('abertos'))));

$('f-periodo').addEventListener('change', (ev) => {
  est.periodo = ev.target.value;
  if (est.periodo === 'livre') { desenharBarra(); escolherDatas(); return; } // os números só mudam depois que você escolher
  [est.de, est.ate] = datas(est.periodo, est.inicio.comeco);
  mudar();
});
const escolherDatas = () => calendario($('f-datas'), { de: est.de, ate: est.ate, intervalo: true, ultimo: hoje(), escolher: (de, ate) => { Object.assign(est, { de, ate }); mudar(); } });
$('f-datas').append(icone('calendario'));
$('f-datas').addEventListener('click', escolherDatas);
for (const f of FILTROS.filter((x) => x !== 'conta')) $('f-' + f).addEventListener('change', mudar);
$('imposto').checked = lembrar.ler('clave_imposto') !== '0';
$('imposto').addEventListener('change', () => { lembrar.guardar('clave_imposto', $('imposto').checked ? '1' : '0'); abrir(); });

$('olho').append(icone('olho'), icone('risco'));
function esconder(sim) {
  document.body.classList.toggle('escondido', sim);
  $('olho').setAttribute('aria-pressed', String(sim));
  $('olho').title = sim ? 'Mostrar valores' : 'Esconder valores';
}
esconder(lembrar.ler('clave_olho') === '1');
$('olho').addEventListener('click', () => { const sim = !document.body.classList.contains('escondido'); lembrar.guardar('clave_olho', sim ? '1' : '0'); esconder(sim); });

// O menu do computador fica fino e abre por cima quando o mouse chega. A bolinha deixa ele aberto.
const temMouse = matchMedia('(hover: hover)');
function fixar(sim) {
  document.body.classList.toggle('menu-fixo', sim || !temMouse.matches); // sem mouse não há como abrir: fica sempre aberto
  $('fixar').setAttribute('aria-pressed', String(sim));
  $('fixar').title = sim ? 'Soltar o menu' : 'Fixar o menu';
  $('fixar').setAttribute('aria-label', $('fixar').title);
}
fixar(lembrar.ler('clave_fixo') === '1');
$('fixar').addEventListener('click', () => { const sim = $('fixar').getAttribute('aria-pressed') !== 'true'; lembrar.guardar('clave_fixo', sim ? '1' : '0'); fixar(sim); });

// ---------- Números novos da Meta ----------
// Uma conta e um assunto por pedido, todos ao mesmo tempo: cada um cabe no plano grátis. Se um falhar, os outros seguem.
const ler = (tipos, como) => Promise.all(minhasContas().flatMap((c) => tipos.map((tipo) => api('atualizar', { ...como, conta: c.id, tipo }).catch(() => null))));
$('atualizar').addEventListener('click', async () => {
  if (est.nova) { location.reload(); return; }
  const [b, como] = [$('atualizar'), { desde: Date.now() }];
  b.disabled = true; b.textContent = 'Atualizando…';
  const falhou = (await ler(['gasto'], como)).find((r) => r?.erro); // o gasto primeiro: é o que muda os números
  if (falhou) recado(falhou.erro, true);
  await app.reiniciar({ soNumeros: true }).catch(() => {});
  b.disabled = false; b.textContent = 'Atualizar';
  // O resto termina por trás: quem está ligado, orçamento e o gasto por hora.
  await ler(['objetos', 'hora'], como);
  if (!ocupada()) await app.reiniciar({ automatico: true }).catch(() => {});
});

// Chegou numa tela de números: o que está guardado aparece na hora, a Meta é lida por trás e os números trocam sozinhos.
// O servidor pula o que foi lido há pouco. Se a Meta recusar, nada de recado: quem só trocou de tela não pediu nada.
const DA_TELA = { resumo: ['gasto', 'hora'], campanhas: ['gasto', 'objetos'] };
let [renovando, chegou, lendo, leuEm, desenhadoEm] = [false, false, false, 0, 0];
async function renovar() {
  chegou = true;
  if (renovando) return; // quando terminar, olha de novo para a tela em que você estiver
  renovando = true;
  const espera = setTimeout(() => { lendo = true; escreverQuando(); }, 400); // resposta rápida não pisca o aviso
  while (chegou && tela().filtros && !est.economia) {
    chegou = false;
    if ((await ler(DA_TELA[est.tela] ?? ['gasto'], { naTroca: true })).some((r) => r?.feitas)) leuEm = Date.now();
    // Período longo lê muita coisa do banco, e o que já passou não muda com o gasto de hoje: fica para a próxima pergunta. Em Campanhas vale saber já quem está ligado.
    if (chegou || leuEm <= desenhadoEm || ocupada() || descanso() > (est.tela === 'campanhas' ? 5 : 0)) continue;
    await app.reiniciar({ automatico: true, filtros: false, soNumeros: true }).catch(() => {}); // "Atualizando…" fica até os números trocarem
  }
  clearTimeout(espera);
  renovando = false; lendo = false;
  escreverQuando();
}

// ---------- Volta do Facebook ----------
// O código chega no endereço e vale uma vez: sai da barra antes de qualquer outra coisa. Sem sessão, espera você entrar.
let doFacebook = null;
const veio = new URLSearchParams(location.search);
if (veio.has('state')) {
  doFacebook = { codigo: veio.get('code'), estado: veio.get('state') };
  let antes = null;
  try { antes = sessionStorage.getItem('clave_volta'); } catch { /* sem memória no navegador */ }
  history.replaceState(null, '', '/' + (antes || '#geral/integracoes/anuncios'));
}
const terminarPerfil = fazer(async () => {
  const dados = doFacebook;
  doFacebook = null;
  if (!dados.codigo) throw new Error('O Facebook não confirmou a entrada. Nada mudou.');
  recado('Conectando o perfil…');
  $('tela').setAttribute('aria-busy', 'true');
  const r = await salvar('facebook/volta', dados).finally(() => $('tela').removeAttribute('aria-busy'));
  if (r.falta) { pedirChave(r); return; }
  recado(`${r.nome} conectado: ${plural(r.achadas, 'conta encontrada', 'contas encontradas')}, ${plural(r.novas, 'nova', 'novas')}. Ligue as que quiser.`);
});

// ---------- Entrada ----------
const LINK = '#criar='; // o link que cria a senha: o que vem depois do # não sai do aparelho
// Só uma das três aparece por vez.
function mostrar(qual) { for (const id of ['entrada', 'criar', 'sistema']) $(id).hidden = id !== qual; window.painelPronto?.(); }
sessao.sair = () => { mostrar('entrada'); $('senha').focus(); };
const mandarSenha = (form, rota, dados) => $(form).addEventListener('submit', fazer(async () => {
  try {
    await api(rota, dados());
    if (location.hash.startsWith(LINK)) history.replaceState(null, '', '/');
    $(form).reset(); $(form + '-erro').textContent = '';
    await comecar();
  } catch (e) { $(form + '-erro').textContent = e.message; }
}));
mandarSenha('entrada', 'entrar', () => ({ senha: $('senha').value }));
mandarSenha('criar', 'criar-senha', () => {
  if ($('nova').value !== $('repetida').value) throw new Error('As duas não ficaram iguais. Digite de novo.');
  return { codigo: location.hash.slice(LINK.length), senha: $('nova').value };
});
$('mostrar-senha').addEventListener('change', (ev) => { for (const id of ['nova', 'repetida']) $(id).type = ev.target.checked ? 'text' : 'password'; });
addEventListener('hashchange', async () => {
  if (location.hash.startsWith(LINK)) { location.reload(); return; }
  if (!est.inicio) return; // ainda na entrada
  document.querySelector('.flutua')?.remove();
  est.pagina = 0;
  const outra = lerEndereco();
  desenharMenu(); // o menu responde na hora, antes de os números chegarem
  $('tela').setAttribute('aria-busy', 'true');
  const filtros = outra ? carregarFiltros().catch(() => {}) : null;
  if (escolhidos().length) await filtros; // o filtro ligado pode não existir na outra dashboard
  await Promise.all([filtros, abrir()]);
  $('tela').focus({ preventScroll: true });
  scrollTo(0, 0);
  renovar();
});
// Tocar no botão da tela em que você já está atualiza os números e volta para o alto.
for (const id of ['menu', 'arvore']) $(id).addEventListener('click', (ev) => {
  const a = ev.target.closest('a');
  if (!a || a.hash !== location.hash || !tela().filtros) return;
  ev.preventDefault();
  scrollTo({ top: 0, behavior: 'smooth' });
  $('atualizar').click();
});
// Voltar para o painel depois de olhar outra coisa também é chegar.
document.addEventListener('visibilitychange', () => { if (!document.hidden && est.inicio && !$('sistema').hidden) perguntar().then(renovar); });

// Pergunta de meio em meio minuto se algo mudou. Só então recarrega, e nunca em cima do que você está fazendo.
// Com o som ligado, pergunta também em outra aba e nas telas de configuração: é o que faz a venda tocar.
const calada = () => $('sistema').hidden || (somEscolhido() === 'nenhum' && ocupada());
const ocupada = () => document.hidden || !tela().filtros || document.querySelector('dialog, .flutua, .editando, #tela[aria-busy], .chavinha[aria-busy]') || document.activeElement?.matches?.('input[type=search], .janela *, .linha-editor *') || marcando();
// Marcou agora há pouco: espera você terminar. Marca antiga não segura a atualização, porque continua no lugar depois dela.
const marcando = () => Date.now() - Number(document.querySelector('[data-marcados]')?.dataset.marcados ?? 0) < 120e3;
let ultimaTela = Date.now();
// Período longo lê muita coisa do banco: recarrega com menos pressa. Em minutos.
const descanso = () => { const dias = (Date.parse(est.ate) - Date.parse(est.de)) / 864e5; return dias > 62 ? 30 : dias > 7 || est.ate !== hoje() ? 5 : 0; };
async function perguntar() {
  if (calada()) return;
  try {
    const { versao, economia, paga, codigo } = await api('pulso');
    vendaNova(paga);
    est.codigo ??= codigo;
    est.nova = codigo !== est.codigo; // não recarrega sozinha: o som da venda precisa de um toque depois de abrir
    if (ocupada()) return;
    est.economia = economia;
    const virou = est.periodo !== 'livre' && String(datas(est.periodo, est.inicio.comeco)) !== `${est.de},${est.ate}`; // aba aberta que passou da meia-noite
    if (virou) [est.de, est.ate] = datas(est.periodo, est.inicio.comeco);
    if (virou || (!economia && versao !== est.inicio.versao && Date.now() - ultimaTela >= descanso() * 60e3)) { ultimaTela = Date.now(); await app.reiniciar({ automatico: !virou }); } else desenharBarra();
  } catch { /* tenta na próxima */ }
}
app.perguntar = perguntar;
setInterval(perguntar, 30e3);
// O aviso do celular chega antes da próxima pergunta: toca na hora.
navigator.serviceWorker?.addEventListener('message', (ev) => { if (ev.data?.paga && !$('sistema').hidden) vendaNova(ev.data.paga); });
// O Android oferece salvar na tela do celular; o botão fica em Notificações.
addEventListener('beforeinstallprompt', (ev) => { ev.preventDefault(); est.instalar = ev; });

async function comecar() {
  try { est.inicio = await api('inicio'); } catch (e) { if (e.message !== 'entrar') { mostrar('sistema'); $('tela').replaceChildren(el('p', { class: 'aviso', role: 'alert' }, e.message)); } return; }
  // Sem checkout ligado, hoje ainda não tem venda para mostrar: abre em ontem.
  if (!est.inicio.avisos.ultimo_aviso && est.inicio.comeco < hoje()) { est.periodo = 'ontem'; [est.de, est.ate] = datas('ontem'); }
  lerEndereco();
  await Promise.all([carregarFiltros().catch(() => {}), abrir()]);
  perguntar().then(renovar); // guarda qual foi a última venda: só as próximas tocam
  if (doFacebook) await terminarPerfil();
}
if (location.hash.startsWith(LINK)) mostrar('criar'); else comecar();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
