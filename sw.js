const CACHE="blisko-static-v2";
const FILES=["./","./index.html","./styles.css","./overrides.css","./core.js","./app.js","./firebase-config.js","./firebase-sync.js","./manifest.webmanifest","./icon.svg"];
const FIREBASE_SDK=[
  "https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js",
  "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js",
  "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore-compat.js"
];
self.addEventListener("install",event=>event.waitUntil(caches.open(CACHE).then(async cache=>{
  await cache.addAll(FILES);
  await Promise.all(FIREBASE_SDK.map(url=>cache.add(url).catch(()=>{})));
}).then(()=>self.skipWaiting())));
self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("blisko-static-")&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",event=>{
  const url=new URL(event.request.url),firebaseSdk=url.origin==="https://www.gstatic.com"&&url.pathname.startsWith("/firebasejs/10.14.1/");
  if(event.request.method!=="GET"||url.origin!==self.location.origin&&!firebaseSdk)return;
  event.respondWith(caches.match(event.request).then(hit=>hit||fetch(event.request).then(response=>{
    if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(event.request,copy))}
    return response;
  }).catch(()=>event.request.mode==="navigate"?caches.match("./index.html"):Response.error())));
});
