<template>
  <div class="wrap">
     <header class="topbar">
      <h1>🎰 Slot Demo（Vue + TS + lil‑gui）</h1>
      <div class="controls">
        <button ref="spinManualRef" >SPIN</button>
        <button ref="spinAutoRef" ><b>AUTO | OFF</b></button>
      </div>
      <div class="hud">
        <span class="chip">Credits: <b ref="creditsRef">$64</b></span>
        <span class="chip">Win: <b ref="winAmountRef">$0</b></span>
        <span class="chip">Bet:
          <span class="betbox">
            <button ref="minusBetRef" >−</button>
            <b ref="betRef">$1</b>
            <button ref="plusBetRef">＋</button>
          </span>
        </span>
      </div>
    </header> 

    <section class="stage">
      <div class="bg">
         <canvas ref="canvasRef"></canvas>
      </div>
      <div class="sidebar flex flex-col items-center justify-center gap-4">
            <button ref="spinManualRef" class="btn "></button>
            <div class="flex">
                <!-- <button  class="btn w-[53px] w-[58px]"></button>
                <button  class="btn w-[53px] w-[58px]"></button>
                <button  class="btn w-[53px] w-[58px]"></button>
                <button  class="btn w-[53px] w-[58px]"></button> -->
            </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import {
  payTable,
  BARx1, BARx2, BARx3, Seven, Cherry,
  ModeRandom,
  AssetLoader,
  Engine,
  Slot,
  setupGUI,
} from '../core/slotCore';

const canvasRef = ref<HTMLCanvasElement | null>(null);
const spinManualRef = ref<HTMLButtonElement | null>(null);
const spinAutoRef = ref<HTMLButtonElement | null>(null);
const minusBetRef = ref<HTMLButtonElement | null>(null);
const plusBetRef = ref<HTMLButtonElement | null>(null);
const creditsRef = ref<HTMLSpanElement | null>(null);
const betRef = ref<HTMLSpanElement | null>(null);
const winAmountRef = ref<HTMLSpanElement | null>(null);

onMounted(() => {
    
  if (!canvasRef.value || !spinManualRef.value || !spinAutoRef.value || !minusBetRef.value || !plusBetRef.value || !creditsRef.value || !betRef.value || !winAmountRef.value) return;

const loader = new AssetLoader([
  new URL('../assets/images/BARx1.svg', import.meta.url).href,
  new URL('../assets/images/BARx2.svg', import.meta.url).href,
  new URL('../assets/images/BARx3.svg', import.meta.url).href,
  new URL('../assets/images/Seven.svg', import.meta.url).href,
  new URL('../assets/images/Cherry.svg', import.meta.url).href,
]);

  loader.onLoadFinish((assets) => {
    const [icon1, icon2, icon3, icon4, icon5] = assets.map(a => a.img);
    const symbols = {
        [BARx1]: icon1,
        [BARx2]: icon2,
        [BARx3]: icon3,
        [Seven]: icon4,
        [Cherry]: icon5,
    } as const;

    const slot = new Slot({
      player: { credits: 64, bet: 1, MAX_BET: 15 },
      canvas: canvasRef.value!,
      buttons: {
        spinManual: spinManualRef.value!,
        spinAuto: spinAutoRef.value!,
        minusBet: minusBetRef.value!,
        plusBet: plusBetRef.value!,
      },
      text: {
        credits: creditsRef.value!,
        bet: betRef.value!,
        winAmount: winAmountRef.value!,
      },
      mode: ModeRandom,
      volume: { win: 0.45, spin: 0.16 },
      color: { background: '#1a1a1a', border: '' },
      reel: {
        rows: 3,
        cols: 3,
        totalTimeMs :10000,
        decelMs : 0,
        stopAtMs : [3000, 5000, 10000],
        animationFunction: 'BackOut',
        padding: { x: 1 },
        sequentialStop: true,    // 預設開
        stopDelayMs: 250,        // 預設 250ms
        speedPxPerSec: 1000,      // 🆕 新增此行，預設 800 px/s
        blurWhileSpinning: false,
      },
      block: { width: 100, height: 90, lineWidth: 1, padding: 10 , transparent: true ,bordertransparent: true}, // 🆕 新增 transparent 屬性
      symbols,
      fixedSymbols: [],
      payTable,
    });

    const engine = new Engine(slot);
    slot.updateCanvasSize();
    slot.subscribeEvents();
    engine.start();

    setupGUI(slot);
  }).start();
});
</script>

<style scoped>
.wrap { display: grid; grid-template-rows: auto 1fr; gap: 12px; width: 100%;
   
}
.topbar {
  display: grid; align-items: center; gap: 12px; padding: 12px 16px;
  grid-template-columns: 1fr auto auto; background: #181a20; border-bottom: 1px solid #22262e; color: #eaeef3;
}
.topbar h1 { margin:0; font-size: 16px; letter-spacing: .5px; opacity: .95; font-weight: 700; }
.controls { display: flex; align-items: center; gap: 8px; }
.btn { background: #232833; color: #eaeef3; border: 1px solid #2a3040; border-radius: 10px; padding: 8px 14px; cursor: pointer; }
.btn:active { transform: translateY(1px); }
.hud { display: flex; align-items: center; gap: 14px; font-size: 13px; color: #eaeef3; }
.hud b { color: #70e1ff; font-weight: 700; }
.hud .chip { background:#232833; border:1px solid #2a3040; padding:6px 10px; border-radius:8px; }
.betbox { display: inline-grid; grid-auto-flow: column; align-items: center; gap: 6px; }
.stage { display: grid;
    width: 375px;
    height: 688px;
     place-items: center;
      position: relative;
      margin: 0 auto;
       background: url('../assets/images/background.jpg') no-repeat center center ;
       background-size: cover;
}
.stage .bg { position: relative; width:354px; height:440px; background: url('../assets/images/normal_bg.png'); background-size: cover; }
canvas { z-index: 1; 
position: absolute;
left: 25px;
bottom: 12px;
 border-radius: 16px;
 box-shadow: 0 10px 30px rgba(0,0,0,.35);
 image-rendering: crisp-edges; 
 }
 .btn{
  width: 83px;
  height: 90px;
  background: url('../assets/images/button.svg') no-repeat center center ;
  background-size: contain;
  border: none;
 }
</style>