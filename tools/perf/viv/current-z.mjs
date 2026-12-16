import {createRequire} from 'node:module';
import path from 'node:path';
const {chromium}=createRequire(path.resolve(process.argv[2]))('playwright-core');
const url=process.argv[3]+'?page=spatial&dataset=a';
for(let i=0;i<2;i++){
const b=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=d3d11']});
try {
const p=await b.newPage({viewport:{width:1540,height:960}});
await p.goto(url.replace('dataset=a','dataset=b'),{waitUntil:'networkidle'});
await p.locator('.cnx-select',{has:p.locator('.cnx-label',{hasText:'Background image'})}).first().locator('button').click();
await p.evaluate(()=>document.addEventListener('pointerdown',()=>{window.start=performance.now()},{once:true,capture:true}));
await p.locator('[role=option]',{hasText:'Morphology'}).first().click();
await p.waitForFunction(()=>__cnxProbe.gpu().tileUploads>0);
const first=await p.evaluate(()=>performance.now()-window.start);
await p.waitForTimeout(800);
await p.locator('.cnx-channels-toggle').click();
const z=await p.getByRole('slider',{name:'Z plane'}).evaluate(async el=>{
  const result=[];
  for(const n of [2,3,4]){
    const before=__cnxProbe.gpu().tileUploads;
    const start=performance.now();
    el.value=String(n);
    for(const t of ['input','change'])el.dispatchEvent(new Event(t,{bubbles:true}));
    let last=0,count=before;
    do{
      await new Promise(requestAnimationFrame);
      const current=__cnxProbe.gpu().tileUploads;
      if(current>count){last=performance.now();count=current}
      if(performance.now()-start>20000)throw Error('Missing Z tiles');
    }while(!last||performance.now()-last<600);
    result.push(last-start);
  }
  return result;
});
console.log(JSON.stringify({first,z}));
} finally {await b.close()}
}
