/* Kimmie Web Push handlers — imported by the Workbox-generated service worker (see vite.config.ts). */
/* eslint-disable no-restricted-globals */
self.addEventListener('push', function (event) {
  var data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (error) {
    data = { title: 'Kimmie', body: event.data ? event.data.text() : '' };
  }
  var title = typeof data.title === 'string' && data.title ? data.title : 'Kimmie';
  var options = {
    body: typeof data.body === 'string' ? data.body : '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: typeof data.tag === 'string' && data.tag ? data.tag : 'kimmie',
    renotify: true,
    data: { url: typeof data.url === 'string' && data.url ? data.url : '/#home' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var target = new URL((event.notification.data && event.notification.data.url) || '/#home', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      var matching = null;
      for (var i = 0; i < clientList.length; i += 1) {
        var client = clientList[i];
        if (client.url && client.url.indexOf(self.location.origin) === 0) {
          matching = client;
          break;
        }
      }
      if (matching) {
        var focus = function () {
          return matching.focus();
        };
        if ('navigate' in matching) {
          return matching.navigate(target).then(focus).catch(focus);
        }
        return focus();
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(target);
      }
      return undefined;
    }),
  );
});
