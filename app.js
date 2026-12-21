// Mine Delve UI controller (exp-2026-12-21-mine-delve-01)
import { DungeonRun, RELICS, FLOOR_CONFIGS } from './core/dungeon.js'
import { BUILD_ID, storage, telemetry, shareScore } from './platform-web.js'
import { audio } from './audio.js'

const BEST_KEY = 'minedelve_best_gold_v1'

let mode = 'arcade'
let flagMode = false
let run = null
let runCounter = 0

function bestGold() {
  return Number(storage.get(BEST_KEY) || 0)
}

function saveBestGold(val) {
  if (val > bestGold()) storage.set(BEST_KEY, String(val))
}

function todayStr() {
  return new Date().toISOString().slice(0, 10)
}

function startRun(newMode = mode, reason = 'start') {
  mode = newMode
  runCounter += 1
  const seed = mode === 'daily'
    ? `daily-${todayStr()}`
    : (Date.now() ^ (runCounter * 2654435761)) >>> 0
  run = new DungeonRun(seed, mode)
  flagMode = false
  document.getElementById('modal-relic').classList.add('hidden')
  document.getElementById('modal-end').classList.add('hidden')
  document.getElementById('mode-sub').textContent = mode === 'daily'
    ? `Daily Vault · ${todayStr()}`
    : `5-Floor Vault Run · Best ${bestGold()}g`
  const modeBtn = document.getElementById('btn-mode')
  modeBtn.textContent = mode === 'daily' ? 'Arcade Run' : 'Daily Vault'
  modeBtn.classList.toggle('active', mode === 'daily')
  if (reason === 'second_round') telemetry.track('second_round_start', { mode })
  render()
}

function showToast(msg) {
  const el = document.getElementById('toast')
  el.textContent = msg
  el.classList.remove('hidden')
  clearTimeout(showToast._t)
  showToast._t = setTimeout(() => el.classList.add('hidden'), 1800)
}

function render() {
  const cfg = run.config
  document.getElementById('stat-floor').textContent = `${cfg.floor} / ${FLOOR_CONFIGS.length}`
  document.getElementById('stat-hearts').textContent =
    '❤️'.repeat(Math.max(0, run.hearts)) + '🖤'.repeat(Math.max(0, run.maxHearts - run.hearts))
  document.getElementById('stat-banked').textContent = `${run.bankedGold}g`
  document.getElementById('stat-loot').textContent = `+${run.projectedFloorPayout}g (${run.greedMultiplier.toFixed(1)}×)`

  let flagged = 0
  for (let r = 0; r < run.size; r++) for (let c = 0; c < run.size; c++) if (run.grid[r][c].flagged || run.grid[r][c].exploded || run.grid[r][c].defused) flagged++
  document.getElementById('stat-mines').textContent = `${Math.max(0, run.mineCount - flagged)} / ${run.mineCount}`

  // Relic bar
  const rbar = document.getElementById('relic-bar')
  if (run.relics.length === 0) {
    const pct = Math.round(run.clearRatio * 100)
    rbar.innerHTML = `<span class="relic-hint">${cfg.name} · Cleared ${pct}% safe tiles. ${run.canDescend ? 'Stairs unlocked — cash out or dig deeper for 2.0×!' : 'Dig 45% or uncover 🪜 stairs to descend.'}</span>`
  } else {
    rbar.innerHTML = run.relics.map((id) => {
      const m = RELICS.find((x) => x.id === id)
      return `<span class="relic-tag" title="${m.desc}">${m.icon} ${m.name}</span>`
    }).join('')
  }

  // Flag mode button
  const flagBtn = document.getElementById('btn-flag-mode')
  flagBtn.textContent = flagMode ? '🚩 Mode: Flag' : '⛏️ Mode: Dig'
  flagBtn.classList.toggle('flag-on', flagMode)
  flagBtn.setAttribute('aria-pressed', String(flagMode))

  // Descend CTA
  const descBtn = document.getElementById('btn-descend')
  if (run.canDescend) {
    descBtn.disabled = false
    descBtn.classList.add('ready')
    const verb = run.floorIndex === FLOOR_CONFIGS.length - 1 ? 'ESCAPE & BANK' : 'DESCEND & BANK'
    descBtn.textContent = `🪜 ${verb} (+${run.projectedFloorPayout}g)`
  } else {
    descBtn.disabled = true
    descBtn.classList.remove('ready')
    const need = Math.max(0, 45 - Math.round(run.clearRatio * 100))
    descBtn.textContent = `🪜 Dig ${need}% more (or find 🪜)`
  }

  // Render Grid
  const gridEl = document.getElementById('grid')
  gridEl.style.gridTemplateColumns = `repeat(${run.size}, minmax(0, 1fr))`
  gridEl.style.gridTemplateRows = `repeat(${run.size}, minmax(0, 1fr))`
  gridEl.innerHTML = ''

  for (let r = 0; r < run.size; r++) {
    for (let c = 0; c < run.size; c++) {
      const cell = run.grid[r][c]
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.r = String(r)
      btn.dataset.c = String(c)

      if (!cell.revealed) {
        btn.className = `tile hidden-tile${cell.flagged ? ' flagged' : ''}`
        btn.textContent = cell.flagged ? '🚩' : ''
        btn.setAttribute('aria-label', `Tile ${r + 1},${c + 1}${cell.flagged ? ' flagged' : ''}`)
      } else if (cell.exploded) {
        btn.className = 'tile open-tile exploded'
        btn.textContent = '💥'
      } else if (cell.defused) {
        btn.className = 'tile open-tile defused'
        btn.textContent = '🪢'
      } else if (cell.mine) {
        btn.className = 'tile open-tile exploded'
        btn.textContent = '💣'
      } else {
        const cls = ['tile', 'open-tile']
        if ((r + c) % 2 === 1) cls.push('alt')
        if (cell.chest) cls.push('chest')
        if (cell.exit) cls.push('exit')
        if (cell.adj > 0) cls.push('has-num', `n${Math.min(6, cell.adj)}`)
        btn.className = cls.join(' ')

        if (cell.exit) {
          btn.innerHTML = `${cell.adj > 0 ? cell.adj : '🪜'}${cell.adj > 0 ? '<span class="tile-badge">🪜</span>' : ''}`
        } else if (cell.chest) {
          btn.innerHTML = `${cell.adj > 0 ? cell.adj : '💰'}${cell.adj > 0 ? '<span class="tile-badge">💰</span>' : ''}`
        } else {
          btn.textContent = cell.adj > 0 ? String(cell.adj) : ''
        }
      }

      btn.addEventListener('click', () => handleTileClick(r, c, false))
      btn.addEventListener('contextmenu', (e) => {
        e.preventDefault()
        handleTileClick(r, c, true)
      })
      gridEl.appendChild(btn)
    }
  }
}

function handleTileClick(r, c, isRightClick) {
  if (run.status !== 'playing') return
  const cell = run.grid[r][c]
  if ((isRightClick || flagMode) && !cell.revealed) {
    const res = run.toggleFlag(r, c)
    if (res.action !== 'ignored') audio.flag()
    render()
    return
  }

  const prevDigs = run.totalDigs
  const res = run.dig(r, c)
  if (prevDigs === 0 && run.totalDigs > 0) telemetry.track('first_valid_action', { floor: run.config.floor })

  if (res.action === 'safe') {
    if (run.grid[r][c].chest) { audio.chest(); showToast('Found Gem Chest! +50g') }
    else if (run.grid[r][c].exit) { audio.chest(); showToast('Vault Stairs found! Descend anytime.') }
    else audio.dig()
  } else if (res.action === 'floor_full_clear') {
    audio.win()
    showToast('100% Floor Clear! +60g Bonus!')
  } else if (res.action === 'defused') {
    audio.defuse()
    showToast('Safety Rope defused the mine!')
  } else if (res.action === 'mine') {
    audio.boom()
    showToast(`Boom! -1 Heart (${res.heartsLeft} left)`)
  } else if (res.action === 'dead') {
    audio.boom()
    render()
    openEndModal(false)
    return
  }
  render()
}

function openRelicModal(payout, choices) {
  document.getElementById('relic-bank-note').textContent = `BANKED +${payout}g · TOTAL ${run.bankedGold}g`
  const list = document.getElementById('relic-choices')
  list.innerHTML = choices.map((rel) => `
    <button type="button" class="relic-card" data-relic="${rel.id}">
      <span class="relic-card-icon">${rel.icon}</span>
      <div>
        <div class="relic-card-name">${rel.name}</div>
        <div class="relic-card-desc">${rel.desc}</div>
      </div>
    </button>
  `).join('')
  list.querySelectorAll('.relic-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      run.pickRelic(btn.dataset.relic)
      audio.descend()
      document.getElementById('modal-relic').classList.add('hidden')
      render()
    })
  })
  document.getElementById('modal-relic').classList.remove('hidden')
}

function openEndModal(won) {
  saveBestGold(run.bankedGold)
  document.getElementById('end-icon').textContent = won ? '🏆' : '💥'
  document.getElementById('end-title').textContent = won ? 'Vault Conquered!' : 'Vault Collapsed!'
  document.getElementById('end-body').textContent = won
    ? `You escaped all ${FLOOR_CONFIGS.length} floors with ${run.bankedGold}g banked!`
    : `Lost your last heart on Floor ${run.config.floor} (${run.floorGold}g unbanked lost). Banked loot: ${run.bankedGold}g.`
  document.getElementById('end-stats').innerHTML = `
    <div class="end-box"><strong>${run.bankedGold}g</strong><span>Banked Gold</span></div>
    <div class="end-box"><strong>${run.floorsCleared}/${FLOOR_CONFIGS.length}</strong><span>Floors</span></div>
    <div class="end-box"><strong>${run.relics.length}</strong><span>Relics</span></div>
  `
  document.getElementById('btn-switch-daily').textContent = mode === 'daily' ? 'Play Arcade Run' : 'Try Daily Vault'
  document.getElementById('modal-end').classList.remove('hidden')
  telemetry.track('run_end', { won, banked_gold: run.bankedGold, floors_cleared: run.floorsCleared })
}

// Bind controls
document.getElementById('btn-flag-mode').addEventListener('click', () => {
  flagMode = !flagMode
  audio.flag()
  render()
})
document.getElementById('btn-descend').addEventListener('click', () => {
  const res = run.descend()
  if (res.action === 'won') {
    audio.win()
    render()
    openEndModal(true)
  } else if (res.action === 'relic_pick') {
    audio.descend()
    render()
    openRelicModal(res.payout, res.choices)
  } else if (res.action === 'next_floor') {
    audio.descend()
    render()
  }
})
document.getElementById('btn-new').addEventListener('click', () => startRun(mode, 'second_round'))
document.getElementById('btn-mode').addEventListener('click', () => startRun(mode === 'daily' ? 'arcade' : 'daily', 'mode_switch'))
document.getElementById('btn-play-again').addEventListener('click', () => startRun(mode, 'second_round'))
document.getElementById('btn-switch-daily').addEventListener('click', () => startRun(mode === 'daily' ? 'arcade' : 'daily', 'second_round'))
document.getElementById('btn-share').addEventListener('click', async () => {
  const txt = `MINE DELVE (${mode === 'daily' ? todayStr() : 'Vault Run'}): ${run.bankedGold}g banked · ${run.floorsCleared}/${FLOOR_CONFIGS.length} floors · ${run.relics.length} relics!`
  const r = await shareScore(txt)
  if (r.ok) showToast(r.method === 'clipboard' ? 'Score copied!' : 'Shared!')
  else if (r.method !== 'cancelled') showToast('Copy unavailable in this browser')
})

const muteBtn = document.getElementById('btn-mute')
muteBtn.textContent = audio.muted ? '🔇' : '🔊'
muteBtn.addEventListener('click', () => {
  const m = audio.toggleMute()
  muteBtn.textContent = m ? '🔇' : '🔊'
  muteBtn.setAttribute('aria-pressed', String(m))
})

// Boot
telemetry.track('page_open', { build_id: BUILD_ID })
startRun('arcade', 'cold_start')
telemetry.track('board_ready', { floor: 1 })

// Read-only QA inspection hook
window.__MINEDELVE_QA__ = {
  buildId: BUILD_ID,
  getState: () => ({
    mode,
    floor: run.config.floor,
    size: run.size,
    hearts: run.hearts,
    maxHearts: run.maxHearts,
    bankedGold: run.bankedGold,
    floorGold: run.floorGold,
    safeRevealed: run.safeRevealed,
    totalSafe: run.totalSafe,
    canDescend: run.canDescend,
    status: run.status,
    relics: run.relics.slice(),
    events: telemetry.list()
  }),
  findSafeUnrevealed: () => {
    for (let r = 0; r < run.size; r++) {
      for (let c = 0; c < run.size; c++) {
        const cell = run.grid[r][c]
        if (!cell.revealed && !cell.mine) return [r, c]
      }
    }
    return null
  },
  findMineUnrevealed: () => {
    for (let r = 0; r < run.size; r++) {
      for (let c = 0; c < run.size; c++) {
        const cell = run.grid[r][c]
        if (!cell.revealed && cell.mine) return [r, c]
      }
    }
    return null
  }
}
