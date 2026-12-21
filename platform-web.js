// Web platform adapter for Mine Delve (zero tracking, safe storage fallback, QA tagging).
const mem = new Map()

export const BUILD_ID = 'mine-delve-web-20261221'
export const EXPERIMENT_ID = 'exp-2026-12-21-mine-delve-01'

export const storage = {
  get(k) {
    try {
      const v = window.localStorage.getItem(k)
      return v !== null ? v : (mem.get(k) ?? null)
    } catch (_) {
      return mem.get(k) ?? null
    }
  },
  set(k, v) {
    const s = String(v)
    mem.set(k, s)
    try { window.localStorage.setItem(k, s); return true } catch (_) { return false }
  }
}

export function isQaSession() {
  try {
    const q = new URLSearchParams(window.location.search)
    if (q.get('qa') === '1') return true
    const h = window.location.hostname
    return h === '127.0.0.1' || h === 'localhost' || h === ''
  } catch (_) {
    return false
  }
}

const events = []
const t0 = Date.now()

export const telemetry = {
  isQa: isQaSession(),
  track(event, props = {}) {
    const rec = {
      event, ts: new Date().toISOString(), elapsed_ms: Date.now() - t0,
      build_id: BUILD_ID, experiment_id: EXPERIMENT_ID, is_qa: this.isQa, ...props
    }
    events.push(rec)
    if (events.length > 200) events.shift()
    return rec
  },
  list() { return events.slice() }
}

export async function shareScore(text) {
  try {
    if (navigator.share) { await navigator.share({ title: 'Mine Delve', text }); return { ok: true, method: 'web_share' } }
  } catch (e) { if (e && e.name === 'AbortError') return { ok: false, method: 'cancelled' } }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text)
      return { ok: true, method: 'clipboard' }
    }
  } catch (_) {}
  return { ok: false, method: 'unavailable' }
}
