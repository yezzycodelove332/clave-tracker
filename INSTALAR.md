# Instalar a Clave Tracker

São dez passos. Do 1 ao 3 o painel fica no ar; do 4 ao 10 ele começa a receber os seus dados. Dá para parar entre um e outro e continuar depois.

O que é só seu, e ninguém deve fazer por você, nem o Claude: criar contas, aceitar termos, digitar senha, copiar chave secreta e clicar em autorizar.

## 1. Baixar

1. Instale o [Node](https://nodejs.org), versão 24 ou mais nova. É o programa que roda a instalação.
2. Baixe o projeto para uma pasta fora do OneDrive, do Google Drive e do iCloud, que travam os arquivos no meio da instalação:
   - com o git: `git clone https://github.com/yezzycodelove332/clave-tracker.git`
   - sem o git: botão verde **Code** na página do projeto, **Download ZIP**, e depois extraia.

Os comandos daqui para baixo são rodados dentro dessa pasta.

## 2. Criar a conta na Cloudflare

Crie em https://dash.cloudflare.com/sign-up e **confirme o e-mail** pelo link que ela manda: sem isso, ela não deixa publicar. Escolha o plano grátis se ela perguntar. Em dezembro de 2026, a conta grátis não pediu cartão.

## 3. Colocar no ar

```text
node instalar.mjs
```

Na primeira vez ele baixa o programa oficial da Cloudflare e para em dois momentos.

**O navegador abre na Cloudflare.** Confira se é a sua conta e clique para autorizar. A página vale 2 minutos; se vencer, abre outra. O que ela pede:

| Permissão | Para quê |
|---|---|
| Ver a conta e o usuário | Saber em qual conta instalar |
| Publicar Workers | Colocar o painel no ar e atualizar depois |
| Ler os registros | Mostrar o erro quando algo falha |
| Mexer no D1 | Criar o banco de dados do painel |

Não pede cobrança, domínio nem e-mail.

**Falta o nome do endereço.** O painel abre em `https://painel.NOME.workers.dev`, e o nome é da conta inteira, para sempre. Ele aparece no código da sua página de vendas, então não use o seu nome nem algo que entregue a sua operação. Escolha e rode:

```text
node instalar.mjs --endereco=NOME
```

Endereço novo leva alguns minutos para acender. **Espere o programa dizer que está no ar antes de abrir:** quem abre cedo demais pode ficar até meia hora vendo "não existe".

No fim ele abre um link para você **criar a senha**. O link vale uma vez, por 24 horas. O navegador pode guardar a senha; o projeto não guarda.

## 4. Ligar o Facebook

O painel lê os anúncios por um app seu na Meta. É grátis e se faz uma vez.

1. Abra https://developers.facebook.com/apps/creation/ com o Facebook que enxerga as suas contas de anúncio. Se for a primeira vez, a Meta pede para confirmar celular e e-mail e aceitar os termos de desenvolvedor.
2. Dê um nome ao app. Não use Facebook, FB, Insta nem Meta no nome: a Meta recusa as marcas dela.
3. Em casos de uso, escolha o de **criar e gerenciar anúncios com a API de Marketing**.
4. Em empresa, pode deixar sem conectar nenhum portfólio.
5. Avance até o fim e abra o painel do app. Não precisa publicar o app nem pedir análise para usar com as suas próprias contas.
6. No painel da Clave Tracker, abra **Integrações**, **Meta Ads** e clique em **Adicionar perfil**. Na primeira vez, a janela pede duas coisas:
   - o **número do app**, que aparece no alto da página dele na Meta;
   - na Meta, no login do app, em "URIs de redirecionamento do OAuth válidos", **colar o endereço que a janela mostra** e salvar.
7. Clique em **Entrar com o Facebook**, deixe tudo marcado e confirme. As suas contas de anúncio aparecem na lista: ligue as que quiser.

Se a Meta liberar só por pouco tempo, ou não aceitar, o painel pede também a **chave secreta** do app e mostra onde copiar. Cole direto no painel, nunca em conversa.

O acesso dura uns 60 dias. Uma semana antes, o painel avisa: é só clicar em **Reconectar**.

**Outra pessoa também vai conectar o Facebook dela?** Primeiro dê a ela uma função no app, em Funções do app, na Meta.

**A Meta não deixou entrar pelo botão?** Nos três pontinhos ao lado de Adicionar perfil tem **Conectar com um código**, que usa um usuário do sistema do Gerenciador de Negócios. A janela diz onde gerar.

## 5. Separar por oferta

Clique no nome da dashboard, no alto do menu, e em **Nova dashboard**. Crie uma para cada oferta e escolha as contas dela. Se duas ofertas dividem a mesma conta de anúncio, escreva também a palavra que aparece no nome das campanhas de cada uma. A Geral soma tudo.

Vende uma oferta só? Pode ficar só com a Geral.

Quem quer tudo separado abre a dashboard e faz os próximos passos dentro dela: cada uma tem o próprio perfil, webhook, página e pixel.

## 6. Ligar o checkout

1. Em **Integrações**, **Webhooks**, clique em **Adicionar webhook** e escolha a plataforma.
2. Copie o endereço que aparece. Ele é secreto: quem tem, consegue mandar venda falsa.
3. No checkout, na área de webhooks, crie um com esse endereço. Marque venda aprovada, Pix gerado, reembolso e chargeback.
4. Antes de usar o botão de testar do checkout, ligue o **Modo teste por 10 min** no menu do webhook. Assim o teste aparece em Avisos recebidos e não entra nos números.

A primeira venda de verdade merece uma conferida: valor, produto e campanha.

## 7. Colocar o código nos anúncios

Em **Integrações**, **UTMs**, copie o **Código dos anúncios** e cole em cada anúncio, no Gerenciador, em Rastreamento, Parâmetros de URL. É ele que diz de que anúncio veio a venda.

Anúncio que já usa o formato `nome|ID` (`utm_campaign={{campaign.name}}|{{campaign.id}}`) não precisa trocar.

## 8. Preparar a página de vendas

Na mesma tela, dentro da dashboard da oferta. A página precisa de três coisas, e mais nada:

1. **O script no head.** Copie e cole antes de `</head>`, em todas as páginas que a pessoa vê antes de comprar. Cada oferta tem o código dela.
2. **O link do checkout no botão de comprar**, de qualquer plataforma. Não escreva UTM no link: ela entra sozinha no clique.
3. **Nenhum pixel da Meta colado nela.** O script já carrega o pixel quando ele está ligado, e os dois juntos contariam em dobro.

O endereço da página aparece no painel sozinho, na primeira visita. O IC é de quem sai mesmo para o checkout. Para contar pelo texto do botão, pelo link ou pela classe, clique em **Mudar**, em **Como o IC é contado**.

Depois abra a aba **Testes** e confira a página. Ela diz se o script é o certo, quais botões contam como IC e se a UTM chega ao checkout.

## 9. Receber os avisos no celular

- **iPhone:** abra o painel no Safari, toque em Compartilhar e em Adicionar à Tela de Início. Abra pelo ícone, vá em Notificações e toque em Receber neste aparelho.
- **Android:** no painel, em Notificações, toque em Salvar e depois em Receber neste aparelho.

No silencioso, o iPhone não toca o som.

## 10. Decidir sobre o pixel e as campanhas

**Pixel:** cadastre em Integrações, Pixel. Ele começa em **ensaio**: mostra tudo o que mandaria, sem mandar nada. Deixe assim por alguns dias. Ligue só quando nenhum outro programa, nem o próprio checkout, estiver mandando eventos para o mesmo pixel; os dois juntos contam a compra em dobro.

**Campanhas:** na primeira vez que você usar a chavinha ou mudar um orçamento, o painel pergunta se pode mexer na Meta. Depois disso vale na hora, na campanha de verdade. Para trancar de novo, use a chave na tela **Regras**.

---

## O que cabe no plano grátis

Números da Cloudflare em dezembro de 2026. A conta do que cabe é nossa.

| Limite por dia | Quanto gasta | Cabem |
|---|---|---|
| 100 mil gravações no banco | Visita: 7, ou 12 com pixel. Ida ao checkout: 11. Venda: 26 | Umas 8 mil visitas com pixel, ou 14 mil sem |
| 100 mil pedidos | Visita: 2. Ida ao checkout e venda: 1 | Umas 45 mil visitas |
| 5 milhões de leituras no banco | Abrir o dia de hoje: 2 mil. Um mês: 10 mil | Sobra bastante |

Se passar, a Cloudflare não cobra: o painel e a contagem param até as 21h de Brasília, quando o limite zera. A sua página e o checkout continuam vendendo. As vendas desse intervalo entram se o checkout reenviar o aviso; se não, complete em Webhooks, **Colar vendas**. Quem vive passando do limite pode assinar o plano pago dela, por escolha própria.

A Cloudflare recomenda domínio próprio para negócio. O endereço `workers.dev` serve para começar; se um dia trocar, lembre do webhook, do script da página e do endereço no app da Meta.

## Atualizar

Baixe a versão nova por cima e rode de novo. Dados e senha continuam os mesmos.

```text
git pull
node instalar.mjs
```

Baixou por ZIP? Extraia em outra pasta e copie para ela a pasta `dados` da antiga.

## Esqueci a senha

```text
node instalar.mjs senha
```

Abre um link novo, que vale uma vez. Com `--link`, só mostra o endereço, para abrir no celular.

## Perdi a pasta ou troquei de computador

Baixe de novo e rode `node instalar.mjs`, entrando na mesma conta da Cloudflare. Ele acha o painel que já está lá, com os dados e a senha. Se na primeira vez você usou `--painel=NOME`, repita.

A pasta `dados` tem um segredo da sua instalação. Não mande para ninguém.

## Tirar do ar

1. Apague o webhook no checkout e o script na página.
2. Na Meta, apague o app ou tire o acesso dele.
3. Rode na pasta do projeto. O segundo comando **apaga todos os dados e não tem volta**:

```text
npx wrangler delete
npx wrangler d1 delete clave-tracker
```

## Se algo der errado

| O que aparece | O que fazer |
|---|---|
| "Este computador tem o Node…" | Instale a versão nova em https://nodejs.org, feche o terminal, abra de novo |
| "Faltou autorizar na Cloudflare" | A página venceu ou foi fechada. Rode de novo e autorize em até 2 minutos |
| "A Cloudflare só publica depois de confirmar o e-mail" | Abra o e-mail da Cloudflare, clique no link, rode de novo |
| "O nome já é de outra pessoa" | Escolha outro nome |
| Há mais de uma conta da Cloudflare | Ele lista as contas. Rode com `--conta=ID` |
| O navegador diz que o endereço não existe | Alguém abriu cedo demais. Espere meia hora ou abra pelo celular, sem o Wi-Fi |
| "O Facebook não aceitou o número ou a chave do app" | Confira se os dois são do mesmo app e se a chave veio inteira |
| O Facebook fala em URL bloqueada ou redirecionamento | Falta colar o endereço do painel, com a barra no fim, em "URIs de redirecionamento do OAuth válidos" |
| O Facebook diz que o app não está ativo | Quem está entrando não tem função no app. O dono dele adiciona em Funções do app |
| O Facebook reclama de permissão não suportada | O app foi criado sem o caso de uso de anúncios. Adicione em Casos de uso ou crie outro app |
| Faltou uma conta de anúncio | Adicionar perfil de novo e, na página da Meta, Editar configurações |
| A venda não apareceu | Webhooks, Avisos recebidos. Se o aviso não está lá, o checkout não mandou. Se está marcado para conferir, diga ali mesmo qual é o campo certo |
| A visita não aparece | Aba Testes. O mais comum é o script não estar na página, ou ser o de outra oferta |
| O IC não aparece | Aba Testes: ela lista os botões que contam. Botão que abre o checkout por programação, sem link, pode ser contado pelo texto, em UTMs, Mudar |
| Apareceu um endereço que não é seu | Alguém copiou a sua página com o script junto. Em UTMs, clique em Bloquear ao lado dele |
