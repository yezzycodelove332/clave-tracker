# Como funciona por dentro

Para quem vai mudar o código. JavaScript puro, sem framework e sem etapa de montagem: o que está em `src/` e `public/` é o que vai para o ar.

## O caminho dos dados

```text
anúncio com UTM → página com t.js → checkout → webhook → banco → painel
                       │                                  ↑
                       └── visita e ida ao checkout ──────┤
Meta Ads ── gasto, nomes e orçamento, a cada minuto ──────┘
```

Um programa só na Cloudflare (Worker) atende tudo: os arquivos do painel, a API, os webhooks, os eventos da página e a rotina de cada minuto. O banco é o D1, que é SQLite. No computador, `local-banco.mjs` imita o D1 com o SQLite do Node, e o mesmo código roda nos dois.

## Peças

| Onde | O quê |
|---|---|
| `src/worker.js` | Entrada na Cloudflare e rotina de cada minuto |
| `src/app.js` | A porta. Público: `/e` (página), `/w/<código>` (webhook), `/api-credentials/orders` (API de vendas). Com senha: `/api/*` |
| `src/banco.js` | Tabelas, mudanças de tabela e as funções que juntam consultas |
| `src/acesso.js`, `src/cofre.js` | Senha, sessão e a cifra dos acessos guardados |
| `src/webhooks.js` → `src/leitor.js` + `src/plataformas.js` → `src/vendas.js` | Aviso recebido, lido e guardado |
| `src/pagina.js`, `src/site.js`, `public/t.js` | Script da página, de qual oferta ela é, o que conta como IC e a conferência da aba Testes |
| `src/painel.js`, `src/dinheiro.js` | As contas das telas; imposto, taxa, custo e despesa |
| `src/dashboards.js` | De quem é cada campanha, produto e venda |
| `src/perfis.js`, `src/meta.js` | Quem dá acesso às contas; leitura da Meta |
| `src/agir.js` | O único que muda algo na Meta |
| `src/regras.js`, `src/avisar.js` | Regras automáticas; avisos no celular |
| `src/pixel.js`, `src/pessoa.js`, `src/envio.js`, `src/conferir.js` | Pixel pelo servidor |
| `src/tarefas.js` | O que atualizar em cada minuto e a limpeza da madrugada |
| `public/` | Painel: `nucleo.js` (estado e API), `app.js` (menu e filtros), `base.js` (peças), `telas/` |
| `instalar.mjs`, `nuvem.mjs`, `guardados.mjs` | Instalador e o que fica no computador |
| `local.mjs`, `exemplo.mjs` | Painel no computador e os dados inventados |

## Regras de conta

- Dinheiro em centavos de real; porcentagem em fração; dia e hora fixos em UTC−3. A venda conta no dia em que o pedido foi criado.
- Líquido da venda = o que o checkout diz que a pessoa recebe, menos imposto, taxas e custo do produto. Custo do anúncio = gasto + imposto da conta de anúncio.
- Lucro = líquido − custo do anúncio − despesas. Margem = lucro ÷ líquido. ROAS = líquido ÷ custo do anúncio. CPA = custo do anúncio ÷ aprovadas. ARPU = líquido ÷ aprovadas.
- Funil: cliques no link e visitas vêm da Meta; o IC, da página. A escolha do IC é em um lugar só, `anuncios()` em `src/painel.js`, por campanha e por dia: vale o número da Meta quando ela viu mais que o dobro do nosso (mais 2), sinal de que o script não estava na página o dia todo, e antes do primeiro dia dele. As outras contas ficam em `visitas_pagina`, em que o mesmo clique vale uma vez só, e `ic_meta`. Pendentes incluem expiradas.
- Visita = um clique no anúncio que abriu a página (`eventos.clique`): recarregar ou voltar não soma. IC = pessoa que foi ao checkout, uma vez por dia e anúncio.
- Conversão de body (`corpo`) = vendas ÷ quem viu 75% do vídeo. O total divide as somas.
- Order bump que chega como pedido separado soma dinheiro, mas é uma compra só (`grupo`).
- Upsell que chega como pedido novo, sem dizer de qual compra saiu: entra no mesmo `grupo` quando é a mesma pessoa (código do e-mail ou telefone em `vendas.comprador`, apagado depois de 3 dias), na mesma plataforma, outro produto, até 2 horas depois de pagar a primeira. Outro nome, outra campanha ou outra dashboard não junta. Sem origem própria, herda a da compra principal.
- Venda sem anúncio: em Vendas, "Sem anúncio", dá para ver a UTM e ligar a uma campanha, conjunto ou anúncio, escolhendo ou colando o ID. Dia importado já dividido por campanha não aceita, porque contaria duas vezes.
- Botão Atualizar: lê o gasto de todas as contas ao mesmo tempo e libera; campanhas e gasto por hora terminam por trás. Tocar no botão da tela em que você já está faz o mesmo.
- Os números só mudam quando a pessoa clica em Atualizar ou toca na tela em que já está. Trocar de tela mostra o que está guardado e não lê a Meta. Por trás, a rotina do servidor lê a Meta nos prazos de `PRAZOS`, em `src/tarefas.js`. Nem o clique relê o que acabou de ser lido (`PISO`): cliques seguidos batem no limite da Meta, e aí ela não responde por uns minutos.
- Avisos por dashboard (`dashboards`, nas preferências de `src/avisar.js`): nulo é todas, com as que ainda vão ser criadas. Um aviso por venda, sempre.
- Aviso fechado no × some por 30 dias naquele aparelho; o que é problema volta no dia seguinte.
- Dólar: cotação oficial do Banco Central. Ele recusa pedido que sai da Cloudflare, então lá ela vem pela BrasilAPI, e a de hoje pelo Banco Central Europeu (frankfurter.dev). No dia seguinte a oficial passa por cima.
- Orçamento e lance ficam no banco na moeda da conta. Tela e regras só falam em real: a conversão é feita na leitura e desfeita no envio.

## De quem é cada coisa

- **Campanha:** é da dashboard que tem a conta e a palavra no nome. Sem palavra, a conta inteira.
- **Venda:** vale a dashboard do webhook, senão a da campanha, senão a do produto. Sem nenhuma, conta só na Geral.
- **Origem da venda** (`via`): `utm`; `clique` (o checkout devolveu o código do visitante, no `sck`); `provavel` (um único visitante possível em 30 minutos, e nunca vai para o pixel); `manual`.
- **Integrações por dashboard:** o perfil do Facebook é guardado uma vez e ligado às dashboards que o usam (`dashboards.perfis`). Webhook e pixel levam `dash_id`; vazio quer dizer que servem a todas. Pixel sem oferta só existe enquanto não há dashboard.

## Página de vendas

- **De quem é a página:** quem diz é o código do script (`t.js?c=…`). Cada dashboard tem o seu (`dashboards.codigo`) e a Geral também (`codigo_geral`, em `ajustes`). Com o da Geral, a oferta sai do anúncio de cada visita. Script sem código é o modelo antigo, reconhecido pelo endereço.
- **Endereços:** entram em `sites` sozinhos, na primeira visita. Bloqueado (`fora`), nada que venha dele conta. Página aberta em `localhost` só vale no teste.
- **IC:** o automático conta quem sai mesmo para um endereço de checkout. A regra da oferta (`dashboards.ic`) troca por texto, link ou classe, e chega à página na resposta da visita.
- **UTM no checkout:** entra no link na hora do toque, também no endereço escrito em `onclick`, em `window.open` e, no Chrome, no botão que vai por código. No iPhone, botão por código sem link precisa de `claveTracker.ir(link)`.

## Vendas

- O leitor conhece o formato de cada plataforma por três níveis: conferido na documentação oficial, conhecido (a primeira venda confirma) e automático (pelo nome dos campos). O que não dá para entender fica em Webhooks para conferir; nada é chutado.
- O aviso bruto fica 15 dias e pode ser relido.
- Teste nunca vira venda nem passa pelo pixel: e-mail de teste, webhook em modo teste ou o pedido de mentira do botão de testar.
- O "recebido" (200) só sai depois de a venda estar guardada.

Plataforma nova: entra na lista de `src/plataformas.js`. Se ela tem formato próprio, diga os campos em `DICAS` e guarde um aviso de exemplo, com gente inventada, em `test/avisos/`.

## Perfis da Meta

- O botão sorteia um código, manda para o Facebook e confere o mesmo código na volta. Ele vale 10 minutos e uma vez. Sem a chave do app, a entrada usa PKCE.
- Com a chave guardada, o acesso é trocado pelo longo, de uns 60 dias. Sem ela, um acesso de menos de 7 dias não é guardado e o painel pede a chave. A mesma pessoa de novo renova o perfil, em vez de criar outro.
- Conta que o acesso principal também lê (`contas.permanente`, conferido sozinho) passa para ele quando o acesso do perfil vence ou cai. Acesso principal de usuário do sistema não vence.
- Acesso e chave do app ficam cifrados com `SEGREDO`, que é da instalação. Nunca voltam para a tela.
- `META_TOKEN` é opcional: um acesso principal que não vence, de usuário do sistema. Quem quiser aponta o arquivo em `acesso_meta`, no `dados/instalacao.json`, e roda `node instalar.mjs meta`.

## Pixel

Três modos: desligado, ensaio (monta e mostra, não envia) e ligado. Todo pixel nasce em ensaio, e ligar pede confirmação.

- Uma compra por pedido, com o mesmo código no navegador e no servidor: a Meta junta os dois em um.
- Dados da pessoa são conferidos e cifrados (SHA-256) antes de guardar.
- As travas estão em `TRAVAS`, em `src/envio.js`. Não vão: venda desfeita, mais de 7 dias, sem valor, moeda desconhecida, evento anônimo. Esperam alguém conferir: valor em dúvida ou fora do normal, venda repetida e outra ferramenta mandando para o mesmo pixel.
- O código de teste da Meta não é ensaio: evento de teste conta como real.

## Caber no plano grátis

| Limite | Uso medido em dezembro de 2026 |
|---|---|
| 50 consultas por chamada | No máximo 32 |
| 5 milhões de linhas lidas por dia | Minuto comum 10; painel do dia 1.900; 30 dias 10 mil; ano inteiro 106 mil; aviso de venda até 511 |
| 100 mil linhas gravadas por dia | Venda 26; ida ao checkout 11; visita umas 12, com pixel |
| 10 ms de processador por pedido | Visita 1 a 7; aviso de venda média 8; telas 2 a 4 |

- Cada ida ao banco custa perto de 1 ms de processador. `juntas(db, […])` leva vários comandos em uma ida, na ordem, e tudo ou nada. `linhas()` pedidas no mesmo instante vão juntas sozinhas.
- Acima de 3 milhões de linhas lidas no dia, a tela avisa ao lado do Atualizar. Venda continua entrando.
- Armadilhas: `WHERE ?1 IS NULL OR id = ?1` ignora o índice; `GROUP BY grupo` varre a tabela (use `+grupo`); `Intl` e `toLocale*` gastam 18 ms ao ligar.

## Tela

- Arrumação do Resumo: `{computador: […], celular: […]}`, cada item `"id:largura"`, de 2 a 12 colunas. Vazio vale a de fábrica (`DE_FABRICA`, em `telas/resumo.js`). Peça nova entra em `CARTOES` ou `QUADROS`, no mesmo arquivo.
- **Aviso de venda:** o texto vai cifrado dentro do push (RFC 8291), no formato declarativo que o iPhone (iOS 18.4 ou mais novo) mostra sem acordar o service worker. As chaves de cada aparelho chegam quando ele abre o painel; sem elas, o push vai sem texto e o `sw.js` busca.
- Aba aberta percebe versão nova e pede para atualizar.
- `:hover` só dentro de `@media (hover: hover)`, senão gruda depois do toque. Campo com letra menor que 16 px faz o iPhone dar zoom.
- Não há filtro por hora de propósito: o gasto por hora só existe por campanha, e cortar só as vendas daria lucro errado.

## Testar

`npm test` roda tudo em segundos, sem internet: usa um banco na memória e respostas inventadas da Meta, dos checkouts e da Cloudflare. `node local.mjs --exemplo` abre o painel cheio, com uma Meta de mentira que aceita ligar, pausar e mudar orçamento.
