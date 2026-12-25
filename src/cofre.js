// Guarda chaves de acesso cifradas no banco. Quem levar o banco sem o segredo não lê nada.
const letras = new TextEncoder();
const base64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b)));

async function chave(env) {
  if (!env.SEGREDO) throw new Error('Falta o segredo do cofre.');
  const resumo = await crypto.subtle.digest('SHA-256', letras.encode('clave-cofre:' + env.SEGREDO));
  return crypto.subtle.importKey('raw', resumo, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export async function trancar(env, texto) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return base64(iv) + '.' + base64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await chave(env), letras.encode(texto)));
}
// Null quando não abre: segredo trocado ou texto estragado.
export async function abrir(env, guardado) {
  try {
    const [iv, dados] = guardado.split('.').map((t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0)));
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await chave(env), dados));
  } catch { return null; }
}
