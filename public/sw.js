'use strict';
const CACHE = 'mis-tareas-shell-v3';
const SHELL = ['/', '/manifest.json', '/task-model.js', '/local.js', '/icon.svg', '/icon-192.png', '/icon-512.png'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('mis-tareas-shell-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  // Las respuestas de cuentas y tareas nunca entran en Cache Storage.
  if(event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/'))return;
  if(!SHELL.includes(url.pathname))return;
  event.respondWith(caches.open(CACHE).then(async cache => {
    const cached=await cache.match(url.pathname);
    return cached || fetch(event.request);
  }));
});
