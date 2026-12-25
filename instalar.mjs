// Instala a Clave Tracker na sua conta grátis da Cloudflare. Rodar de novo atualiza: os dados e a senha ficam.
// node instalar.mjs            instala ou atualiza
// node instalar.mjs senha      link que vale uma vez, para criar ou trocar a senha
// Opções: --endereco=NOME (só na primeira vez), --conta=ID (quem tem mais de uma), --painel=NOME, --link (não abre o navegador)
if (Number(process.versions.node.split('.')[0]) < 24) {
  console.log(`Este computador tem o Node ${process.versions.node}. Instale o Node 24 ou mais novo, em https://nodejs.org, e rode de novo.`);
  process.exit(1);
}
const { comandar } = await import('./nuvem.mjs');
process.exitCode = await comandar(process.argv.slice(2));
