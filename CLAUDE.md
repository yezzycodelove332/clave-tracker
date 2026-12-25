# Instruções para o Claude

Clave Tracker: painel de vendas e de anúncios do Meta Ads que cada pessoa instala na própria conta grátis da Cloudflare. Node 24 ou mais novo, sem dependência para rodar; o `wrangler` entra só para publicar.

Quem pede ajuda aqui costuma cuidar de anúncios e não programar. Fale português simples, diga um passo de cada vez e o nome exato do botão. O caminho completo, com os textos das telas, está no `INSTALAR.md`: siga por ele.

## O que é só da pessoa

- Criar conta ou app, aceitar termos, receber código, clicar em autorizar.
- Digitar a senha do painel, a chave secreta do app da Meta e qualquer código de acesso. Vai direto no painel, nunca na conversa. Se colarem aqui, não repita, não guarde em arquivo e sugira gerar outra.
- Escolher o nome do endereço. Ele é público e não troca.

## O que pede um "pode" antes

- Pôr o script na página de vendas, criar ou mexer em webhook, trocar o código dos anúncios.
- Ligar o pixel. Ele nasce em ensaio. Ligado junto com outro programa no mesmo pixel, conta compra em dobro.
- Ligar, pausar ou mudar orçamento de campanha, e liberar as mudanças na Meta. Não teste isso no painel de verdade: use o exemplo.
- Apagar o painel ou o banco. O banco não volta.

## Instalar

1. Confira `node --version`. Abaixo de 24, a pessoa instala por https://nodejs.org.
2. Quer mostrar antes? `node local.mjs --exemplo --abrir`, em segundo plano. Tudo ali é inventado e fica no computador.
3. Avise que o navegador vai abrir na Cloudflare e que a página vale 2 minutos. Só então rode `node instalar.mjs`.
   - Demora e espera a pessoa: rode em segundo plano, ou com o maior limite de tempo que houver, e leia a saída.
   - Na primeira vez ele pede o nome do endereço. Pergunte à pessoa e rode com `--endereco=NOME`.
4. O fim é um link para criar a senha, já aberto no navegador. Vale uma vez. É para a pessoa: não abra nem teste.
5. Siga o `INSTALAR.md` a partir do passo 4.

| Saída | Quer dizer |
|---|---|
| 0 | Deu certo |
| 2, com "PAREI AQUI" | Falta uma escolha ou um clique da pessoa. O recado diz qual. Resolva e rode de novo: o que já ficou pronto não se repete |
| 1, com "ERRO" | Falhou. O recado traz o que a Cloudflare disse |

Rodar de novo é sempre seguro: atualiza o programa e mantém os dados, a senha e o endereço. O instalador não toca em programa de outra coisa na mesma conta.

Não peça para a pessoa abrir o endereço antes de o instalador dizer que está no ar: o computador guardaria o "não existe" por até meia hora.

## Comandos

| Comando | O que faz |
|---|---|
| `node instalar.mjs` | Instala ou atualiza. `--endereco=NOME`, `--conta=ID`, `--painel=NOME`, `--link` (não abre o navegador) |
| `node instalar.mjs senha` | Link novo para criar ou trocar a senha |
| `node local.mjs --exemplo` | Painel com dados inventados, em http://127.0.0.1:8796 |
| `node local.mjs` | Painel vazio só neste computador, em http://127.0.0.1:8795. Não recebe venda |
| `npm test` | Todos os testes, sem internet |
| `npx wrangler tail NOME-DO-PAINEL` | Erros ao vivo do painel publicado |

## Nunca vai para o GitHub

`dados/` (o segredo da instalação e os bancos do computador) e `wrangler.toml` (números da conta). Os dois já estão no `.gitignore`.

## Mudar o código

Leia o `COMO-FUNCIONA.md`. O que mais quebra:

- **Tabela:** mudança é item novo no fim de `MUDANCAS`, em `src/banco.js`. Nunca edite um item: ele já rodou no banco de quem instalou.
- **Processador:** o plano grátis dá 10 ms por pedido. Nada de `Intl`, `toLocale*` ou `localeCompare` em `src/`, e poucas idas ao banco, juntas com `juntas()`.
- **Leitura:** consulta do dia a dia não pode varrer tabela grande. `test/consumo.test.mjs` reclama.
- **Tela:** a proteção em `public/_headers` barra script e estilo dentro do HTML. Texto de fora entra como texto, com `el()`, nunca como HTML.
- **Dinheiro:** sempre em centavos de real. Dia e hora fixos em UTC−3.
- **Meta:** só `src/agir.js` muda algo lá. O resto lê.

Rode `npm test` antes de publicar. Trava nova pede teste que falhe sem ela.
