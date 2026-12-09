import {definition} from './symbols.js';
import {obj,boardPicture,validateFile} from './model.js';
import {layersOf,visibleItems} from './layers.js';
import {scene} from './diagram.js';
import {svg} from './art.js';
export async function importFile(file){
  let data;try{data=JSON.parse(await file.text());}catch{throw Error('The file could not be read as JSON. Your open boards are safe.');}
  return validateFile(data);
}
export function download(blob,name){
  const u=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);
}
const fileName=title=>(title.trim().replace(/[^\p{L}\p{N}._ -]+/gu,'-').slice(0,90)||'Board');
export async function output(b,type){
  const name=fileName(b.title);
  if(type==='json'){
    let schema=b.items.some(item=>item.kind==='symbol'||item.connector)?3:2;
    if(b.items.some(item=>item.chartData!==undefined))schema=4;
    const oldStyles=['arrow','wire','generalization','realization','dependency','aggregation','composition'];
    if(b.items.some(o=>definition(o.symbolId)?.since===5||o.chartOptions||o.deviceId||o.edgeLabels||o.measurement||o.lineJumps||
      (o.kind==='arrow'&&(o.points.length>2||(o.connector&&!oldStyles.includes(o.connector))||Object.values(o.anchors||{}).some(a=>/^(at-|pin-user-)/.test(a.side))))))schema=5;
    if(b.items.some(o=>['strokeOpacity','fillColor','fillOpacity','outlineColor'].some(k=>o[k]!==undefined)))schema=6;
    download(new Blob([JSON.stringify({format:'chalkline',schema,title:b.title,layers:layersOf(b),items:scene(b.items)},null,2)],{type:'application/json'}),name+'.chalkline.json');return;
  }
  const pic=boardPicture(b,24),v=pic.viewBox.baseVal;
  if(type==='print'){
    document.querySelector('#print-sheet')?.remove();
    const sheet=document.createElement('article');sheet.id='print-sheet';
    const head=document.createElement('header'),title=document.createElement('h1'),info=document.createElement('p');
    title.textContent=b.title;info.textContent='Chalkline v1.10.1 · '+new Date().toLocaleDateString()+' · '+visibleItems(b).length+' visible objects';
    head.append(title,info);sheet.append(head,pic);document.body.append(sheet);
    window.print();return;
  }
  const scale=Math.min(2,4096/Math.max(v.width,v.height));
  const width=Math.max(1,Math.round(v.width*scale)),height=Math.max(1,Math.round(v.height*scale));
  pic.setAttribute('width',width);pic.setAttribute('height',height);
  pic.prepend(svg('rect',{x:v.x,y:v.y,width:v.width,height:v.height,fill:'#ffffff'}));
  const title=svg('title');title.textContent=b.title;pic.prepend(title);
  const blob=new Blob([new XMLSerializer().serializeToString(pic)],{type:'image/svg+xml;charset=utf-8'});
  if(type==='svg'){download(blob,name+'.svg');return;}
  const url=URL.createObjectURL(blob);
  try{
    const img=new Image();img.src=url;await img.decode();
    const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;canvas.getContext('2d').drawImage(img,0,0);
    const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if(!png)throw Error('The browser could not render this board. Try SVG.');
    download(png,name+'.png');
  }finally{URL.revokeObjectURL(url);}
}
function bake(canvas,p){
  let src=canvas.toDataURL('image/png');
  if(src.length>2_400_000)src=canvas.toDataURL('image/jpeg',.82);
  if(src.length>5_000_000)throw Error('The image is too large. Choose a smaller image.');
  const ratio=Math.min(1,500/Math.max(canvas.width,canvas.height));
  const w=canvas.width*ratio,h=canvas.height*ratio;
  return obj('image',p.x-w/2,p.y-h/2,w,h,{src});
}
export async function readImage(file,p) {
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>32*1024*1024)throw Error('Choose a PNG, JPEG or WebP image under 32 MiB.');
  const u=URL.createObjectURL(file);try{
    const img=new Image();img.src=u;await img.decode();
    const factor=Math.min(1,1800/Math.max(img.width,img.height));
    const c=document.createElement('canvas');c.width=Math.max(1,Math.round(img.width*factor));c.height=Math.max(1,Math.round(img.height*factor));
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);return bake(c,p);
  }finally{URL.revokeObjectURL(u);}
}
export async function readPDF(file){
  if(file.size>40*1024*1024)throw Error('Choose a PDF under 40 MiB.');
  const pdf=await import('./vendor/pdfjs/pdf.min.mjs');
  pdf.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdfjs/pdf.worker.min.mjs',import.meta.url).href;
  const base=new URL('./vendor/pdfjs/',import.meta.url).href;
  return pdf.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,cMapUrl:base+'cmaps/',cMapPacked:true,standardFontDataUrl:base+'standard_fonts/',wasmUrl:base+'wasm/',iccUrl:base+'iccs/'}).promise;
}
export async function readPage(pdf,pageNo,p){
  const page=await pdf.getPage(pageNo),base=page.getViewport({scale:1});
  const vp=page.getViewport({scale:Math.min(2.2,1800/Math.max(base.width,base.height))});
  const c=document.createElement('canvas');c.width=Math.ceil(vp.width);c.height=Math.ceil(vp.height);
  await page.render({canvasContext:c.getContext('2d'),canvas:c,viewport:vp}).promise;
  return bake(c,p);
}

