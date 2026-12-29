# Usar no dia a dia

O painel abre no endereço que o instalador mostrou, no celular ou no computador.

## As telas

| Tela | Para que serve |
|---|---|
| Resumo | O resultado do dia ou do período: lucro, ROAS, CPA, funil, vendas por hora, por produto e por pagamento. Na Geral, também cada oferta lado a lado e o histórico por mês |
| Campanhas | Contas, campanhas, conjuntos e anúncios com as métricas. Liga, desliga e muda orçamento e lance, de uma ou de várias. Tudo em real: na conta em dólar, a conversão é feita na hora de enviar |
| Vendas | Todos os pedidos, de qual anúncio vieram e o que foi para o pixel. Dá para corrigir a origem na mão |
| UTMs | Resultado por campanha, conjunto, anúncio e posicionamento |
| Relatórios | O mesmo resultado dividido por dia, hora, produto, pagamento e outros. Baixa em planilha |
| Integrações | Perfis do Facebook e contas de anúncio, webhooks dos checkouts, script da página, pixel e testes |
| Regras | "Se o CPA passar de tanto, avise" ou "pause". Nascem só avisando. Os valores são sempre em real |
| Taxas e Despesas | Imposto, taxa do checkout, custo do produto e gastos fixos, que entram no lucro |
| Notificações | Aviso de venda no celular e no computador, resumo do dia nos horários que você escolher, e som |

## Dashboards

Ficam no menu, embaixo de Resumo; no celular, toque no nome no alto da tela. A **Geral** soma tudo, e cada oferta pode ter a dela. O nome da Geral também é seu: Gerenciar, Mudar nome.

Cada venda entra em uma dashboard nesta ordem: a do webhook por onde chegou, a da campanha, a do produto. Venda que não é de nenhuma conta só na Geral. O painel da oferta avisa, e em Organizar você diz de quem ela é.

## Mexer do seu jeito

- **Menu do computador:** fica fino e abre quando o mouse encosta. A bolinha no alto dele prende o menu aberto.
- **Montar o Resumo:** clique no lápis. Arraste para mudar de lugar, puxe o canto de baixo para alargar, use o × para tirar e pegue o que quiser em Métricas disponíveis. Só vale depois de Salvar. O computador e o celular têm arrumações separadas; no celular, o lápis abre uma lista.
- **Marcar em Campanhas:** clique na linha. A aba mostra quantas estão marcadas, e o × ali desmarca. Com uma campanha marcada, a aba Anúncios mostra só os dela, e o botão roxo abre no Gerenciador da Meta.
- **Setinha ao lado de Pausar:** comparar as marcadas no gráfico, mudar o orçamento ou o lance (bid cap) de várias, fixar no alto, mostrar só as marcadas e copiar os IDs.
- **Colunas:** o botão dos dois risquinhos, em Campanhas e em Relatórios, abre a lista. Marque as que quer e arraste para mudar a ordem.
- **Atualizar:** os números mudam quando você clica em Atualizar ou toca no botão da tela em que você já está. Trocar de tela mostra os últimos guardados.
- **Orçamento e lance:** valem como você digitou, sem limite do painel: confira antes de salvar. Dá para desfazer logo depois. Só a regra automática fica em até 5 vezes o valor atual por mudança.
- **Total faturado:** a barra no alto soma tudo o que você já faturou, líquido, em todas as ofertas, a caminho de R$ 1 milhão. No celular, fica no Resumo.
- **Mais espaço para a lista:** a seta no alto de Campanhas esconde os filtros.

## Como as contas são feitas

- **Líquido** é o que o checkout diz que você recebe, menos o imposto, as taxas e o custo do produto que você cadastrou.
- **Custo do anúncio** é o gasto mais o imposto da conta de anúncio.
- **Lucro** = líquido − custo do anúncio − despesas. **ROAS** = líquido ÷ custo do anúncio. **CPA** = custo do anúncio ÷ vendas aprovadas.
- **Cliques** e **Visitas** são os números da Meta, e a visita chega uns 20 minutos depois. **IC** é uma pessoa que foi ao checkout, contada na hora pelo script da página. Para comparar, há as colunas "Visitas na página" (pelo script) e "IC pela Meta".
- **Gancho** é quem viu 3 segundos do vídeo entre as vezes que ele apareceu. **Conversão de body** = vendas ÷ quem viu 75% do vídeo.
- A venda conta no dia em que o pedido foi feito, no horário de Brasília. Pix gerado e não pago fica em pendentes.
- Dólar vira real pela cotação oficial do dia. Outro rastreador pode usar outra cotação e dar alguns centavos de diferença.

## Avisos no celular

- O aviso diz "Venda aprovada!", o nome da dashboard e o valor. Em Notificações você escolhe entre o que o cliente pagou e o que você recebe, e se quer também o produto e a campanha.
- **De quais dashboards:** marque as que avisam. A venda de uma dashboard marcada chega com o nome dela; as outras chegam com o nome da Geral, se ela estiver marcada. Só com a Geral marcada, toda venda chega com o nome dela.
- No iPhone aparece "from Clave Tracker" no aviso. Quem escreve é o iPhone, e não há como tirar.
- O som toca a cada venda aprovada com o painel aberto. Com ele fechado, toca o som de aviso do próprio celular. No silencioso, o iPhone não toca.
- **Mandar um teste**, na mesma tela, avisa e toca igual a uma venda, e não entra nos números.

## Travas que já vêm ligadas

- **Mudanças na Meta** nascem trancadas. O painel pergunta na primeira vez que você tenta mudar algo. Para trancar de novo, use a chave na tela Regras.
- **Pixel** começa em ensaio: mostra o que mandaria, sem mandar nada. Só ligue quando nenhum outro programa mandar eventos para o mesmo pixel, senão a Meta conta em dobro.

## Perfil do Facebook

O acesso dura uns 60 dias. Uma semana antes de vencer, o painel avisa: clique em Reconectar, em Integrações. Se vencer, os números antigos continuam lá; só param de chegar novos até você reconectar.

## Oferta nova

1. Crie a dashboard, com as contas e a palavra das campanhas.
2. Em Integrações, crie o webhook do checkout ou use o que já existe na Geral.
3. Em UTMs, pegue o código dos anúncios e o script da página. A página precisa só do script, do link do checkout no botão e de nenhum pixel colado.
4. Confira na aba Testes.
