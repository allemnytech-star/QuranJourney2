import type { Passage } from '../session'
import type { MistakeKind, ModelVariant, TilawaEvent } from '../learning/contracts'

export type CaptureProblem = 'capacity' | 'tail' | 'inference' | 'microphone' | 'left'
export type CaptureSummary = {
  problem?: CaptureProblem
  capturedMs: number
  processedMs: number
  discardedMs: number
  computeMs: number
  peakQueue: number
}

export type Request =
  | { kind: 'load'; variant: ModelVariant }
  | { kind: 'start'; passage?: Passage }
  | { kind: 'audio'; samples: Float32Array; sampleRate: number }
  | { kind: 'stop' }
export type Reply =
  | { kind: 'loaded'; supports: MistakeKind[]; backend: string }
  | { kind: 'started'; id: string }
  | { kind: 'audio' | 'stopped'; ms: number; computeMs: number; events: TilawaEvent[] }
export type Message =
  | { id: number; reply: Reply }
  | { id: number; error: string }
  | { progress: { stage: string; loaded: number; total: number } }
