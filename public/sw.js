// Prima obaveštenja kad sajt nije otvoren. Strane ne čuva i zahteve ne presreće.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  // Oblik je `PushMessage` u src/lib/notification.ts. Pregledač traži da se uvek nešto prikaže.
  const { title = "MojAsistent", body = "", url = "/podsetnici", tag } = event.data?.json() ?? {};
  event.waitUntil(
    self.registration.showNotification(title, { body, tag, icon: "/ikona-512.png", lang: "sr-Latn", requireInteraction: true, data: { url } }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const { url } = event.notification.data;
  const open = async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const page = windows.find(({ focused }) => focused) ?? windows[0];
    if (!page) return self.clients.openWindow(url);
    // Otvorena aplikacija sama prelazi na stranu (`AppProvider`), bez ponovnog učitavanja.
    page.postMessage({ open: url });
    return page.focus().catch(() => null);
  };
  event.waitUntil(open());
});
