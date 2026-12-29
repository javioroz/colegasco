// Notificaciones push. Lo carga el service worker que genera vite-plugin-pwa (workbox.importScripts en vite.config.ts).
self.addEventListener("push", (event) => {
  let msg = {};
  try { msg = event.data?.json() ?? {}; } catch { /* mensaje ilegible: aviso genérico */ }
  // Siempre hay que mostrar algo: si no, el navegador puede retirar el permiso
  event.waitUntil(self.registration.showNotification(msg.title || "ColegasCo", {
    body: msg.body || "Hay novedades en tus grupos",
    icon: "/icon-192.png",
    data: { url: msg.url || "/" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil((async () => {
    const [client] = await self.clients.matchAll({ type: "window" });
    if (client) {
      try {
        await client.focus();
        await client.navigate(url); // recarga: así la app sincroniza y se ve lo nuevo
        return;
      } catch { /* esa ventana no se puede controlar: se abre otra */ }
    }
    await self.clients.openWindow(url);
  })());
});
