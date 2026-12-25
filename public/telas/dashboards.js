import { $, api, campo, confirmar, el, escolha, fazer, icone, janela, marcar, menu, plural, tabela, vazio } from '../base.js';
import { app, est, naGeral, nomeDaDash, rota, salvar } from '../nucleo.js';

const separar = (texto) => texto.split(',').map((p) => p.trim()).filter(Boolean);
const NOMES = (lista) => el('ul', { class: 'nomes' }, lista.map((n) => el('li', {}, n)));

// Criar, mudar ou duplicar. Antes de salvar já mostra quais campanhas entrariam.
export function editarDashboard(d, copia = null) {
  janela(d ? `Editar ${d.nome}` : 'Nova dashboard', ({ d: caixa, desenhar }) => {
    const base = d ?? copia ?? { nome: '', contas: [], palavras: [] };
    const contas = new Set(base.contas);
    const nome = el('input', { type: 'text', value: copia ? `${copia.nome} 2` : base.nome, maxlength: '40', required: true, placeholder: 'Nome da oferta', autofocus: true });
    const palavras = el('input', { type: 'text', value: base.palavras.join(', '), placeholder: 'bordado, bord' });
    const previa = el('div', { class: 'previa', role: 'status' });
    let espera;
    const ver = () => {
      clearTimeout(espera);
      if (!contas.size) return previa.replaceChildren(el('p', { class: 'fraco' }, 'Escolha uma conta para ver quais campanhas entram.'));
      espera = setTimeout(async () => {
        const p = await api('dashboards/previa', { id: d?.id, contas: [...contas], palavras: separar(palavras.value) }).catch(() => null);
        if (!p) return;
        previa.replaceChildren(...[el('p', {}, el('b', {}, plural(p.campanhas, 'campanha entra', 'campanhas entram')), p.campanhas ? null : '. Confira a palavra, ou se essas campanhas já são de outra dashboard.'),
          p.exemplos.length ? NOMES([...p.exemplos, ...(p.campanhas > p.exemplos.length ? [`e mais ${p.campanhas - p.exemplos.length}`] : [])]) : null,
          p.produtos.length ? el('p', { class: 'fraco' }, `Produtos com essa palavra: ${p.produtos.join(', ')}`) : null].filter(Boolean));
      }, 250);
      return undefined;
    };
    palavras.addEventListener('input', ver);
    const lista = est.inicio.contas;
    desenhar(el('form', { class: 'formulario', onsubmit: fazer(async () => {
      const { id } = await api('dashboards', { id: d?.id, nome: nome.value, contas: [...contas], palavras: separar(palavras.value), copiar: copia?.id });
      caixa.close();
      await app.reiniciar();
      if (!d) location.hash = contas.size ? rota('resumo', id) : rota('integracoes', id, 'anuncios'); // sem conta nenhuma, o próximo passo é ligar as integrações dela
    }) },
    campo('Nome', nome),
    el('fieldset', {}, el('legend', {}, 'Contas de anúncio'), lista.length ? el('div', { class: 'marcas' }, lista.map((c) => marcar(c.nome, contas.has(c.id), (sim) => { if (sim) contas.add(c.id); else contas.delete(c.id); ver(); })))
      : el('p', { class: 'fraco' }, 'Nenhuma conta ainda. ', el('a', { href: rota('integracoes', 'geral', 'anuncios'), onclick: () => caixa.close() }, 'Conectar conta'))),
    campo('Palavra no nome das campanhas', palavras, 'Use quando a mesma conta roda mais de uma oferta. Separe com vírgula. Vazio pega todas as campanhas das contas marcadas.'),
    previa, el('footer', {}, el('button', { class: 'botao forte', type: 'submit' }, d ? 'Salvar' : 'Criar dashboard'))));
    ver();
  }, { larga: true });
}

// A Geral soma tudo: dela só o nome muda.
const nomearGeral = () => janela('Nome da dashboard', ({ d, desenhar }) => {
  const nome = el('input', { type: 'text', value: nomeDaDash('geral'), maxlength: '40', required: true, autofocus: true });
  desenhar(el('form', { class: 'formulario', onsubmit: fazer(async () => { await salvar('dashboards', { id: 'geral', nome: nome.value }); d.close(); }) }, campo('Nome', nome), el('footer', {}, el('button', { class: 'botao forte', type: 'submit' }, 'Salvar'))));
});

const COMO = { palavra: 'pela palavra', campanha: 'pela campanha que vendeu' };
export async function telaDashboards() {
  const { dashboards, produtos } = await api('dashboards');
  return () => {
    $('acoes-tela').replaceChildren(el('button', { class: 'botao forte', type: 'button', 'aria-label': 'Nova dashboard', onclick: () => editarDashboard(null) }, el('span', {}, 'Nova', el('span', { class: 'so-computador' }, ' dashboard'))));
    const mover = (i, para) => fazer(() => { const ids = dashboards.map((x) => x.id); ids.splice(para, 0, ids.splice(i, 1)[0]); return salvar('dashboards/ordem', { ids }); })();
    const apagar = async (d) => {
      if (!(await confirmar(`Apagar a dashboard ${d.nome}?`, [`Nenhum número é perdido: as campanhas e vendas dela continuam ${naGeral()}.`, 'As taxas que valem só para ela são apagadas, e as regras e o pixel dela desligam.'], 'Apagar', true))) return;
      if (est.dash === d.id) location.hash = rota('dashboards', 'geral');
      await fazer(() => salvar('dashboards/apagar', { id: d.id }))();
    };
    const linha = (d, i) => el('li', { class: 'linha' }, el('div', { class: 'linha-texto' }, el('a', { href: rota('resumo', d.id) }, d.nome),
      el('small', { class: 'fraco' }, [plural(d.contas.length, 'conta', 'contas'), d.palavras.length ? `campanhas com “${d.palavras.join('” ou “')}”` : 'todas as campanhas delas'].join(' · '))),
    el('button', { class: 'botao', type: 'button', onclick: () => editarDashboard(d) }, 'Editar'),
    el('button', { class: 'icone', type: 'button', 'aria-label': `Mais opções de ${d.nome}`, 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: (ev) => menu(ev.currentTarget, [
      { nome: 'Integrações dela', icone: 'integracoes', fazer: () => { location.hash = rota('integracoes', d.id, 'anuncios'); } }, { nome: 'Duplicar', icone: 'copiar', fazer: () => editarDashboard(null, d) }, i ? { nome: 'Subir no menu', icone: 'subir', fazer: () => mover(i, i - 1) } : null,
      i < dashboards.length - 1 ? { nome: 'Descer no menu', icone: 'descer', fazer: () => mover(i, i + 1) } : null, '-', { nome: 'Apagar', icone: 'lixo', fazer: () => apagar(d) }]) }, icone('mais')));
    const geral = el('li', { class: 'linha' }, el('div', { class: 'linha-texto' }, el('a', { href: rota('resumo', 'geral') }, nomeDaDash('geral')), el('small', { class: 'fraco' }, 'soma todas as contas e todas as vendas')), el('button', { class: 'botao', type: 'button', onclick: nomearGeral }, 'Mudar nome'));
    const daLista = [['auto', 'Automático'], ...dashboards.map((d) => [d.id, d.nome]), ['', 'Nenhuma']];
    $('tela').replaceChildren(...[
      el('section', { class: 'painel' }, el('div', { class: 'quadro-topo' }, el('h2', {}, 'Uma dashboard para cada oferta')),
        el('ul', { class: 'linhas' }, geral, dashboards.map(linha)), dashboards.length ? null : vazio('Crie a primeira: dê o nome da oferta e escolha as contas de anúncio dela.')),
      produtos.length ? el('section', { class: 'painel' }, el('div', { class: 'quadro-topo' }, el('h2', {}, 'De qual dashboard é cada produto')), el('p', { class: 'fraco' }, 'Vale para a venda que chega sem dizer a campanha.'),
        tabela(['Produto', 'Dashboard'], produtos.map((p) => [[p.nome, 'texto-longo'], el('span', { class: 'escolher' }, p.como === 'escolhido' ? null : el('small', { class: 'fraco' }, p.dash_id ? `${nomeDaDash(p.dash_id)}, ${COMO[p.como] ?? ''}` : 'ainda sem dashboard'),
          escolha(daLista, p.como === 'escolhido' ? p.dash_id ?? '' : 'auto', { 'aria-label': `Dashboard de ${p.nome}`, onchange: (ev) => fazer(() => salvar('dashboards/produto', ev.target.value === 'auto' ? { nome: p.nome, auto: true } : { nome: p.nome, dash_id: ev.target.value || null }))() }))]))) : null].filter(Boolean));
  };
}
