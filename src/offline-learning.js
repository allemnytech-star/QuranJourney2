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
    const cache = await caches.open(data ? chapters : shell)
    if (shellAsset || captureAsset) {
      // Precache requests and module requests can carry different Origin headers.
      const saved = await cache.match(url.href, { ignoreVary: true })
      if (saved) return saved
      const fetched = await fetch(request)
      if (captureAsset && fetched.ok && /javascript/.test(fetched.headers.get('content-type') ?? '')) {
        await cache.put(request, fetched.clone()).catch(() => {})
      }
      return fetched
    }
    try {
      const response = await fetch(request)
      if (data && response.ok && response.headers.get('content-type')?.includes('json')) {
        await cache.put(request, response.clone()).catch(() => {})
      }
      return response
    } catch {
      return (await cache.match(navigation ? root : url.href, { ignoreVary: true })) || Response.error()
    }
  })())
})
