// 遊戲核心：Engine / Slot / Reel / 計算 / 視覺 / 音效 / 載入器 / GUI
// 使用 @tweenjs/tween.js + lil-gui
import { Easing, Group, Tween } from '@tweenjs/tween.js';
import GUI from 'lil-gui';

// ────────────────────────────────────────────────────────────────
// 符號與賠率
// ────────────────────────────────────────────────────────────────
export const BARx1 = '1xBAR' as const;
export const BARx2 = '2xBAR' as const;
export const BARx3 = '3xBAR' as const;
export const Seven = 'Seven' as const;
export const Cherry = 'Cherry' as const;
export type SymbolName = typeof BARx1 | typeof BARx2 | typeof BARx3 | typeof Seven | typeof Cherry;

export const AnyBar = 'AnyBar' as const;
export const AllSame = 'AllSame' as const;
export const CherryOrSeven = 'CherryOrSeven' as const;

export const LineOne = 0, LineTwo = 1, LineThree = 2, LineFour = 3, LineFive = 4;
export type LineIndex = 0 | 1 | 2 | 3 | 4;

export const ModeFixed = 'fixed' as const;
export const ModeRandom = 'random' as const;
export type Mode = typeof ModeFixed | typeof ModeRandom;

export const IgnoreStartSymbolCount = 3; // 可視窗上下緩衝行數
export const assetBaseURL = '';

// 賠率表
export const payTable: Record<string, Record<LineIndex, number>> = Object.freeze({
  [BARx1]: { 0:10, 1:10, 2:20, 3:30, 4:40 },
  [BARx2]: { 0:20, 1:20, 2:30, 3:40, 4:50 },
  [BARx3]: { 0:30, 1:30, 2:40, 3:50, 4:60 },
  [Seven]: { 0:150, 1:300, 2:600, 3:1200, 4:2400 },
  [Cherry]: { 0:1000, 1:2000, 2:3000, 3:4000, 4:5000 },
  [CherryOrSeven]: { 0:75, 1:150, 2:300, 3:600, 4:1200 },
  [AnyBar]: { 0:5, 1:5, 2:10, 3:15, 4:20 },
});

// ────────────────────────────────────────────────────────────────
// 型別與工具
// ────────────────────────────────────────────────────────────────
export type TweenEasingKey = 'Linear' | 'BackIn' | 'BackOut' | 'BackInOut' | 'BounceOut' | 'CubicInOut' | 'ElasticOut';

type ButtonUI = { spinManual: HTMLButtonElement; spinAuto: HTMLButtonElement; minusBet: HTMLButtonElement; plusBet: HTMLButtonElement; };
type TextUI = { credits: HTMLElement; bet: HTMLElement; winAmount: HTMLElement };

export type SlotOptions = {
  player: { credits: number; bet: number; MAX_BET: number };
  canvas: HTMLCanvasElement;
  buttons: ButtonUI;
  text: TextUI;
  mode: Mode;
  volume: { win: number; spin: number };
  color: { background: string; border: string };
  reel: {
    rows: number;             // 可視行數
    cols: number;             // 輪數
    totalTimeMs: number;      // 整段旋轉時間（例如 10000 = 10 秒）
    stopAtMs: number[];       // 每一軸在第幾毫秒提出停輪請求（長度 = cols）
    decelMs: number;          // 減速吸附時間（ms），建議 300~800
    animationFunction?: TweenEasingKey; // 保留參數（目前不影響轉動）
    padding: { x: number };
    sequentialStop?: boolean; // 相容舊行為
    stopDelayMs?: number;
    speedPxPerSec?: number;   // 允許 GUI 控制轉動速度
    blurWhileSpinning?: boolean; // 模糊效果
  };
  block: { width: number; height: number; lineWidth: number; padding: number; transparent?: boolean; bordertransparent?: boolean };
  symbols: Record<SymbolName, HTMLImageElement>;
  fixedSymbols: Partial<Record<number, SymbolName | ''>>;
  payTable: typeof payTable;
};

export function hexToObject(hex: string, radix = 10) {
  if (!hex.startsWith('#')) throw new Error('Invalid hex: ' + hex);
  return {
    r: parseInt(hex.slice(1,3), radix),
    g: parseInt(hex.slice(3,5), radix),
    b: parseInt(hex.slice(5,7), radix),
    a: parseInt(hex.slice(7,9), radix) || 255,
  };
}
export const decToHex = (v: number) => Math.floor(v).toString(16).padStart(2, '0');
export const wait = (ms: number) => new Promise<void>(res => setTimeout(res, ms));

// ────────────────────────────────────────────────────────────────
// 載入器
// ────────────────────────────────────────────────────────────────
export class AssetLoader {
  private callbacks: Array<(imgs: { img: HTMLImageElement; src: string; name: string }[]) => void> = [];
  constructor(private assets: string[]) {}
  onLoadFinish(fn: (imgs: { img: HTMLImageElement; src: string; name: string }[]) => void) { this.callbacks.push(fn); return this; }
  start() {
    const IMG_TYPES = ['png', 'jpg', 'jpeg', 'svg'];
    const ext = (src: string) => (src.split('.').pop() || '').toLowerCase();
    const name = (src: string) => (src.split('/').pop() || '').replace(/\.(png|jpe?g|svg)$/i, '');
    const targets = this.assets.filter(a => IMG_TYPES.includes(ext(a)));
    const loaded: { img: HTMLImageElement; src: string; name: string }[] = [];
    let completed = 0;
    if (targets.length === 0) { this.callbacks.forEach(fn => fn([])); return this; }
    const done = () => { if (++completed === targets.length) this.callbacks.forEach(fn => fn(loaded)); };
    targets.forEach(src => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => { loaded.push({ img, src, name: name(src) }); done(); };
      img.onerror = () => done();
      img.src = src;
    });
    return this;
  }
}

// ────────────────────────────────────────────────────────────────
// 聲音
// ────────────────────────────────────────────────────────────────
class Sound {
  private audio: HTMLAudioElement;
  private opts: { src: string; volume?: number; startAt?: number; endAt?: number; loop?: boolean; autoplay?: boolean; muted?: boolean };
  constructor(opts: { src: string; volume?: number; startAt?: number; endAt?: number; loop?: boolean; autoplay?: boolean; muted?: boolean }) {
    this.opts = { volume: 1, startAt: 0, endAt: 0, loop: false, autoplay: false, muted: false, ...opts };
    this.audio = new Audio(this.opts.src);
    this.audio.preload = 'auto';
    this.audio.currentTime = this.opts.startAt!;
    this.audio.volume = this.opts.volume!;
    this.audio.loop = !!this.opts.loop;
    this.audio.autoplay = !!this.opts.autoplay;
    this.audio.muted = !!this.opts.muted;
  }
  play() {
    this.audio.play().then(() => {
      if (this.opts.endAt && this.opts.endAt > 0) {
        const ms = (this.opts.endAt! - this.opts.startAt!) * 1000;
        setTimeout(() => this.stop(), ms);
      }
    }).catch(console.error);
  }
  stop() { this.audio.pause(); this.audio.currentTime = this.opts.startAt!; }
  setVolume(v: number) { this.audio.volume = v; }
  setDuration(ms: number) { this.opts.endAt = this.opts.startAt! + ms / 1000; }
}
class SoundEffects {
  spin: Sound; win: Sound;
  constructor({ totalTimeMs }: { totalTimeMs: number }) {
    this.spin = new Sound({ src: assetBaseURL + '/audio/spin.wav', volume: 0.18, startAt: 0, endAt: totalTimeMs / 1000 });
    this.win  = new Sound({ src: assetBaseURL + '/audio/win.wav',  volume: 0.45, startAt: 0, endAt: 3 });
  }
}

// ────────────────────────────────────────────────────────────────
// 玩家
// ────────────────────────────────────────────────────────────────
class Counter {
  constructor(private obj: any, private key: string) {}
  inc() { this.obj[this.key]++; }
  dec() { this.obj[this.key]--; }
  set(v: number) { this.obj[this.key] = v; }
  add(v: number) { this.obj[this.key] += v; }
  sub(v: number) { this.obj[this.key] -= v; }
  get(): number { return this.obj[this.key]; }
}
class Player {
  credits: Counter; bet: Counter;
  onUpdate: (c: number, b: number) => void = () => {};
  onWin: (v: number) => void = () => {};
  constructor(public options: { credits: number; bet: number; MAX_BET: number }) {
    this.credits = new Counter(options, 'credits');
    this.bet = new Counter(options, 'bet');
  }
  addWin(win: number) { win *= this.bet.get(); this.credits.add(win); this.onWin(win); this.onUpdate(this.credits.get(), this.bet.get()); }
  incBet() { if (this.bet.get() < this.options.MAX_BET) { this.bet.inc(); this.onUpdate(this.credits.get(), this.bet.get()); } }
  decBet() { if (this.bet.get() > 1) { this.bet.dec(); this.onUpdate(this.credits.get(), this.bet.get()); } }
  subtractSpinCost() { this.credits.sub(this.bet.get()); this.onUpdate(this.credits.get(), this.bet.get()); }
  hasEnoughCredits() { return this.credits.get() >= this.bet.get(); }
  initialize() { this.credits.set(this.options.credits); this.bet.set(this.options.bet); this.onWin(0); this.onUpdate(this.credits.get(), this.bet.get()); }
}

// ────────────────────────────────────────────────────────────────
// 畫布
// ────────────────────────────────────────────────────────────────
class Canvas {
  public ctx: CanvasRenderingContext2D;
  constructor(private options: { ctx: CanvasRenderingContext2D; width: number; height: number; xOffset: number; color: { background: string; border: string }; symbols: Record<SymbolName, HTMLImageElement> }) {
    this.ctx = options.ctx;
  }
  clearBlock() { this.options.ctx.clearRect(this.options.xOffset, 0, this.options.width, this.options.height); }
  draw({ block, symbol, coords: { yOffset } }: { block: any; symbol: SymbolName; coords: { yOffset: number } }) {
    const padding = block.padding + block.lineWidth;
    const w = block.width - padding * 2;
    const h = block.height - padding * 2;
    // 背景
    if (!block.transparent && block.color) {
      const { r, g, b, a } = block.color;
      this.options.ctx.fillStyle = `#${decToHex(r)}${decToHex(g)}${decToHex(b)}${decToHex(a)}`;
      this.options.ctx.fillRect(this.options.xOffset, yOffset, this.options.width, this.options.height);
    }
    // 符號
    const img = this.options.symbols[symbol];
    this.options.ctx.drawImage(img, this.options.xOffset + padding, yOffset + padding, w, h);
    // 邊框
    if (!block.bordertransparent && block.color) {
      this.options.ctx.strokeStyle = this.options.color.border;
      this.options.ctx.lineWidth = block.lineWidth;
      this.options.ctx.strokeRect(this.options.xOffset, yOffset, this.options.width, this.options.height);
    }
  }
}

// ────────────────────────────────────────────────────────────────
// Reel：連續速度位移 + 吸附對齊
// ────────────────────────────────────────────────────────────────
class Reel {
  animations = new Group(); // ★ 這個 group 會在 update(time) 被驅動
  symbolKeys: readonly SymbolName[] = [BARx1, BARx2, BARx3, Seven, Cherry];

  readonly H: number;
  readonly visibleRows: number;
  readonly totalBlocks: number;

  canvas: Canvas;
  isSpinning = false;

  offsetPx = 0;             // 0..H
  speedPxPerSec = 0;        // px/s
  head = 0;                 // 圓環頂端索引
  symbols: SymbolName[] = [];

  // tweens 都掛在 this.animations
  private decelTween?: Tween<{ v: number }>;
  private snapTween?: Tween<{ p: number }>;
  private stopResolve: (() => void) | null = null;
  private lastTs = 0;

  constructor(public options: any) {
    this.visibleRows = options.rows;
    this.H = Math.max(1, options.block.height); // 安全：避免除 0
    this.totalBlocks = this.visibleRows + IgnoreStartSymbolCount * 2;

    this.canvas = new Canvas({
      ctx: options.ctx,
      width: options.block.width,
      height: this.H * this.visibleRows,
      xOffset: options.index * options.block.width + options.padding.x + options.index * options.block.lineWidth,
      color: options.color,
      symbols: options.symbols,
    });

    for (let i = 0; i < this.totalBlocks; i++) this.symbols[i] = this.getRandomSymbol();
  }

  private getRandomSymbol(): SymbolName {
    return this.symbolKeys[Math.floor(Math.random() * this.symbolKeys.length)];
  }

  /** 啟動連續轉（固定速度） */
  spinAtSpeed(pxPerSec: number) {
    this.isSpinning = true;
    this.speedPxPerSec = pxPerSec;
    // 停止任何舊 tween
    this.decelTween?.stop();
    this.snapTween?.stop();
    this.decelTween = undefined;
    this.snapTween = undefined;
  }

  /** 停下：先減速（速度 tween）→ 再磁吸（位置 tween） */
  requestStop(): Promise<void> {
    // 若已在磁吸中，串接回呼即可
    if (this.snapTween) {
      return new Promise<void>(res => {
        const prev = this.stopResolve;
        this.stopResolve = () => { prev?.(); res(); };
      });
    }

    return new Promise<void>((resolve) => {
      this.stopResolve = resolve;

      // 第一段：速度從當前值 → 低速（有「漸慢」手感）
      const lowV = this.H * 3;                         // 低速：每秒約 3 格，可依手感調整
      const decelMs = Math.max(120, this.options.decelMs ?? 600);

      const vState = { v: this.speedPxPerSec };
      this.decelTween = new Tween(vState, this.animations) // ★ 掛 group
        .to({ v: lowV }, decelMs)
        .easing(Easing.Quadratic.Out)
        .onUpdate(({ v }) => { this.speedPxPerSec = v; })
        .onComplete(() => {
          // 第二段：把 offset 吸附到「下一個格線」（確保至少跨一格）
          const cur = this.offsetPx;                // [0, H)
          const H = this.H;
          const remain = (H - (cur % H)) % H;
          const target = cur + (remain === 0 ? H : remain); // >= cur + 1*H

          const pState = { p: cur };
          this.snapTween = new Tween(pState, this.animations) // ★ 掛 group
            .to({ p: target }, 380)
            .easing(Easing.Cubic.Out)
            .onUpdate(({ p }) => {
              const delta = p - this.offsetPx;
              this.offsetPx += delta;

              // 處理跨格：每跨一格，head 前進 1（畫面往下滾）
              while (this.offsetPx >= H - 1e-6) {
                this.offsetPx -= H;
                this.head = (this.head - 1 + this.totalBlocks) % this.totalBlocks;
                // 新頂端補新符號（固定模式下可視區仍會被覆蓋）
                this.symbols[this.head] = this.getRandomSymbol();
              }
              if (Math.abs(this.offsetPx) < 1e-6) this.offsetPx = 0; // 抑制浮點殘留
            })
            .onComplete(() => {
              // 最終強制對齊（保證每格整齊）
              this.offsetPx = 0;
              this.speedPxPerSec = 0;
              this.isSpinning = false;
              this.snapTween = undefined;
              this.decelTween = undefined;
              const r = this.stopResolve; this.stopResolve = null; r?.();
            })
            .start();
        })
        .start();
    });
  }

  /** 立刻停下並對齊 */
  forceStop() {
    this.decelTween?.stop();
    this.snapTween?.stop();
    this.decelTween = undefined;
    this.snapTween = undefined;
    this.speedPxPerSec = 0;
    this.isSpinning = false;

    // 對齊到最近下一格（進位 head）
    const H = this.H;
    const remain = (H - (this.offsetPx % H)) % H;
    if (remain > 1e-6) {
      this.offsetPx += remain;
      if (this.offsetPx >= H - 1e-6) {
        this.offsetPx -= H;
        this.head = (this.head - 1 + this.totalBlocks) % this.totalBlocks;
      }
    }
    this.offsetPx = 0;

    const r = this.stopResolve; this.stopResolve = null; r?.();
  }

/** 每幀更新 + 繪製（Reel 只管自己） */
update(time: number) {
  // 駕動 decel/snap tween
  this.animations.update(time);

  if (this.lastTs === 0) this.lastTs = time;
  const dt = (time - this.lastTs) / 1000;
  this.lastTs = time;

  // 自由運動（snap 中停止自由位移）
  if (this.isSpinning && !this.snapTween) {
    this.offsetPx += this.speedPxPerSec * dt;

    const H = this.H;
    while (this.offsetPx >= H - 1e-6) {
      this.offsetPx -= H;
      this.head = (this.head - 1 + this.totalBlocks) % this.totalBlocks;
      this.symbols[this.head] = this.getRandomSymbol();
    }
    if (this.offsetPx < 0) this.offsetPx = 0;
  }
  // 動態模糊效果：依轉速決定模糊程度（最大 8px）

    if (this.options.blurWhileSpinning) {
    const maxBlur = 4;
    const speedRatio = Math.min(1, Math.abs(this.speedPxPerSec) / 1200);
    this.canvas.ctx.filter = `blur(${speedRatio * maxBlur}px)`;
    } else {
    this.canvas.ctx.filter = 'none';
    }

  // 渲染：依 head + offset 重算 y
  this.canvas.clearBlock();

  const visibleStart = IgnoreStartSymbolCount;
  const visibleEnd = visibleStart + this.visibleRows - 1;

  for (let k = 0; k < this.totalBlocks; k++) {
    const symbolIdx = (this.head + k) % this.totalBlocks;

    let sym: SymbolName;
    if (k >= visibleStart && k <= visibleEnd && this.options.mode === ModeFixed) {
      const rowInView = k - visibleStart;
      const fixed = (this.options.fixedSymbols?.[rowInView] as SymbolName | '') || this.symbols[symbolIdx];
      sym = (fixed || this.symbols[symbolIdx]) as SymbolName;
    } else {
      sym = this.symbols[symbolIdx];
    }

    const y = (k - this.totalBlocks + this.visibleRows) * this.H + this.offsetPx;
    const block = { ...this.options.block, color: hexToObject(this.options.color.background, 16) };
    this.canvas.draw({ block, symbol: sym, coords: { yOffset: y } });
  }

}


  /** 取目前可視窗口 rows 的符號（上到下） */
  getVisibleWindowSymbols(): SymbolName[] {
    const visibleStart = IgnoreStartSymbolCount;
    const arr: SymbolName[] = [];
    for (let r = 0; r < this.visibleRows; r++) {
      const k = visibleStart + r;
      const idx = (this.head + k) % this.totalBlocks;
      const base = this.symbols[idx];
      if (this.options.mode === ModeFixed) {
        const fixed = (this.options.fixedSymbols?.[r] as SymbolName | '') || base;
        arr.push((fixed || base) as SymbolName);
      } else arr.push(base);
    }
    return arr;
  }
}

// ────────────────────────────────────────────────────────────────
// 計算 / 視覺
// ────────────────────────────────────────────────────────────────
class Checker {
  allSymbolsMatch([first, ...rest]: any[]) { return rest.every(s => s === first); }
  anyBarCombination(blocks: SymbolName[]) { return blocks.every(s => [BARx1, BARx2, BARx3].includes(s)); }
  cherryOrSevenCombination(blocks: SymbolName[]) { return blocks.every(s => [Cherry, Seven].includes(s)); }
}

class Calculator {
  private checker = new Checker();
  constructor(private reels: Reel[]) {}
  private getVisibleRows(): SymbolName[][] {
    // rows × cols 的矩陣：每列代表一條賠付線
    const rows = this.reels[0].options.rows as number;
    const cols = this.reels.length;
    const matrix: SymbolName[][] = Array.from({ length: rows }, () => []);
    const perCol = this.reels.map(r => r.getVisibleWindowSymbols()); // [col][row]
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) matrix[row][col] = perCol[col][row];
    }
    return matrix;
  }
  calculate() {
    const winners: Array<{ type: string; rowIndex: LineIndex; symbols: SymbolName[]; money: number }> = [];
    this.getVisibleRows().forEach((symbols, rowIndex) => {
      if (this.checker.allSymbolsMatch(symbols)) {
        winners.push({ type: AllSame, rowIndex: rowIndex as LineIndex, symbols, money: payTable[symbols[0]][rowIndex as LineIndex] });
      } else if (this.checker.cherryOrSevenCombination(symbols)) {
        winners.push({ type: CherryOrSeven, rowIndex: rowIndex as LineIndex, symbols, money: payTable[CherryOrSeven][rowIndex as LineIndex] });
      } else if (this.checker.anyBarCombination(symbols)) {
        winners.push({ type: AnyBar, rowIndex: rowIndex as LineIndex, symbols, money: payTable[AnyBar][rowIndex as LineIndex] });
      }
    });
    return winners;
  }
}

class VisualEffects {
  // 這版先不做閃爍疊加，以避免影響對齊；如需再加我可幫你做「覆蓋層高亮」版
  constructor(private reels: Reel[]) {}
  highlight(_symbolsByRow: any[]) {}
}

// ────────────────────────────────────────────────────────────────
// Engine / Slot
// ────────────────────────────────────────────────────────────────
export class Engine {
  constructor(private game: Slot) {}
  private loop = (t: number) => { this.game.update(t); requestAnimationFrame(this.loop); };
  start() { this.game.start(); requestAnimationFrame(this.loop); }
}

export class Slot {
  options: SlotOptions;
  ctx: CanvasRenderingContext2D;
  reels: Reel[] = [];
  player: Player;
  visualEffects: VisualEffects;
  calculator: Calculator;
  soundEffects: SoundEffects;
  isSpinning = false;
  checking = false;
  autoSpin = false;

  constructor(options: SlotOptions) {
    this.options = options;
    this.ctx = options.canvas.getContext('2d')!;
    this.player = new Player(options.player);
    this.soundEffects = new SoundEffects({ totalTimeMs: options.reel.totalTimeMs });
  }

  private getWidth() { return this.options.block.width * this.options.reel.cols + this.options.reel.padding.x * 2 + this.options.block.lineWidth * (this.options.reel.cols - 1); }
  private getHeight() { return this.options.block.height * this.options.reel.rows; }
  private paintBG() { this.ctx.fillStyle = this.options.color.background; this.ctx.fillRect(0, 0, this.getWidth(), this.getHeight()); }

  start() { this.reset(); }
  update(time: number) {
    this.isSpinning = this.reels.some(r => r.isSpinning);
    for (const reel of this.reels) reel.update(time);
    // 最後畫上中獎連線
    this.drawWinningLines();
}

  async spin() {
    if (!this.player.hasEnoughCredits()) return;
    if (this.isSpinning || this.checking) return;

    // 依整段時間設定 spin 音效長度
    this.soundEffects.spin.setDuration(this.options.reel.totalTimeMs);
    this.soundEffects.spin.play();

    this.player.subtractSpinCost();
    this.isSpinning = true;

    const { totalTimeMs, stopAtMs, decelMs, sequentialStop = false, stopDelayMs = 300 } = this.options.reel;

    // 常速位移：每秒幾行（自行微調手感）
    const speedPxPerSec =
    this.options.reel.speedPxPerSec ?? 12 * this.options.block.height;


    // 全軸同時開轉
    this.reels.forEach(r => r.spinAtSpeed(speedPxPerSec));

    if (Array.isArray(stopAtMs) && stopAtMs.length === this.options.reel.cols) {
      // 依 stopAtMs 設定每軸停下
      const stops = stopAtMs.map(ms => Math.max(0, Math.min(totalTimeMs, ms)));
      const stopPromises = stops.map((ms, i) =>
        new Promise<void>(resolve => {
          setTimeout(async () => {
            (this.reels[i] as any).options.decelMs = decelMs;
            await this.reels[i].requestStop();
            resolve();
          }, ms);
        })
      );
      await Promise.all(stopPromises);
    } else if (sequentialStop) {
      // 舊行為相容：逐輪停
      for (let i = 0; i < this.reels.length; i++) {
        (this.reels[i] as any).options.decelMs = decelMs;
        await this.reels[i].requestStop();
        if (i < this.reels.length - 1) await wait(stopDelayMs);
      }
    } else {
      // 一起停：到總時間再停
      await wait(totalTimeMs);
      await Promise.all(this.reels.map(r => r.requestStop()));
    }

    await this.evaluateWin();
    this.isSpinning = false;

    if (this.autoSpin) (this.options.buttons.spinManual as HTMLButtonElement).click();
  }

evaluateWin() {
  this.checking = true;
  const winners = this.calculator.calculate();

  if (!winners.length) {
    this.winningLineIndexes = [];
    this.checking = false;
    return;
  }

  this.soundEffects.win.play();

  // 記錄中獎列（可能多條）
  this.winningLineIndexes = winners.map(w => w.rowIndex);

  let total = 0;
  for (const w of winners) total += w.money;
  this.player.addWin(total);

  // 顯示一段時間後清除連線
  const holdMs = Math.max(this.options.reel.decelMs, 1200);
  return wait(holdMs).then(() => {
    this.checking = false;
    this.winningLineIndexes = [];
  });
}


  reset() {
    // 關掉殘留
    for (const r of this.reels) r.forceStop?.();

    this.reels.length = 0;
    this.paintBG();

    for (let i = 0; i < this.options.reel.cols; i++) {
      this.reels.push(new Reel({
        ctx: this.ctx,
        height: this.getHeight(),
        padding: this.options.reel.padding,
        rows: this.options.reel.rows,
        block: this.options.block,
        mode: this.options.mode,
        color: this.options.color,
        symbols: this.options.symbols,
        fixedSymbols: this.options.fixedSymbols,
        index: i,
        decelMs: this.options.reel.decelMs,
        blurWhileSpinning: this.options.reel.blurWhileSpinning, // ← ✅ 這行很關鍵

      }));
    }
    this.updateCanvasSize();
    this.visualEffects = new VisualEffects(this.reels);
    this.calculator = new Calculator(this.reels);
  }

  updateCanvasSize() { this.options.canvas.width = this.getWidth(); this.options.canvas.height = this.getHeight(); }

  // 綁定 UI 事件
  subscribeEvents() {
    const btns = this.options.buttons; const text = this.options.text;
    btns.spinManual.onclick = () => { this.spin(); this.player.onWin(0); };
    btns.spinAuto.onclick = () => {
      this.autoSpin = !this.autoSpin;
      btns.spinAuto.querySelector('b')!.textContent = `AUTO | ${this.autoSpin ? 'ON' : 'OFF'}`;
      if (this.autoSpin) btns.spinManual.click();
    };
    btns.minusBet.onclick = () => this.player.decBet();
    btns.plusBet.onclick = () => this.player.incBet();
    this.player.onUpdate = (c, b) => { text.credits.textContent = `$${c}`; text.bet.textContent = `$${b}`; };
    this.player.onWin = (v) => { text.winAmount.textContent = `$${v}`; };
    this.player.initialize();
  }
showWinLines = true;
winningLineIndexes: number[] = [];

// 放在 class Slot 內（你已加了 showWinLines / winningLineIndexes）
private drawWinningLines() {
  if (!this.showWinLines || this.winningLineIndexes.length === 0) return;

  const ctx = this.ctx;
  const { cols, padding } = this.options.reel;
  const { width: bw, height: bh, lineWidth: blw } = this.options.block;

  const colCenterX = (col: number) => padding.x + col * (bw + blw) + bw / 2;
  const rowCenterY = (row: number) => row * bh + bh / 2;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 6;

  for (const rowIndex of this.winningLineIndexes) {
    const y = rowCenterY(rowIndex);

    // 線
    ctx.beginPath();
    ctx.moveTo(colCenterX(0), y);
    for (let c = 1; c < cols; c++) ctx.lineTo(colCenterX(c), y);
    ctx.strokeStyle = '#ffcc00';
    ctx.lineWidth = Math.max(2, Math.floor(bh * 0.08));
    ctx.stroke();

    // 節點圓點
    const r = Math.max(3, Math.floor(bh * 0.12));
    for (let c = 0; c < cols; c++) {
      const x = colCenterX(c);
      ctx.beginPath(); ctx.fillStyle = '#fff2a6'; ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.fillStyle = '#d4a300'; ctx.arc(x, y, r * 0.55, 0, Math.PI * 2); ctx.fill();
    }
  }

  ctx.restore();
}

}

// ────────────────────────────────────────────────────────────────
export function setupGUI(slot: Slot) {
  const gui = new GUI();
  gui.title('Slot Machine');

  const player = gui.addFolder('Player');
  player.add(slot.options.player, 'credits', 0, 1024, 1).name('credits');
  player.add(slot.options.player, 'bet', 1, slot.options.player.MAX_BET, 1).name('bet');
  player.onFinishChange(() => slot.player.onUpdate(slot.options.player.credits, slot.options.player.bet));

  gui.add(slot.options, 'mode', { Random: ModeRandom, Fixed: ModeFixed }).name('Mode');

  const reel = gui.addFolder('Reel');
  reel.add(slot.options.reel, 'rows', 1, 5, 1).name('rows');
  reel.add(slot.options.reel, 'cols', 3, 7, 1).name('cols');

  // 時序
  const timing = reel.addFolder('Timing');
  timing.add(slot.options.reel, 'totalTimeMs', 500, 20000, 100).name('total (ms)')
        .onFinishChange(() => slot.soundEffects.spin.setDuration(slot.options.reel.totalTimeMs));
  timing.add(slot.options.reel, 'decelMs', 120, 1500, 20).name('decel (ms)');

  // 停點
  const stopFolder = reel.addFolder('Stops');
  const ensureStops = () => {
    const cols = slot.options.reel.cols;
    if (!Array.isArray(slot.options.reel.stopAtMs)) slot.options.reel.stopAtMs = [];
    for (let i = 0; i < cols; i++) {
      if (typeof slot.options.reel.stopAtMs[i] !== 'number') slot.options.reel.stopAtMs[i] = slot.options.reel.totalTimeMs;
    }
    slot.options.reel.stopAtMs.length = cols;
  };
  const rebuildStops = () => {
    ensureStops();
    [...stopFolder.children].forEach((c: any) => stopFolder.remove(c));
    const cols = slot.options.reel.cols;
    for (let i = 0; i < cols; i++) {
      stopFolder.add(slot.options.reel.stopAtMs, i as any, 0, slot.options.reel.totalTimeMs, 50).name(`stop@ms R${i+1}`);
    }
  };
  rebuildStops();

  const block = gui.addFolder('Block');
  block.addColor(slot.options.color, 'background').name('bg').onChange(() => slot.reset());
  block.addColor(slot.options.color, 'border').name('border');
  block.add(slot.options.block, 'width', 80, 220, 2).name('width');
  block.add(slot.options.block, 'height', 80, 220, 2).name('height');
  block.add(slot.options.block, 'lineWidth', 0, 4, 1).name('lineWidth');
  block.add(slot.options.block, 'padding', 0, 30, 1).name('padding');
  block.add(slot.options.block, 'transparent').name('block transparent').onChange(() => slot.reset());
  block.add(slot.options.block, 'bordertransparent').name('border transparent').onChange(() => slot.reset());

  const volume = gui.addFolder('Volume');
  volume.add(slot.options.volume, 'win', 0, 1, 0.01).name('win');
  volume.add(slot.options.volume, 'spin', 0, 1, 0.01).name('spin');
  volume.onFinishChange(({ property }: any) => {
    if ((slot as any).soundEffects[property]) (slot as any).soundEffects[property].setVolume((slot.options.volume as any)[property]);
  });

  const fixed = gui.addFolder('Fixed Symbols');
  const refreshFixed = () => {
    [...fixed.children].forEach((c: any) => fixed.remove(c));
    for (let i = 0; i < slot.options.reel.rows; i++) {
      fixed.add(slot.options.fixedSymbols, i as any, { Random: '', [BARx1]: BARx1, [BARx2]: BARx2, [BARx3]: BARx3, [Seven]: Seven, [Cherry]: Cherry }).name('row ' + (i + 1));
    }
  };
  refreshFixed();

  const actions = { Reset: () => { gui.reset(); rebuildStops(); refreshFixed(); slot.reset(); } };
  gui.add(actions, 'Reset');

  gui.onFinishChange(({ property }: any) => {
    if (slot.options.mode === ModeFixed && (property === 'mode' || property === 'rows')) refreshFixed();
    if (property === 'cols' || property === 'totalTimeMs') rebuildStops();
    slot.reset();
  });
  /* 畫線 */
  gui.add(slot, 'showWinLines').name('Show Win Lines');
// 🎯 轉動速度（每秒位移 px）
const speedCtrl = gui.add(slot.options.reel, 'speedPxPerSec', 50, 8000, 10).name('Spin Speed (px/s)');
speedCtrl.onChange((val: number) => {
slot.reels.forEach(r => r.speedPxPerSec = val);
});
// 🎯 模糊特效開關
gui.add(slot.options.reel, 'blurWhileSpinning').name('Motion Blur');

}
// ────────────────────────────────────────────────────────────────
// Y 軸模糊渲染：drawWithBlurY 模擬 Y 軸方向殘影
export function drawWithBlurY(
ctx: CanvasRenderingContext2D,
image: CanvasImageSource,
x: number,
y: number,
blurStrength: number = 4,
blurSteps: number = 3
) {
const stepOffset = blurStrength / blurSteps;
const stepAlpha = 0.25;


ctx.save();
for (let i = 0; i < blurSteps; i++) {
const offsetY = i * stepOffset;
const alpha = stepAlpha * (1 - i / blurSteps);
ctx.globalAlpha = alpha;
ctx.drawImage(image, x, y + offsetY);
}
ctx.globalAlpha = 1.0;
ctx.drawImage(image, x, y);
ctx.restore();
}