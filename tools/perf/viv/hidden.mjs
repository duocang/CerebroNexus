import {createRequire} from 'node:module';
import path from 'node:path';
const {chromium}=createRequire(path.resolve(process.argv[2]))('playwright-core');
const url=process.argv[3]+'?page=spatial&dataset=a';
for(let i=0;i<2;i++){
const b=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=d3d11']});
try {
const p=await b.newPage({viewport:{width:1540,height:960}});
await p.goto(url,{waitUntil:'networkidle'});
await p.locator('.cnx-channels-toggle').click();
await p.waitForTimeout(600);
const res=await p.locator('.cnx-channels-panel input[type=checkbox]').nth(1).evaluate(async el=>{
  if(el.checked)throw Error('Channel is already enabled');
  const get=()=>__cnxProbe.gpu().tileUploads;
  const before=get(), start=performance.now();
  el.click();
  let last=0,count=before;
  do{
    await new Promise(requestAnimationFrame);
    if(get()>count){last=performance.now();count=get()}
    if(performance.now()-start>20000)throw Error('No new textures');
  }while(!last||performance.now()-last<750);
  return {ms:last-start,before,count};
});
console.log(JSON.stringify(res));
} finally {await b.close()}
}
