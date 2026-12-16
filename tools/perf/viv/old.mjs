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
  await page.waitForFunction(() => window.activeImage && !activeImage._stats().inflight && !activeImage._stats().queued, null, {timeout: 90000});
  const result = await page.evaluate(async () => {
    const layer = activeImage;
    const frame = () => new Promise(requestAnimationFrame);
    const requests = () => performance.getEntriesByType('resource').filter(e => e.name.includes('cerebro-ome')).length;
    const metrics = {firstDrawMs:samples[0].time-startSpatial, gpu:layer.gpuActive(), plane:layer.plane(),
      visible:layer.channels().map(c=>c.visible)};
    const hidden = metrics.visible.indexOf(false);
    for (const [name,i,patch] of [
      ['firstChannel',hidden,{visible:true}],['color',0,{color:'#b642aa'}],
      ['contrast',0,{max:layer.channels()[0].max*0.9,auto:false}],
      ['off',0,{visible:false}],['on',0,{visible:true}]
    ]) {
      if (i<0) continue;
      await frame();
      const last=samples.length, count=requests(), start=performance.now();
      layer.setChannel(i,patch);
      do {
        await frame();
        if(performance.now()-start>30000) throw Error('No settled draw: '+name);
      } while(samples.length===last || layer._stats().inflight || layer._stats().queued);
      await frame();
      metrics[name]={drawMs:samples[last].time-start,settledMs:samples.at(-1).time-start,requests:requests()-count};
    }
    return metrics;
  });
  const linked=process.argv.includes('--linked');
  if(linked) await page.getByText('Cells: outlines',{exact:true}).first().waitFor();
  const box=await page.locator(linked?'#cv-cv-b':'#cv-cv-a').boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.evaluate(()=>{window.motion=performance.now()});
  await page.evaluate(async()=>{
    const zoom=[...document.querySelectorAll('button[data-act="zin"]')].filter(n=>n.clientWidth).at(-1);
    for(let i=0;i<5;i++){
      zoom.click();
      await new Promise(requestAnimationFrame);
    }
  });
  await page.keyboard.down('Shift');
  await page.mouse.down();
  for(let i=0;i<90;i++) {
    await page.mouse.move(box.x+box.width/2+120*Math.sin(i/15),box.y+box.height/2+60*Math.sin(i/7));
  }
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await page.evaluate(()=>{window.stopMotion=performance.now()});
  await page.waitForTimeout(750);
  await page.waitForFunction(()=>!activeImage._stats().inflight && !activeImage._stats().queued);
  if(linked){
    await page.waitForFunction(()=>performance.getEntriesByType('resource').some(e=>e.name.includes('cerebro-outline')&&e.decodedBodySize===13129140));
    result.outlineMs=await page.evaluate(()=>performance.getEntriesByType('resource').find(e=>e.name.includes('cerebro-outline')).responseEnd-motion);
  }
  return {...result,...await page.evaluate(()=>{
    const draws=samples.filter(s=>s.time>=motion && s.time<=stopMotion);
    if(draws.length<10) throw Error('Camera movement did not draw enough frames');
    return {draws:draws.length,fps:1000*new Set(draws.map(s=>s.frame)).size/(stopMotion-motion),
      tailMs:Math.max(0,samples.at(-1).time-stopMotion),peakBytes:Math.max(...samples.map(s=>s.memory))};
  })};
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
