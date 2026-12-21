// Synthesized dungeon foley (stone chisel, coin clink, mine boom, shield clang, vault fanfare).
import { storage } from './platform-web.js'

const KEY = 'minedelve_mute_v1'
let ctx = null
let muted = storage.get(KEY) === '1'

function ac() {
  if (muted) return null
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return null
    try { ctx = new AC() } catch (_) { return null }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {})
  return ctx
}

function tone(freq, dur, type = 'triangle', vol = 0.08, delay = 0) {
  const c = ac()
  if (!c) return
  try {
    const t = c.currentTime + delay
    const o = c.createOscillator(), g = c.createGain()
    o.type = type
    o.frequency.setValueAtTime(freq, t)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g); g.connect(c.destination)
    o.start(t); o.stop(t + dur + 0.02)
  } catch (_) {}
}

export const audio = {
  get muted() { return muted },
  toggleMute() { muted = !muted; storage.set(KEY, muted ? '1' : '0'); return muted },
  dig() { tone(360, 0.05, 'triangle', 0.06); tone(540, 0.06, 'sine', 0.04, 0.02) },
  chest() { tone(660, 0.09, 'triangle', 0.08); tone(880, 0.14, 'sine', 0.08, 0.06) },
  flag() { tone(480, 0.05, 'square', 0.04) },
  defuse() { tone(780, 0.10, 'triangle', 0.07); tone(1040, 0.14, 'sine', 0.06, 0.05) },
  boom() { tone(130, 0.22, 'sawtooth', 0.09); tone(85, 0.28, 'sawtooth', 0.07, 0.06) },
  descend() {
    tone(440, 0.12, 'triangle', 0.07, 0)
    tone(554.37, 0.14, 'triangle', 0.07, 0.07)
    tone(659.25, 0.20, 'triangle', 0.08, 0.14)
  },
  win() {
    tone(523.25, 0.14, 'triangle', 0.08, 0)
    tone(659.25, 0.14, 'triangle', 0.08, 0.09)
    tone(783.99, 0.16, 'triangle', 0.09, 0.18)
    tone(1046.5, 0.30, 'sine', 0.08, 0.27)
  }
}
