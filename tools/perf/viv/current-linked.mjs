import {createRequire} from 'node:module';
import path from 'node:path';
const {chromium}=createRequire(path.resolve(process.argv[2]))('playwright-core');
const url=process.argv[3]+'?page=spatial&dataset=a';
for(let i=0;i<2;i++){
const b=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=d3d11']});
try {
const p=await b.newPage({viewport:{width:1540,height:960}});
await p.addInitScript(()=>{
  window.framesLog=[];
  let last=0;
  function sample(){
    const a=window.__cnxProbe;
    if(a){
      const gpu=a.gpu(),panel=a.panels()[1];
      if(gpu?.tileBytes>0 && panel && panel.drawCount!==last){
        last=panel.drawCount;
        framesLog.push({ms:performance.now(),bytes:gpu.tileBytes,polygons:panel.overlays?.boundaries?.polygons});
      }
    }
    requestAnimationFrame(sample);
  }
  requestAnimationFrame(sample);
});
await p.goto(url.replace('spatial','linked_views'));
await p.waitForFunction(()=>window.__cnxProbe?.gpu().tileTextures>=12);
await p.waitForTimeout(500);
await p.locator('.cnx-channels-toggle').click();
const changes=await p.evaluate(async()=>{
  const results={};
  const get=sel=>document.querySelector('.cnx-channels-panel '+sel);
  const channel=get('input[type=checkbox]');
  const frame=()=>new Promise(requestAnimationFrame);
  for(const [name,node,value] of [
    ['color',get('input[type=color]'),'#b642aa'],
    ['contrast',get('input[type=range]'),'1500'],
    ['map',get('select'),'viridis'],['off',channel,false],['on',channel,true]
  ]){
    await frame();
    const before=__cnxProbe.gpu(),n=__cnxProbe.requests().length,count=__cnxProbe.panels()[1].drawCount;
    const start=performance.now();
    if(node===channel)node.click();
    else {
      node.value=value;
      for(const type of ['input','change'])node.dispatchEvent(new Event(type,{bubbles:true}));
    }
    let frames=0;
    do{
      await frame();
      if(++frames>100)throw Error('No draw '+name);
    }while(__cnxProbe.panels()[1].drawCount===count);
    results[name]={ms:performance.now()-start,frames,requests:__cnxProbe.requests().length-n,uploads:__cnxProbe.gpu().tileUploads-before.tileUploads};
  }
  return results;
});
await p.locator('.cnx-channels-toggle').click();
const box=await p.locator('.cnx-lk-pane').nth(1).boundingBox();
await p.evaluate(()=>{window.motion=performance.now()});
await p.evaluate(async()=>{
  for(let i=0;i<5;i++){
    document.querySelectorAll('.cnx-tools button[aria-label="Zoom in"]')[1].click();
    await new Promise(requestAnimationFrame);
  }
});
await p.mouse.move(box.x+box.width/2,box.y+box.height/2);
await p.keyboard.down('Shift');
await p.mouse.down();
for(let i=0;i<90;i++)await p.mouse.move(box.x+box.width/2+120*Math.sin(i/15),box.y+box.height/2+60*Math.sin(i/7));
await p.mouse.up();
await p.keyboard.up('Shift');
await p.evaluate(()=>{window.motionEnd=performance.now()});
await p.waitForTimeout(2000);
await p.waitForFunction(()=>performance.now()-framesLog.at(-1).ms>1000);
console.log(JSON.stringify({changes,...await p.evaluate(()=>{
  const fps=1000*framesLog.filter(f=>f.ms>=motion&&f.ms<=motionEnd).length/(motionEnd-motion);
  const gpu=__cnxProbe.gpu();
  if(gpu.software||fps===0)throw Error('invalid GPU or motion');
  return {first:framesLog[0].ms,fps,tail:Math.max(0,framesLog.at(-1).ms-motionEnd),peak:Math.max(...framesLog.map(f=>f.bytes)),polygons:Math.max(...framesLog.map(f=>f.polygons??0)),gpu};
})}));
} finally {await b.close()}
}
