import { $, api, campo, chavinha, conferido, confirmar, copiar, copiavel, diaDoMs, diaInteiro, el, fazer, horaCerta, icone, janela, menu, NA_META, num, pilulas, plural, recado, vazio } from '../base.js';
import { app, dashAtual, est, naGeral, nomeDaDash, paginaDe, rota, salvar, soDela } from '../nucleo.js';
import { abaPixel, abaTestes, contaIc, dizerIc, estorvo, mudarIc, TIRE } from './pixel.js';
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
      { nome: 'Trocar o app do Facebook', icone: 'ajustes', fazer: qualApp }, { nome: 'Conectar com um código', icone: 'copiar', fazer: novoPerfil }]) }, icone('mais'));
    const usar = (p, sim) => salvar('perfis/dash', { id: p.id, dash: dash.id, nela: sim });
    const tirar = async (p) => {
      const onde = est.inicio.dashboards.filter((d) => nela(d, p)).map((d) => d.nome);
      const [titulo, texto] = dash ? [`Tirar ${p.nome} de ${dash.nome}?`, ['As contas que ele trouxe saem desta dashboard.', `Nada muda nas outras, e ele continua ${naGeral()}.`]]
        : [`Tirar o perfil ${p.nome}?`, [onde.length ? `Ele sai também de ${onde.join(', ')}.` : null, 'As contas dele param de atualizar. O que já foi lido continua guardado.'].filter(Boolean)];
      if (await confirmar(titulo, texto, 'Tirar', true)) await fazer(() => (dash ? usar(p, false) : salvar('perfis/apagar', { id: p.id })))();
    };
    const perfil = (p) => {
      const ligadas = est.inicio.contas.filter((c) => c.ativa && c.perfil_id === p.id);
      const semPrazo = ligadas.length > 0 && ligadas.every((c) => c.permanente); // o acesso principal, que não vence, também lê todas
      const venceu = !semPrazo && p.vence_em && p.vence_em < Date.now();
      const onde = dash ? [] : est.inicio.dashboards.filter((d) => nela(d, p)).map((d) => d.nome);
      return el('li', { class: 'linha' }, el('span', { class: 'rosto', 'aria-hidden': 'true' }, [...p.nome.trim()][0]?.toUpperCase() ?? '?'),
        el('div', { class: 'linha-texto' }, el('span', {}, p.nome), el('small', { class: venceu ? 'erro' : 'fraco' }, [plural(dele(p).length, 'conta', 'contas'), semPrazo ? 'contas ligadas não perdem o acesso' : p.vence_em ? `${venceu ? 'acesso venceu em' : 'acesso vale até'} ${diaInteiro(diaDoMs(p.vence_em))}` : null, onde.length ? `em ${onde.join(', ')}` : null].filter(Boolean).join(' · '))),
        facebook && p.vence_em ? el('button', { class: 'botao', type: 'button', onclick: fazer(() => entrarNoFacebook()) }, 'Reconectar') : null,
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
      el('section', { class: 'painel meta' }, el('h2', {}, dash ? `Perfis do Facebook de ${dash.nome}` : 'Perfis do Facebook'), perfis.length ? el('ul', { class: 'linhas' }, perfis.map(perfil)) : el('p', { class: 'fraco' }, 'Clique em Adicionar perfil e entre com o Facebook: todas as contas de anúncio dele aparecem aqui embaixo.'),
        el('div', { class: 'linha-form' }, el('button', { class: 'botao forte', type: 'button', onclick: fazer(() => entrarNoFacebook()) }, 'Adicionar perfil'),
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
async function entrarNoFacebook(app) {
  const { endereco } = await api('facebook/ida', { dash: dashAtual()?.id, app }); // o perfil entra na dashboard que está aberta
  if (!endereco) { await qualApp(); return; }
  try { sessionStorage.setItem('clave_volta', location.hash); } catch { /* sem memória: volta para a Geral */ }
  location.assign(endereco);
}
const naMeta = (texto, numero, onde) => el('a', { href: `https://developers.facebook.com/apps/${numero}/${onde}/`, target: '_blank', rel: 'noopener' }, texto);
// Só quando o painel ainda não sabe qual é o seu app na Meta, ou quando você quer trocar.
const qualApp = fazer(async () => {
  const { app: atual, volta } = await api('facebook');
  janela('Ligar o Facebook', ({ desenhar }) => {
    const numero = el('input', { type: 'text', inputmode: 'numeric', required: true, value: atual?.id ?? '', placeholder: 'Só números', autofocus: true });
    const login = el('span');
    const por = () => login.replaceChildren(naMeta('login do app', numero.value.replace(/\D/g, ''), 'business-login/settings'));
    numero.addEventListener('input', por); por();
    desenhar(el('form', { class: 'formulario', onsubmit: fazer(() => entrarNoFacebook(numero.value)) },
      el('p', { class: 'fraco' }, 'O Facebook só abre a entrada por um app registrado na Meta, e o painel usa o seu. É grátis e é só desta primeira vez.'),
      atual ? null : el('p', {}, 'Ainda não tem? ', el('a', { href: 'https://developers.facebook.com/apps/creation/', target: '_blank', rel: 'noopener' }, 'Crie um aqui'), ': dê um nome e, nos casos de uso, escolha o de criar e gerenciar anúncios com a API de Marketing.'),
      campo('Número do app', numero, 'É a identidade do app. Aparece no alto da página dele, na Meta.'),
      el('p', {}, 'No ', login, ', em “URIs de redirecionamento do OAuth válidos”, cole este endereço e salve:'), copiavel(volta),
      el('footer', {}, el('button', { class: 'botao forte', type: 'submit' }, 'Entrar com o Facebook'))));
  });
});
// Só se a Meta não aceitar sem a chave, ou liberar por pouco tempo.
export function pedirChave({ app: numero, ate }) {
  janela('Falta a chave do app', ({ desenhar }) => {
    const chave = el('input', { type: 'password', autocomplete: 'off', required: true, autofocus: true });
    desenhar(el('form', { class: 'formulario', onsubmit: fazer(async () => { await api('facebook/app', { id: numero, segredo: chave.value }); await entrarNoFacebook(); }) },
      el('p', {}, ate ? `A Meta só liberou até ${horaCerta(ate)}. Com a chave do seu app, o acesso vale uns 60 dias.` : 'A Meta não aceitou entrar sem a chave do seu app.', ' É só desta vez.'),
      el('ol', { class: 'texto' }, el('li', {}, 'Abra as ', naMeta('configurações do app', numero, 'settings/basic'), '.'), el('li', {}, 'Ao lado de “Chave Secreta do Aplicativo”, clique em Mostrar e copie.'), el('li', {}, 'Cole aqui embaixo.')),
      campo('Chave secreta', chave, 'Fica cifrada no seu banco e nunca volta para a tela.'),
      el('footer', {}, el('button', { class: 'botao forte', type: 'submit' }, 'Entrar com o Facebook'))));
  });
}
function novoPerfil() {
  janela('Colar um código de acesso', ({ d, desenhar }) => {
    const nome = el('input', { type: 'text', maxlength: '60', placeholder: 'Perfil 2' });
    const acesso = el('input', { type: 'password', autocomplete: 'off', required: true, placeholder: 'EAA…' });
    desenhar(el('form', { class: 'formulario', onsubmit: fazer(async () => { const r = await salvar('perfis', { nome: nome.value, acesso: acesso.value, dash: dashAtual()?.id }); d.close(); recado(`${plural(r.achadas, 'conta encontrada', 'contas encontradas')}. Ligue as que quiser.`); }) },
      el('ol', { class: 'texto' }, el('li', {}, 'No Gerenciador de Negócios, abra Configurações, Usuários do sistema.'), el('li', {}, 'Escolha um usuário (ou crie um) e dê a ele acesso às contas de anúncio.'), el('li', {}, 'Clique em Gerar token, marque ads_read para ver os números e ads_management para ligar, pausar e mudar orçamento.'), el('li', {}, 'Cole o código aqui.')),
      campo('Nome', nome), campo('Código de acesso', acesso, 'Fica cifrado no seu banco e nunca volta para a tela.'), el('footer', {}, el('button', { class: 'botao forte', type: 'submit' }, 'Conectar'))));
  });
}

// ---------- O que vai nos anúncios e na página, e se está chegando ----------
const DOS_ANUNCIOS = 'utm_source=FB&utm_campaign={{campaign.name}}|{{campaign.id}}&utm_medium={{adset.name}}|{{adset.id}}&utm_content={{ad.name}}|{{ad.id}}&utm_term={{placement}}';
// Mudar algo redesenha a tela: o que já foi digitado volta para o campo. Cada dashboard guarda o seu.
const digitado = new Map();
const lembrada = (nome, exemplo) => {
  const chave = `${est.dash} ${nome}`;
  return el('input', { type: 'text', placeholder: exemplo, value: digitado.get(chave) ?? '', oninput: (ev) => digitado.set(chave, ev.target.value) });
};
async function abaUtms() {
  const { sites, script, chegando, vendas, pixels, outros } = await soDela('pagina');
  return () => {
    const dash = dashAtual();
    const ofertas = dash ? [] : est.inicio.dashboards; // na Geral, cada oferta tem o script dela
    const tag = (id, volta = '') => `<script src="${script}?c=${paginaDe(id).codigo}"${volta} async></script>`;
    const deQuem = (s) => sites.filter((i) => i.site === s && i.dash_id).map((i) => nomeDaDash(i.dash_id));
    // O mesmo endereço pode estar em mais de uma oferta: aparece uma vez só.
    const nomes = [...new Set(sites.filter((s) => !dash || s.dash_id === dash.id).map((s) => s.site))];
    const soma = (tipo, oque, lista = nomes) => chegando.filter((c) => c.tipo === tipo && lista.includes(c.site)).reduce((s, c) => s + c[oque], 0);
    nomes.sort((a, b) => soma('visita', 'n', [b]) - soma('visita', 'n', [a]));
    const linhaDoSite = (s) => {
      const fora = sites.some((i) => i.site === s && i.fora);
      const mudar = async () => { if (fora || await confirmar(`Bloquear ${s}?`, ['Nada que vier deste endereço vai contar, em nenhuma oferta, nem ir para o pixel.', 'Serve para quando alguém copia a sua página: o script vai junto na cópia.'], 'Bloquear', true)) await fazer(() => salvar('pagina/site', { site: s, fora: !fora }))(); };
      return el('li', { class: 'linha' }, el('div', { class: 'linha-texto' }, el('span', {}, s), el('small', { class: 'fraco' }, [fora ? 'bloqueado: nada daqui conta' : soma('visita', 'n', [s]) ? `${plural(soma('visita', 'n', [s]), 'visita', 'visitas')} e ${plural(soma('ic', 'n', [s]), 'IC', 'ICs')} desde ontem` : 'nada chegou desde ontem', ofertas.length ? deQuem(s).join(' e ') || 'a oferta sai do anúncio de cada visita' : null].filter(Boolean).join(' · '))),
        el('button', { class: 'botao', type: 'button', 'aria-label': `${fora ? 'Voltar a contar' : 'Bloquear'} ${s}`, onclick: mudar }, fora ? 'Voltar a contar' : 'Bloquear'));
    };
    const ondeApareceu = nomes.length ? [el('h3', {}, 'Onde o script apareceu'), el('p', { class: 'fraco' }, 'A página entra aqui sozinha, na primeira visita. Não é sua? Bloqueie.'), el('ul', { class: 'linhas' }, nomes.map(linhaDoSite))] : [];

    const daPagina = () => {
      const volta = lembrada('volta', 'https://minhaoferta.com.br/desconto');
      const saida = el('div');
      const gerar = () => saida.replaceChildren(copiavel(tag(dash?.id, /^https:\/\/\S+$/.test(volta.value.trim()) ? ` data-volta="${volta.value.trim().replaceAll('"', '%22')}"` : '')));
      volta.addEventListener('input', gerar); gerar();
      const ligado = pixels.some((x) => (!dash || x.dash_id === dash.id) && x.modo === 'ligado');
      const item = (titulo, texto, ...resto) => el('li', {}, el('h3', {}, titulo), el('p', { class: 'fraco' }, texto), ...resto);
      return el('section', { class: 'painel passo' }, el('h2', {}, 'Na página de vendas'), el('p', {}, 'Para o traqueamento funcionar, a página precisa de três coisas, e mais nada:'), el('ol', { class: 'precisa' },
        item('Este código no head da página', 'Cole antes de </head>. É o mesmo em todas as páginas que a pessoa vê antes de comprar: quiz, vendas, desconto. Na de obrigado e na de upsell não precisa.',
          est.inicio.local ? el('p', { class: 'aviso' }, 'Por enquanto a Clave Tracker está só no seu computador: este código passa a funcionar quando ela for publicada.') : null, saida),
        item('O link do checkout no botão de comprar', 'De qualquer plataforma, do jeito que ela dá. Não escreva UTM no link: ela entra sozinha quando a pessoa clica.'),
        item('Nenhum pixel da Meta colado nela', `Este script já carrega o pixel quando ele está Ligado, e os dois juntos contariam em dobro. ${ligado ? 'O pixel da UTMify também tem que sair.' : 'O pixel da UTMify pode ficar até o dia em que você ligar o daqui.'}`)),
        el('h3', {}, 'Como o IC é contado'), el('div', { class: 'linha-form' }, el('span', {}, contaIc(paginaDe(dash?.id).ic)), el('button', { class: 'botao', type: 'button', 'aria-label': 'Mudar como o IC é contado', onclick: () => mudarIc(dash?.id) }, 'Mudar')),
        el('details', { open: Boolean(volta.value) }, el('summary', {}, 'Mais opções'), el('div', { class: 'passo' }, campo('Página de volta', volta, 'Para onde a pessoa vai quando aperta voltar no celular. O código aí em cima muda junto.'),
          el('p', { class: 'fraco' }, 'O botão não tem link e abre o checkout por programação? Peça a quem fez a página para usar assim. A UTM vai junto e o IC conta em qualquer celular:'), copiavel("window.claveTracker ? claveTracker.ir('https://link-do-checkout') : location.href = 'https://link-do-checkout'"))));
    };
    const chegou = () => {
      const [visitas, deAnuncio, ics] = [soma('visita', 'n'), soma('visita', 'de_anuncio'), soma('ic', 'n')];
      const botao = chegando.filter((c) => c.tipo === 'ic' && nomes.includes(c.site)).sort((a, b) => b.em - a.em)[0]?.botao;
      const meu = pixels.find((x) => !dash || x.dash_id === dash.id);
      const mais = meu && estorvo(meu, sites, outros);
      return el('section', { class: 'painel passo' }, el('h2', {}, 'O que chegou desde ontem'), el('ul', { class: 'conferencia' },
        conferido(visitas ? true : null, visitas ? plural(visitas, 'visita', 'visitas') : 'Nenhuma visita ainda', visitas ? null : 'Com o código na página, a primeira aparece em segundos.'),
        conferido(deAnuncio ? true : null, deAnuncio ? `${num(deAnuncio)} com a UTM do anúncio` : 'Nenhuma com a UTM do anúncio', deAnuncio || !visitas ? null : 'Quem chega sem clicar em anúncio não tem UTM mesmo. Se os anúncios estão rodando, confira o código deles, aí em cima.'),
        conferido(ics ? true : null, ics ? `${plural(ics, 'IC', 'ICs')}${botao ? `, o último pelo botão “${botao}”` : ''}` : 'Nenhum IC ainda'),
        conferido(vendas.n ? true : null, vendas.n ? `${plural(vendas.n, 'venda paga', 'vendas pagas')}, ${num(vendas.com_utm)} com a UTM do anúncio` : 'Nenhuma venda paga ainda', vendas.n ? null : 'Ela chega pelo webhook do checkout, e não pela página.'),
        conferido(mais?.segura ? false : meu?.modo === 'ligado' ? true : null, meu ? `${meu.nome}: ${{ ligado: mais?.segura ? 'ligado, mas segurando tudo' : 'ligado, mandando para a Meta', ensaio: 'em ensaio, nada sai para a Meta', desligado: 'desligado' }[meu.modo]}` : 'Sem pixel da Meta',
          !meu ? 'Adicione na aba Pixel.' : mais?.segura ? `${mais.onde}. ${TIRE}` : null)),
      el('p', {}, el('a', { class: 'botao forte', href: rota('integracoes', est.dash, 'testes') }, 'Testar a página agora')), ondeApareceu);
    };
    const deCadaOferta = () => [
      el('section', { class: 'painel passo' }, el('h2', {}, 'Na página de vendas'), el('p', { class: 'fraco' }, 'Cada oferta tem o código dela. É ele que leva a visita e o IC para o pixel certo.'), el('ul', { class: 'linhas' }, ofertas.map((d) => {
        const b = el('button', { class: 'botao', type: 'button', 'aria-label': `Copiar código de ${d.nome}`, onclick: () => copiar(tag(d.id), b) }, 'Copiar código');
        return el('li', { class: 'linha' }, el('div', { class: 'linha-texto' }, el('span', {}, d.nome), el('small', { class: 'fraco' }, `IC: ${dizerIc(d.ic)}`)), b, el('a', { class: 'botao', href: rota('integracoes', d.id, 'utms'), 'aria-label': `Página de ${d.nome}` }, 'Abrir'));
      }))),
      ondeApareceu.length ? el('section', { class: 'painel passo' }, ondeApareceu) : null];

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
      el('section', { class: 'painel passo' }, el('h2', {}, 'Nos anúncios'), el('p', { class: 'fraco' }, 'É o mesmo código que se usa com a UTMify. Se ele já está nos seus anúncios, não mexa em nada. Em anúncio novo, cole no Gerenciador, em Rastreamento, Parâmetros de URL.'), copiavel(DOS_ANUNCIOS)),
      ofertas.length ? deCadaOferta() : [daPagina(), chegou()],
      el('section', { class: 'painel passo' }, el('h2', {}, 'Link com UTM'), el('p', { class: 'fraco' }, 'Para bio, story, grupo e parceiros. A venda aparece em UTMs com esse nome.'), el('div', { class: 'lado-a-lado' }, Object.entries(partes).map(([k, [nome]]) => campo(nome, campos[k]))), link),
    ].flat().filter(Boolean);
  };
}
