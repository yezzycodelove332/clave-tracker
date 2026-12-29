// Peças usadas em todas as telas: elementos, janelas, conversa com o servidor, dinheiro e datas.
// Nome de campanha, UTM e cliente entram sempre como texto puro, nunca como HTML.
export const $ = (id) => document.getElementById(id);

export function el(tag, props = {}, ...filhos) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'class') n.className = v;
    else if (k === 'style') Object.assign(n.style, v);
    else if (k in n && typeof v !== 'string') n[k] = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...filhos.flat(2).filter((f) => f !== null && f !== undefined && f !== false));
  return n;
}
export const svg = (tag, props = {}, ...filhos) => {
  const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(props)) n.setAttribute(k, v);
  n.append(...filhos);
  return n;
};
const ICONES = {
  resumo: 'M4 5.5h7v8H4zM13 5.5h7v4.5h-7zM13 12h7v7.5h-7zM4 15.5h7v4H4z', campanhas: 'M4 10v4h3l7 4.5v-13L7 10zM17.5 9.5a4 4 0 0 1 0 5', vendas: 'M6 3.5h12v17l-3-2-3 2-3-2-3 2zM9.5 8.5h5M9.5 12.5h5',
  utms: 'M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1', relatorios: 'M4.5 19.5h15M7 16v-5M12 16V6M17 16V9', integracoes: 'M9 7V3.5M15 7V3.5M6.5 7h11v4a5.5 5.5 0 0 1-11 0zM12 16.5v4',
  regras: 'M13 3.5 5.5 13.5h5.5l-1 7L17.5 10H12z', taxas: 'M6.5 17.5l11-11M8 9.5a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5zM16 18a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5z', despesas: 'M4 7.5h16v11H4zM4 11h16M7.5 15h3M7 7.5l9-3v3',
  notificacoes: 'M12 4a5 5 0 0 0-5 5c0 5-2 6.5-2 6.5h14S17 14 17 9a5 5 0 0 0-5-5zM10 18.5a2 2 0 0 0 4 0', mais: 'M5 12h.01M12 12h.01M19 12h.01', olho: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  risco: 'M4 20 20 4', recolher: 'M14.5 7 9.5 12l5 5', lapis: 'M5 19l1-4L16 5l3 3L9 18zM14 7l3 3', copiar: 'M9 9h10v10H9zM5 15V5h10', fechar: 'M6 6l12 12M18 6 6 18', grafico: 'M4 17l5-5 4 3 7-8M15.5 7H20v4.5', fora: 'M14 5h5v5M19 5l-8 8M10 6H5v13h13v-5', somar: 'M12 5v14M5 12h14',
  lixo: 'M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7', cadeado: 'M6.5 11h11v8.5h-11zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', aberto: 'M6.5 11h11v8.5h-11zM8.5 11V8a3.5 3.5 0 0 1 6.8-1.2', subir: 'M12 19V6M6 11.5 12 5.5l6 6', descer: 'M12 5v13M6 12.5l6 6 6-6', rodar: 'M8 5.5v13l10.5-6.5z', ajustes: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  premio: 'M8 4.5h8V10a4 4 0 0 1-8 0zM8 6H4.5v1.5A3.5 3.5 0 0 0 8 11M16 6h3.5v1.5A3.5 3.5 0 0 1 16 11M12 14v3.5M8.5 19.5h7',
  sair: 'M14 4.5h4.5v15H14M10.5 8 6.5 12l4 4M6.5 12h8.5', certo: 'M5 12.5l4.5 4.5L19 7.5', meta: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', baixar: 'M12 4v11M7 10.5l5 5 5-5M5 19.5h14', voltar: 'M19 12H5M11 6l-6 6 6 6', dash: 'M4 5.5h16v13H4zM4 9.5h16', calendario: 'M5 6.5h14v13H5zM5 10.5h14M9 4v4M15 4v4', avancar: 'M9.5 7l5 5-5 5', abaixo: 'M7 10l5 5 5-5',
  pino: 'M9 4h6l-.8 6 2.8 3H7l2.8-3zM12 13v7', filtrar: 'M4.5 5.5h15l-5.7 7v5.5l-3.6 1.5v-7z', caixa: 'M4 9h16v10.5H4zM3 4.5h18V9H3zM10 13h4', pasta: 'M3.5 6h6l2 2.5h9V19h-17z', grades: 'M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z', telinha: 'M7 3.5h10v17H7zM11 17.5h2', alca: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
};
export const icone = (nome) => svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: ICONES[nome] ?? ICONES.mais, ...(['mais', 'alca'].includes(nome) ? { 'stroke-width': 3 } : {}) }));
// O "i" ao lado do nome: explica a conta ao passar o mouse, tocar ou chegar pelo teclado.
export const dica = (texto) => (texto ? el('span', { class: 'dica', tabindex: '0', role: 'note', 'aria-label': texto }, 'i') : null);

// ---------- Dinheiro, números e datas ----------
const REAL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const REAL0 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const NUM = new Intl.NumberFormat('pt-BR');
export const nada = (v) => v === null || v === undefined || Number.isNaN(v);
export const reais = (c) => (nada(c) ? '–' : REAL.format(Math.round(c) / 100).replace('-', '−'));
export const reais0 = (c) => REAL0.format(c / 100).replace('-', '−');
export const naMoeda = (c, moeda) => (nada(c) ? '–' : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: moeda || 'BRL' }).format(c / 100));
export const num = (v) => (nada(v) ? '–' : NUM.format(Math.round(v * 100) / 100));
export const vezes = (v) => (nada(v) ? '–' : v.toFixed(2).replace('.', ','));
export const pct = (v, casas = 1) => (nada(v) ? '–' : (v * 100).toFixed(casas).replace('.', ',').replace(/,0+$/, '').replace('-', '−') + '%');
export const semAcento = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const plural = (n, um, varios) => `${num(n)} ${n === 1 ? um : varios}`;
export const sinal = (v) => (v > 0 ? 'ganho' : v < 0 ? 'perda' : '');
// "1.234,56", "1234.56" e "1234" viram centavos. Null quando não é número.
export function emCentavos(texto) {
  let t = String(texto ?? '').replace(/[^\d.,-]/g, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  return t === '' || !Number.isFinite(Number(t)) ? null : Math.round(Number(t) * 100);
}
export const semCentavos = (c) => (nada(c) ? '' : (c / 100).toFixed(2).replace('.', ',').replace(/,00$/, ''));

export const horaCerta = (ms) => new Date(ms).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
export const diaCurto = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
export const diaInteiro = (d) => `${diaCurto(d)}/${d.slice(0, 4)}`;
export const diaClaro = (d) => (d.slice(0, 4) === hoje().slice(0, 4) ? diaCurto(d) : diaInteiro(d)); // de outro ano, diz o ano
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const mesCurto = (m) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
export const hoje = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
export const diaDoMs = (ms) => new Date(ms - 3 * 3600e3).toISOString().slice(0, 10);
export const mais = (dia, n) => new Date(Date.parse(dia + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export function haQuanto(ms, antes = 'Atualizado ') {
  const min = Math.floor((Date.now() - ms) / 60e3);
  if (min < 2) return antes + 'agora mesmo';
  if (min < 60) return `${antes}há ${min} min`;
  return min < 1440 && antes === '' ? `há ${Math.floor(min / 60)} h` : `${antes}em ${horaCerta(ms)}`;
}
export function datas(periodo, comeco) {
  const h = hoje();
  const mes = h.slice(0, 8) + '01';
  const fimPassado = mais(mes, -1);
  return { hoje: [h, h], ontem: [mais(h, -1), mais(h, -1)], 7: [mais(h, -6), h], 30: [mais(h, -29), h], mes: [mes, h], passado: [fimPassado.slice(0, 8) + '01', fimPassado], tudo: [comeco ?? h, h] }[periodo];
}
export const lembrar = { ler: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, guardar: (k, v) => { try { localStorage.setItem(k, v); } catch { /* sem memória no navegador */ } } };

// ---------- Conversa com o servidor ----------
export const sessao = { sair: () => {} };
export async function api(caminho, dados) {
  const opcoes = dados === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(dados) };
  // O primeiro "inicio" saiu antes de o programa carregar (intro.js). Vale uma vez.
  const adiantado = caminho === 'inicio' ? await window.cedo : null;
  window.cedo = null;
  const r = adiantado ?? await fetch('/api/' + caminho, opcoes).catch(() => { throw new Error('Sem conexão com a Clave Tracker.'); });
  const c = await r.json().catch(() => ({}));
  if (r.status === 401 && caminho !== 'entrar') { sessao.sair(); throw new Error('entrar'); }
  if (!r.ok) throw new Error(c.erro ?? 'O servidor não respondeu.');
  return c;
}

// ---------- Recados, janelas e controles ----------
export function recado(texto, erro = false, desfazer = null) {
  const n = el('p', { class: 'recado' + (erro ? ' erro' : '') }, texto, desfazer ? el('button', { type: 'button', onclick: () => { n.remove(); desfazer(); } }, 'Desfazer') : null);
  // Não empilha: o repetido troca o anterior, e ficam no máximo três.
  const outros = [...$('recados').children].filter((x) => x.textContent !== n.textContent || x.remove());
  if (outros.length > 2) (outros.find((x) => !x.querySelector('button')) ?? outros[0]).remove();
  $('recados').append(n);
  setTimeout(() => n.remove(), desfazer ? 9000 : erro ? 7000 : 3500);
}
// Roda a ação de um botão: trava enquanto espera, mostra o erro e devolve o resultado (ou undefined).
export const fazer = (f) => async (ev) => {
  ev?.preventDefault?.();
  const b = ev?.submitter ?? (ev?.currentTarget?.tagName === 'BUTTON' ? ev.currentTarget : null);
  if (b) b.disabled = true;
  try { return await f(ev); } catch (e) { if (e.message !== 'entrar') recado(e.message, true); return undefined; } finally { if (b) b.disabled = false; }
};
export function janela(titulo, montar, { larga = false } = {}) {
  const corpo = el('div', { class: 'janela-corpo' });
  const d = el('dialog', { class: 'janela' + (larga ? ' larga' : ''), 'aria-label': titulo },
    el('header', {}, el('h2', {}, titulo), el('button', { class: 'icone', type: 'button', 'aria-label': 'Fechar', onclick: () => d.close() }, icone('fechar'))), corpo);
  d.addEventListener('close', () => d.remove());
  // Clicar fora fecha, mas só se o clique também começou fora (selecionar um texto e soltar fora não fecha).
  let fora = false;
  d.addEventListener('pointerdown', (ev) => { fora = ev.target === d; });
  d.addEventListener('click', (ev) => { if (ev.target === d && fora) d.close(); });
  const desenhar = (...partes) => corpo.replaceChildren(...partes.flat().filter(Boolean));
  document.body.append(d);
  montar({ d, desenhar, fechar: () => d.close() });
  d.showModal();
  return d;
}
export const confirmar = (titulo, texto, botao = 'Confirmar', perigo = false) => new Promise((ok) => {
  let resposta = false;
  janela(titulo, ({ d, desenhar }) => {
    desenhar(el('div', { class: 'texto' }, [texto].flat().map((t) => (typeof t === 'string' ? el('p', {}, t) : t))), el('footer', {}, el('button', { class: 'botao', type: 'button', onclick: () => d.close() }, 'Cancelar'),
      el('button', { class: 'botao ' + (perigo ? 'perigo' : 'forte'), type: 'button', autofocus: true, onclick: () => { resposta = true; d.close(); } }, botao)));
    d.addEventListener('close', () => ok(resposta));
  });
});
// Menu que abre colado em um botão. fica: não fecha com a roda do mouse, acompanha o botão. aoFechar recebe true quando foi no Esc.
export function menu(botao, itens, { fica = false, aoFechar = null } = {}) {
  document.querySelector('.flutua')?.remove();
  const n = el('div', { class: 'flutua', role: 'menu' }, itens.filter(Boolean).map((i) => (i === '-' ? el('hr') : i instanceof Node ? i
    : el(i.href ? 'a' : 'button', { role: 'menuitem', type: i.href ? null : 'button', href: i.href, target: i.nova ? '_blank' : null, rel: i.nova ? 'noopener' : null, class: i.atual ? 'atual' : null, 'aria-current': i.atual ? 'true' : null, onclick: () => { fechar(); i.fazer?.(); } }, i.icone ? icone(i.icone) : null, i.nome))));
  const saidas = fica ? ['pointerdown'] : ['pointerdown', 'wheel'];
  const fechar = (desistiu) => { n.remove(); botao.setAttribute('aria-expanded', 'false'); for (const e of saidas) removeEventListener(e, fora, true); removeEventListener('scroll', por, true); removeEventListener('keydown', tecla); aoFechar?.(desistiu === true); };
  const fora = (ev) => { if (!n.contains(ev.target) && !botao.contains(ev.target)) fechar(); };
  const tecla = (ev) => {
    const lista = [...n.querySelectorAll('[role=menuitem], input, button')];
    if (ev.key === 'Escape') { ev.preventDefault(); fechar(true); botao.focus(); } // dentro de uma janela, o Esc fecha só o menu
    if (['ArrowDown', 'ArrowUp'].includes(ev.key) && lista.length) { ev.preventDefault(); lista[(lista.indexOf(document.activeElement) + (ev.key === 'ArrowDown' ? 1 : -1) + lista.length) % lista.length].focus(); }
  };
  (botao.closest('dialog') ?? document.body).append(n);
  // Embaixo do botão; se não couber, em cima; se nem assim, o mais baixo que caiba inteiro.
  const por = () => {
    const [b, largo, alto] = [botao.getBoundingClientRect(), n.offsetWidth, n.offsetHeight]; // o tamanho cheio, mesmo no meio da animação de abrir
    const topo = b.bottom + alto + 8 <= innerHeight ? b.bottom + 6 : b.top > alto + 6 ? b.top - alto - 6 : Math.max(8, innerHeight - alto - 8);
    const lado = Math.max(8, Math.min(b.left, innerWidth - largo - 8));
    Object.assign(n.style, { left: lado + 'px', top: topo + 'px' });
    n.style.setProperty('--canto', `${Math.round(b.left + b.width / 2 - lado)}px ${topo < b.top ? '100%' : '0'}`); // cresce a partir do botão
  };
  por();
  botao.setAttribute('aria-expanded', 'true');
  for (const e of saidas) addEventListener(e, fora, { capture: true, passive: true });
  if (fica) addEventListener('scroll', por, { capture: true, passive: true });
  addEventListener('keydown', tecla);
  n.querySelector('input, [role=menuitem]')?.focus({ preventScroll: true });
  return fechar;
}
// Chavinha de ligar e desligar. mudar(ligado) devolve false (ou falha) para ela voltar sozinha.
export function chavinha(ligada, nome, mudar, { desligada = false } = {}) {
  const b = el('button', { class: 'chavinha', type: 'button', role: 'switch', 'aria-checked': String(Boolean(ligada)), 'aria-label': nome, title: nome, disabled: desligada });
  b.addEventListener('click', async (ev) => {
    ev.stopPropagation();
    const novo = b.getAttribute('aria-checked') !== 'true';
    b.setAttribute('aria-checked', String(novo));
    b.disabled = true; b.setAttribute('aria-busy', 'true'); // enquanto a Meta não responde, a tela não se redesenha por baixo
    let certo = true;
    try { certo = (await mudar(novo)) !== false; } catch (e) { certo = false; if (e.message !== 'entrar') recado(e.message, true); }
    if (!certo) b.setAttribute('aria-checked', String(!novo));
    b.disabled = false; b.removeAttribute('aria-busy');
  });
  return b;
}
export async function copiar(texto, b) {
  try { await navigator.clipboard.writeText(texto); } catch { recado('O navegador não deixou copiar. Selecione o texto e copie à mão.', true); return; }
  if (!b) return recado('Copiado.');
  const antes = [...b.childNodes];
  b.replaceChildren('Copiado');
  setTimeout(() => b.replaceChildren(...antes), 1500);
}
export function copiavel(texto) {
  const b = el('button', { class: 'botao', type: 'button', onclick: () => copiar(texto, b) }, 'Copiar');
  return el('div', { class: 'copiar' }, el('code', {}, texto), b);
}
export function pilulas(nome, lista, atual, mudar) {
  const n = el('div', { class: 'pilulas', role: 'group', 'aria-label': nome }, lista.map(([v, t]) => el('button', { type: 'button', 'aria-pressed': String(v === atual), onclick: () => mudar(v) }, t)));
  // Quando não cabem todas (celular), a escolhida fica à vista.
  requestAnimationFrame(() => { const b = n.querySelector('[aria-pressed="true"]'); if (b && n.scrollWidth > n.clientWidth) n.scrollLeft = b.offsetLeft - n.offsetLeft - (n.clientWidth - b.offsetWidth) / 2; });
  return n;
}
export const campo = (nome, entrada, ajuda) => el('label', { class: 'campo' }, el('span', {}, nome), entrada, ajuda ? el('small', { class: 'fraco' }, ajuda) : null);
export const escolha = (lista, atual, props = {}) => { const s = el('select', props, lista.map(([v, t]) => el('option', { value: v }, t))); s.value = atual ?? lista[0]?.[0] ?? ''; return s; };
// Linha de uma lista de conferência: true é certo, false é errado e null é espera.
export const conferido = (certo, texto, ajuda) => el('li', { class: certo ? 'certo' : certo === null ? 'espera' : 'errado' }, icone(certo ? 'certo' : certo === null ? 'mais' : 'fechar'), el('span', {}, texto, ajuda ? el('small', { class: 'fraco' }, ajuda) : null));
export const marcar = (nome, ligado, mudar) => el('label', { class: 'marcar' }, el('input', { type: 'checkbox', checked: Boolean(ligado), onchange: (ev) => mudar?.(ev.target.checked) }), nome);
// Número que diminui sozinho quando não cabe no cartão. --n: quantas letras ele tem.
export function cabe(valor) {
  const n = el('span', {}, valor);
  n.style.setProperty('--n', Math.max(8, n.textContent.length));
  return n;
}
export const tijolo = (nome, valor, tom = '') => el('div', { class: tom }, el('dt', {}, nome), el('dd', {}, cabe(valor)));
// Tabela simples: cada título e cada célula é texto, elemento ou [conteúdo, classe]. No celular, "em-cartao" vira um cartão por linha.
export function tabela(cabeca, linhas, { classe = null, rodape = null } = {}) {
  const [nomes, classes] = [cabeca.map((n) => [n].flat()[0]), cabeca.map((n) => [n].flat()[1])];
  const celula = (c, i) => { const [dentro, sua] = Array.isArray(c) ? c : [c]; return el('td', { class: [classes[i], sua].filter(Boolean).join(' ') || null, 'data-nome': nomes[i] }, dentro); };
  return el('div', { class: 'rolagem' }, el('table', { class: classe }, el('thead', {}, el('tr', {}, nomes.map((n, i) => el('th', { scope: 'col', class: classes[i] }, n)))),
    el('tbody', {}, linhas.map((l) => el('tr', {}, l.map(celula)))), rodape ? el('tfoot', {}, el('tr', {}, rodape.map(celula))) : null));
}
// Planilha no formato que o Excel em português abre direto. Texto que parece fórmula entra como texto.
export function planilha(nome, linhas) {
  const celula = (v) => { if (nada(v)) return ''; if (typeof v === 'number') return String(Math.round(v * 1e4) / 1e4).replace('.', ','); const t = String(v); return `"${(/^[=+\-@\t\r]/.test(t) ? "'" : '') + t.replaceAll('"', '""')}"`; };
  const link = el('a', { href: URL.createObjectURL(new Blob(['\ufeff' + linhas.map((l) => l.map(celula).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' })), download: nome + '.csv' });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
export const vazio = (texto, ...resto) => el('div', { class: 'vazio' }, el('p', {}, texto), ...resto);

const SIGLA = { api: 'API', outra: '?' };
export const PLATAFORMA = { nomes: { wiven: 'Wiven', antigas: 'Vendas antigas', utmify: 'UTMify' }, de: (id) => PLATAFORMA.nomes[id] ?? (id ? id[0].toUpperCase() + id.slice(1) : 'Sem plataforma') };
export function selo(id) { // iniciais no lugar da marca de cada plataforma
  const nome = PLATAFORMA.de(id);
  const cor = [...nome].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 360, 7);
  return el('span', { class: 'sigla', 'aria-hidden': 'true', style: { background: `hsl(${cor} 45% 22%)`, color: `hsl(${cor} 80% 80%)` } }, SIGLA[id] ?? nome.replace(/[^A-Za-z0-9 ]/g, '').split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase());
}
export const FONTES = { FB: 'Meta Ads' };
export const METODO = { pix: 'Pix', cartao: 'Cartão', boleto: 'Boleto' };
export const NA_META = { 1: 'Ativa', 2: 'Desativada', 3: 'Pagamento pendente', 7: 'Em análise', 9: 'Em carência', 100: 'Fechando', 101: 'Fechada' };
