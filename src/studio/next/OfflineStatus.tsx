import { useEffect, useState } from 'react'

export function OfflineStatus() {
  const read = () => ({
    online: typeof navigator === 'undefined' || navigator.onLine,
    shell: typeof navigator !== 'undefined' && Boolean(navigator.serviceWorker?.controller),
  })
  const [status, setStatus] = useState(read)
  useEffect(() => {
    const sync = () => setStatus(read())
    const worker = navigator.serviceWorker
    window.addEventListener('online', sync)
    window.addEventListener('offline', sync)
    worker?.addEventListener('controllerchange', sync)
    sync()
    return () => {
      window.removeEventListener('online', sync)
      window.removeEventListener('offline', sync)
      worker?.removeEventListener('controllerchange', sync)
    }
  }, [])
  return <section aria-label="التعلّم دون اتصال" className="rounded-3xl bg-card p-4 text-sm ring-1 ring-line">
    <h2 className="font-semibold">التعلّم دون اتصال</h2>
    <p className="mt-1 text-muted" role="status">
      {status.online ? 'الاتصال بالشبكة متاح.' : 'أنت دون اتصال بالشبكة.'}{' '}
      {status.shell ? 'يمكن إعادة فتح التطبيق واستخدام السور التي حُمّلت سابقًا عند توفر ذاكرة المتصفح.' : 'لم يجهز فتح التطبيق دون اتصال على هذا المتصفح.'}
    </p>
    <p className="mt-1 text-muted">للتسميع الذكي تنزيل مستقل. يحتاج التفسير والتلاوة المرجعية عادةً إلى اتصال.</p>
  </section>
}
