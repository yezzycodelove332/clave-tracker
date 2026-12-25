// Erro com texto pronto para aparecer na tela.
export class Recusa extends Error {
  constructor(mensagem, status = 400) { super(mensagem); this.status = status; }
}
