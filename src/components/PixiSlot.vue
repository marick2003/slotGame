<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { PixiSlotCore } from '../core/PixiSlotCore'
import { AssetLoader } from '../core/slotCore' // 你自己的載入器
import { BARx1, BARx2, BARx3, Seven, Cherry } from '../core/slotCore'
import { Texture } from 'pixi.js'
const container = ref<HTMLDivElement | null>(null)
const spinManualRef = ref<HTMLButtonElement | null>(null)
const slotCore = ref<PixiSlotCore | null>(null)  // ✅ 儲存 PixiSlotCore 實例
onMounted(() => {
  const loader = new AssetLoader([
    new URL('../assets/images/BARx1.svg', import.meta.url).href,
    new URL('../assets/images/BARx2.svg', import.meta.url).href,
    new URL('../assets/images/BARx3.svg', import.meta.url).href,
    new URL('../assets/images/Seven.svg', import.meta.url).href,
    new URL('../assets/images/Cherry.svg', import.meta.url).href,
  ])


  loader.onLoadFinish((assets) => {
    const [icon1, icon2, icon3, icon4, icon5] = assets.map(a => a.img)
    const symbols = {
      [BARx1]: icon1,
      [BARx2]: icon2,
      [BARx3]: icon3, 
      [Seven]: icon4,
      [Cherry]: icon5,
    } as const

    // 將載好的 symbols 傳入核心
    const core = new PixiSlotCore({
      reels: 3,
      rows: 3,
      symbols,          
      color: { background: 'transparent', border: 'transparent' },
      symbolSize: 80,
      reelWidth: 100
    })
     slotCore.value = core        
    core.init(container.value!)
  }).start()
   // ✅ 綁定按鈕點擊事件
  spinManualRef.value?.addEventListener('click', () => {
    slotCore.value?.startPlay()
  })
})
</script>

<template>
  <div class="stage">
      <div class="bg">
        <!-- <video autoplay loop muted playsinline src="../assets/images/bubble.mp4"></video> -->
         <div ref="container" class="w-[354px] h-[400px] mt-[90px]"></div>
      </div>
      <div class="absolute bottom-[110px] left-[40px]">
          <img class="w-[80px]" src="../assets/images/bg_item.png"></img> 
      </div>
      <!-- <div class="absolute bottom-[110px] right-[40px]">
          <img class="w-[90px]" src="../assets/images/btn_bonus.png"></img> 
      </div> -->
      
      <div class="sidebar flex flex-col items-center justify-center gap-4">
            <button ref="spinManualRef" class="btn icon-bet"></button>
            <div class="flex">
                <!-- <button  class="btn !w-[53px] !w-[58px]"></button>
                <button  class="btn !w-[53px] !w-[58px]"></button>
                <button  class="btn !w-[53px] !w-[58px]"></button>
                <button  class="btn !w-[53px] !w-[58px]"></button> -->
            </div>
      </div>
    </div>
 
</template>
<style lang="scss" scoped>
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
  padding-bottom: 20px;
  &.icon-bet::after{
      width: 100%;
      height: 100%;
      display: block;
      content: '';
      background: url('../assets/images/icon_bet.svg') no-repeat center center ;
      background-size: contain;
  }
 }

</style>


