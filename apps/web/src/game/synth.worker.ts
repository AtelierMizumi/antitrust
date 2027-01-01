import { type ClipJob, renderClip } from './synth'

export interface ClipRequest {
  key: string
  job: ClipJob
  sampleRate: number
}

self.onmessage = (e: MessageEvent<ClipRequest>) => {
  const { key, job, sampleRate } = e.data
  const data = renderClip(job, sampleRate)
  self.postMessage({ key, data }, { transfer: [data.buffer] })
}
