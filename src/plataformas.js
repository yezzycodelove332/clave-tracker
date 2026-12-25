// Plataformas de venda aceitas e onde fica cada informação no aviso de cada uma.
// Quem não tem dica aqui é lida pelo nome dos campos (leitor.js). Caminho: a.b, a.0.b ou lista[campo=valor].b
import { normal } from './texto.js';

const LISTA = `Wiven, Zuptos, Cakto, Kiwify, Hotmart, Kirvano, Ticto, Hubla, PerfectPay, Eduzz, Monetizze, Braip, Yampi, Cartpanda, Shopify,
Appmax, PayT, Paradise, Paradise Multi, Greenn, Lastlink, Guru, Vega, TriboPay, IronPay, Lowify, TILIM, Wiapy, Leona, Logzz, Stripe, WooCommerce,
NuvemShop, ClickBank, Digistore, BuyGoods, JVZoo, Maxweb, Everflow, Systeme, Doppus, Adoorei, Pepper, MundPay, Disrupty, Frendz, InvictusPay,
NitroPagamentos, GoatPay, Hebreus, IExperience, PagTrust, FortPay, CinqPay, SharkPays, Zouti, Pantherfy, StrivPay, AtomoPay, AllPay, BullPay,
OctusPay, Zippify, Masterfy, InovaPag, SoutPay, WolfPay, SigmaPagamentos, Nexopayt, WeGate, Unicornify, Allpes, VittaPay, FluxionPay, NezzyPay,
PMHMPay, TrivexPay, GatPay, BearPay, AmandisPay, Orbita, DigiPag, AlphaPay, AssetPay, BrGateway, Creedx, Hotfy, KlivoPay, Plumify, PrimeGate,
Wise2Pay, VisionPay, SharkBytePay, SigmaPay, ZeroOnePay, Traxon, Bloo, KitePay, Ativopay, B4you, Risepay, Urus, Flashpay, DigitalMart, Exattus,
LunarCash, YouShop, BlackPay, VenuzPay, LunaCheckout, FullSale, BullsPay, Moodi, NikaPay, GhostsPay, KeedPay, Salduu, ViperPay, Sunize, Assiny,
UnicoPag, ImperialPay, Zedy, Sinix, Voomp, Ombrelone, PushinPay, Genesys, OnProfit, SacaPay, Cloudfy, Kuenha, NinjaPay, Xgrow, ggCheckout,
PanteraCheckout, NublaPay, Cartly, Pagah, Pagsafe, Nomadfy, Sync, LPQV, Auryon369, FirePay, Hyppe, Seedpay, Membriz, Cerefy, PagAmerican,
AfiliaxPay, Kambafy, Aprovei, ZuckPay, XynonPay, Kavoo, Fruitfy, Cooud, ClickPay, OrlaCheckout, TukanoPay, Corvex, Ereemby, Naut, MaisFy,
SillientPay, VaultVision, VeltrixPay, VitraPay, FendaPay, KairosWay, DigitalGoat`;

const primeira = (c, lista) => (Array.isArray(c) ? c : []).find(lista);

// conferido: formato visto na documentação oficial. unidade: em que o valor chega.
// eventos e situacoes traduzem os códigos que não se entendem pelo nome; null manda olhar a outra pista.
// exemplo: como reconhecer o pedido de mentira que o botão de testar da plataforma manda.
export const DICAS = {
  wiven: {
    conferido: true, unidade: 'reais', evento: 'event', situacao: 'transaction.status', id: ['transaction.id', 'transactionId'],
    bruto: 'transaction.amount', liquido: ['transaction.commissionAmount', 'transaction.netAmount'], metodo: 'transaction.paymentMethod',
    criada: 'transaction.createdAt', paga: 'transaction.payedAt', moeda: 'transaction.currency', oferta: 'offerCode', itens: 'orderItems', cliente: 'client.name',
    exemplo: (c) => /\bmock\b/i.test(String(c.orderId ?? '')) || /^https?:\/\/[\w-]+\.teste\.com\//i.test(String(c.orderUrl ?? '')),
  },
  cakto: {
    conferido: true, unidade: 'reais', lista: 'data', evento: 'event', situacao: 'data.status', id: ['data.refId', 'data.id'],
    grupo: (c) => (c.data?.offer_type === 'orderbump' ? c.data.parent_order : null), bruto: ['data.amount', 'data.baseAmount'],
    liquido: 'data.commissions[type=producer].totalAmount', metodo: 'data.paymentMethod', criada: 'data.createdAt', paga: 'data.paidAt',
    moeda: 'data.currency', oferta: 'data.offer.id', produto: 'data.product.name', cliente: 'data.customer.name',
  },
  kiwify: {
    conferido: true, unidade: 'centavos', evento: 'webhook_event_type', situacao: 'order_status', id: 'order_id', bruto: 'Commissions.charge_amount',
    liquido: 'Commissions.my_commission', metodo: 'payment_method', criada: 'created_at', paga: 'approved_date', moeda: 'Commissions.currency',
    produto: 'Product.product_name', cliente: 'Customer.full_name', assinatura: 'kiwify',
  },
  hubla: {
    conferido: true, unidade: 'centavos', evento: 'type', situacao: 'event.invoice.status', id: 'event.invoice.id', bruto: 'event.invoice.amount.totalCents',
    liquido: 'event.invoice.receivers[role=seller].totalCents', metodo: 'event.invoice.paymentMethod', criada: ['event.invoice.createdAt', 'event.invoice.saleDate'],
    paga: (c) => primeira(c.event?.invoice?.statusAt, (s) => s?.status === 'paid')?.when, moeda: 'event.invoice.currency',
    produto: ['event.product.name', 'event.products.0.name'], cliente: 'event.invoice.payer.firstName',
  },
  yampi: {
    conferido: true, unidade: 'reais', evento: 'event', situacao: ['resource.status.data.alias', 'resource.status.alias'], id: 'resource.id',
    bruto: 'resource.value_total', metodo: 'resource.payments.0.alias', criada: 'resource.created_at', itens: 'resource.items.data', cliente: 'resource.customer.data.name',
    // aviso de envio e entrega não muda o pagamento
    situacoes: { invoiced: null, ready_for_shipping: null, on_carriage: null, handling_products: null, shipment_exception: null, delivered: null },
  },
  eduzz: {
    conferido: true, unidade: 'reais', evento: 'event', situacao: 'data.status', id: 'data.id',
    grupo: (c) => (c.data?.orderBump?.has && !c.data.orderBump.isMainSale ? c.data.orderBump.mainSaleId : null),
    bruto: ['data.paid.value', 'data.price.value'], metodo: ['data.payment.method', 'data.paymentMethod'], criada: 'data.createdAt', paga: 'data.paidAt',
    moeda: 'data.price.currency', itens: 'data.items', cliente: 'data.buyer.name', oferta: 'data.offer.name',
  },
  appmax: {
    conferido: true, unidade: 'reais', evento: 'event', situacao: 'data.status', id: 'data.id', bruto: 'data.total', metodo: 'data.payment_type',
    criada: 'data.created_at', paga: 'data.paid_at', itens: 'data.bundles', cliente: 'data.customer.firstname',
  },
  paradise: {
    conferido: true, unidade: 'centavos', situacao: 'status', id: 'transaction_id', bruto: 'amount', metodo: 'payment_method', criada: ['created_at', 'timestamp'],
    produto: 'product.name', oferta: 'product.hash', cliente: 'customer.name',
  },
  perfectpay: {
    conferido: true, unidade: 'reais', evento: false, situacao: 'sale_status_enum', id: 'code', bruto: 'sale_amount',
    liquido: 'commission[affiliation_type_enum=1].commission_amount', metodo: ['payment_type_enum_key', 'payment_type_enum'], criada: 'date_created',
    paga: 'date_approved', moeda: 'currency_enum_key', oferta: 'plan.code', produto: 'product.name', cliente: 'customer.full_name', metodos: { 1: 'cartao', 2: 'boleto', 7: 'pix' },
    situacoes: { 1: 'pendente', 2: 'paga', 3: 'pendente', 4: 'contestada', 5: 'recusada', 6: 'recusada', 7: 'reembolsada', 8: 'paga', 9: 'contestada',
      10: 'paga', 11: 'recusada', 12: 'ignorar', 13: 'expirada', 15: 'ignorar', 16: 'pendente', 17: 'contestada', 18: 'reembolsada', 19: 'reembolsada', 20: 'ignorar' },
  },
  monetizze: {
    conferido: true, unidade: 'reais', dentro: 'json', evento: 'tipoEvento.codigo', situacao: ['codigo_status', 'venda.status'], id: ['venda.codigo', 'codigo_venda'],
    bruto: 'venda.valor', liquido: ['comissoes[tipo_comissao=Produtor].valor', 'venda.valorRecebido'], metodo: 'venda.formaPagamento', criada: 'venda.dataInicio',
    paga: 'venda.dataFinalizada', moeda: 'venda.moeda', produto: 'produto.nome', oferta: 'plano.codigo', cliente: 'comprador.nome',
    eventos: { 1: 'pendente', 2: 'paga', 3: 'recusada', 4: 'reembolsada', 5: 'recusada', 6: 'paga', 7: 'ignorar' },
    situacoes: { 1: 'pendente', 2: 'paga', 3: 'recusada', 4: 'reembolsada', 5: 'recusada', 6: 'paga' },
  },

  // Daqui para baixo o formato é conhecido, mas só a primeira venda de verdade confirma.
  hotmart: {
    unidade: 'reais', evento: 'event', situacao: 'data.purchase.status', id: 'data.purchase.transaction', grupo: 'data.purchase.order_bump.parent_purchase_transaction',
    bruto: ['data.purchase.full_price.value', 'data.purchase.price.value'], liquido: 'data.commissions[source=PRODUCER].value', metodo: 'data.purchase.payment.type',
    criada: ['data.purchase.order_date', 'creation_date'], paga: 'data.purchase.approved_date', moeda: 'data.purchase.price.currency_value',
    oferta: 'data.purchase.offer.code', produto: 'data.product.name', cliente: 'data.buyer.name',
  },
  kirvano: {
    unidade: 'reais', evento: 'event', situacao: 'status', id: 'sale_id', bruto: 'total_price', liquido: 'fiscal.net_value', metodo: ['payment_method', 'payment.method'],
    criada: 'created_at', paga: 'payment.finished_at', itens: 'products', oferta: 'products.0.offer_id', cliente: 'customer.name',
  },
  ticto: {
    unidade: 'centavos', evento: false, situacao: 'status', id: ['order.transaction_hash', 'order.hash', 'order.id'], grupo: 'order.hash', bruto: 'order.paid_amount',
    liquido: 'producer.cms', metodo: 'payment_method', criada: 'order.order_date', oferta: ['item.offer_code', 'item.offer_id'], produto: 'item.product_name', cliente: 'customer.name',
  },
  payt: { // no cancelamento, o motivo verdadeiro está no pagamento
    unidade: 'centavos', evento: false, situacao: ['transaction.payment_status', 'status'], id: 'transaction_id', bruto: 'transaction.total_price',
    liquido: 'commission[type=producer].amount', metodo: 'transaction.payment_method', criada: ['transaction.created_at', 'started_at'], paga: 'transaction.paid_at',
    produto: 'product.name', oferta: 'link.url', cliente: 'customer.name',
  },
  braip: {
    unidade: 'centavos', evento: false, situacao: 'trans_status_code', id: 'trans_key', bruto: ['trans_total_value', 'trans_value'], metodo: 'trans_payment',
    criada: 'trans_createdate', paga: 'trans_updatedate', produto: 'product_name', cliente: 'client_name', metodos: { 1: 'boleto', 2: 'cartao', 5: 'pix' },
    situacoes: { 1: 'pendente', 2: 'paga', 3: 'recusada', 4: 'contestada', 5: 'reembolsada', 6: 'pendente', 7: 'ignorar', 8: 'pendente', 10: 'expirada' },
  },
  greenn: {
    unidade: 'reais', evento: false, situacao: ['currentStatus', 'sale.status'], id: 'sale.id', bruto: 'sale.amount', metodo: 'sale.method', criada: 'sale.created_at',
    produto: 'product.name', cliente: 'client.name',
  },
  guru: {
    unidade: 'reais', evento: false, situacao: 'status', id: 'id', bruto: ['payment.total', 'payment.gross'], liquido: 'payment.net', metodo: 'payment.method',
    criada: ['dates.ordered_at', 'dates.created_at'], paga: 'dates.confirmed_at', moeda: 'payment.currency', produto: 'product.name', oferta: 'product.offer.id', cliente: 'contact.name',
  },
  doppus: {
    unidade: 'centavos', evento: false, situacao: 'status.code', id: 'transaction.code', bruto: 'transaction.total', metodo: 'transaction.payment_type',
    criada: 'transaction.registration_date', itens: 'items', cliente: 'customer.name',
  },
  lastlink: {
    unidade: 'reais', evento: 'Event', situacao: false, id: 'Data.Purchase.PaymentId', bruto: 'Data.Purchase.Price.Value', metodo: 'Data.Purchase.Payment.PaymentMethod',
    criada: 'CreatedAt', itens: 'Data.Products', cliente: 'Data.Buyer.Name',
    eventos: { purchaserequestconfirmed: 'pendente', purchaseorderconfirmed: 'paga', recurrentpayment: 'paga', purchaserequestcanceled: 'recusada',
      purchaserequestexpired: 'expirada', paymentrefund: 'reembolsada', paymentchargeback: 'contestada', refundrequested: 'ignorar', refundperiodover: 'ignorar' },
  },
  shopify: {
    porLoja: true, unidade: 'reais', evento: false, situacao: (c) => (c.cancelled_at && c.financial_status !== 'refunded' ? 'cancelled' : c.financial_status), id: 'id',
    bruto: 'total_price', metodo: 'payment_gateway_names.0', criada: 'created_at', paga: 'processed_at', moeda: 'currency', itens: 'line_items',
    situacoes: { authorized: 'pendente', partially_paid: 'pendente', partially_refunded: 'ignorar' },
  },
  woocommerce: {
    porLoja: true, unidade: 'reais', evento: false, situacao: 'status', id: 'id', bruto: 'total', metodo: ['payment_method_title', 'payment_method'], utc: true,
    criada: 'date_created_gmt', paga: 'date_paid_gmt', moeda: 'currency', itens: 'line_items', cliente: 'billing.first_name', situacoes: { processing: 'paga', 'on-hold': 'pendente' },
  },
  stripe: { // só estes eventos: os outros repetem a mesma venda
    unidade: 'centavos', evento: 'type', situacao: 'data.object.payment_status', id: ['data.object.payment_intent', 'data.object.id'],
    bruto: ['data.object.amount_total', 'data.object.amount'], metodo: 'data.object.payment_method_types.0', criada: 'data.object.created', moeda: 'data.object.currency',
    so: true, eventos: { checkoutsessioncompleted: null, checkoutsessionasyncpaymentsucceeded: 'paga', checkoutsessionasyncpaymentfailed: 'recusada',
      chargerefunded: (c) => (c.data?.object?.refunded === false ? 'ignorar' : 'reembolsada'), chargedisputecreated: 'contestada' },
  },
  digistore: {
    unidade: 'reais', evento: ['event', 'event_name'], situacao: false, id: 'order_id', bruto: ['amount_brutto', 'transaction_amount'], liquido: ['amount_vendor', 'amount_netto'],
    metodo: 'pay_method', criada: 'order_date_time', moeda: ['currency', 'transaction_currency'], produto: 'product_name', resposta: 'OK', so: true,
    eventos: { onpayment: 'paga', onrefund: 'reembolsada', onchargeback: 'contestada', onpaymentmissed: 'recusada', paymentdenial: 'recusada' },
  },
  clickbank: {
    cifrado: true, unidade: 'reais', evento: 'transactionType', situacao: false, id: 'receipt', bruto: 'totalOrderAmount', liquido: 'totalAccountAmount', metodo: 'paymentMethod',
    criada: 'transactionTime', moeda: 'currency', itens: 'lineItems', so: true, eventos: { sale: 'paga', bill: 'paga', rfnd: 'reembolsada', cgbk: 'contestada', insf: 'recusada' },
  },
  jvzoo: {
    unidade: 'centavos', evento: 'ctransaction', situacao: false, id: 'ctransreceipt', bruto: 'ctransamount', metodo: 'ctranspaymentmethod', criada: 'ctranstime',
    moeda: () => 'USD', produto: 'cprodtitle', so: true, eventos: { sale: 'paga', bill: 'paga', rfnd: 'reembolsada', cgbk: 'contestada', insf: 'recusada' },
  },
  buygoods: {
    unidade: 'reais', evento: ['action', 'event'], situacao: false, id: ['orderid', 'order_id'], moeda: (c) => c.currency ?? 'USD',
    eventos: { neworder: 'paga', refund: 'reembolsada', chargeback: 'contestada' },
  },
  systeme: {
    evento: false, situacao: (c, topico) => topico, id: 'order.id', bruto: ['order.totalPrice', 'pricePlan.amount'], criada: 'order.createdAt', moeda: 'pricePlan.currency',
    produto: ['pricePlan.name', 'funnelStep.name'], metodo: () => 'cartao', situacoes: { salenew: 'paga', salecanceled: 'reembolsada' },
  },
  pushinpay: { unidade: 'centavos', situacao: 'status', id: 'id', bruto: 'value', metodo: () => 'pix' },
  // Quem monta o próprio checkout pode mandar neste formato, com o código no cabeçalho x-api-token.
  api: {
    conferido: true, unidade: 'centavos', utc: true, evento: false, situacao: 'status', id: 'orderId', bruto: ['commission.totalPriceInCents', 'totalPriceInCents'],
    liquido: 'commission.userCommissionInCents', metodo: 'paymentMethod', criada: 'createdAt', paga: 'approvedDate', moeda: 'commission.currency', itens: 'products', cliente: 'customer.name',
  },
  outra: { porLoja: true },
};
DICAS.paradisemulti = DICAS.paradise;

export const PLATAFORMAS = [
  ...LISTA.split(',').map((n) => n.trim()).map((nome) => ({ id: normal(nome), nome })),
  { id: 'api', nome: 'API (formato de pedidos)' }, { id: 'outra', nome: 'Outra plataforma' },
].map((p) => ({ ...p, por_loja: p.id !== 'outra' && Boolean(DICAS[p.id]?.porLoja), formato: DICAS[p.id]?.conferido ? 'conferido' : DICAS[p.id] && p.id !== 'outra' ? 'conhecido' : 'automatico' }));

const POR_ID = new Map(PLATAFORMAS.map((p) => [p.id, p]));
export const existe = (id) => POR_ID.has(id);
export const nomeDa = (id) => POR_ID.get(id)?.nome ?? id;
