import {createRequire} from 'node:module';
import path from 'node:path';
const {chromium}=createRequire(path.resolve(process.argv[2]))('playwright-core');
const paced=process.argv.includes('--paced');
const stress=paced||process.argv.includes('--six');
const url=process.argv[3]+'?page=spatial&dataset=a';
const b=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=d3d11']});
try {
const p=await b.newPage({viewport:{width:1540,height:960}});
const stat=await b.newPage();
await Promise.all([p.goto(url),stat.goto(url.replace('spatial','marker_genes').replace('dataset=a','dataset=c'))]);
await p.waitForFunction(n=>window.__cnxProbe?.gpu().tileTextures>=n,stress?1:12);
await stat.waitForFunction(()=>window.__cnxProbe?.stats().table?.total===2);
async function measure(n){
  return stat.evaluate(async n=>{
    const times=[];
    for(let i=0;i<n;i++){
      const box=document.querySelector('#marker_genes-show_all');
      const target=box.checked?2:12;
      const start=performance.now();
      box.click();
      while(__cnxProbe.stats().table?.total!==target) {
        if(performance.now()-start>12000)throw Error('stats timed out');
        await new Promise(resolve=>setTimeout(resolve,5));
      }
      times.push(performance.now()-start);
    }
    return times;
  },n);
}
await measure(4);
for(const busy of [false,true,true,false]){
  if(busy)await p.evaluate(({stress,paced})=>{
    const tiles=__cnxProbe.requests().filter(r=>r.kind==='tile'&&r.ok);
    window.loaded=0;
    window.go=true;
    window.pump=Promise.all(Array.from({length:stress?6:1},async(_,index)=>{
      let next=index;
      while(window.go){
        const start=performance.now();
        const res=await fetch(tiles[next%tiles.length].url,{cache:'no-store'});
        if(!res.ok)throw Error(res.status);
        await res.arrayBuffer();
        loaded++;
        next++;
        if(paced)await new Promise(resolve=>setTimeout(resolve,Math.max(0,150-performance.now()+start)));
        else if(!stress)await new Promise(resolve=>setTimeout(resolve,30));
      }
    }));
  },{stress,paced});
  const times=await measure(12);
  const served=busy?await p.evaluate(async()=>{window.go=false;await pump;return loaded}):0;
  if(busy&&!served)throw Error('No tile load');
  console.log(JSON.stringify({busy,served,times}));
}
} finally {await b.close()}
