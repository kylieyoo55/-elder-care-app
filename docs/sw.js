/* Service Worker for 오늘의 안부 · 우리가족 Web Push notifications */

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "오늘의 안부 · 우리가족", body: event.data ? event.data.text() : "" };
  }

  const title = data.title || "오늘의 안부 · 우리가족";
  const urgent = Boolean(data.urgent);
  const options = {
    body: data.body || "새 알림이 도착했어요.",
    icon: "./icon.jpg",
    badge: "./icon.jpg",
    tag: data.tag || "eldercare",
    renotify: true,
    silent: false,
    requireInteraction: urgent,
    vibrate: urgent ? [500, 150, 500, 150, 700] : [200, 100, 200],
    data: {
      url: data.url || "./",
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "./";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ("focus" in client) {
          client.focus();
          if (targetUrl && targetUrl !== "./" && "navigate" in client && !targetUrl.startsWith("https://vdo.ninja")) {
            return client.navigate(targetUrl).catch(() => {});
          }
          if (targetUrl && targetUrl.startsWith("https://vdo.ninja") && self.clients.openWindow) {
            return self.clients.openWindow(targetUrl);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
