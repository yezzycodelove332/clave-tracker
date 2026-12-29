# Clave Tracker

Painel próprio para quem anuncia no Meta Ads. Ele junta o gasto dos anúncios com as vendas do checkout e mostra lucro, ROAS, CPA e funil na hora. Roda na sua conta grátis da Cloudflare, com quantas contas de anúncio, ofertas e checkouts você quiser.

![Tela de resumo no computador, com dados inventados](fotos/resumo.png)

## Instalar com o Claude

1. Abra o [Claude Code](https://claude.com/claude-code) no seu computador: no terminal, no VS Code ou no app do Claude. O Claude do navegador não serve, porque ele não instala nada no computador.
2. Cole isto:

```text
Instale a Clave Tracker para mim, do começo ao fim. O projeto está em https://github.com/yezzycodelove332/clave-tracker. Baixe para uma pasta no meu computador, leia o CLAUDE.md e o INSTALAR.md e me guie um passo de cada vez, em português simples.
```

O Claude faz a parte técnica e chama você no que é só seu: autorizar na Cloudflare, escolher a senha e ligar o Facebook.

Prefere fazer à mão? Siga o [INSTALAR.md](INSTALAR.md).

## Do que você precisa

| O quê | Para quê |
|---|---|
| Computador com Windows, Mac ou Linux e o [Node](https://nodejs.org) 24 ou mais novo | Só para instalar e atualizar. Depois o painel funciona com ele desligado |
| Conta grátis na [Cloudflare](https://dash.cloudflare.com/sign-up), com o e-mail confirmado | É onde ficam o painel e os seus dados |
| Facebook que enxerga as suas contas de anúncio, e um app seu na Meta, grátis | Para ler os anúncios. O guia mostra como criar o app |
| Checkout que avise as vendas por webhook | Tem 174 na lista. Quem não está nela entra como "Outra plataforma" |

## O que tem

- **Resumo:** lucro, ROAS, CPA, funil, vendas por hora, por produto e por pagamento. Você monta a tela do seu jeito.
- **Campanhas:** contas, campanhas, conjuntos e anúncios com as métricas. Liga, desliga e muda orçamento e lance dali mesmo. Conta em dólar aparece em real.
- **Uma dashboard por oferta**, cada uma com as contas, o checkout, a página e o pixel dela, e uma geral que soma tudo.
- **Vendas, UTMs e relatórios:** de que anúncio veio cada venda, com planilha para baixar.
- **Pixel pelo servidor:** manda visita, ida ao checkout e compra para a Meta, com os dados do comprador cifrados. Começa em ensaio, sem enviar nada.
- **Regras:** "se o CPA passar de tanto, avise" ou "pause".
- **No celular:** ícone na tela de início, aviso e som a cada venda.
- **Imposto, taxas, custo do produto e despesas** entram no lucro.

![Tela de campanhas no computador, com dados inventados](fotos/campanhas.png)

<img src="fotos/celular.png" alt="Resumo no celular, com dados inventados" width="300">

## Quanto custa

Nada. O plano grátis da Cloudflare tem limite por dia; quem passa dele fica parado até as 21h, sem cobrança. Pelas nossas contas, cabem umas 7 mil visitas por dia: veja [o que cabe](INSTALAR.md#o-que-cabe-no-plano-grátis).

## Bom saber antes

- **Os dados são seus.** Ficam no banco da sua conta da Cloudflare. Quem fez o projeto não vê nada.
- **Suas campanhas estão trancadas.** O painel só liga, pausa ou muda orçamento depois que você liberar, e dá para trancar de novo na tela Regras.
- **Já usa outro rastreador?** Deixe os dois rodando e compare por alguns dias. Só não ligue o pixel daqui enquanto o outro ainda manda eventos para o mesmo pixel: a Meta contaria em dobro.
- **Dados de quem compra:** o painel guarda por 15 dias o aviso que o checkout manda, com nome e contato. Diga isso na política de privacidade da sua página.

## Ver funcionando antes de instalar

Com o projeto baixado e o Node instalado, rode na pasta dele:

```text
npm run exemplo
```

Abre no navegador um painel com duas ofertas inventadas. Nada sai do computador.

## Os guias

| Arquivo | Para quem |
|---|---|
| [INSTALAR.md](INSTALAR.md) | Quem está instalando, atualizando ou tirando do ar |
| [GUIA.md](GUIA.md) | Quem usa o painel no dia a dia |
| [CLAUDE.md](CLAUDE.md) | O Claude que ajuda a instalar ou a mexer |
| [COMO-FUNCIONA.md](COMO-FUNCIONA.md) | Quem vai mudar o código |

## Uso

Pode baixar, usar na sua operação e adaptar, de graça. Vem sem garantia: nos primeiros dias, confira os números com os da Meta e os do checkout.

Projeto independente, sem ligação com a Meta, a Cloudflare, o Facebook, os checkouts nem outros rastreadores citados aqui.
