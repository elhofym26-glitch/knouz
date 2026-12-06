/* كنوز — Service Worker
   الهدف: التطبيق يفتح من غير إنترنت، وأي ملف بيحدث على جيت هاب بيظهر فورًا.
   كل الطلبات بتتاخد من النت الأول، والكاش بيبقى احتياطي لما النت يقطع.
   طلبات فايربيز (تسجيل الدخول وقاعدة البيانات) مش بتتخزن ولا بتتعرض. */

var CACHE = "knouz-v1";
var CORE = ["./", "index.html", "manifest.json", "icon-512.png", "assets/logo.png", "style.css"];

self.addEventListener("install", function (event) {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(
        CORE.map(function (url) {
          return cache.add(new Request(url, { cache: "reload" })).catch(function () {});
        })
      );
    })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.map(function (key) {
          if (key !== CACHE) return caches.delete(key);
        })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;

  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(request).then(function (response) {
      if (response && response.status === 200 && response.type === "basic") {
        var copy = response.clone();
        caches.open(CACHE).then(function (cache) { cache.put(request, copy); }).catch(function () {});
      }
      return response;
    }).catch(function () {
      return caches.match(request).then(function (hit) {
        if (hit) return hit;
        if (request.mode === "navigate") {
          return caches.match("index.html").then(function (page) {
            if (page) return page;
            return new Response("لا يوجد اتصال بالإنترنت.", {
              status: 503,
              headers: { "Content-Type": "text/plain; charset=utf-8" }
            });
          });
        }
        return new Response("لا يوجد اتصال بالإنترنت.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" }
        });
      });
    })
  );
});