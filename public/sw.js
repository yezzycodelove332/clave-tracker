// Avisos no celular. O aviso chega sem conteúdo; o texto é buscado aqui, já com a sua sessão.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (ev) => ev.waitUntil(self.clients.claim()));
self.addEventListener('push', (ev) => ev.waitUntil((async () => {
  const n = await fetch('/api/notificacoes/ultima').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  // Painel aberto na sua frente: quem toca é ele, com o som de dinheiro, e o aviso aparece calado.
  // O teste toca igual a uma venda.
  const telas = ['paga', 'teste'].includes(n.tipo) ? await self.clients.matchAll({ type: 'window' }) : [];
  for (const t of telas) t.postMessage({ paga: n.em });
  await self.registration.showNotification(n.titulo ?? 'Clave Tracker', { body: n.texto ?? 'Toque para abrir.', icon: 'icone-192.png', tag: n.id ? `aviso-${n.id}` : undefined, silent: telas.some((t) => t.visibilityState === 'visible') });
})()));
self.addEventListener('notificationclick', (ev) => {
  ev.notification.close();
  ev.waitUntil((async () => {
    const [aberta] = await self.clients.matchAll({ type: 'window' });
    return aberta ? aberta.focus() : self.clients.openWindow('/');
  })());
});
