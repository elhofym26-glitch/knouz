/* كنوز — Service Worker (v3)
   الهدف: التطبيق يفتح ويتنقل من غير إنترنت، وأي ملف جديد على جيت هاب يظهر على طول.
   الطريقة: كل ملف من نفس الموقع بيتجاب من النت الأول (بحد أقصى 6 ثواني)،
   ولو النت قطع أو اتأخر بيرجع من الكاش. طلبات فايربيز والخطوط مش بتتخزن ولا بتتعرض. */

var CACHE = "knouz-v12";
var OFFLINE_HTML = "index.html";
var CORE = [
  "./",
  "index.html",
  "admin.html",
  "style.css",
  "script.js",
  "admin-layout.js",
  "extras.js",
  "exams.js",
  "content.js",
  "videos.js",
  "posts.js",
  "books.js",
  "assistant.js",
  "extract.js",
  "firebase-config.js",
  "manifest.json",
  "icon-512.png",
  "icon-192.png",
  "assets/logo.png",
  "assets/logo-128.png",
  "assets/hero.jpg",
  "assets/Iavatar.svg",
  "https://res.cloudinary.com/wydjfqec/image/upload/f_auto,q_auto,w_384/knouz/teacher-splash.png"
];
var TIMEOUT_MS = 6000;

self.addEventListener("install", function (event) {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(CORE.map(function (url) {
        return cache.add(new Request(url, { cache: "reload" })).catch(function () {});
      }));
    })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key !== CACHE) return caches.delete(key);
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

// إشعارات الجهاز: الضغط على الإشعار يفتح المنصة أو يرجّعها للمقدمة
self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if (c.url.indexOf(self.location.origin) === 0 && "focus" in c) return c.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow("./index.html#s-notifs");
    })
  );
});

self.addEventListener("message", function (event) {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

function fromCache(request) {
  return caches.match(request, { ignoreSearch: true }).then(function (hit) {
    if (hit) return hit;
    if (request.mode === "navigate") {
      var isAdmin = /admin\.html/.test(new URL(request.url).pathname);
      return caches.match(isAdmin ? "admin.html" : OFFLINE_HTML, { ignoreSearch: true }).then(function (page) {
        return page || new Response("لا يوجد اتصال بالإنترنت.", {
          status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" }
        });
      });
    }
    return new Response("لا يوجد اتصال بالإنترنت.", {
      status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" }
    });
  });
}

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;
  var url;
  try { url = new URL(request.url); } catch (e) { return; }
  // صورة شاشة الافتتاح على كلاوديناري: تتخزن عشان الافتتاح يشتغل من غير نت
  // الفيديوهات مش بتتخزن هنا: المشغّل بيطلب أجزاء (Range) والكاش بيكسر التقديم، فبتتساب للنت مباشرة
  if (url.hostname === "res.cloudinary.com") {
    if (url.pathname.indexOf("/image/upload/") === -1) return;
    event.respondWith(
      caches.match(request, { ignoreSearch: true }).then(function (hit) {
        return hit || fetch(request).then(function (res) {
          if (res && res.status === 200) {
            var copy = res.clone();
            caches.open(CACHE).then(function (c) { c.put(request, copy); }).catch(function () {});
          }
          return res;
        });
      })
    );
    return;
  }
  if (url.origin !== self.location.origin) return;   // فايربيز والخطوط والسيرفر: سايبها للمتصفح
  if (url.pathname.indexOf("/api/") === 0) return;

  event.respondWith(
    new Promise(function (resolve) {
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        fromCache(request).then(resolve);
      }, TIMEOUT_MS);

      fetch(request).then(function (response) {
        if (response && response.status === 200 && response.type === "basic") {
          var copy = response.clone();
          caches.open(CACHE).then(function (cache) { cache.put(request, copy); }).catch(function () {});
        }
        if (done) return;
        done = true; clearTimeout(timer); resolve(response);
      }).catch(function () {
        if (done) return;
        done = true; clearTimeout(timer);
        fromCache(request).then(resolve);
      });
    })
  );
});
