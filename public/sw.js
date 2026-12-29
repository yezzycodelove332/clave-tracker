// Avisos no celular. O texto vem dentro do aviso, e o iPhone novo nem passa por aqui: mostra sozinho.
// Aparelho que ainda não deu as chaves recebe sem texto, e ele é buscado aqui, já com a sua sessão.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (ev) => ev.waitUntil(self.clients.claim()));
// A Apple pode segurar vários avisos e entregar juntos. Por isso cada chegada mostra tudo o que este aparelho ainda não mostrou, e não só o último.
const guardado = () => caches.open('avisos');
const mostrado = async () => Number(await (await (await guardado()).match('/mostrado'))?.text()) || 0;
self.addEventListener('push', (ev) => ev.waitUntil((async () => {
  const veio = (() => { try { return ev.data?.json().notification; } catch { return null; } })();
  const depois = await mostrado().catch(() => 0);
  const { lista = [] } = veio ? { lista: [{ ...veio.data, titulo: veio.title, texto: veio.body }] } : await fetch(`/api/notificacoes/novas?depois=${depois}`, { signal: AbortSignal.timeout(8000) }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  // Painel aberto na sua frente: quem toca é ele, com o som de dinheiro, e o aviso aparece calado.
  // O teste toca igual a uma venda.
  // Sem resposta, mostra o aviso simples e não marca nada: o próximo traz o que faltou.
  for (const n of lista.length ? lista : [{}]) {
    const telas = ['paga', 'teste'].includes(n.tipo) ? await self.clients.matchAll({ type: 'window' }) : [];
    for (const t of telas) t.postMessage({ paga: n.em });
    await self.registration.showNotification(n.titulo ?? 'Clave Tracker', { body: n.texto ?? 'Toque para abrir.', icon: 'icone-192.png', tag: n.id ? `aviso-${n.id}` : undefined, silent: telas.some((t) => t.visibilityState === 'visible') });
  }
  const ultimo = lista.at(-1)?.id;
  if (ultimo > depois) await guardado().then((c) => c.put('/mostrado', new Response(String(ultimo)))).catch(() => {});
})()));
self.addEventListener('notificationclick', (ev) => {
  ev.notification.close();
  ev.waitUntil((async () => {
    const [aberta] = await self.clients.matchAll({ type: 'window' });
    return aberta ? aberta.focus() : self.clients.openWindow('/');
  })());
});
