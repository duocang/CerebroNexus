async function openSpatial(page) {
  await page.waitForFunction(() => window.CerebroOmeTiff && window.Shiny?.shinyapp?.$socket?.readyState === 1);
  const tab=process.argv.includes('--linked')?'Linked views':'Spatial';
  await page.getByText(tab, {exact:true}).first().waitFor();
  await page.evaluate(tab => {
    const original = CerebroOmeTiff.create;
    window.samples = [];
    let frame = 0;
    requestAnimationFrame(function tick() { frame++; requestAnimationFrame(tick); });
    performance.setResourceTimingBufferSize(10000);
    window.CerebroOmeTiff = {...CerebroOmeTiff, create: function (...args) {
      const layer = original.apply(this, args);
      const draw = layer.draw;
      if (layer.channels().length > 1) layer.setChannel(1, {visible:false});
      return {...layer, draw: function (ctx, opts) {
        const result = draw.apply(this, arguments);
        if (!opts?.overview && ctx.canvas.width > 200 && layer._stats().memory > 0) {
          window.activeImage = layer;
          window.samples.push({ frame, time: performance.now(), ...layer._stats() });
        }
        return result;
      }};
    }};
    const link = [...document.querySelectorAll('span')].find(a => a.textContent.trim() === tab && a.getBoundingClientRect().width);
    window.startSpatial = performance.now();
    link.click();
  },tab);
  if (process.argv.includes('--prime')) {
    await page.waitForFunction(()=>document.querySelector('#spatial_projection_background_image')?.selectize?.options['external::Morphology (4 channels)']);
    await page.evaluate(()=>{
      window.startSpatial=performance.now();
      document.querySelector('#spatial_projection_background_image').selectize.setValue(['external::Morphology (4 channels)']);
    });
  }
}
async function measure(page) {
  await openSpatial(page);
  await page.waitForFunction(()=>window.activeImage && Math.max(activeImage.plane().sizeZ,activeImage.plane().sizeT)>1 && !activeImage._stats().inflight && !activeImage._stats().queued,null,{timeout:90000});
  return page.evaluate(async()=>{
    const result={navMs:samples[0].time, plane:activeImage.plane(), firstDrawMs:samples[0].time-startSpatial, z:[]};
    const time=result.plane.sizeT>1;
    if(time)result.t=[];
    for(const z of [1,2,3]){
      const start=performance.now(), n=samples.length;
      activeImage.setPlane(time?0:z,time?z:0);
      do {
        await new Promise(requestAnimationFrame);
        if(performance.now()-start>30000)throw Error('Z timeout');
      } while(samples.length===n||activeImage._stats().queued||activeImage._stats().inflight);
      if(activeImage.plane()[time?"t":"z"]!==z) throw Error('Z did not change');
      (time?result.t:result.z).push(samples.at(-1).time-start);
    }
    return result;
  });
}
import {createRequire} from 'node:module';
import path from 'node:path';
const [pkg,url,runs='2']=process.argv.slice(2);
const {chromium}=createRequire(path.resolve(pkg))('playwright-core');
for(let i=0;i<Number(runs);i++){
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=d3d11']});
  try {
    const page=await browser.newPage({viewport:{width:1540,height:960}});
    await page.goto(url);
    const gpu=await page.evaluate(()=>{
      const gl=document.createElement('canvas').getContext('webgl2');
      return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
    });
    if(!/Direct3D11/.test(gpu)||/SwiftShader|Basic Render/i.test(gpu))throw Error(gpu);
    console.log(JSON.stringify({run:i+1,chrome:browser.version(),renderer:gpu,...await measure(page)}));
  } finally {await browser.close()}
}
