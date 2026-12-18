let changes = [];
let changeWaiters = [];

self.addEventListener("install", function () {
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("cookiechange", function (event) {
  for (const cookie of event.changed) {
    changes.push(`${cookie.name}=${cookie.value}`);
  }
  changeWaiters = changeWaiters.filter(waiter => !waiter());
});

self.addEventListener("message", function (event) {
  if (event.data.action === "subscribe") {
    event.waitUntil(
      self.registration.cookies
        .subscribe([{ name: "secret" }, { name: "public" }])
        .then(() => self.registration.cookies.getSubscriptions())
        .then(subscriptions =>
          event.source.postMessage(subscriptions.map(s => s.name).sort())
        )
    );
  }

  // Replies with all the changes once the cookie event.data.name changed.
  if (event.data.action === "changes") {
    event.waitUntil(
      new Promise(resolve => {
        const waiter = () => {
          if (!changes.some(c => c.startsWith(`${event.data.name}=`))) {
            return false;
          }
          event.source.postMessage(changes);
          resolve();
          return true;
        };
        if (!waiter()) {
          changeWaiters.push(waiter);
        }
      })
    );
  }
});
