import { $, api, campo, chavinha, confirmar, copiavel, diaDoMs, diaInteiro, el, escolha, fazer, icone, janela, menu, NA_META, pilulas, plural, recado, vazio } from '../base.js';
import { app, dashAtual, est, naGeral, paraDash, rota, salvar, soDela } from '../nucleo.js';
import { abaPixel, abaTestes } from './pixel.js';
import { abaWebhooks } from './webhooks.js';

const ABAS = { anuncios: ['Meta Ads', abaMeta], webhooks: ['Webhooks', abaWebhooks], utms: ['UTMs', abaUtms], pixel: ['Pixel', abaPixel], testes: ['Testes', abaTestes] };

export async function telaIntegracoes() {
  const aba = Object.hasOwn(ABAS, est.aba ?? '') ? est.aba : 'anuncios';
  const partes = await ABAS[aba][1]();
  // Cada dashboard tem as integrações dela. A Geral mostra as de todas e leva para cada uma.
  const outras = dashAtual() ? [] : est.inicio.dashboards;
  return () => $('tela').replaceChildren(...[pilulas('Integração', Object.entries(ABAS).map(([k, [nome]]) => [k, nome]), aba, (k) => { location.hash = rota('integracoes', est.dash, k); }),
    outras.length ? el('nav', { class: 'por-dash', 'aria-label': 'Integrações por dashboard' }, el('span', {}, 'Aqui está tudo junto. Para mexer só em uma oferta, abra a dela:'), outras.map((d) => el('a', { class: 'botao', href: rota('integracoes', d.id, aba) }, d.nome))) : null, ...partes()].filter(Boolean));
}

// ---------- Meta Ads ----------
const minimizados = new Set(); // continua assim quando a tela redesenha
async function abaMeta() {
  const { contas, perfis: todos, facebook, tem_token: principal } = await api('contas');
  const dash = dashAtual();
  const nela = (d, p) => d.perfis.includes(p.id);
  const [perfis, prontos] = dash ? [todos.filter((p) => nela(dash, p)), todos.filter((p) => !nela(dash, p))] : [todos, []]; // prontos: já conectados, mas não aqui
  const acessos = [...(principal ? [{}] : []), ...perfis.map((p) => ({ perfil: p.id }))];
  const ligada = (c) => Boolean(c.ativa) && (!dash || dash.contas.includes(c.id));
  const mudar = (lista, sim) => salvar('contas', { ids: lista.map((c) => c.id), ...(dash ? { dash: dash.id, nela: sim } : { ativa: sim }) });
  const dele = (p) => contas.filter((c) => c.perfil_id === p.id || p.ve.includes(c.id));
  // Uma caixa por perfil, com tudo que ele enxerga. No fim, as contas que nenhum perfil da lista trouxe.
  const caixas = perfis.map((p) => [String(p.id), p.nome, dele(p)]);
  const soltas = contas.filter((c) => !caixas.some(([, , l]) => l.includes(c)) && (!dash || dash.contas.includes(c.id) || (principal && !c.perfil_id)));
  if (soltas.length) caixas.push(['outras', perfis.length ? 'Outras contas' : 'Contas conectadas', soltas]);
  return () => {
    const buscar = fazer(async () => {
      let [novas, falha] = [0, null];
      for (const quem of acessos) try { novas += (await api('contas/buscar', quem)).novas; } catch (e) { falha ??= e; } // um acesso com problema não impede os outros
      await app.reiniciar();
      if (novas || !falha) recado(novas ? `${plural(novas, 'conta nova', 'contas novas')}. Ligue as que quiser.` : 'Nenhuma conta nova.');
      if (falha) throw falha;
    });
    const mais = el('button', { class: 'icone', type: 'button', title: 'Mais opções', 'aria-label': 'Mais opções', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: () => menu(mais, [
      acessos.length ? { nome: 'Buscar contas novas', icone: 'baixar', fazer: buscar } : null, { nome: 'Adicionar conta pelo ID', icone: 'mais', fazer: () => contaPeloId(acessos) }, '-',
      { nome: facebook ? 'Trocar o app do Facebook' : 'Ligar o app do Facebook', icone: 'ajustes', fazer: ligarFacebook }, { nome: 'Conectar com um código', icone: 'copiar', fazer: novoPerfil }]) }, icone('mais'));
    const usar = (p, sim) => salvar('perfis/dash', { id: p.id, dash: dash.id, nela: sim });
    const tirar = async (p) => {
      const onde = est.inicio.dashboards.filter((d) => nela(d, p)).map((d) => d.nome);
      const [titulo, texto] = dash ? [`Tirar ${p.nome} de ${dash.nome}?`, ['As contas que ele trouxe saem desta dashboard.', `Nada muda nas outras, e ele continua ${naGeral()}.`]]
        : [`Tirar o perfil ${p.nome}?`, [onde.length ? `Ele sai também de ${onde.join(', ')}.` : null, 'As contas dele param de atualizar. O que já foi lido continua guardado.'].filter(Boolean)];
      if (await confirmar(titulo, texto, 'Tirar', true)) await fazer(() => (dash ? usar(p, false) : salvar('perfis/apagar', { id: p.id })))();
    };
    const perfil = (p) => {
      const venceu = p.vence_em && p.vence_em < Date.now();
      const onde = dash ? [] : est.inicio.dashboards.filter((d) => nela(d, p)).map((d) => d.nome);
      return el('li', { class: 'linha' }, el('span', { class: 'rosto', 'aria-hidden': 'true' }, [...p.nome.trim()][0]?.toUpperCase() ?? '?'),
        el('div', { class: 'linha-texto' }, el('span', {}, p.nome), el('small', { class: venceu ? 'erro' : 'fraco' }, [plural(dele(p).length, 'conta', 'contas'), p.vence_em ? `${venceu ? 'acesso venceu em' : 'acesso vale até'} ${diaInteiro(diaDoMs(p.vence_em))}` : null, onde.length ? `em ${onde.join(', ')}` : null].filter(Boolean).join(' · '))),
        facebook && p.vence_em ? el('button', { class: 'botao', type: 'button', onclick: fazer(entrarNoFacebook) }, 'Reconectar') : null,
        el('button', { class: 'icone', type: 'button', title: dash ? 'Tirar desta dashboard' : 'Tirar o perfil', 'aria-label': `Tirar o perfil ${p.nome}`, onclick: () => tirar(p) }, icone('lixo')));
    };
    const linha = (c) => el('li', { class: 'linha', title: `ID ${c.id}` }, el('div', { class: 'linha-texto' }, el('span', {}, c.nome),
      el('small', { class: 'fraco' }, 'status: ', el('span', { class: [undefined, null, 1].includes(c.situacao) ? null : 'atencao' }, NA_META[c.situacao] ?? 'Ativa'), c.moeda === 'BRL' ? null : ` · ${c.moeda}`, dash && !c.ativa && dash.contas.includes(c.id) ? ` · desligada ${naGeral()}` : null), c.erro ? el('small', { class: 'erro' }, c.erro) : null),
    chavinha(ligada(c), `${ligada(c) ? 'Desligar' : 'Ligar'} ${c.nome}`, (sim) => mudar([c], sim)));
    const caixa = ([chave, nome, lista]) => {
      const dentro = el('div', { inert: minimizados.has(chave) }, lista.length > 1 ? el('div', { class: 'ativar-todas' }, 'Ativar todas:', chavinha(lista.every(ligada), `Ativar todas de ${nome}`, (sim) => mudar(lista, sim))) : null,
        lista.length ? el('ul', { class: 'linhas' }, lista.map(linha)) : vazio('Este perfil não tem conta de anúncio.'));
      const topo = el('button', { class: 'caixa-topo', type: 'button', 'aria-expanded': String(!minimizados.has(chave)), onclick: () => abrir(!dentro.inert) }, el('span', {}, nome, el('small', { class: 'fraco' }, `(${lista.length})`)), icone('abaixo'));
      const abrir = (fechar) => { dentro.inert = fechar; topo.setAttribute('aria-expanded', String(!fechar)); if (fechar) minimizados.add(chave); else minimizados.delete(chave); noBotao(); };
      return Object.assign(el('section', { class: 'caixa', 'aria-label': nome }, topo, el('div', { class: 'caixa-dentro' }, dentro)), { abrir });
    };
    const tudo = el('button', { class: 'minimizar', type: 'button', onclick: () => { const fechar = tudo.dataset.fechar === '1'; for (const c of prontas) c.abrir(fechar); } });
    const noBotao = () => { const algum = caixas.some(([chave]) => !minimizados.has(chave)); tudo.dataset.fechar = algum ? '1' : '0'; tudo.replaceChildren(algum ? 'Minimizar tudo' : 'Abrir tudo', icone(algum ? 'subir' : 'descer')); };
    const prontas = caixas.map(caixa);
    noBotao();
    return [
      el('section', { class: 'painel meta' }, el('h2', {}, dash ? `Perfis do Facebook de ${dash.nome}` : 'Perfis do Facebook'), perfis.length ? el('ul', { class: 'linhas' }, perfis.map(perfil)) : el('p', { class: 'fraco' }, 'Clique em Adicionar perfil e entre com o Facebook: as suas contas de anúncio aparecem aqui embaixo.'),
        el('div', { class: 'linha-form' }, el('button', { class: 'botao forte', type: 'button', onclick: facebook ? fazer(entrarNoFacebook) : ligarFacebook }, 'Adicionar perfil'),
          prontos.map((p) => el('button', { class: 'botao', type: 'button', onclick: fazer(() => usar(p, true)) }, `Usar ${p.nome}`)), mais)),
      el('section', { class: 'painel meta' }, el('div', { class: 'quadro-topo' }, el('h2', {}, dash ? `Contas de anúncio de ${dash.nome}` : 'Contas de anúncio (Meta)'), caixas.length ? tudo : null),
        caixas.length ? el('p', { class: 'fraco' }, dash ? 'Escolha as contas que entram nesta dashboard:' : 'Escolha suas contas de anúncio:') : vazio('Nenhuma conta ainda.'), prontas,
        el('p', { class: 'fraco' }, dash ? (dash.palavras.length ? `Dessas contas, entram as campanhas com “${dash.palavras.join('” ou “')}” no nome.` : 'Entram todas as campanhas dessas contas.') : 'Conta desligada para de ser lida e sai dos filtros. Os números dela continuam no histórico.'),
        facebook && perfis.length ? el('p', { class: 'fraco' }, 'Faltou alguma conta? Clique em Adicionar perfil de novo e, na página da Meta, em Editar configurações.') : null),
    ];
  };
}
function contaPeloId(acessos) {
  janela('Adicionar conta pelo ID', ({ d, desenhar }) => {
    const id = el('input', { type: 'text', inputmode: 'numeric', required: true, placeholder: '1234567890', autofocus: true });
    desenhar(el('form', { class: 'formulario', onsubmit: fazer(async () => {
      // Tenta com cada perfil até um enxergar a conta.
      for (const [i, quem] of (acessos.length ? acessos : [{}]).entries()) try { await salvar('contas/buscar', { ...quem, id: id.value }); break; } catch (e) { if (i >= acessos.length - 1) throw e; }
      d.close(); recado('Conta adicionada. Agora é só ligar.');
    }) }, campo('ID da conta de anúncio', id, 'É o número que aparece ao lado do nome dela no Gerenciador.'), el('footer', {}, el('button', { class: 'botao forte', type: 'submit' }, 'Adicionar'))));
  });
}
// Vai ao Facebook e volta para esta mesma tela. Quem termina é o app.js, quando o painel abre de novo.
async function entrarNoFacebook() {
  const { endereco } = await api('facebook/ida', { dash: dashAtual()?.id }); // o perfil entra na dashboard que está aberta
  try { sessionStorage.setItem('clave_volta', location.hash); } catch { /* sem memória: volta para a Geral */ }
  location.assign(endereco);
}
// Só na primeira vez: diz ao painel qual é o seu app na Meta, e à Meta qual é o endereço do painel. Com o app já conhecido, só falta a chave dele.
const ligarFacebook = fazer(async () => {
  const { app: atual, volta } = await api('facebook');
  janela('Ligar o Facebook', ({ desenhar }) => {
    const numero = el('input', { type: 'text', inputmode: 'numeric', required: true, value: atual?.id ?? '', placeholder: 'Só números' });
    const chave = el('input', { type: 'password', autocomplete: 'off', required: true, autofocus: Boolean(atual) });
    const naMeta = (texto, onde) => { const a = el('a', { target: '_blank', rel: 'noopener' }, texto); const por = () => { a.href = `https://developers.facebook.com/apps/${numero.value.replace(/\D/g, '')}/${onde}/`; }; numero.addEventListener('input', por); por(); return a; };
    const doNumero = campo('Número do app', numero, 'Aparece no alto da página do app, na Meta.');
    const doEndereco = [el('p', {}, 'No ', naMeta('login do app', 'business-login/settings'), ', em “URIs de redirecionamento do OAuth válidos”, cole este endereço e salve:'), copiavel(volta)];
    const daChave = [el('ol', { class: 'texto' }, el('li', {}, 'Abra as ', naMeta(atual?.nome ? `configurações do seu app “${atual.nome}”` : 'configurações do app', 'settings/basic'), '.'), el('li', {}, 'Ao lado de “Chave Secreta do Aplicativo”, clique em Mostrar e copie.'), el('li', {}, 'Cole aqui embaixo.')),
      campo('Chave secreta', chave, 'Fica cifrada no seu banco e nunca volta para a tela.')];
    desenhar(el('form', { class: 'formulario', onsubmit: fazer(async () => { await api('facebook/app', { id: numero.value, segredo: chave.value }); await entrarNoFacebook(); }) },
      el('p', { class: 'fraco' }, 'É só desta primeira vez. Depois, Adicionar perfil abre o Facebook direto.'),
      atual ? [daChave, el('details', {}, el('summary', {}, 'A Meta não aceitou, ou é outro app?'), el('div', { class: 'formulario' }, doNumero, doEndereco))]
        : [el('p', {}, 'O painel entra na Meta por um app seu, que é grátis. Ainda não tem? ', el('a', { href: 'https://developers.facebook.com/apps/creation/', target: '_blank', rel: 'noopener' }, 'Crie um aqui'), ': dê um nome e, nos casos de uso, escolha o de criar e gerenciar anúncios com a API de Marketing.'), doNumero, doEndereco, daChave],
      el('footer', {}, el('button', { class: 'botao forte', type: 'submit' }, 'Entrar com o Facebook'))));
  });
});
function novoPerfil() {
  janela('Colar um código de acesso', ({ d, desenhar }) => {
    const nome = el('input', { type: 'text', maxlength: '60', placeholder: 'Perfil 2' });
    const acesso = el('input', { type: 'password', autocomplete: 'off', required: true, placeholder: 'EAA…' });
    desenhar(el('form', { class: 'formulario', onsubmit: fazer(async () => { const r = await salvar('perfis', { nome: nome.value, acesso: acesso.value, dash: dashAtual()?.id }); d.close(); recado(`${plural(r.achadas, 'conta encontrada', 'contas encontradas')}. Ligue as que quiser.`); }) },
      el('ol', { class: 'texto' }, el('li', {}, 'No Gerenciador de Negócios, abra Configurações, Usuários do sistema.'), el('li', {}, 'Escolha um usuário (ou crie um) e dê a ele acesso às contas de anúncio.'), el('li', {}, 'Clique em Gerar token, marque ads_read para ver os números e ads_management para ligar, pausar e mudar orçamento.'), el('li', {}, 'Cole o código aqui.')),
      campo('Nome', nome), campo('Código de acesso', acesso, 'Fica cifrado no seu banco e nunca volta para a tela.'), el('footer', {}, el('button', { class: 'botao forte', type: 'submit' }, 'Conectar'))));
  });
}

// ---------- UTMs, script da página e links ----------
const DOS_ANUNCIOS = 'utm_source=FB&utm_campaign={{campaign.name}}|{{campaign.id}}&utm_medium={{adset.name}}|{{adset.id}}&utm_content={{ad.name}}|{{ad.id}}&utm_term={{placement}}';
const soCheckout = (t) => t.trim().toLowerCase().replace(/^https?:\/\//, '').split(/[/?#]/)[0];
// Liberar um site redesenha a tela: o que já foi digitado volta para o campo. Cada dashboard guarda o seu.
const digitado = new Map();
const lembrada = (nome, exemplo, inicial = '') => {
  const chave = `${est.dash} ${nome}`;
  return el('input', { type: 'text', placeholder: exemplo, value: digitado.get(chave) ?? inicial, oninput: (ev) => digitado.set(chave, ev.target.value) });
};
async function abaUtms() {
  const { sites, script, chegando, plataformas } = await soDela('pagina');
  return () => {
    const checkout = lembrada('checkout', 'pay.meucheckout.com.br', plataformas.includes('wiven') ? 'checkout.wiven.com.br' : '');
    const volta = lembrada('volta', 'https://minhaoferta.com.br/desconto');
    const saida = el('div');
    const gerar = () => {
      const alvos = checkout.value.split(',').map(soCheckout).filter(Boolean).join(' ');
      const para = /^https:\/\/\S+$/.test(volta.value.trim()) ? ` data-volta="${volta.value.trim().replaceAll('"', '%22')}"` : '';
      saida.replaceChildren(alvos ? copiavel(`<script src="${script}" data-checkout="${alvos}"${para} async></script>`) : el('p', { class: 'fraco' }, 'Diga o endereço do checkout e o código aparece aqui.'));
    };
    checkout.addEventListener('input', gerar); volta.addEventListener('input', gerar); gerar();

    const novo = el('input', { type: 'text', placeholder: 'minhaoferta.com.br', required: true, 'aria-label': 'Site' });
    const porSite = (s, tipo) => chegando.find((c) => c.site === s && c.tipo === tipo)?.n ?? 0;
    const dash = dashAtual();
    const linha = ({ site: s, dash_id: dela }) => el('li', { class: 'linha' }, el('div', { class: 'linha-texto' }, el('span', {}, s), el('small', { class: 'fraco' }, [porSite(s, 'visita') ? `${plural(porSite(s, 'visita'), 'visita', 'visitas')} e ${plural(porSite(s, 'ic'), 'IC', 'ICs')} desde ontem` : 'nada chegou desde ontem',
      dash && !dela ? `está ${naGeral()}: a oferta sai do anúncio de cada visita` : null, sites.filter((i) => i.site === s).length > 1 ? 'está em mais de uma dashboard: a oferta sai do anúncio de cada visita' : null].filter(Boolean).join(' · '))),
    !dash && est.inicio.dashboards.length ? escolha(paraDash('Oferta: pelo anúncio'), dela ?? '', { 'aria-label': `Oferta de ${s}`, onchange: (ev) => fazer(() => salvar('sites', { site: s, de: dela ?? null, dash_id: ev.target.value || null }))() }) : null,
    dash && !dela ? null : el('button', { class: 'icone', type: 'button', 'aria-label': `Tirar ${s}`, onclick: fazer(() => salvar('sites', { site: s, dash_id: dela ?? null, remover: true })) }, icone('lixo')));
    // Dentro de uma dashboard: os dela e os da Geral, que também servem para ela.
    const lista = sites.filter((s) => !dash || !s.dash_id || s.dash_id === dash.id);

    const partes = { pagina: ['Página', 'https://minhaoferta.com.br'], utm_source: ['De onde (utm_source)', 'instagram'], utm_campaign: ['Campanha', 'bio'], utm_medium: ['Tipo', 'link'], utm_content: ['Conteúdo', 'video-1'] };
    const campos = Object.fromEntries(Object.entries(partes).map(([k, [, exemplo]]) => [k, lembrada(k, exemplo)]));
    const link = el('div');
    const montar = () => {
      let u; try { u = new URL(/^https?:/.test(campos.pagina.value) ? campos.pagina.value : 'https://' + campos.pagina.value); } catch { link.replaceChildren(el('p', { class: 'fraco' }, 'Preencha a página para gerar o link.')); return; }
      for (const [k, c] of Object.entries(campos)) if (k !== 'pagina' && c.value.trim()) u.searchParams.set(k, c.value.trim());
      link.replaceChildren(copiavel(u.href));
    };
    Object.values(campos).forEach((c) => c.addEventListener('input', montar)); montar();

    return [
      el('section', { class: 'painel passo' }, el('h2', {}, 'Código dos anúncios'), el('p', { class: 'fraco' }, 'No Gerenciador, em cada anúncio, cole em Rastreamento, Parâmetros de URL. Se os seus anúncios já usam este formato, não precisa trocar.'), copiavel(DOS_ANUNCIOS)),
      el('section', { class: 'painel passo' }, el('h2', {}, 'Script da página'), el('p', { class: 'fraco' }, 'Mede a visita e o IC, e leva a UTM até o checkout. Cole antes de </head>, em todas as páginas da oferta.'),
        est.inicio.local ? el('p', { class: 'aviso' }, 'Por enquanto a Clave Tracker está só no seu computador: este código passa a funcionar quando ela for publicada.') : null,
        el('div', { class: 'lado-a-lado' }, campo('Endereço do checkout', checkout, 'O site que abre quando a pessoa clica em comprar. Mais de um? Separe com vírgula.'), campo('Página de volta (opcional)', volta, 'Para onde a pessoa vai quando aperta voltar no celular.')), saida,
        el('h3', {}, dash ? `Sites de ${dash.nome}` : 'Sites liberados'), el('p', { class: 'fraco' }, dash ? 'Só entram números vindos destes endereços. A visita que não veio de anúncio conta para esta dashboard e vai para o pixel dela.'
          : 'Só entram números vindos destes endereços. Diga a oferta de cada um: assim a visita que não veio de anúncio também vai para o pixel certo.'), lista.length ? el('ul', { class: 'linhas' }, lista.map(linha)) : null,
        el('form', { class: 'linha-form', onsubmit: fazer(() => salvar('sites', { site: novo.value, ...(dash ? { dash_id: dash.id } : {}) })) }, novo, el('button', { class: 'botao', type: 'submit' }, 'Liberar site'))),
      el('section', { class: 'painel passo' }, el('h2', {}, 'Link com UTM'), el('p', { class: 'fraco' }, 'Para bio, story, grupo e parceiros. A venda aparece em UTMs com esse nome.'), el('div', { class: 'lado-a-lado' }, Object.entries(partes).map(([k, [nome]]) => campo(nome, campos[k]))), link),
    ];
  };
}
