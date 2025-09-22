import {
  Application,
  BlurFilter,
  Color,
  Container,
  FillGradient,
  Graphics,
  Sprite,
  Texture,
  TextStyle,
} from 'pixi.js'
import GUI from 'lil-gui'
import { Easing, Group } from '@tweenjs/tween.js'
//======================= 參數 =======================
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
    baseTime: number      // 整體轉動基礎時間
    stepTime: number      // 每個 reel 多加的時間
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

    this.setupReels()
    this.setupOverlay()
    this.setupTicker()
    this.setupGUI()
  }

  destroy() {
    this.tweening.length = 0
    this.app?.destroy(true, { children: true })
  }

  //================== Reel & Symbol ==================
  private setupReels() {
    const { reels, reelWidth, rows, symbolSize } = this.opts
    const buffer = 1
    const rowsWithBuffer = rows + buffer
    const STRIPS = this.buildStrips(reels)

    const reelContainer = new Container()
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

      const mask = new Graphics().rect(0, 0, reelWidth, rows * symbolSize).fill(0xffffff)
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
    sprite.anchor.set(0.5, 1)                   // 中下對齊
    sprite.x = this.opts.reelWidth / 2
    return sprite
  }

  //================ Overlay ==================
  private setupOverlay() {
    const { reels, reelWidth, rows, symbolSize } = this.opts
    this.overlay = new Container()
    const viewportWidth = reels * reelWidth
    const viewportHeight = rows * symbolSize
    this.viewportMask = new Graphics().rect(0, 0, viewportWidth, viewportHeight).fill(0xffffff)
    this.overlay.mask = this.viewportMask
    this.overlay.addChild(this.viewportMask)
    this.app.stage.addChild(this.overlay)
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

    this.reels.forEach((r, i) => {
      const base = Math.floor(r.position)
      const target = base + 30 + i * 5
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

        // 1️⃣ 直接把初始值設為 0.75
        sprite.scale.y = scaleDown

        // 2️⃣ 只做 0.75 → 1 的補間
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

    // 👉 Spin 設定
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
  }

  private resetReels() {
    this.reels.forEach(r => r.container.destroy({ children: true }))
    this.reels = []
    this.setupReels()
  }
}

//================ Helper Types / Functions ================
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
