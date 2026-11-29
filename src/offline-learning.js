/* global version, files */
const scope = new URL(self.registration.scope)
const prefix = 'qj-offline-learning:' + scope.pathname + ':'
const shell = prefix + 'shell-' + version
const chapters = prefix + 'chapters-v1'
const root = new URL('./', scope).href
const staticUrls = new Set(files.map((name) => new URL(name, scope).href))
const baseRelative = (url) => url.origin === scope.origin && url.pathname.startsWith(scope.pathname)
  ? url.pathname.slice(scope.pathname.length) : ''

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(shell).then((cache) => cache.addAll([
    new Request(root, { cache: 'reload' }),
    ...Array.from(staticUrls, (url) => new Request(url, { cache: 'reload' })),
  ])))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key.startsWith(prefix + 'shell-') && key !== shell).map((key) => caches.delete(key))
  )).then(() => self.clients.claim()))
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || request.headers.has('range')) return
  const url = new URL(request.url)
  const path = baseRelative(url)
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return
  const data = !url.search && /^(?:quran-hafs|quran)\/(?:[1-9]\d?|10\d|11[0-4])\.json$/.test(path)
  const shellAsset = staticUrls.has(url.href)
  const captureAsset = !url.search && /^assets\/(?:inference\.worker|capture)-[\w-]+\.js$/.test(path)
  const navigation = request.mode === 'navigate' && (!path || path === 'index.html')
  if (!data && !shellAsset && !captureAsset && !navigation) return

  event.respondWith((async () => {
    const cache = await caches.open(data ? chapters : shell).catch(() => undefined)
    if (shellAsset || captureAsset || data) {
      // Precache requests and module requests can carry different Origin headers.
      const saved = await cache?.match(url.href, { ignoreVary: true }).catch(() => undefined)
      if (saved) return saved
      const fetched = await fetch(request)
      const mime = fetched.headers.get('content-type') ?? ''
      if (fetched.ok && (captureAsset && mime.includes('javascript') || data && mime.includes('json'))) {
        await cache?.put(request, fetched.clone()).catch(() => {})
      }
      return fetched
    }
    try {
      return await fetch(request)
    } catch {
      return (await cache?.match(root, { ignoreVary: true }).catch(() => undefined)) || Response.error()
    }
  })())
})
