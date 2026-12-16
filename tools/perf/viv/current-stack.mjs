import {createRequire} from 'node:module';
import path from 'node:path';
const {chromium}=createRequire(path.resolve(process.argv[2]))('playwright-core');
const url=process.argv[3]+'?page=spatial&dataset=a';
for(let i=0;i<2;i++){
const b=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=d3d11']});
try {
const p=await b.newPage({viewport:{width:1540,height:960}});
const stacks=process.argv.includes('--z-only') ? [['a','Z']] : [['a','Z'],['b','T']];
for(const [dataset,label] of stacks){
await p.goto(url.replace('dataset=a','dataset='+dataset),{waitUntil:'domcontentloaded'});
await p.waitForFunction(()=>window.__cnxProbe?.gpu()?.tileUploads>0,null,{timeout:90000});
const first=await p.evaluate(()=>performance.now());
await p.waitForTimeout(800);
await p.locator('.cnx-channels-toggle').click();
const z=await p.getByRole('slider',{name:label+' plane'}).evaluate(async el=>{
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
console.log(JSON.stringify({dataset,first,z,gpu:await p.evaluate(()=>__cnxProbe.gpu())}));
}
} finally {await b.close()}
}
