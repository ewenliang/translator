// On-device reading: finds text, recognises characters, adds pinyin and a rough dictionary meaning.
// Nothing here touches the network except loading its own files once.
import * as ort from './ort.bundle.js';
const V='2', HAN=/\p{Script=Han}/u;
ort.env.wasm.numThreads=1;
let det,rec,chars,dict;

/* ---------- loading, with a browser cache so later visits start fast ---------- */
const idb=()=>new Promise((ok,no)=>{const r=indexedDB.open('nian-ocr',1);r.onupgradeneeded=()=>r.result.createObjectStore('f');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const tx=(db,mode,fn)=>new Promise((ok,no)=>{const r=fn(db.transaction('f',mode).objectStore('f'));r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
async function load(sizes){
  let db=null;try{db=await idb()}catch{}
  const total=Object.values(sizes).reduce((a,b)=>a+b,0),got={};
  const get=async f=>{const key=V+f;try{const hit=db&&await tx(db,'readonly',s=>s.get(key));if(hit){got[f]=sizes[f];return hit}}catch{}
    const r=await fetch(new URL(f,import.meta.url));if(!r.ok)throw new Error(f+' '+r.status);
    const out=new Uint8Array(sizes[f]);let n=0;const rd=r.body.getReader();
    for(;;){const{done,value}=await rd.read();if(done)break;if(n+value.length>out.length)throw new Error(f+' size');out.set(value,n);n+=value.length;got[f]=n;postMessage({type:'progress',value:Object.values(got).reduce((a,b)=>a+b,0)/total})}
    if(n!==out.length)throw new Error(f+' cut short');
    try{db&&await tx(db,'readwrite',s=>s.put(out,key))}catch{}return out};
  const [wasm,d,r,c,w]=await Promise.all(['ort.wasm','det.onnx','rec.onnx','chars.txt','dict.txt'].map(get));
  ort.env.wasm.wasmBinary=wasm;const T=new TextDecoder;
  chars=T.decode(c).split('\n');dict=new Map;
  for(const l of T.decode(w).split('\n')){const [t,s,p,g]=l.split('\t');if(!p)continue;const v=[p,g];if(!dict.has(t))dict.set(t,v);if(s&&!dict.has(s))dict.set(s,v)}
  det=await ort.InferenceSession.create(d);rec=await ort.InferenceSession.create(r);
  await det.run({x:new ort.Tensor('float32',new Float32Array(3*64*64),[1,3,64,64])});
}

/* ---------- finding text ---------- */
const tensor=(cv,w,h)=>{const d=cv.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data,n=w*h,a=new Float32Array(3*n);for(let i=0,j=0;i<n;i++,j+=4){a[i]=d[j+2]/127.5-1;a[n+i]=d[j+1]/127.5-1;a[2*n+i]=d[j]/127.5-1}return new ort.Tensor('float32',a,[1,3,h,w])};
const hull=p=>{p.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const x=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]),half=q=>{const h=[];for(const c of q){while(h.length>1&&x(h.at(-2),h.at(-1),c)<=0)h.pop();h.push(c)}h.pop();return h};return[...half(p),...half([...p].reverse())]};
function rect(pts){const h=hull(pts);let best=null;for(let i=0;i<h.length;i++){const a=h[i],b=h[(i+1)%h.length];let t=Math.atan2(b[1]-a[1],b[0]-a[0]);while(t>Math.PI/4)t-=Math.PI/2;while(t<=-Math.PI/4)t+=Math.PI/2;
  const c=Math.cos(t),s=Math.sin(t);let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;for(const[x,y]of h){const u=x*c+y*s,v=y*c-x*s;x0=Math.min(x0,u);x1=Math.max(x1,u);y0=Math.min(y0,v);y1=Math.max(y1,v)}
  const w=x1-x0+1,k=y1-y0+1;if(!best||w*k<best.w*best.h-1e-6){const u=(x0+x1)/2,v=(y0+y1)/2;best={cx:u*c-v*s,cy:u*s+v*c,w,h:k,t}}}return best}
async function find(bmp,side){
  const k=Math.min(1,side/Math.max(bmp.width,bmp.height)),w=Math.max(32,Math.round(bmp.width*k/32)*32),h=Math.max(32,Math.round(bmp.height*k/32)*32);
  const cv=new OffscreenCanvas(w,h),g=cv.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';g.drawImage(bmp,0,0,w,h);
  const o=await det.run({x:tensor(cv,w,h)}),m=Object.values(o)[0].data,seen=new Uint8Array(w*h),out=[],q=new Int32Array(w*h);
  for(let i=0;i<w*h;i++){if(seen[i]||m[i]<=.3)continue;let a=0,b=0,sum=0;q[b++]=i;seen[i]=1;const edge=[];
    while(a<b){const p=q[a++],x=p%w,y=p/w|0;sum+=m[p];let e=false;for(const[dx,dy]of[[1,0],[-1,0],[0,1],[0,-1]]){const X=x+dx,Y=y+dy,P=Y*w+X;if(X<0||Y<0||X>=w||Y>=h||m[P]<=.3){e=true;continue}if(!seen[P]){seen[P]=1;q[b++]=P}}if(e)edge.push([x,y])}
    if(b<12||sum/b<.5)continue;const r=rect(edge),d=r.w*r.h*1.6/(2*(r.w+r.h));r.w+=2*d;r.h+=2*d;if(Math.min(r.w,r.h)<6)continue;
    const sx=bmp.width/w,sy=bmp.height/h;out.push({cx:r.cx*sx,cy:r.cy*sy,w:r.w*(sx+sy)/2,h:r.h*(sx+sy)/2,t:r.t})}
  return out}

/* ---------- reading one line ---------- */
async function readLine(bmp,r){const tall=r.h>=1.5*r.w,L=tall?r.h:r.w,S=tall?r.w:r.h,s=48/S,w=Math.min(1600,Math.max(48,Math.ceil(L*s/16)*16));
  const cv=new OffscreenCanvas(w,48),g=cv.getContext('2d',{willReadFrequently:true});g.fillStyle='#808080';g.fillRect(0,0,w,48);g.imageSmoothingQuality='high';
  g.translate(L*s/2,24);g.scale(s,s);if(tall)g.rotate(-Math.PI/2);g.rotate(-r.t);g.translate(-r.cx,-r.cy);g.drawImage(bmp,0,0);
  const o=await rec.run({x:tensor(cv,w,48)}),T=Object.values(o)[0],[,n,c]=T.dims,d=T.data;let last=0,text='',sum=0,k=0;
  for(let i=0;i<n;i++){let b=0,v=-1;for(let j=0,p=i*c;j<c;j++,p++)if(d[p]>v){v=d[p];b=j}if(b&&b!==last){text+=chars[b-1]??' ';sum+=v;k++}last=b}
  return{text:text.trim(),score:k?sum/k:0}}

/* ---------- pinyin and rough meaning ---------- */
const T4=/[àèìòùǜ]/, T1=/[āēīōūǖáéíóúǘǎěǐǒǔǚ]/;
export function gloss(text){const cs=[...text],out=[];let i=0;
  while(i<cs.length){if(!HAN.test(cs[i])){let j=i;while(j<cs.length&&!HAN.test(cs[j]))j++;const s=cs.slice(i,j).join('').trim();if(s)out.push([s,s,'']);i=j;continue}
    let j=i;while(j<cs.length&&HAN.test(cs[j]))j++;const run=cs.slice(i,j),n=run.length,best=[[0,0]];
    // fewest words wins; ties go to the split with fewer leftover single characters
    for(let e=1;e<=n;e++)for(let l=1;l<=Math.min(8,e);l++){const w=run.slice(e-l,e).join('');if(l>1&&!dict.has(w))continue;const c=best[e-l][0]+1+(l===1?.3:0)+(dict.has(w)?0:1);if(!best[e]||c<=best[e][0])best[e]=[c,l]}
    const ws=[];for(let e=n;e>0;e-=best[e][1])ws.unshift(run.slice(e-best[e][1],e).join(''));for(const w of ws){const d=dict.get(w);out.push([w,d?.[0]||'?',d?.[1]||''])}i=j}
  // 一 and 不 change tone before the next syllable when spoken
  const syl=out.flatMap(([h,p])=>{const a=p.split(' '),c=[...h];return c.length===a.length?a.map((x,k)=>[c[k],x]):[[h,p]]});
  for(let k=0;k<syl.length-1;k++){const[h]=syl[k],[h2,n]=syl[k+1];if(!HAN.test(h2))continue;const f=T4.test(n);if(h==='不'&&f)syl[k][1]='bú';if(h==='一'&&syl[k][1]==='yī'&&!/[第一二三四五六七八九十]/.test((syl[k-1]?.[0]||'')+h2)&&!/[月日號号樓楼]/.test(h2)){if(f||h2==='個'||h2==='个')syl[k][1]='yí';else if(T1.test(n))syl[k][1]='yì'}}
  return{p:syl.map(x=>x[1]).join(' '),rough:out.map(x=>x[2]).filter(Boolean).join(' · ')}}

onmessage=async({data:m})=>{try{
  if(m.type==='load'){await load(m.sizes);postMessage({type:'ready'})}
  if(m.type==='read'){const t0=performance.now(),{bmp,id}=m,W=bmp.width,H=bmp.height,rs=await find(bmp,m.side||960);
    const band=Math.max(20,H/30);rs.sort((a,b)=>Math.round(a.cy/band)-Math.round(b.cy/band)||a.cx-b.cx);
    postMessage({type:'found',id,n:rs.length,ms:Math.round(performance.now()-t0)});
    // biggest text first: it is usually what the photo is about
    const order=rs.map((r,i)=>[r,i]).sort((a,b)=>Math.min(b[0].w,b[0].h)-Math.min(a[0].w,a[0].h)).slice(0,m.max||40);
    for(const[r,i]of order){const{text:raw,score}=await readLine(bmp,r);if(score<.6)continue;
      const text=raw.match(/(?:\d[\d.:]*)?\p{Script=Han}(?:.*\p{Script=Han})?[\d.:]*/u)?.[0];if(!text)continue; // drop Latin text around the Chinese
      const c=Math.abs(Math.cos(r.t)),s=Math.abs(Math.sin(r.t)),w=r.w*c+r.h*s,h=r.w*s+r.h*c,n=v=>Math.max(0,Math.min(1000,Math.round(v*1000)));
      postMessage({type:'line',id,i,h:text,score,...gloss(text),box:[n((r.cx-w/2)/W),n((r.cy-h/2)/H),n((r.cx+w/2)/W),n((r.cy+h/2)/H)]})}
    bmp.close();postMessage({type:'done',id,ms:Math.round(performance.now()-t0)})}
}catch(e){postMessage({type:'error',id:m.id,message:String(e?.message||e)})}};
