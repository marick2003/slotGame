import {
  Application,
  BlurFilter,
  Container,
  Graphics,
  Sprite,
  Texture,
} from 'pixi.js'
import GUI from 'lil-gui'
import { Easing } from '@tweenjs/tween.js'

export interface SlotOptions {
  reels?: number
  rows?: number
  symbolSize?: number
  reelWidth?: number
  symbols?: Record<string, HTMLImageElement>
  color?: { background: string; border: string }
  block?: {
    width: number
    height: number
    lineWidth: number
    padding: number
    transparent: boolean
    bordertransparent: boolean
  }
  volume?: { win: number; spin: number }
  spin?: {
    baseTime: number
    stepTime: number
    easing: 'linear' | 'backout' | 'easeOut'
  }
}

export class PixiSlotCore {
  app!: Application
  private opts: Required<SlotOptions>
  private running = false
  private tweening: Tween[] = []
  private reels: Reel[] = []

  private overlay!: Container
  private viewportMask!: Graphics
  private paylineLayer!: Container

  // ✅ 新增事件 callback
  private onWinLine?: (lines: number[]) => void

  constructor(options: SlotOptions = {}) {
    this.opts = {
      reels: options.reels ?? 3,
      rows: options.rows ?? 3,
      symbolSize: options.symbolSize ?? 120,
      reelWidth: options.reelWidth ?? 160,
      symbols: options.symbols ?? {},
      color: options.color ?? { background: '#10222b', border: '#ffffff' },
      block: options.block ?? {
        width: 120,
        height: 120,
        lineWidth: 2,
        padding: 10,
        transparent: false,
        bordertransparent: false,
      },
      volume: options.volume ?? { win: 0.5, spin: 0.5 },
      spin: options.spin ?? { baseTime: 2000, stepTime: 400, easing: 'backout' },
    }
  }

  async init(container: HTMLDivElement) {
    this.app = new Application()
    await this.app.init({
      background: this.opts.color.background,
      backgroundAlpha: this.opts.color.background === 'transparent' ? 0 : 1,
      resizeTo: container,
      antialias: true,
    })
    container.appendChild(this.app.canvas)
    this.app.stage.sortableChildren = true

    this.setupReels()
    this.setupOverlay()
    this.setupPaylineLayer()
    this.setupTicker()
    this.setupGUI()
  }

  destroy() {
    this.tweening.length = 0
    this.app?.destroy(true, { children: true })
  }

  // ================== 公開事件 API ==================
  public on(event: 'winLine', cb: (lines: number[]) => void) {
    if (event === 'winLine') this.onWinLine = cb
  }
  private triggerWin(lines: number[]) {
    this.onWinLine?.(lines)
  }

  //================== Reel & Symbol ==================
  private setupReels() {
    const { reels, reelWidth, rows, symbolSize } = this.opts
    const buffer = 1
    const rowsWithBuffer = rows + buffer
    const STRIPS = this.buildStrips(reels)

    const reelContainer = new Container()
    reelContainer.zIndex = 1
    this.app.stage.addChild(reelContainer)

    const marginY = Math.round((this.app.screen.height - rows * symbolSize) / 2)
    reelContainer.x = Math.round((this.app.screen.width - reels * reelWidth) / 2)
    reelContainer.y = marginY

    for (let i = 0; i < reels; i++) {
      const rc = new Container()
      rc.x = i * reelWidth

      const blur = new BlurFilter()
      ;(blur as any).blurX = 0
      ;(blur as any).blurY = 0

      const mask = new Graphics()
      mask.rect(0, 0, reelWidth, rows * symbolSize).fill(0xffffff)
      mask.x = rc.x
      rc.mask = mask
      reelContainer.addChild(mask)

      const reel: Reel = {
        container: rc,
        symbols: [],
        position: 0,
        previousPosition: 0,
        blur,
        strip: STRIPS[i % STRIPS.length],
      }

      for (let j = 0; j < rowsWithBuffer; j++) {
        const idx = j % reel.strip.length
        const symId = reel.strip[idx]
        const node = this.makeSymbol(symId)
        node.y = j * symbolSize
        rc.addChild(node)
        reel.symbols.push(node)
      }

      reelContainer.addChild(rc)
      this.reels.push(reel)
    }
  }

  private buildStrips(num: number) {
    const symCount = Object.keys(this.opts.symbols).length
    const stripLen = 15
    const strips: number[][] = []
    for (let i = 0; i < num; i++) {
      const strip: number[] = []
      for (let k = 0; k < stripLen; k++) strip.push(Math.floor(Math.random() * symCount))
      strips.push(strip)
    }
    return strips
  }

  private makeSymbol(symId: number) {
    const keys = Object.keys(this.opts.symbols)
    const key = keys[symId % keys.length]
    const img = this.opts.symbols[key]
    const texture = Texture.from(img)
    const sprite = new Sprite(texture)
    sprite.width = this.opts.symbolSize
    sprite.height = this.opts.symbolSize
    sprite.anchor.set(0.5, 1)
    sprite.x = this.opts.reelWidth / 2
    return sprite
  }

  //================ Overlay ==================
  private setupOverlay() {
    const { reels, reelWidth, rows, symbolSize } = this.opts
    this.overlay = new Container()
    this.overlay.zIndex = 2
    const viewportWidth = reels * reelWidth
    const viewportHeight = rows * symbolSize
    this.viewportMask = new Graphics()
    this.viewportMask.rect(0, 0, viewportWidth, viewportHeight).fill(0xffffff)
    this.overlay.mask = this.viewportMask
    this.overlay.addChild(this.viewportMask)
    this.app.stage.addChild(this.overlay)
  }

  private setupPaylineLayer() {
    this.paylineLayer = new Container()
    this.paylineLayer.zIndex = 3
    this.app.stage.addChild(this.paylineLayer)
  }

  //================ Main loop ==================
  private setupTicker() {
    const { symbolSize } = this.opts
    this.app.ticker.add(() => {
      const now = Date.now()
      for (let i = this.tweening.length - 1; i >= 0; i--) {
        const t = this.tweening[i]
        const phase = Math.min(1, (now - t.start) / t.time)
        t.object[t.property] = lerp(t.propertyBeginValue, t.target, t.easing(phase))
        if (phase === 1) {
          t.object[t.property] = t.target
          t.complete?.(t)
          this.tweening.splice(i, 1)
        } else t.change?.(t)
      }

      for (const r of this.reels) {
        const speed = Math.abs(r.position - r.previousPosition)
        if (this.running) {
          if (!r.container.filters || r.container.filters.length === 0) {
            r.container.filters = [r.blur]
          }
          ;(r.blur as any).blurY = Math.min(12, speed * 8)
        } else {
          ;(r.blur as any).blurY = 0
          r.container.filters = []
        }

        r.previousPosition = r.position
        for (let j = 0; j < r.symbols.length; j++) {
          const node = r.symbols[j]
          node.y = ((r.position + j) % r.symbols.length) * symbolSize
        }
      }
    })
  }

  //================ Spin ==================
startPlay() {
  if (this.running) return
  this.running = true

  const stripLen = this.reels[0].strip.length
  const rows = this.opts.rows

  this.reels.forEach((r, i) => {
    const base = Math.floor(r.position)
    let target = base + 30 + i * 5 // 原本的基礎轉動距離

    // ✅ 如果該 Reel 每列都有設定，計算對齊最上方符號
    const reelTargets = this.targetSymbols[i]
    if (reelTargets.some(x => x !== null)) {
      // 這裡的策略：優先對齊中間列(row1)，讓其他列也對應
      const middleIndex = 1 // 以中間那列為基準
      const symId = reelTargets[middleIndex]
      if (symId !== null) {
        const strip = r.strip
        // 找下一個符合 symId 的索引
        let next = strip.findIndex((s, idx) =>
          idx > base % stripLen && s === symId
        )
        if (next === -1) next = strip.findIndex(s => s === symId)
        if (next !== -1) {
          const currentBase = Math.floor(r.position)
          const offset = (next + stripLen) - (currentBase % stripLen)
          target = currentBase + offset
        }
      }
    }

    const time = this.opts.spin.baseTime + i * this.opts.spin.stepTime
    const easingFn =
      this.opts.spin.easing === 'linear'
        ? (t: number) => t
        : this.opts.spin.easing === 'easeOut'
        ? (t: number) => 1 - Math.pow(1 - t, 3)
        : backout(0.45)

    tweenTo(
      r,
      'position',
      target,
      time,
      easingFn,
      undefined,
      i === this.reels.length - 1
        ? () => {
            this.running = false
            this.playStopAnimation()
            const wins = this.checkWinningLines()
            if (wins.length > 0) {
              wins.forEach(line => this.showLineEffect(line))
              this.triggerWin(wins)
            }
          }
        : undefined,
      this.tweening
    )
  })
}



  private playStopAnimation() {
    const duration = 1000
    const scaleDown = 0.65
    for (const reel of this.reels) {
      reel.symbols.forEach((node, idx) => {
        setTimeout(() => {
          const sprite = node as Sprite
          sprite.scale.y = scaleDown
          tweenTo(
            sprite.scale,
            'y',
            1,
            duration,
            Easing.Bounce.Out,
            undefined,
            undefined,
            this.tweening
          )
        }, idx * 60)
      })
    }
  }

  //================ 中獎判斷範例 ==================
private checkWinningLines(): number[] {
  const results: number[] = []
  const rows = this.opts.rows
  const reelSymbols = this.reels.map(r =>
    r.symbols.slice(0, rows).map(s => (s as Sprite).texture.uid)
  )

  // ✅ 範例：檢查是否完全符合設定
  for (let r = 0; r < this.opts.reels; r++) {
    for (let row = 0; row < rows; row++) {
      const target = this.targetSymbols[r][row]
      if (target !== null) {
        const actual = reelSymbols[r][row]
        // 可在這裡紀錄比對結果
      }
    }
  }

  // 仍然回傳橫線中獎 (示範)
  const checkRow = (row: number) => {
    const first = reelSymbols[0][row]
    return reelSymbols.every(col => col[row] === first)
  }
  if (checkRow(0)) results.push(1)
  if (checkRow(1)) results.push(2)
  if (checkRow(2)) results.push(3)
  return results
}


  //================ Payline ==================
  private getPaylinePoints(line: number): [number, number][] {
    const { reels, reelWidth, rows, symbolSize } = this.opts
    const topY = 0
    const midY = symbolSize
    const botY = symbolSize * 2
    const stepX = reelWidth
    switch (line) {
      case 1: return Array.from({ length: reels }, (_, i) => [i * stepX + reelWidth / 2, topY + symbolSize / 2])
      case 2: return Array.from({ length: reels }, (_, i) => [i * stepX + reelWidth / 2, midY + symbolSize / 2])
      case 3: return Array.from({ length: reels }, (_, i) => [i * stepX + reelWidth / 2, botY + symbolSize / 2])
      default: return []
    }
  }

  public showLineEffect(lineIndex: number) {
    const { reels, reelWidth } = this.opts
    this.paylineLayer.removeChildren()

    const g = new Graphics()
    g.setStrokeStyle({ width: 6, color: 0xffd700, alpha: 1 })
    const points = this.getPaylinePoints(lineIndex)

    if (points.length > 0) {
      g.moveTo(points[0][0], points[0][1])
      for (let i = 1; i < points.length; i++) g.lineTo(points[i][0], points[i][1])
    }
    g.stroke()

    const offsetX = Math.round((this.app.screen.width - reels * reelWidth) / 2)
    const offsetY = Math.round((this.app.screen.height - this.opts.rows * this.opts.symbolSize) / 2)
    g.x = offsetX
    g.y = offsetY
    this.paylineLayer.addChild(g)

    const alphaTween: Tween = {
      object: g,
      property: 'alpha',
      propertyBeginValue: 1,
      target: 0,
      time: 400,
      easing: (t) => t,
      start: Date.now(),
      complete: () => {
        tweenTo(g, 'alpha', 1, 400, (t) => t, undefined, () => g.destroy(), this.tweening)
      }
    }
    this.tweening.push(alphaTween)
  }

  // ================= 符號索引 ==================
// targetSymbols[reelIndex][rowIndex] = number | null
private targetSymbols: (number | null)[][] = []



  //================ GUI ==================
  private setupGUI() {
    const gui = new GUI()
    gui.title('Pixi Slot')

    gui.addColor(this.opts.color, 'background')
      .name('Canvas BG')
      .onChange(() => {
        const bg = this.opts.color.background
        this.app.renderer.background.color = bg
        this.app.renderer.background.alpha = bg === 'transparent' ? 0 : 1
      })

    gui.add(this.opts, 'reels', 1, 6, 1).name('Reels').onChange(() => this.resetReels())
    gui.add(this.opts, 'rows', 1, 6, 1).name('Rows').onChange(() => this.resetReels())
    gui.add(this.opts, 'symbolSize', 40, 150, 1).name('Symbol Size').onChange(() => this.resetReels())
    gui.add(this.opts, 'reelWidth', 60, 200, 1).name('Reel Width').onChange(() => this.resetReels())

    const spin = gui.addFolder('Spin')
    spin.add(this.opts.spin, 'baseTime', 500, 5000, 100).name('Base Time (ms)')
    spin.add(this.opts.spin, 'stepTime', 0, 2000, 50).name('Step Delay (ms)')
    spin.add(this.opts.spin, 'easing', ['linear', 'backout', 'easeOut']).name('Stop Easing')

    const volume = gui.addFolder('Volume')
    volume.add(this.opts.volume, 'win', 0, 1, 0.01)
    volume.add(this.opts.volume, 'spin', 0, 1, 0.01)

    const actions = {
      Spin: () => this.startPlay(),
      PlayStopAnim: () => this.playStopAnimation(),
      Reset: () => {
        gui.reset()
        this.resetReels()
      },
    }
    gui.add(actions, 'PlayStopAnim')
    gui.add(actions, 'Spin')
    gui.add(actions, 'Reset')

const symbolKeys = Object.keys(this.opts.symbols)
  const targetFolder = gui.addFolder('Target Grid')

  const rows = this.opts.rows
  const reels = this.opts.reels
  const gridParams: Record<string, string> = {}

  // 初始化
  this.targetSymbols = Array.from({ length: reels }, () =>
    Array(rows).fill(null)
  )

  symbolKeys.unshift('Random')

  for (let r = 0; r < reels; r++) {
    const reelFolder = targetFolder.addFolder(`Reel ${r + 1}`)
    for (let row = 0; row < rows; row++) {
      const key = `R${r + 1}-Row${row + 1}`
      gridParams[key] = 'Random'
      reelFolder
        .add(gridParams, key, symbolKeys)
        .name(`Row ${row + 1}`)
        .onChange((val: string) => {
          this.targetSymbols[r][row] =
            val === 'Random'
              ? null
              : Object.keys(this.opts.symbols).indexOf(val)
        })
    }
  }

      // ✅ Payline 測試 (保留)
    const lines = {
      Line1: () => this.showLineEffect(1),
      Line2: () => this.showLineEffect(2),
      Line3: () => this.showLineEffect(3),
      Line4: () => this.showLineEffect(4),
      Line5: () => this.showLineEffect(5),
    }
    gui.add(lines, 'Line1')
    gui.add(lines, 'Line2')
    gui.add(lines, 'Line3')
    gui.add(lines, 'Line4')
    gui.add(lines, 'Line5')
  }

  private resetReels() {
    this.reels.forEach(r => r.container.destroy({ children: true }))
    this.reels = []
    this.setupReels()
  }
}

//================ Helper ==================
type Reel = {
  container: Container
  symbols: Graphics[]
  position: number
  previousPosition: number
  blur: BlurFilter
  strip: number[]
}

type Tween = {
  object: any
  property: string
  propertyBeginValue: number
  target: number
  time: number
  easing: (t: number) => number
  change?: (t: Tween) => void
  complete?: (t: Tween) => void
  start: number
}

const lerp = (a: number, b: number, t: number) => a * (1 - t) + b * t
const backout = (amount: number) => (t: number) =>
  --t * t * ((amount + 1) * t + amount) + 1

function tweenTo(
  object: any,
  property: string,
  target: number,
  time: number,
  easing: (t: number) => number,
  onchange: ((t: Tween) => void) | undefined,
  oncomplete: ((t: Tween) => void) | undefined,
  tweening: Tween[]
) {
  const tween: Tween = {
    object,
    property,
    propertyBeginValue: object[property],
    target,
    easing,
    time,
    change: onchange,
    complete: oncomplete,
    start: Date.now(),
  }
  tweening.push(tween)
}
