// Pixi 版 Slot Machine
import { Application, Container, Graphics, Sprite, Texture, Assets, BlurFilter } from 'pixi.js';
import { Easing, Group, Tween } from '@tweenjs/tween.js';
import GUI from 'lil-gui';

// === 符號與賠率 =======================================================
export const BARx1 = '1xBAR' as const;
export const BARx2 = '2xBAR' as const;
export const BARx3 = '3xBAR' as const;
export const Seven = 'Seven' as const;
export const Cherry = 'Cherry' as const;
export type SymbolName = typeof BARx1 | typeof BARx2 | typeof BARx3 | typeof Seven | typeof Cherry;

export const payTable: Record<SymbolName, Record<number, number>> = {
  [BARx1]: {0:10,1:10,2:20,3:30,4:40},
  [BARx2]: {0:20,1:20,2:30,3:40,4:50},
  [BARx3]: {0:30,1:30,2:40,3:50,4:60},
  [Seven]: {0:150,1:300,2:600,3:1200,4:2400},
  [Cherry]:{0:1000,1:2000,2:3000,3:4000,4:5000}
};

// === 載入器 ==========================================================
export class AssetLoader {
  constructor(private urls: string[]) {}
  async load(): Promise<Record<SymbolName, Texture>> {
    const textures: any = {};
    const names: SymbolName[] = [BARx1,BARx2,BARx3,Seven,Cherry];
    for (let i=0;i<this.urls.length;i++){
      textures[names[i]] = await Assets.load(this.urls[i]);
    }
    return textures;
  }
}

// === Reel ============================================================
class PixiReel {
  container = new Container();
  symbols: Sprite[] = [];
  group = new Group();
  speed = 0;
  offset = 0;
  head = 0;
  isSpinning = false;
  blur: BlurFilter;
  last = 0;
  totalBlocks: number;

  constructor(
    private opts: {
      rows:number; blockW:number; blockH:number;
      textures: Record<SymbolName, Texture>;
      x:number;
    }
  ){
    this.totalBlocks = opts.rows + 6;
    this.container.x = opts.x;
    this.blur = new BlurFilter(0);
    this.container.filters = [this.blur];

    for(let i=0;i<this.totalBlocks;i++){
      const sym = this.rand();
      const sp = new Sprite(opts.textures[sym]);
      sp.width = opts.blockW;
      sp.height = opts.blockH;
      sp.y = i * opts.blockH;
      this.container.addChild(sp);
      this.symbols.push(sp);
    }
  }

  rand(): SymbolName {
    const keys = [BARx1,BARx2,BARx3,Seven,Cherry];
    return keys[Math.floor(Math.random()*keys.length)];
  }

  spinAt(speed:number){
    this.speed = speed;
    this.isSpinning = true;
  }

  requestStop(decelMs=600){
    return new Promise<void>((resolve)=>{
      const vState = {v:this.speed};
      new Tween(vState,this.group)
        .to({v:300},decelMs)
        .easing(Easing.Quadratic.Out)
        .onUpdate(o=>this.speed = o.v)
        .onComplete(()=>{
          this.speed = 0;
          this.isSpinning = false;
          resolve();
        })
        .start();
    });
  }

  update(time:number){
    this.group.update(time);
    if(this.last===0) this.last = time;
    const dt = (time - this.last)/1000;
    this.last = time;
    if(this.isSpinning){
      this.offset += this.speed * dt;
      const H = this.opts.blockH;
      while(this.offset >= H){
        this.offset -= H;
        this.head = (this.head - 1 + this.totalBlocks)%this.totalBlocks;
        const first = this.symbols.shift()!;
        first.texture = this.opts.textures[this.rand()];
        first.y = this.symbols[this.symbols.length-1].y + H;
        this.symbols.push(first);
      }
      this.container.y = this.offset;
      this.blur.blurY = Math.min(4, Math.abs(this.speed)/800);
    }
  }

  getVisible(): SymbolName[] {
    return this.symbols.slice(3,3+this.opts.rows).map(s=>{
      const t = s.texture as Texture;
      return Object.keys(this.opts.textures).find(k=>this.opts.textures[k as SymbolName]===t)! as SymbolName;
    });
  }
}

// === Slot ============================================================
export class Slot {
  reels: PixiReel[] = [];
  winLayer = new Graphics();
  ticker = new Application().ticker; // placeholder
  running = false;

  constructor(
    private app: Application,
    private textures: Record<SymbolName,Texture>,
    private rows:number,
    private cols:number,
    private blockW:number,
    private blockH:number
  ){
    this.app.stage.addChild(this.winLayer);
    for(let c=0;c<cols;c++){
      const r = new PixiReel({
        x: c*blockW,
        rows, blockW, blockH,
        textures
      });
      this.app.stage.addChild(r.container);
      this.reels.push(r);
    }
  }

  async spin(){
    if(this.running) return;
    this.running = true;
    this.reels.forEach(r=>r.spinAt(40*this.blockH));
    for(let i=0;i<this.cols;i++){
      await new Promise(res=>setTimeout(res, 800 + i*300));
      await this.reels[i].requestStop();
    }
    this.checkWin();
    this.running = false;
  }

  checkWin(){
    const matrix: SymbolName[][] = Array.from({length:this.rows},()=>[]);
    const perCol = this.reels.map(r=>r.getVisible());
    for(let r=0;r<this.rows;r++)
      for(let c=0;c<this.cols;c++)
        matrix[r][c] = perCol[c][r];

    const winners:number[]=[];
    matrix.forEach((row,ri)=>{
      if(row.every(s=>s===row[0])) winners.push(ri);
    });
    this.drawLines(winners);
  }

  drawLines(rows:number[]){
    this.winLayer.clear();
    this.winLayer.lineStyle(6,0xffcc00,1);
    rows.forEach(r=>{
      const y = r*this.blockH + this.blockH/2;
      this.winLayer.moveTo(0,y);
      this.winLayer.lineTo(this.cols*this.blockW,y);
    });
  }

  update(delta:number){
    const t = performance.now();
    this.reels.forEach(r=>r.update(t));
  }
}

// === 初始化入口 (CandyDream.vue 用) ===================================
export async function createPixiSlot(
  canvas: HTMLCanvasElement,
  iconUrls: string[],
  opts = {cols:3, rows:3, blockW:100, blockH:90}
){
  const app = new Application({
    view: canvas,
    width: opts.cols*opts.blockW,
    height: opts.rows*opts.blockH,
    backgroundColor: 0x1a1a1a,
    antialias: true
  });
  const loader = new AssetLoader(iconUrls);
  const textures = await loader.load();
  const slot = new Slot(app,textures,opts.rows,opts.cols,opts.blockW,opts.blockH);

  app.ticker.add(delta=>slot.update(delta));
  return slot;
}
