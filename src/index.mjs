// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Zhi Luo
import { randomUUID, createHash } from 'node:crypto';

export const CANVAS = Object.freeze({ width: 1920, height: 1080 });
export const SCHEMA_VERSION = '0.1';
const id = () => randomUUID().toUpperCase();
const fail = (path, message) => { throw new TypeError(path + ': ' + message); };
const check = (ok, p, m) => { if (!ok) fail(p, m); };
const utf8 = s => Buffer.byteLength(s, 'utf8');
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const allowed = (o, keys, p) => {
  check(o && typeof o === 'object' && !Array.isArray(o), p, 'expected an object');
  for (const key of Object.keys(o)) check(keys.includes(key), p + '.' + key, 'unsupported field');
};
const str = (s, max, p, nonempty = true) => check(typeof s === 'string' && (!nonempty || s.length > 0) && utf8(s) <= max && !s.includes('\0'), p, 'invalid text or byte limit');
const num = (n, low, high, p) => check(typeof n === 'number' && Number.isFinite(n) && n >= low && n <= high, p, 'number outside supported range');
const identifier = (s, p) => check(typeof s === 'string' && uuid.test(s), p, 'expected UUID');
const rgba = (c, p) => {
  allowed(c, ['red', 'green', 'blue', 'opacity'], p);
  for (const key of ['red','green','blue','opacity']) num(c[key], 0, 1, p + '.' + key);
};
const colors = /^#[0-9a-f]{6}$/i;
export function color(hex) {
  check(typeof hex === 'string' && colors.test(hex), 'color', 'expected #RRGGBB');
  return { red: parseInt(hex.slice(1,3),16)/255, green:parseInt(hex.slice(3,5),16)/255, blue:parseInt(hex.slice(5,7),16)/255, opacity:1 };
}
const transitionPresets = ['none','fade','morph','push'];
const directions = ['left','right','up','down'];
const fonts = ['system','serif','monospaced','sourceHanSansCN','inter','helveticaNeue','arial','avenirNext','georgia','menlo'];
const validateTransition = (t,p) => {
  allowed(t,['preset','durationMS','direction'],p);
  check(transitionPresets.includes(t.preset),p+'.preset','unsupported preset');
  check(directions.includes(t.direction),p+'.direction','unsupported direction');
  check(Number.isInteger(t.durationMS) && (t.preset==='none' ? t.durationMS===0 : t.durationMS>=100 && t.durationMS<=10000),p+'.durationMS','invalid duration');
};
export function validateDocument(doc) {
  allowed(doc,['slides'],'document');
  check(Array.isArray(doc.slides) && doc.slides.length>=1 && doc.slides.length<=500,'slides','expected 1–500 slides');
  const ids=new Set(); let count=0;
  const unique=(s,p)=>{identifier(s,p); const k=s.toLowerCase();check(!ids.has(k),p,'duplicate instance ID'); ids.add(k);};
  doc.slides.forEach((s,i)=>{
    const p='slides['+i+']';
    allowed(s,['id','title','items','notes','backgroundColor','incomingTransition'],p);
    unique(s.id,p+'.id');
    str(s.title,512,p+'.title');
    check(s.title.trim()===s.title && s.title.trim().length>0 && !/[\r\n\u0085\u2028\u2029]/.test(s.title),p+'.title','expected a single non-empty line');
    if(s.notes!==undefined) str(s.notes,16384,p+'.notes',false);
    if(s.backgroundColor!==undefined) rgba(s.backgroundColor,p+'.backgroundColor');
    if(s.incomingTransition!==undefined){check(i>0,p+'.incomingTransition','first slide cannot have an incoming transition in this profile');validateTransition(s.incomingTransition,p+'.incomingTransition');}
    check(Array.isArray(s.items),p+'.items','expected array');
    count+=s.items.length; check(count<=10000,p+'.items','deck object limit exceeded');
    const matches=new Set();
    s.items.forEach((t,j)=>{
      const q=p+'.items['+j+']';
      allowed(t,['id','morphID','text','x','y','width','height','fontSize','textRuns'],q);
      unique(t.id,q+'.id');
      if(t.morphID!==undefined) identifier(t.morphID,q+'.morphID');
      const match=(t.morphID??t.id).toLowerCase(); check(!matches.has(match),q+'.morphID','duplicate morph match in slide');matches.add(match);
      str(t.text,131072,q+'.text');
      num(t.x,0,1920,q+'.x');num(t.y,0,1080,q+'.y');num(t.width,24,1920,q+'.width');num(t.height,24,1080,q+'.height');num(t.fontSize,2,240,q+'.fontSize');
      check(t.x+t.width<=1920 && t.y+t.height<=1080,q,'object must be within canvas');
      if(t.textRuns!==undefined){
        check(Array.isArray(t.textRuns)&&t.textRuns.length===1,q+'.textRuns','v0.1 supports one styled run per item');
        const r=t.textRuns[0]; allowed(r,['text','style'],q+'.textRuns[0]');
        check(r.text===t.text,q+'.textRuns[0].text','must match object text');
        const a=r.style; allowed(a,['typeface','bold','italic','underline','foreground'],q+'.style');
        check(fonts.includes(a.typeface),q+'.style.typeface','unsupported typeface');
        for(const key of ['bold','italic','underline']) check(typeof a[key]==='boolean',q+'.style.'+key,'expected boolean');
        if(a.foreground!==undefined) rgba(a.foreground,q+'.style.foreground');
      }
    });
  });
  check(utf8(JSON.stringify(doc))<=6*1024*1024,'document','6 MiB byte limit exceeded');
  return doc;
}
export function createDeck(title='Untitled') { const deck={slides:[{id:id(),title,items:[]}]};return validateDocument(deck); }
export function addSlide(deck,title,options={}) {
  const slide={id:id(),title,items:[]};
  if(options.notes!==undefined) slide.notes=options.notes;
  if(options.background!==undefined) slide.backgroundColor=color(options.background);
  if(options.transition!==undefined) slide.incomingTransition={...options.transition};
  const next={slides:[...deck.slides,slide]}; validateDocument(next); deck.slides.push(slide); return slide;
}
export function addText(deck,slideId,text,options={}) {
  const slide=deck.slides.find(s=>s.id===slideId);check(!!slide,'slideId','unknown slide');
  const item={id:id(),text,x:options.x??120,y:options.y??120,width:options.width??1680,height:options.height??200,fontSize:options.fontSize??64};
  if(options.morphID!==undefined) item.morphID=options.morphID;
  if(options.color || options.bold || options.italic || options.underline || options.typeface) {
    item.textRuns=[{text,style:{typeface:options.typeface??'system',bold:options.bold??false,italic:options.italic??false,underline:options.underline??false,...(options.color?{foreground:color(options.color)}:{})}}];
  }
  const next={slides:deck.slides.map(s=>s===slide?{...s,items:[...s.items,item]}:s)};validateDocument(next);slide.items.push(item);return item;
}
export function createDemo(){
  const deck=createDeck('Make ideas move');
  deck.slides[0].backgroundColor=color('#F4F0EA');
  deck.slides[0].notes='An original synthetic presentation generated by the public SDK.';
  const anchor=id();
  addText(deck,deck.slides[0].id,'SLIDE STUDIO  /  SDK',{x:144,y:132,width:1600,height:65,fontSize:28,color:'#B95B42',bold:true});
  addText(deck,deck.slides[0].id,'Make ideas\nmove.',{x:144,y:300,width:1632,height:360,fontSize:136,color:'#252A30',bold:true,morphID:anchor});
  addText(deck,deck.slides[0].id,'An open format for programmable presentations.',{x:144,y:845,width:1632,height:100,fontSize:42,color:'#53636A'});
  const next=addSlide(deck,'From code to canvas',{background:'#F4F0EA',notes:'Two slides, one original example. No third-party assets.',transition:{preset:'morph',durationMS:800,direction:'left'}});
  addText(deck,next.id,'Make ideas\nmove.',{x:144,y:110,width:920,height:210,fontSize:74,color:'#252A30',bold:true,morphID:anchor});
  addText(deck,next.id,'01  Generate structured JSON\n02  Validate locally\n03  Open the SLD exchange file',{x:144,y:400,width:1632,height:350,fontSize:70,color:'#B95B42',bold:true});
  addText(deck,next.id,'Compatible with the tested Slide Studio local reader.',{x:144,y:900,width:1632,height:100,fontSize:36,color:'#53636A'});
  return validateDocument(deck);
}
const escapeHTML = x => x.replace(/[&<>"']/g, ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]);
const cssColor = c => 'rgba('+[c.red,c.green,c.blue].map(x=>Math.round(x*255)).join(',')+','+c.opacity+')';
export function renderHTML(doc) {
  validateDocument(doc);
  const slides=doc.slides.map((s,i)=>'<section class="slide'+(i===0?' active':'')+'" aria-label="'+escapeHTML(s.title)+'" style="background:'+cssColor(s.backgroundColor??color('#FFFFFF'))+'">'+s.items.map(t=>{
    const st=t.textRuns?.[0].style;
    const family=st?.typeface==='serif'||st?.typeface==='georgia'?'serif':st?.typeface==='monospaced'||st?.typeface==='menlo'?'monospace':'system-ui,sans-serif';
    const style='left:'+t.x/19.2+'%;top:'+t.y/10.8+'%;width:'+t.width/19.2+'%;height:'+t.height/10.8+'%;font-size:'+t.fontSize/19.2+'cqw;color:'+cssColor(st?.foreground??color('#202124'))+';font-family:'+family+';font-weight:'+(st?.bold?'700':'400')+';font-style:'+(st?.italic?'italic':'normal')+';text-decoration:'+(st?.underline?'underline':'none');
    return '<div class="text" style="'+style+'">'+escapeHTML(t.text)+'</div>';
  }).join('')+'</section>').join('');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Slide Studio SDK preview</title><style>body{margin:0;background:#17191b;color:white;font-family:system-ui;display:grid;place-items:center;min-height:100dvh}.stage{width:min(100vw,calc((100dvh - 56px)*16/9));aspect-ratio:16/9;position:relative;container-type:inline-size}.slide{position:absolute;inset:0;display:none;overflow:hidden;container-type:inline-size}.slide.active{display:block}.text{position:absolute;overflow:hidden;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.13}nav{position:fixed;bottom:8px;display:flex;align-items:center;gap:12px}button{color:white;background:#303236;border:1px solid #666;border-radius:8px;padding:7px 14px;font:inherit}button:disabled{opacity:.35}</style></head><body><main class="stage">'+slides+'</main><nav aria-label="Slide navigation"><button id="back">Previous</button><span id="count"></span><button id="next">Next</button></nav><script>(()=>{const s=[...document.querySelectorAll(".slide")];let i=0;const back=document.getElementById("back"),next=document.getElementById("next"),count=document.getElementById("count");function show(n){i=Math.max(0,Math.min(s.length-1,n));s.forEach((x,j)=>x.classList.toggle("active",i===j));count.textContent=(i+1)+" / "+s.length;back.disabled=i===0;next.disabled=i===s.length-1}back.onclick=()=>show(i-1);next.onclick=()=>show(i+1);document.addEventListener("keydown",e=>{if(e.key==="ArrowRight")show(i+1);if(e.key==="ArrowLeft")show(i-1)});show(0)})();</script></body></html>';
}
// Portable, store-only ZIP: two fixed ASCII paths, no executable content or secret key.
const crcTable=Uint32Array.from({length:256},(_,n)=>{let c=n;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
const crc32=b=>{let c=0xffffffff;for(const x of b)c=crcTable[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0;};
function zipStored(entries){
  let offset=0; const body=[],central=[];
  for(const [name,data] of entries){
    const n=Buffer.from(name,'ascii'), crc=crc32(data);
    const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(33,12);local.writeUInt32LE(crc,14);local.writeUInt32LE(data.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(n.length,26);
    const dir=Buffer.alloc(46);dir.writeUInt32LE(0x02014b50,0);dir.writeUInt16LE(20,4);dir.writeUInt16LE(20,6);dir.writeUInt16LE(33,14);dir.writeUInt32LE(crc,16);dir.writeUInt32LE(data.length,20);dir.writeUInt32LE(data.length,24);dir.writeUInt16LE(n.length,28);dir.writeUInt32LE(offset,42);
    body.push(local,n,data);central.push(dir,n);offset+=local.length+n.length+data.length;
  }
  const cd=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(cd.length,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...body,cd,end]);
}
export function packSLD(doc){
  validateDocument(doc);
  const bytes=Buffer.from(JSON.stringify(doc),'utf8');
  const version=doc.slides.some(s=>s.backgroundColor)?28:doc.slides.some(s=>s.items.some(t=>t.textRuns))?7:doc.slides.some(s=>s.notes!==undefined)?2:1;
  const manifest=Buffer.from(JSON.stringify({format:'studio.slide.document',formatVersion:version,document:'document.json',documentSHA256:createHash('sha256').update(bytes).digest('hex')}),'utf8');
  return zipStored([['manifest.json',manifest],['document.json',bytes]]);
}
