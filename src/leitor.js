// Lê o aviso de venda de qualquer checkout e devolve sempre a mesma forma.
// Ordem: o que você ensinou na tela, a dica da plataforma e, por último, o nome dos campos.
import { DICAS } from './plataformas.js';
import { normal, palavras } from './texto.js';
import { acharClique, acharUtms, acharVisitante, limpar, origem } from './utm.js';

export const SITUACOES = ['pendente', 'expirada', 'recusada', 'paga', 'reembolsada', 'contestada'];
const FORCA = Object.fromEntries(SITUACOES.map((s, i) => [s, i]));

const vazio = (v) => v === null || v === undefined || v === '' || v === '[oculto]';

// ---------- Caminhos dentro do aviso ----------
export function folhear(corpo) {
  const folhas = [];
  (function andar(valor, caminho, norma, pai, nome, lista, nivel) {
    if (folhas.length >= 1500 || nivel > 9) return;
    if (valor && typeof valor === 'object') {
      const emLista = Array.isArray(valor);
      for (const [k, v] of Object.entries(valor)) {
        const n = normal(k);
        const onde = caminho ? `${caminho}.${k}` : k;
        if (emLista) andar(v, onde, norma, pai, nome, true, nivel + 1);
        else andar(v, onde, `${norma}.${n}`, nome, n, lista, nivel + 1);
      }
    } else if (!vazio(valor)) folhas.push({ caminho, norma, nome, junto: pai + nome, valor, lista, nivel });
  })(corpo, '', '', '', '', false, 0);
  return folhas;
}

export function pegar(corpo, caminho) {
  let atual = corpo;
  for (const parte of caminho.split('.')) {
    if (atual === null || typeof atual !== 'object') return undefined;
    const [, nome, campo, valor] = /^([^[]+)(?:\[([^=\]]+)=([^\]]*)\])?$/.exec(parte) ?? [];
    atual = atual[nome ?? parte];
    if (campo) atual = Array.isArray(atual) ? atual.find((x) => String(x?.[campo]).toLowerCase() === valor.toLowerCase()) : undefined;
  }
  return atual;
}

// Entre os campos com nome conhecido, fica o primeiro da lista de nomes; no empate, o menos fundo.
const nomes = (...lista) => new Map(lista.flat().map((n, i) => [n, i]));
function melhor(folhas, conhecidos, evitar, serve = () => true, ajeitar = (n) => n) {
  let achada = null;
  let nota = Infinity;
  for (const f of folhas) {
    if (f.lista) continue;
    const i = Math.min(conhecidos.get(ajeitar(f.junto)) ?? Infinity, conhecidos.get(ajeitar(f.nome)) ?? Infinity);
    if (i * 10 + f.nivel < nota && !evitar?.test(f.norma) && serve(f.valor)) { nota = i * 10 + f.nivel; achada = f; }
  }
  return achada;
}

// ---------- Situação da venda ----------
// A ordem importa: "não autorizado" tem de ser visto antes de "autorizado".
const REGRAS = [
  [/abandon|carrinho|\bcart\b|\btrial\b|pre ?checkout|protest|\bping\b/, 'ignorar'],
  [/charge ?d? ?back|disput|contest|contracarga|\bmed\b/, 'contestada', /gain|\bwon\b|ganh|revert|cancel|encerrad|closed/],
  [/refund|reembols|estorn|devolvid|devoluc|\brfnd\b/, 'reembolsada', /request|solicit|pedido de\b|partial|parcial|waiting|aguard|\bpend|processing|processando|fail|negad|recus|reject|rejeit|cancel/],
  [/expir|overdue|vencid|atrasad|delayed|\blate\b/, 'expirada'],
  [/refus|reject|rejeit|recus|negad|denied|declin|fail|falh|cancel|\bvoid|not authorized|unauthorized|nao autoriz|nao aprov|no funds|bloquead|blocked/, 'recusada'],
  [/unpaid|nao pag|incomplet|waiting|\bpend|aguard|processing|processando|review|analis|\bhold\b|open|abert|requires/, 'pendente'],
  [/\bpaid\b|\bpag[oa]s?\b|approv|aprov|complet|finaliz|succe|sucess|authorized|autoriz|confirm|captur|settled|concluid|liquidad|pagamento recebid|payment received/, 'paga'],
  [/creat|criad|gerad|generat|printed|impress|emitid|issued|started|iniciad|initiat|\bnew\b|\bnov[oa]\b|agendad|scheduled/, 'pendente'],
];
export function situacaoDe(texto) {
  const t = palavras(texto);
  for (const [regra, resultado, excecao] of REGRAS) if (regra.test(t)) return excecao?.test(t) ? 'ignorar' : resultado;
  return null;
}
// Evento sobre outra coisa (assinatura, cliente, envio…) não diz nada sobre o pagamento.
const OUTRO_ASSUNTO = /subscri|assinatura|recorren|customer|client|\blead|product|withdraw|saque|transfer|member|aluno|access|acesso|shipping|envio|entrega|rastre|tracking|fulfil|login|affiliat|afiliad|session created/;

const EVITAR_EVENTO = /product|produto|payment|customer|commiss?ion|comiss|subscri|item|plan|offer|card|funnel|coupon|webhooktype|address/;
const EVITAR_SITUACAO = /product|produto|customer|client|buyer|comprador|subscri|assinat|contract|contrato|plan|item|old|previous|anterior|history|historico|shipping|envio|entrega|fulfil|affiliat|afiliad|webhook|recurr|recorr|store|loja|shop|user|usuario|producer|seller|company|address|card|chargeback|refund/;

// ---------- Valores, datas e forma de pagamento ----------
export function quantia(valor) {
  if (typeof valor === 'number') return Number.isFinite(valor) ? { n: Math.abs(valor), decimal: !Number.isInteger(valor) } : null;
  if (typeof valor !== 'string') return null;
  const t = valor.replace(/[^\d.,]/g, '');
  if (!/\d/.test(t) || valor.length > 40) return null;
  if (/^\d*\.\d{4,}$/.test(t) || /^0[.,]\d{3}$/.test(t)) return { n: Number(t.replace(',', '.')), decimal: true };
  const m = /[.,](\d{1,2})$/.exec(t); // "1.234,56", "1,234.56" e "29,9": o que vem com 1 ou 2 casas no fim é centavo
  const inteiro = (m ? t.slice(0, m.index) : t).replace(/[.,]/g, '');
  return { n: Number(`${inteiro || 0}.${m ? m[1] : 0}`), decimal: Boolean(m) || /[$€£]/.test(valor) };
}

const BRASILIA = 3 * 3600e3;
export function instante(valor, agora, utc = false) {
  let v = valor;
  if (v && typeof v === 'object') v = v.date ?? v.iso ?? v.$date ?? v.datetime;
  if (v === null || v === undefined || v === '') return null;
  let ms = NaN;
  const t = String(v).trim();
  if (/^\d{10}(\.\d+)?$/.test(t)) ms = Number(t) * 1000;
  else if (/^\d{13}$/.test(t)) ms = Number(t);
  else {
    const br = /^(\d{2})\/(\d{2})\/(\d{4})(?:[ T,]+(\d{2}:\d{2}(?::\d{2})?))?/.exec(t);
    const iso = br ? `${br[3]}-${br[2]}-${br[1]}T${br[4] ?? '12:00'}` : t.replace(' ', 'T');
    if (/(z|[+-]\d{2}:?\d{2})$/i.test(iso) && iso.length > 12) ms = Date.parse(iso);
    else if (/^\d{4}-\d{2}-\d{2}/.test(iso)) {
      ms = Date.parse((iso.length === 10 ? iso + 'T12:00' : iso.slice(0, 19)) + 'Z') + (utc ? 0 : BRASILIA);
      // Sem fuso escrito e "no futuro": é horário de Londres, que o servidor da plataforma usou.
      if (!utc && ms > agora + 5 * 60e3 && ms - BRASILIA <= agora + 5 * 60e3) ms -= BRASILIA;
    }
  }
  return Number.isFinite(ms) && ms > Date.UTC(2015, 0) && ms < agora + 2 * 864e5 ? Math.min(ms, agora) : null;
}

export function metodoDe(texto) {
  const t = palavras(texto);
  if (/\bpix\b|automatic ?pix/.test(t)) return 'pix';
  if (/boleto|billet|bank ?slip|\bslip\b/.test(t)) return 'boleto';
  if (/card|cartao|credit|debit|visa|master|\belo\b|amex|hiper|three ?ds|apple|google|\bcc\b|2 cartoes/.test(t)) return 'cartao';
  return null;
}

const DINHEIRO = {
  bruto: [nomes('fullprice', 'totalprice', 'pricetotal', 'totalamount', 'amounttotal', 'totalvalue', 'valuetotal', 'valortotal', 'totalvalor', 'totalpaid', 'amountpaid', 'paidamount',
    'paidvalue', 'valorpago', 'saleamount', 'salevalue', 'saletotal', 'saleprice', 'vendavalor', 'valorvenda', 'orderamount', 'ordervalue', 'orderprice', 'ordertotal', 'transactionamount',
    'transactionvalue', 'transactiontotal', 'transvalue', 'chargeamount', 'purchaseamount', 'purchaseprice', 'pricevalue', 'amountvalue', 'grossamount', 'grossvalue', 'amountgross', 'valorbruto',
    'totalbruto', 'total', 'amount', 'value', 'valor', 'price', 'preco'),
  /fee|taxa|\.tax|imposto|discount|descont|shipping|frete|installment|parcel|interest|juros|coupon|cupom|refund|affiliat|afiliad|coproduc|commission|comiss|\bnet|\.net|liquid|producer|produtor|seller|balance|saldo|cashback|percent|recurr|recorr|subscri|assinat|original|quantity|session/],
  liquido: [nomes('netamount', 'amountnet', 'netvalue', 'valuenet', 'netprice', 'nettotal', 'totalnet', 'netrevenue', 'netreceived', 'netcommission', 'valorliquido', 'liquido', 'totalliquido', 'mycommission',
    'producercommission', 'usercommission', 'sellercommission', 'commissionamount', 'commissionvalue', 'producernet', 'producervalue', 'produceramount', 'selleramount', 'sellervalue', 'sellernet',
    'valorrecebido', 'amountreceived', 'receivedamount', 'comissaovalor', 'comissaoprodutor', 'comissao', 'commission', 'net'),
  /affiliat|afiliad|coproduc|percent|rate|platform|plataforma|gateway|\.tax|fee|discount|refund|shipping/],
};
const semCent = (nome) => nome.replace(/(in)?(cents?|centavos)$|em(centavos)$/, '');
const EH_DINHEIRO = /(amount|price|value|total|valor|preco|comissao|commission|net|gross|liquido|bruto)$/;

function acharDinheiro(folhas, campo) {
  const [conhecidos, evitar] = DINHEIRO[campo];
  return melhor(folhas, conhecidos, evitar, (v) => quantia(v) !== null, semCent);
}
// Muitas mandam a parte de cada um em lista: [{ type: 'producer', amount: 27.35 }]
function parteDoProdutor(corpo) {
  let achada = null;
  (function andar(o, caminho, nivel) {
    if (achada || !o || typeof o !== 'object' || nivel > 5) return;
    for (const [k, v] of Object.entries(o)) {
      if (Array.isArray(v) && /commiss?ion|comiss|receiver|recebedor|split/.test(normal(k))) {
        const i = v.findIndex((x) => x && typeof x === 'object' && Object.entries(x).some(([c, t]) => /type|tipo|role|source|papel/.test(normal(c)) && /^(producer|produtor|seller|vendedor|owner)$/.test(normal(t))));
        const campo = i === -1 ? null : Object.keys(v[i]).find((c) => /^(total)?(amount|value|valor|total|commission|comissao)$/.test(semCent(normal(c))) && quantia(v[i][c]));
        if (campo) { achada = { caminho: `${caminho}${k}.${i}.${campo}`, norma: `.${normal(k)}.${normal(campo)}`, valor: v[i][campo] }; return; }
      }
      andar(v, `${caminho}${k}.`, nivel + 1);
    }
  })(corpo, '', 0);
  return achada;
}

// ---------- Produtos ----------
const LISTAS = /^(products?|produtos?|items?|itens|orderitems?|lineitems?|cartitems?|bundles?|purchaseitems?|transactionitems?|transitems?)$/;
const nomeItem = (i) => limpar(i?.product?.name ?? i?.produto?.nome ?? i?.product_name ?? i?.productName ?? i?.productTitle ?? i?.name ?? i?.Name ?? i?.title ?? i?.nome ?? i?.titulo ?? i?.description, 160);
function acharItens(corpo, nivel = 0) {
  if (!corpo || typeof corpo !== 'object' || nivel > 4) return null;
  const pares = Object.entries(corpo);
  for (const [k, v] of pares) if (LISTAS.test(normal(k)) && Array.isArray(v) && v.some(nomeItem)) return v;
  for (const [, v] of pares) { const a = Array.isArray(v) ? null : acharItens(v, nivel + 1); if (a) return a; }
  return null;
}
const PRODUTO = nomes('productname', 'producttitle', 'nomeproduto', 'produtonome', 'itemname', 'itemtitle', 'coursename', 'cursonome', 'bundlename', 'offername', 'ofertanome', 'planname', 'planonome');

// ---------- Nomes dos outros campos ----------
const EVENTO = nomes('event', 'evento', 'eventtype', 'eventname', 'webhookeventtype', 'tipoevento', 'topic', 'notificationtype', 'action', 'type');
const SITUACAO = nomes('transactionstatus', 'orderstatus', 'salestatus', 'paymentstatus', 'purchasestatus', 'invoicestatus', 'chargestatus', 'transstatus', 'financialstatus', 'currentstatus',
  'statusvenda', 'vendastatus', 'pedidostatus', 'statuspagamento', 'datastatus', 'status', 'situacao', 'state', 'statusname', 'statusdescription', 'salestatusenumkey', 'salestatusenumdescription');
const PEDIDOS = ['orderid', 'orderhash', 'ordercode', 'ordernumber', 'orderuuid', 'pedidoid', 'idpedido', 'codigopedido', 'pedidocodigo'];
const PEDIDO = nomes(PEDIDOS);
const ID = nomes('transactionid', 'transactionhash', 'transactioncode', 'transactionkey', 'transactiontoken', 'transacaoid', 'idtransacao', 'codigotransacao', 'transkey', 'transcod', 'saleid', 'salecode',
  'salehash', 'saleuuid', 'idvenda', 'vendaid', 'codigovenda', 'vendacodigo', 'purchaseid', 'purchasecode', 'purchasetransaction', ...PEDIDOS, 'invoiceid', 'faturaid', 'chargeid', 'paymentid', 'pagamentoid',
  'paymentcode', 'receipt', 'txid', 'externalid', 'externalreference', 'referenceid', 'refid', 'reference', 'hash', 'uuid', 'code', 'codigo', 'id');
const EVITAR_ID = /product|produto|customer|client|buyer|comprador|payer|pagador|plan|plano|offer|oferta|item|webhook|affiliat|afiliad|producer|produtor|coupon|cupom|card|cartao|store|loja|shop|subscri|assinat|seller|vendedor|user|usuario|tenant|company|empresa|session|sessao|campaign|pixel|tracking|utm|account|address|bank|installment|parcela|courier|^\.event\.id$|^\.eventid$/;
const PESSOA_OU_COISA = /product|produto|customer|client|buyer|comprador|payer|plan|subscri|assinat|user|usuario|store|loja|company|expir|venc|due|limit|birth|nasc|update|refund|chargeback/;
const CRIADA = nomes('createdat', 'created', 'createddate', 'datecreated', 'creationdate', 'createdate', 'orderdate', 'saledate', 'purchasedate', 'transactiondate', 'datacriacao', 'criadoem', 'criadaem', 'datainicio',
  'datacompra', 'datavenda', 'datapedido', 'transcreatedate', 'orderedat', 'startedat', 'timestamp', 'date', 'data');
const PAGA = nomes('paidat', 'payedat', 'approvedat', 'approveddate', 'dateapproved', 'dateofapproval', 'paymentdate', 'paiddate', 'datepaid', 'confirmedat', 'datapagamento', 'dataaprovacao', 'aprovadoem', 'pagoem', 'finishedat');
const METODO = nomes('paymentmethod', 'paymenttype', 'methodpayment', 'formapagamento', 'metodopagamento', 'meiopagamento', 'tipopagamento', 'paymentmethodname', 'paymentform', 'transactionmethod', 'transactionpayment', 'method', 'metodo');
const OFERTA = nomes('offercode', 'offerid', 'offerhash', 'codigooferta', 'ofertaid', 'ofertacodigo');
const NOMES_CLIENTE = nomes('customername', 'clientname', 'buyername', 'compradornome', 'clientenome', 'nomecliente', 'nomecomprador', 'payername', 'contactname', 'customerfullname', 'buyerfullname', 'customerfirstname', 'firstname', 'fullname');
const EMAIL = nomes('customeremail', 'buyeremail', 'clientemail', 'compradoremail', 'clienteemail', 'payeremail', 'contactemail', 'useremail', 'email');
// O resto do que se sabe de quem comprou. "customer_phone", "client_cel" e "buyer.phone" são o mesmo campo: o nome de quem é a pessoa sai antes de comparar.
const semDono = (n) => n.replace(/^(customer|client|cliente|buyer|comprador|payer|contact|billing|lead|user|c?cust)(?=.)/, '').replace(/^(address|endereco)(?=.)/, '');
const PESSOA = {
  telefone: nomes('cellphone', 'mobilephone', 'mobile', 'celular', 'cel', 'whatsapp', 'phonenumber', 'phone', 'telephone', 'telefone', 'phonelocalcode'), ddd: nomes('phoneareacode', 'areacode', 'ddd'), ddi: nomes('phoneextension', 'phonecountrycode', 'ddi'),
  primeiro: nomes('firstname', 'primeironome'), ultimo: nomes('lastname', 'surname', 'sobrenome'), nome: nomes('fullname', 'nomecompleto', 'name', 'nome'),
  cidade: nomes('city', 'cidade'), estado: nomes('stateabbreviation', 'provincecode', 'statecode', 'uf', 'state', 'estado', 'province'), cep: nomes('zipcode', 'cep', 'zip', 'postalcode', 'postcode'), pais: nomes('countrycode', 'countryiso', 'country', 'pais', 'phonecountry'),
  nascimento: nomes('birthdate', 'datebirth', 'dateofbirth', 'birthday', 'datanascimento', 'nascimento', 'dob'), sexo: nomes('gender', 'sexo', 'genero'), ip: nomes('ip', 'ipaddress', 'useripaddress', 'remoteip'), navegador: nomes('useragent', 'browseruseragent'),
};
const comLetra = (v) => /\p{L}{2}/u.test(String(v));
const PARECE = { telefone: (v) => String(v).replace(/\D/g, '').length >= 7, primeiro: comLetra, ultimo: comLetra, nome: comLetra, cidade: comLetra, estado: comLetra, pais: comLetra };
const MOEDA = nomes('currency', 'currencycode', 'moeda', 'currencyvalue', 'currencyenumkey');
const NAO_CLIENTE = /affiliat|afiliad|producer|produtor|commiss?ion|comiss|seller|receiver|support|suporte|store|loja|company|product|webhook|coupon/;
const EH_EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
const EMAIL_DE_TESTE = /@(example|exemplo|teste?)\.(com|com\.br|org|net)$|^teste?@/i;

function ehTeste(folhas, textos) {
  if (textos.some((t) => /\btest(e|s)?\b/.test(palavras(t ?? '')))) return true;
  return folhas.some(({ nome, valor }) => {
    if (/^(istest|test|teste|testmode|sandbox|issandbox|modoteste)$/.test(nome)) return valor === true || /^(1|true|sim|yes)$/i.test(String(valor));
    if (/^(environment|ambiente|mode)$/.test(nome)) return /sandbox|test|homolog/i.test(String(valor));
    return nome === 'livemode' && String(valor) === 'false';
  });
}

// ---------- Quem comprou ----------
// Tudo tem de ser da mesma pessoa: acha o e-mail do comprador e procura o resto no mesmo lugar do aviso. Fora dali, só endereço e aparelho,
// e nunca nos dados de outra gente (afiliado, produtor, quem pagou por outro).
const OUTRA_GENTE = /affiliat|afiliad|producer|produtor|commiss?ion|comiss|seller|vendedor|receiver|support|suporte|store|loja|company|empresa|product|webhook|coupon|partner|payer|pagador|student|aluno|shipping|entrega|recipient|destinat/;
function acharContato(folhas, utms) {
  const doEmail = melhor(folhas, EMAIL, NAO_CLIENTE, (v) => EH_EMAIL.test(v));
  const lugar = doEmail ? doEmail.caminho.slice(0, doEmail.caminho.lastIndexOf('.') + 1) : '';
  const dela = lugar ? folhas.filter((f) => f.caminho.startsWith(lugar)) : [];
  const c = { email: doEmail?.valor ?? null };
  for (const [campo, lista] of Object.entries(PESSOA)) {
    const achado = melhor(dela, lista, null, PARECE[campo], semDono)
      // Aviso sem um bloco só do comprador: "name" solto costuma ser do produto, então o nome precisa dizer de quem é.
      ?? (campo === 'nome' ? (lugar ? null : melhor(folhas, NOMES_CLIENTE, NAO_CLIENTE)) : lugar && !['cidade', 'estado', 'cep', 'pais', 'ip', 'navegador'].includes(campo) ? null : melhor(folhas, lista, OUTRA_GENTE, PARECE[campo], semDono));
    c[campo] = achado?.valor ?? null;
  }
  for (const n of ['fbp', 'fbc', 'fbclid']) c[n] = folhas.find((f) => f.nome === n)?.valor ?? null;
  // Sem o código do clique num campo só dele, ele pode ter vindo no endereço do checkout ou grudado no nome do anúncio.
  c.fbclid ??= folhas.map((f) => /[?&]fbclid=([\w-]+)/.exec(typeof f.valor === 'string' ? f.valor : '')?.[1]).find(Boolean) ?? acharClique(utms);
  return c;
}

// ---------- Leitura ----------
function lerUma(plataforma, dicas, corpo, agora, { mapa, unidade, topico }) {
  if (!corpo || typeof corpo !== 'object') return { ignorar: 'O aviso chegou vazio ou em um formato que não dá para abrir.', tipo: 'erro' };
  const folhas = folhear(corpo);
  const de = {}; // de onde saiu cada informação, para conferir na tela
  const duvidas = new Set();
  const marcar = (campo, valor, onde) => { de[campo] = onde; return valor; };
  const dito = (campo) => { // ensinado na tela ou pela dica da plataforma
    for (const onde of [mapa.campos?.[campo] ?? dicas[campo] ?? []].flat()) {
      if (!onde) continue;
      const v = typeof onde === 'function' ? onde(corpo, topico) : pegar(corpo, onde);
      if (!vazio(v)) return marcar(campo, v, typeof onde === 'string' ? onde : 'regra da plataforma');
    }
    return null;
  };
  const achar = (campo, conhecidos, evitar, serve) => {
    const v = dito(campo);
    if (v !== null && typeof v !== 'object') return v;
    if (dicas[campo] === false) return null;
    const f = melhor(folhas, conhecidos, evitar, serve);
    return f ? marcar(campo, f.valor, f.caminho) : null;
  };
  const traduzir = (texto, tabela) => {
    if (texto === null) return null;
    const ensinada = mapa.situacoes?.[String(texto)];
    if (ensinada) return ensinada;
    const chave = [String(texto), String(texto).toLowerCase(), normal(texto)].find((c) => tabela && c in tabela);
    if (chave !== undefined) return typeof tabela[chave] === 'function' ? tabela[chave](corpo) : tabela[chave];
    return tabela && dicas.so ? 'ignorar' : situacaoDe(texto);
  };

  // Situação
  const evento = limpar(dito('evento') ?? topico ?? achar('evento', EVENTO, EVITAR_EVENTO, (v) => /[a-z]/i.test(v) && String(v).length < 80), 80);
  const estado = limpar(achar('situacao', SITUACAO, EVITAR_SITUACAO, (v) => /[a-z]/i.test(v) && String(v).length < 60), 60);
  const doEvento = OUTRO_ASSUNTO.test(palavras(evento)) && !mapa.situacoes?.[evento] && !(dicas.eventos && normal(evento) in dicas.eventos) ? null : traduzir(evento, dicas.eventos);
  const doEstado = traduzir(estado, dicas.situacoes);
  const teste = ehTeste(folhas, [evento, estado]) || Boolean(dicas.exemplo?.(corpo));
  if (doEvento === 'ignorar' || doEstado === 'ignorar') return { evento: evento ?? estado, ignorar: 'Aviso que não muda a venda.', tipo: 'ignorado', de };
  const ruins = [doEvento, doEstado].filter((s) => ['expirada', 'recusada', 'reembolsada', 'contestada'].includes(s));
  // "Pedido criado" com situação "pago" é cartão aprovado na hora; "pago" com situação "pendente" é campo atrasado. Nos dois, está pago.
  const situacao = ruins.length ? ruins.sort((a, b) => FORCA[b] - FORCA[a])[0] : [doEstado, doEvento].includes('paga') ? 'paga' : doEstado ?? doEvento;

  // Pedido
  const bruta = achar('id', ID, EVITAR_ID, (v) => ['string', 'number'].includes(typeof v) && String(v).length >= 2 && !/^https?:/.test(String(v)));
  const id = limpar(bruta, 120);
  const pai = 'grupo' in dicas || mapa.campos?.grupo ? limpar(dito('grupo'), 120) : limpar(melhor(folhas, PEDIDO, EVITAR_ID)?.valor, 120);

  // Dinheiro
  let valorBruto = dito('bruto');
  let nomeBruto = de.bruto;
  if (valorBruto === null || quantia(valorBruto) === null) {
    const f = acharDinheiro(folhas, 'bruto');
    valorBruto = f ? marcar('bruto', f.valor, f.caminho) : null;
    nomeBruto = f?.caminho;
  }
  let valorLiquido = dito('liquido');
  if ((valorLiquido === null || quantia(valorLiquido) === null) && !('liquido' in dicas && dicas.conferido)) {
    const f = parteDoProdutor(corpo) ?? acharDinheiro(folhas, 'liquido');
    valorLiquido = f ? marcar('liquido', f.valor, f.caminho) : null;
  }
  const temDecimal = folhas.some((f) => EH_DINHEIRO.test(f.nome) && quantia(f.valor)?.decimal);
  const emCentavos = (valor, nome) => {
    const q = quantia(valor);
    if (!q) return null;
    const pelaPista = /cent(s|avos)?$/i.test(nome ?? '') ? 'centavos' : dicas.unidade;
    const un = unidade ?? pelaPista;
    if (un === 'centavos') return q.decimal ? Math.round(q.n * 100) : Math.round(q.n);
    if (un === 'reais' || q.decimal || temDecimal) return Math.round(q.n * 100);
    // Número inteiro e nenhuma pista. 1990 deve ser R$ 19,90; 97 deve ser R$ 97. Fica marcado para você confirmar.
    if (q.n) duvidas.add('valor');
    return q.n >= 500 ? Math.round(q.n) : Math.round(q.n * 100);
  };
  const lista = dito('itens');
  const itens = (Array.isArray(lista) ? lista : 'itens' in dicas && dicas.conferido ? [] : dito('produto') ? [] : acharItens(corpo) ?? []).slice(0, 30).filter(nomeItem).map((i) => {
    const alvo = i.produto && typeof i.produto === 'object' ? i.produto : i;
    const campo = ['priceInCents', 'price', 'amount', 'total', 'value', 'unit_price', 'valor', 'preco', 'accountAmount'].find((c) => quantia(alvo[c]?.value ?? alvo[c]) !== null);
    return { nome: nomeItem(i), valor: campo ? emCentavos(alvo[campo]?.value ?? alvo[campo], campo) ?? 0 : 0 };
  });
  let bruto = valorBruto === null ? itens.reduce((s, i) => s + i.valor, 0) : emCentavos(valorBruto, nomeBruto);
  let liquido = valorLiquido === null ? null : emCentavos(valorLiquido, de.liquido);
  if (liquido === 0 || (liquido !== null && bruto && liquido > bruto * 1.5)) { liquido = null; delete de.liquido; } // zerado no reembolso ou campo que não é a sua parte
  bruto ??= liquido ?? 0;

  if (!itens.length) {
    const nome = limpar(achar('produto', PRODUTO, null, (v) => typeof v !== 'object'), 160);
    if (nome) itens.push({ nome, valor: bruto });
  }

  const pareceVenda = id && bruto > 0;
  if (!situacao) {
    const outroAssunto = OUTRO_ASSUNTO.test(palavras(evento));
    if (pareceVenda && (estado || evento) && !outroAssunto) return { evento: evento ?? estado, ignorar: `Não conheço a situação "${estado ?? evento}". Me diga o que ela significa.`, tipo: 'duvida', duvidas: ['situacao'], de, estado: estado ?? evento };
    // Formato que só leio pelo nome dos campos: melhor perguntar do que deixar uma venda passar em silêncio.
    const cabeVenda = folhas.length >= 4 && folhas.some((f) => quantia(f.valor)?.n > 0);
    if (!dicas.conferido && !dicas.so && !Object.keys(mapa.campos ?? {}).length && !outroAssunto && (pareceVenda || cabeVenda)) return { evento: evento ?? estado, ignorar: 'Não entendi este aviso. Se ele é de venda, aponte os campos.', tipo: 'duvida', duvidas: ['formato'], de, estado };
    return { evento, ignorar: 'Aviso que não é de venda.', tipo: 'ignorado', de };
  }
  if (!id) return { evento: evento ?? estado, ignorar: 'Não achei o código do pedido neste aviso.', tipo: 'duvida', duvidas: ['id'], de };
  if (!bruto && situacao === 'paga') duvidas.add('valor');

  // Origem, datas e o resto
  const utms = acharUtms(folhas);
  const data = (campo, conhecidos) => {
    const v = dito(campo);
    const certa = v === null ? null : instante(v, agora, dicas.utc);
    if (certa) return certa;
    const f = melhor(folhas, conhecidos, PESSOA_OU_COISA, (x) => instante(x, agora, dicas.utc) !== null);
    return f ? instante(marcar(campo, f.valor, f.caminho), agora, dicas.utc) : null;
  };
  const paga = data('paga', PAGA);
  const metodo = dito('metodo');
  const metodoAchado = dicas.metodos?.[metodo] ?? metodoDe(metodo) ?? metodoDe(melhor(folhas, METODO, /history/, (v) => metodoDe(v))?.valor) ?? metodoDe(evento) ?? metodoDe(estado);
  const oferta = limpar(achar('oferta', OFERTA), 60);
  const link = folhas.find((f) => typeof f.valor === 'string' && /^https?:.*[?&]offer=/.test(f.valor));
  const contato = acharContato(folhas, utms);

  return {
    evento: evento ?? estado, tipo: teste || EMAIL_DE_TESTE.test(contato.email ?? '') ? 'teste' : 'venda', duvidas: [...duvidas], de,
    venda: {
      id, pai: pai && pai !== id ? pai : null, situacao, bruto, liquido,
      criada_em: data('criada', CRIADA) ?? paga ?? agora, paga_em: situacao === 'paga' ? paga ?? agora : paga,
      metodo: metodoAchado ?? limpar(metodo, 30), moeda: (limpar(achar('moeda', MOEDA, /commiss?ion|comiss|affiliat/, (v) => /^[a-z]{3}$/i.test(v)), 3) ?? 'BRL').toUpperCase(),
      oferta: oferta && !/^https?:/.test(oferta) ? oferta : limpar(new URLSearchParams(link?.valor.split('?')[1] ?? '').get('offer'), 60),
      produto: itens[0]?.nome ?? null, itens, cliente: limpar(achar('cliente', NOMES_CLIENTE, NAO_CLIENTE, (v) => typeof v === 'string'), 80),
      utms, visitante: acharVisitante(utms, folhas), ...origem(utms),
    },
    contato, // só passa pela memória, para o pixel: o que fica guardado é cifrado (pessoa.js)
  };
}

// Um aviso pode trazer vários pedidos de uma vez.
export function lerAviso(plataforma, corpo, agora, { mapa = {}, unidade = null, topico = null } = {}) {
  const dicas = DICAS[plataforma] ?? {};
  let c = corpo;
  if (dicas.dentro && typeof c?.[dicas.dentro] === 'string') { try { c = JSON.parse(c[dicas.dentro]); } catch { /* fica o aviso como veio */ } }
  const varios = dicas.lista && Array.isArray(c?.[dicas.lista]) ? c[dicas.lista].map((x) => ({ ...c, [dicas.lista]: x })) : Array.isArray(c) ? c : [c];
  return (varios.length ? varios : [null]).slice(0, 30).map((x) => lerUma(plataforma, dicas, x, agora, { mapa, unidade, topico }));
}

// ---------- Cópia para conferência ----------
// Guarda o aviso sem os dados pessoais do comprador.
const PESSOAL = /mail|phone|telefone|celular|whats|\bcpf|cnpj|document|identification|address|endereco|street|logradouro|bairro|neighborhood|complement|\bzip|\bcep$|postal|postcode|token|secret|signature|api_?key|chave_unica|hottok|authentication|holder|qr_?code|barcode|linha_digitavel|copia|pix_?(code|codigo|key|url|emv)|^pix$|pixinformation|^(client_?)?ip$|clientip|user_?agent|navegador|birth|nascimento|\bfbp$|\bfbc$|fbclid|^(client|customer|buyer|comprador|cliente|payer|pagador|student|aluno|contact|contato|shopper|billing|shipping|user|card|cookies|bank)$|^(first|last|full|sur|customer|client|buyer|cliente|comprador|payer)_?(name|nome)$|nome_?(cliente|comprador)|^c?cust/i;
const VALOR_PESSOAL = /@|%40|^\+?55\d{10,11}$|^\d{3}\.\d{3}\.\d{3}-\d{2}$|^\(\d{2}\)\s?9?\d{4}-?\d{4}$/;
export function semDadosPessoais(valor, nivel = 0) {
  if (typeof valor === 'string') return VALOR_PESSOAL.test(valor) ? '[oculto]' : valor.slice(0, 600);
  if (!valor || typeof valor !== 'object') return valor;
  if (nivel > 9) return '[fundo demais]';
  if (Array.isArray(valor)) return valor.slice(0, 30).map((v) => semDadosPessoais(v, nivel + 1));
  return Object.fromEntries(Object.entries(valor).map(([k, v]) => {
    if (vazio(v) || typeof v === 'boolean' || !PESSOAL.test(k)) return [k, semDadosPessoais(v, nivel + 1)];
    return [k, '[oculto]'];
  }));
}
