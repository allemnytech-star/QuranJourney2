import { useSyncExternalStore } from 'react'
import type { MistakeKind, ModelVariant, TilawaEngine, TilawaEvent } from '../learning/contracts'
import capture from './capture.js?url'
import { MODEL_CACHE, MODELS, modelCacheUrl, supportedDevice } from './models'
import type { CaptureProblem, CaptureSummary, Message, Reply, Request } from './protocol'

type Model = 'empty' | 'downloading' | 'initializing' | 'ready' | 'failed'
type Mic = 'idle' | 'permission' | 'listening' | 'stopping'
type View = { model: Model; variant: ModelVariant; progress: number; mic: Mic; id?: string; ms: number; level: number; error?: string; capture?: CaptureSummary }
const initial: View = { model: 'empty', variant: 'light', progress: 0, mic: 'idle', ms: 0, level: 0 }
const listeners = new Set<() => void>()
let view = initial
const update = (patch: Partial<View>) => { view = { ...view, ...patch }; listeners.forEach((f) => f()) }
export const useTilawa = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f) }, () => view, () => initial)
export const getTilawa = () => view

const errors: Record<string, string> = {
  unsupported: 'متصفحك لا يدعم التسميع الآلي على الجهاز. يمكنك التسميع يدويًا.',
  missing: 'جهّز نموذج التسميع أولًا.',
  denied: 'لم يُمنح إذن الميكروفون. يمكنك السماح به في المتصفح أو التسميع يدويًا.',
  microphone: 'تعذّر تشغيل الميكروفون. تحقّق من إعدادات الجهاز.',
  tail: 'تعذّر تأكيد معالجة نهاية التسجيل. يمكنك إعادة التسميع.',
  capacity: 'توقّف الالتقاط لأن المعالجة تأخّرت. يمكنك إعادة التسميع أو التسميع يدويًا.',
  left: 'توقّف التسميع عند مغادرة الشاشة.',
  inference: 'توقّف محرك التسميع. أعد تجهيز النموذج أو تابع يدويًا.',
  storage: 'تعذّر حفظ النموذج. تحقّق من مساحة التخزين.',
  download: 'تعذّر تجهيز النموذج. تحقّق من الاتصال أو جرّب النموذج الخفيف.',
  integrity: 'تعذّر التحقّق من سلامة ملفات النموذج. احذف النسخة المحلية وحاول مجددًا.',
}

class BrowserTilawa implements TilawaEngine {
  supports: MistakeKind[] = []
  private worker?: Worker
  private sequence = 0
  private pending = new Map<number, { resolve: (reply: Reply) => void; reject: (error: Error) => void }>()
  private context?: AudioContext
  private stream?: MediaStream
  private source?: MediaStreamAudioSourceNode
  private node?: AudioWorkletNode
  private gain?: GainNode
  private onEvent?: (e: TilawaEvent) => void
  private permissionPending = false
  private capture?: CaptureSummary
  private rate = 1
  private sentFrames = 0
  private acknowledgedFrames = 0
  private flushDone?: (ok: boolean) => void

  private request(request: Request): Promise<Reply> {
    const worker = this.worker
    if (!worker) return Promise.reject(new Error('Worker unavailable'))
    const id = ++this.sequence
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      try {
        worker.postMessage({ id, request }, request.kind === 'audio' ? [request.samples.buffer] : [])
      } catch (error) {
        this.pending.delete(id)
        reject(error)
      }
    })
  }

  async load(variant: ModelVariant, onProgress: (loaded: number, total: number) => void, signal: AbortSignal) {
    if (this.permissionPending || view.mic !== 'idle' || view.model === 'downloading' || view.model === 'initializing') return
    if (!supportedDevice()) { update({ error: errors.unsupported }); return }
    if (this.worker && view.model === 'ready' && view.variant === variant) return
    await this.release()
    if (signal.aborted) return
    update({ model: 'downloading', variant, progress: 0, error: undefined })
    let worker: Worker | undefined
    const abort = () => { if (this.worker === worker) void this.release() }
    try {
      worker = new Worker(new URL('./inference.worker.ts', import.meta.url), { type: 'module' })
      this.worker = worker
      worker.onmessage = ({ data }: MessageEvent<Message>) => {
        if (this.worker !== worker) return
        if ('progress' in data) {
          const p = data.progress
          if (p.stage === 'model') {
            onProgress(p.loaded, p.total)
            update({ progress: p.total ? Math.min(1, p.loaded / p.total) : 0 })
          }
          if (p.stage === 'warmup') update({ model: 'initializing' })
          return
        }
        const pending = this.pending.get(data.id)
        this.pending.delete(data.id)
        if ('error' in data) pending?.reject(new Error(data.error))
        else pending?.resolve(data.reply)
      }
      worker.onerror = () => {
        if (this.worker !== worker) return
        if (view.mic === 'idle') this.fail('download')
        else this.breakTake('inference')
      }
      signal.addEventListener('abort', abort, { once: true })
      if (signal.aborted) { abort(); return }
      const reply = await this.request({ kind: 'load', variant })
      if (reply.kind !== 'loaded') throw new Error('Unexpected load reply')
      this.supports = reply.supports
      update({ model: 'ready', progress: 1 })
    } catch (error) {
      if (!signal.aborted && (this.worker === worker || !worker)) {
        const message = error instanceof Error ? error.message : ''
        this.fail(/checksum|integrity|truncat/i.test(message) ? 'integrity' : /quota|budget|storage/i.test(message) ? 'storage' : 'download')
      }
    } finally {
      signal.removeEventListener('abort', abort)
    }
  }

  async start(opts: Parameters<TilawaEngine['start']>[0], on: (e: TilawaEvent) => void) {
    if (this.permissionPending || view.mic !== 'idle') return
    if (view.model !== 'ready' || !this.worker) { update({ error: errors.missing }); return }
    const worker = this.worker
    this.onEvent = on
    this.capture = { capturedMs: 0, processedMs: 0, discardedMs: 0, computeMs: 0, peakQueue: 0 }
    this.sentFrames = 0
    this.acknowledgedFrames = 0
    update({ mic: 'permission', id: undefined, ms: 0, level: 0, error: undefined, capture: undefined })
    let context: AudioContext
    try {
      context = this.context = new AudioContext()
      void context.resume().catch(() => {})
      this.permissionPending = true
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
      if (this.worker !== worker || getTilawa().mic !== 'permission') {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      this.stream = stream
      for (const track of stream.getTracks()) track.onended = () => { if (this.stream === stream && view.mic === 'listening') void this.finish('microphone') }
      await context.audioWorklet.addModule(capture)
      if (this.worker !== worker) return
      if (context.state !== 'running') await context.resume()
      if (this.worker !== worker) return
      const reply = await this.request({ kind: 'start', passage: opts.mode === 'passage' ? opts.passage : undefined })
      if (reply.kind !== 'started') throw new Error('Unexpected session reply')
      if (this.worker !== worker) return
      const source = this.source = context.createMediaStreamSource(stream)
      const node = this.node = new AudioWorkletNode(context, 'qj-tasmee-capture', { processorOptions: { limit: 12 } })
      const gain = this.gain = context.createGain()
      gain.gain.value = 0
      this.rate = context.sampleRate
      node.onprocessorerror = () => { if (this.node === node) this.breakTake('microphone') }
      node.port.onmessage = ({ data }) => {
        if (this.node !== node || this.worker !== worker) return
        const capture = this.capture
        if (!capture) return
        if (data.frames !== undefined) capture.capturedMs = data.frames * 1000 / this.rate
        if (data.flushed) { this.flushDone?.(true); return }
        if (data.overflow) {
          capture.discardedMs += data.discarded * 1000 / this.rate
          void this.finish('capacity')
          return
        }
        const samples: Float32Array = data.samples
        const frames = samples.length
        this.sentFrames += frames
        capture.capturedMs = Math.max(capture.capturedMs, this.sentFrames * 1000 / this.rate)
        capture.peakQueue = Math.max(capture.peakQueue, data.pending)
        let squared = 0
        for (const sample of samples) squared += sample * sample
        if (view.mic === 'listening') update({ ms: capture.capturedMs, level: Math.min(1, Math.sqrt(squared / frames) * 5) })
        void this.request({ kind: 'audio', samples, sampleRate: context.sampleRate }).then((result) => {
          if (result.kind !== 'audio' || this.worker !== worker || this.capture !== capture) return
          this.acknowledgedFrames += frames
          capture.processedMs = this.acknowledgedFrames * 1000 / this.rate
          capture.computeMs += result.computeMs
          if (this.node === node) node.port.postMessage('ack')
          result.events.forEach(on)
        }, () => { if (this.worker === worker) this.breakTake('inference') })
      }
      update({ mic: 'listening', id: reply.id })
      source.connect(node).connect(gain).connect(context.destination)
    } catch (error) {
      if (this.worker === worker) {
        const name = error instanceof Error ? error.name : ''
        const code = name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'microphone'
        await this.closeMic()
        update({ mic: 'idle', error: errors[code] })
      }
    } finally {
      this.permissionPending = false
    }
  }

  private flushMic() {
    const { node, stream } = this
    if (!node) return Promise.resolve(false)
    return new Promise<boolean>((resolve) => {
      const timeout = setTimeout(() => this.flushDone?.(false), 12_000)
      this.flushDone = (ok) => { clearTimeout(timeout); this.flushDone = undefined; resolve(ok) }
      node.port.postMessage('flush')
      stream?.getTracks().forEach((track) => { track.onended = null; track.stop() })
    })
  }

  private closeMic() {
    this.flushDone?.(false)
    const { stream, context, source, node, gain } = this
    this.stream = undefined
    this.context = undefined
    this.source = undefined
    this.node = undefined
    this.gain = undefined
    if (node) { node.port.onmessage = null; node.port.close(); node.disconnect() }
    source?.disconnect()
    gain?.disconnect()
    stream?.getTracks().forEach((track) => { track.onended = null; track.stop() })
    return context && context.state !== 'closed' ? context.close().catch(() => {}) : Promise.resolve()
  }

  async stop() {
    if (view.mic === 'permission') { await this.release(); return }
    await this.finish()
  }

  private async finish(problem?: CaptureProblem) {
    if (view.mic !== 'listening') return
    const worker = this.worker
    update({ mic: 'stopping', level: 0 })
    let deadline: ReturnType<typeof setTimeout> | undefined
    try {
      const flushed = await this.flushMic()
      if (this.worker !== worker) return
      await this.closeMic()
      const result = await Promise.race([
        this.request({ kind: 'stop' }),
        new Promise<never>((_, reject) => { deadline = setTimeout(() => reject(new Error('Inference drain timeout')), 20_000) }),
      ])
      if (this.worker !== worker) return
      if (result.kind !== 'stopped') throw new Error('Unexpected stop reply')
      if (this.capture) this.capture.computeMs += result.computeMs
      result.events.forEach((event) => this.onEvent?.(event))
      this.emitEnd(problem ?? (flushed ? undefined : 'tail'))
    } catch {
      if (this.worker === worker) this.breakTake(problem ?? 'inference')
    } finally { clearTimeout(deadline) }
  }

  private emitEnd(problem?: CaptureProblem) {
    const capture = this.capture
    const callback = this.onEvent
    this.capture = undefined
    this.onEvent = undefined
    if (capture) {
      capture.problem = problem
      update({ mic: 'idle', ms: capture.capturedMs, capture, level: 0, error: problem ? errors[problem] : undefined })
    }
    if (view.id) callback?.({ kind: 'end' })
  }

  private breakTake(problem: CaptureProblem) {
    void this.closeMic()
    this.emitEnd(problem)
    if (problem !== 'left') this.fail(problem)
  }

  leave() {
    if (view.mic === 'listening' || view.mic === 'stopping') this.breakTake('left')
    void this.release()
  }

  private fail(code: string) {
    void this.release()
    update({ model: 'failed', error: errors[code] })
  }

  async release() {
    const closing = this.closeMic()
    this.worker?.terminate()
    this.worker = undefined
    for (const waiter of this.pending.values()) waiter.reject(new Error('Released'))
    this.pending.clear()
    this.supports = []
    this.onEvent = undefined
    this.capture = undefined
    update({ model: 'empty', mic: 'idle', level: 0, progress: 0, error: undefined })
    await closing
  }
}

export const tilawa = new BrowserTilawa()
let download: AbortController | undefined
export function loadTilawa(variant: ModelVariant) {
  if (download) return
  const task = download = new AbortController()
  void tilawa.load(variant, () => {}, task.signal).finally(() => { if (download === task) download = undefined })
}
export function cancelTilawa() { download?.abort() }

export async function cachedModels() {
  if (typeof caches === 'undefined') return []
  const cache = await caches.open(MODEL_CACHE)
  const keys = (await cache.keys()).map((key) => key.url)
  return (Object.keys(MODELS) as ModelVariant[]).filter((variant) => keys.includes(modelCacheUrl(variant)))
}

export async function deleteTilawa(variant: ModelVariant) {
  if (download || view.mic !== 'idle' || typeof caches === 'undefined') return
  if (view.variant === variant && view.model === 'ready') await tilawa.release()
  await (await caches.open(MODEL_CACHE)).delete(modelCacheUrl(variant))
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('pagehide', () => { cancelTilawa(); tilawa.leave() })
}
