// Deterministic Roguelike Minesweeper core for Mine Delve (exp-2026-12-21-mine-delve-01).
// Guarantees first click on every floor is a safe 0-mine opening; supports push-your-luck exit,
// greed multiplier, chord-opening, and 6 distinct synergistic relics.

export const RELICS = [
  {
    id: 'scanner',
    name: 'Brass Scanner',
    icon: '🧭',
    desc: 'Auto-flags 1 hidden mine at the start of every floor.'
  },
  {
    id: 'buckler',
    name: 'Iron Buckler',
    icon: '🛡️',
    desc: 'Gain +1 Max Heart and immediately restore 1 Heart.'
  },
  {
    id: 'pickaxe',
    name: 'Gilded Pick',
    icon: '⛏️',
    desc: '+50% Gold from every tile dug and treasure chest.'
  },
  {
    id: 'lantern',
    name: 'Corner Lantern',
    icon: '🏮',
    desc: 'Automatically reveals safe corner tiles on each new floor.'
  },
  {
    id: 'rope',
    name: 'Safety Rope',
    icon: '🪢',
    desc: 'Defuses the first mine hit on each floor without losing a Heart.'
  },
  {
    id: 'compass',
    name: 'Greed Compass',
    icon: '💎',
    desc: '+25% bonus floor bank gold when you dig past 70% of safe tiles.'
  }
]

export const FLOOR_CONFIGS = [
  { floor: 1, name: 'Sunlit Antechamber', size: 6, mines: 6, chests: 2, baseGold: 10 },
  { floor: 2, name: 'Amber Gallery', size: 6, mines: 8, chests: 2, baseGold: 14 },
  { floor: 3, name: 'Sunken Treasury', size: 7, mines: 11, chests: 3, baseGold: 18 },
  { floor: 4, name: 'Obsidian Crypt', size: 7, mines: 13, chests: 3, baseGold: 22 },
  { floor: 5, name: 'Dragon Vault', size: 7, mines: 15, chests: 4, baseGold: 30 }
]

export function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function hashSeed(str) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export function neighbors(r, c, size) {
  const out = []
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue
      const nr = r + dr, nc = c + dc
      if (nr >= 0 && nr < size && nc >= 0 && nc < size) out.push([nr, nc])
    }
  }
  return out
}

export class DungeonRun {
  constructor(seed = 20261221, mode = 'arcade') {
    this.seed = typeof seed === 'string' ? hashSeed(seed) : (seed >>> 0)
    this.mode = mode
    this.rnd = mulberry32(this.seed)
    this.floorIndex = 0
    this.hearts = 2
    this.maxHearts = 2
    this.bankedGold = 0
    this.floorGold = 0
    this.relics = []
    this.status = 'playing' // 'playing' | 'relic_pick' | 'won' | 'dead'
    this.relicChoices = []
    this.floorsCleared = 0
    this.totalDigs = 0
    this.initFloor()
  }

  get config() { return FLOOR_CONFIGS[this.floorIndex] }
  hasRelic(id) { return this.relics.includes(id) }

  initFloor() {
    const cfg = this.config
    this.size = cfg.size
    this.mineCount = cfg.mines
    this.populated = false
    this.floorGold = 0
    this.safeRevealed = 0
    this.totalSafe = cfg.size * cfg.size - cfg.mines
    this.exitFound = false
    this.ropeUsed = false
    this.combo = 0
    this.grid = Array.from({ length: cfg.size }, (_, r) =>
      Array.from({ length: cfg.size }, (_, c) => ({
        r, c, mine: false, chest: false, exit: false,
        adj: 0, revealed: false, flagged: false, exploded: false, defused: false
      }))
    )
  }

  // Populate mines, chests, and staircase AFTER first click so first click + neighbors are guaranteed safe!
  populateSafeAround(safeR, safeC) {
    const cfg = this.config
    const size = cfg.size
    const banned = new Set([`${safeR},${safeC}`])
    for (const [nr, nc] of neighbors(safeR, safeC, size)) banned.add(`${nr},${nc}`)

    const pool = []
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!banned.has(`${r},${c}`)) pool.push([r, c])
      }
    }
    // Fisher-Yates shuffle
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(this.rnd() * (i + 1))
      ;[pool[i], pool[j]] = [pool[j], pool[i]]
    }

    // Place mines
    const minesToPlace = Math.min(cfg.mines, pool.length)
    for (let i = 0; i < minesToPlace; i++) {
      const [r, c] = pool[i]
      this.grid[r][c].mine = true
    }

    // Compute neighbor counts
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (this.grid[r][c].mine) continue
        let cnt = 0
        for (const [nr, nc] of neighbors(r, c, size)) {
          if (this.grid[nr][nc].mine) cnt++
        }
        this.grid[r][c].adj = cnt
      }
    }

    // Collect safe non-starting cells for chests & vault staircase
    const safePool = []
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!this.grid[r][c].mine && !(r === safeR && c === safeC)) safePool.push([r, c])
      }
    }
    for (let i = safePool.length - 1; i > 0; i--) {
      const j = Math.floor(this.rnd() * (i + 1))
      ;[safePool[i], safePool[j]] = [safePool[j], safePool[i]]
    }

    if (safePool.length > 0) {
      const [er, ec] = safePool[0]
      this.grid[er][ec].exit = true
    }
    for (let i = 1; i <= cfg.chests && i < safePool.length; i++) {
      const [cr, cc] = safePool[i]
      this.grid[cr][cc].chest = true
    }

    this.populated = true

    // Apply start-of-floor relics
    if (this.hasRelic('scanner')) {
      for (let r = 0; r < size; r++) {
        let done = false
        for (let c = 0; c < size; c++) {
          if (this.grid[r][c].mine && !this.grid[r][c].flagged) {
            this.grid[r][c].flagged = true
            done = true
            break
          }
        }
        if (done) break
      }
    }
    if (this.hasRelic('lantern')) {
      const corners = [[0, 0], [0, size - 1], [size - 1, 0], [size - 1, size - 1]]
      for (const [cr, cc] of corners) {
        if (!this.grid[cr][cc].mine && !this.grid[cr][cc].revealed && !(cr === safeR && cc === safeC)) {
          this._revealSafeCell(cr, cc)
        }
      }
    }
  }

  get clearRatio() {
    return this.totalSafe > 0 ? this.safeRevealed / this.totalSafe : 0
  }

  get greedMultiplier() {
    if (this.clearRatio >= 0.85) return 2.0
    if (this.clearRatio >= 0.65) return 1.5
    if (this.clearRatio >= 0.45) return 1.2
    return 1.0
  }

  get canDescend() {
    return this.status === 'playing' && (this.exitFound || this.clearRatio >= 0.45)
  }

  get projectedFloorPayout() {
    let mult = this.greedMultiplier
    if (this.hasRelic('compass') && this.clearRatio >= 0.70) mult += 0.25
    return Math.round(this.floorGold * mult)
  }

  toggleFlag(r, c) {
    if (this.status !== 'playing') return { action: 'ignored' }
    const cell = this.grid[r]?.[c]
    if (!cell || cell.revealed) return { action: 'ignored' }
    cell.flagged = !cell.flagged
    return { action: cell.flagged ? 'flagged' : 'unflagged', r, c }
  }

  dig(r, c) {
    if (this.status !== 'playing') return { action: 'ignored' }
    const cell = this.grid[r]?.[c]
    if (!cell || cell.flagged) return { action: 'ignored' }

    // Chord click on an already revealed numbered cell
    if (cell.revealed) {
      if (cell.adj === 0) return { action: 'ignored' }
      const nbrs = neighbors(r, c, this.size)
      const flagCount = nbrs.filter(([nr, nc]) => this.grid[nr][nc].flagged || this.grid[nr][nc].defused || this.grid[nr][nc].exploded).length
      if (flagCount !== cell.adj) return { action: 'ignored' }
      let opened = 0, hitMine = false, defused = false
      for (const [nr, nc] of nbrs) {
        const nb = this.grid[nr][nc]
        if (!nb.revealed && !nb.flagged) {
          const res = this.dig(nr, nc)
          if (res.action === 'safe') opened += res.opened
          if (res.action === 'mine') hitMine = true
          if (res.action === 'defused') defused = true
          if (this.status !== 'playing') break
        }
      }
      return { action: hitMine ? 'mine' : (defused ? 'defused' : (opened > 0 ? 'safe' : 'ignored')), opened }
    }

    if (!this.populated) this.populateSafeAround(r, c)

    if (cell.mine) {
      if (this.hasRelic('rope') && !this.ropeUsed) {
        this.ropeUsed = true
        cell.revealed = true
        cell.defused = true
        this.combo = 0
        return { action: 'defused', r, c }
      }
      cell.revealed = true
      cell.exploded = true
      this.hearts -= 1
      this.combo = 0
      if (this.hearts <= 0) {
        this.status = 'dead'
        this._revealAllMines()
        return { action: 'dead', r, c }
      }
      return { action: 'mine', r, c, heartsLeft: this.hearts }
    }

    const opened = this._floodReveal(r, c)
    this.totalDigs += 1
    this.combo += 1

    // Auto-clear floor bonus if 100% of safe tiles cleared!
    if (this.safeRevealed >= this.totalSafe) {
      this.floorGold += 60
      return { action: 'floor_full_clear', opened, r, c }
    }
    return { action: 'safe', opened, r, c }
  }

  _revealSafeCell(r, c) {
    const cell = this.grid[r][c]
    if (cell.revealed || cell.mine) return 0
    cell.revealed = true
    cell.flagged = false
    this.safeRevealed += 1
    const mult = this.hasRelic('pickaxe') ? 1.5 : 1.0
    let gain = this.config.baseGold * mult
    if (cell.chest) gain += 50 * mult
    if (cell.exit) this.exitFound = true
    this.floorGold += Math.round(gain)
    return 1
  }

  _floodReveal(startR, startC) {
    const queue = [[startR, startC]]
    let count = 0
    while (queue.length > 0) {
      const [r, c] = queue.shift()
      const cell = this.grid[r][c]
      if (cell.revealed || cell.mine || cell.flagged) continue
      count += this._revealSafeCell(r, c)
      if (cell.adj === 0) {
        for (const [nr, nc] of neighbors(r, c, this.size)) {
          const nb = this.grid[nr][nc]
          if (!nb.revealed && !nb.mine && !nb.flagged) queue.push([nr, nc])
        }
      }
    }
    return count
  }

  _revealAllMines() {
    for (let r = 0; r < this.size; r++) {
      for (let c = 0; c < this.size; c++) {
        if (this.grid[r][c].mine) this.grid[r][c].revealed = true
      }
    }
  }

  descend() {
    if (!this.canDescend) return { action: 'locked' }
    const payout = this.projectedFloorPayout
    this.bankedGold += payout
    this.floorsCleared += 1

    if (this.floorIndex >= FLOOR_CONFIGS.length - 1) {
      this.status = 'won'
      return { action: 'won', payout, bankedGold: this.bankedGold }
    }

    // Offer up to 3 unowned relics
    const unowned = RELICS.filter((r) => !this.hasRelic(r.id))
    for (let i = unowned.length - 1; i > 0; i--) {
      const j = Math.floor(this.rnd() * (i + 1))
      ;[unowned[i], unowned[j]] = [unowned[j], unowned[i]]
    }
    this.relicChoices = unowned.slice(0, 3)
    if (this.relicChoices.length > 0) {
      this.status = 'relic_pick'
      return { action: 'relic_pick', payout, choices: this.relicChoices }
    }
    this.floorIndex += 1
    this.initFloor()
    return { action: 'next_floor', payout, floor: this.config.floor }
  }

  pickRelic(relicId) {
    if (this.status !== 'relic_pick') return { action: 'ignored' }
    const valid = this.relicChoices.find((r) => r.id === relicId)
    if (!valid) return { action: 'ignored' }
    this.relics.push(relicId)
    if (relicId === 'buckler') {
      this.maxHearts += 1
      this.hearts = Math.min(this.maxHearts, this.hearts + 1)
    }
    this.relicChoices = []
    this.floorIndex += 1
    this.status = 'playing'
    this.initFloor()
    return { action: 'next_floor', relic: relicId, floor: this.config.floor }
  }
}
