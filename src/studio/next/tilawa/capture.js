/* global AudioWorkletProcessor, registerProcessor, sampleRate */
class TasmeeCapture extends AudioWorkletProcessor {
  constructor(options) {
    super()
    this.size = Math.round(sampleRate * 0.32)
    this.buffer = new Float32Array(this.size)
    this.used = 0
    this.pending = 0
    this.limit = Math.min(12, Math.max(1, options?.processorOptions?.limit || 4))
    this.frames = 0
    this.finished = false
    this.port.onmessage = ({ data }) => {
      if (data === 'flush') {
        this.flushing = true
        this.finished = true
      } else if (data === 'ack') {
        this.pending = Math.max(0, this.pending - 1)
      }
      this.flushTail()
    }
  }

  flushTail() {
    if (!this.flushing || this.pending >= this.limit) return
    this.flushing = false
    this.overloaded = false
    if (this.used > 0) {
      const samples = this.buffer.subarray(0, this.used)
      this.used = 0
      this.port.postMessage({ samples, pending: this.pending + 1 }, [samples.buffer])
    }
    this.port.postMessage({ flushed: true, frames: this.frames })
  }

  process(inputs) {
    if (this.finished) return this.flushing === true || this.overloaded === true
    const channel = inputs[0]?.[0]
    if (!channel) return true
    for (let i = 0; i < channel.length; i++) {
      this.buffer[this.used++] = channel[i]
      this.frames++
      if (this.used === this.size) {
        if (this.pending >= this.limit) {
          this.finished = true
          this.overloaded = true
          this.port.postMessage({ overflow: true, frames: this.frames, discarded: channel.length - i - 1 })
          return true
        }
        this.pending++
        this.port.postMessage({ samples: this.buffer, pending: this.pending }, [this.buffer.buffer])
        this.buffer = new Float32Array(this.size)
        this.used = 0
      }
    }
    return true
  }
}
registerProcessor('qj-tasmee-capture', TasmeeCapture)
