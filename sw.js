const CACHE='radar-watch-v1.0.0';
const ASSETS=['./','./index.html','./styles.css','./cloud.js','./app.js','./manifest.webmanifest','./icons/radar-192.png','./icons/radar-512.png','./icons/radar-maskable.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('radar-watch-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  // Never cache private API responses, login requests or listing photos.
  if(event.request.method!=='GET'||url.origin!==self.location.origin||!url.pathname.startsWith(new URL(self.registration.scope).pathname))return;
  if(event.request.mode==='navigate'){event.respondWith(fetch(event.request).catch(()=>caches.match('./index.html')));return;}
  if(ASSETS.some(asset=>new URL(asset,self.registration.scope).pathname===url.pathname))event.respondWith(caches.match(event.request).then(hit=>hit||fetch(event.request)));
});
