// Serves the app and passes text to Claude, so the API key never reaches the browser.
// Start with: npm start
import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import os from 'node:os';
import Anthropic from '@anthropic-ai/sdk';
const ROOT=import.meta.dirname, PORT=Number(process.env.PORT||3000);
// quick: correcting meanings and example sentences. careful: "Something off?" re-reads the photo.
const QUICK=process.env.QUICK_MODEL||'claude-haiku-5-5', CAREFUL=process.env.CAREFUL_MODEL||'claude-opus-5-6';
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.txt':'text/plain; charset=utf-8','.wasm':'application/wasm','.onnx':'application/octet-stream'};
const FILES=new Map([['/','index.html'],...fs.readdirSync(path.join(ROOT,'ocr')).map(f=>['/ocr/'+f,'ocr/'+f])]);
const client=new Anthropic({timeout:120_000,maxRetries:1});

const hits=new Map; // simple per-visitor limit: 40 requests a minute
const tooMany=ip=>{const now=Date.now(),h=(hits.get(ip)||[]).filter(t=>now-t<60_000);h.push(now);hits.set(ip,h);if(hits.size>5000)hits.clear();return h.length>40};
const body=req=>new Promise((ok,no)=>{let n=0;const a=[];req.on('data',c=>{n+=c.length;if(n>6e6){no(Object.assign(new Error('too big'),{code:'image_rejected'}));req.destroy()}else a.push(c)});req.on('end',()=>ok(Buffer.concat(a).toString()));req.on('error',no)});
const codeFor=e=>e?.code==='image_rejected'?'image_rejected':e instanceof Anthropic.AuthenticationError||/authentication|api.?key|credential/i.test(e?.message||'')?'no_key':e instanceof Anthropic.RateLimitError?'rate_limited':'upstream_error';

async function ask(req,res){
  const send=o=>res.writable&&res.write(JSON.stringify(o)+'\n');res.writeHead(200,{'content-type':'application/x-ndjson; charset=utf-8','cache-control':'no-store','x-accel-buffering':'no'});
  if(tooMany(req.socket.remoteAddress))return res.end('{"error":"rate_limited"}\n');
  try{
    const {text,image,careful}=JSON.parse(await body(req));if(typeof text!=='string'||!text||text.length>20_000||(image!=null&&typeof image!=='string'))return res.end('{"error":"invalid_request"}\n');
    const content=[...(image?[{type:'image',source:{type:'base64',media_type:'image/jpeg',data:image}}]:[]),{type:'text',text}],messages=[{role:'user',content}];
    const stream=careful
      ?client.beta.messages.stream({model:CAREFUL,max_tokens:16000,thinking:{type:'adaptive'},output_config:{effort:'medium'},betas:['server-side-fallback-2026-07-01'],fallbacks:'default',messages})
      :client.messages.stream({model:QUICK,max_tokens:8000,thinking:{type:'disabled'},output_config:{effort:'low'},messages});
    res.on('close',()=>stream.abort());
    stream.on('text',t=>send({text:t}));
    const m=await stream.finalMessage();
    if(m.stop_reason==='refusal')send({error:'refused'});else send({done:true,truncated:m.stop_reason==='max_tokens'});
  }catch(e){if(!(e instanceof Anthropic.APIUserAbortError)){console.error('Claude request failed:',e?.message||e);send({error:codeFor(e)})}}
  res.end()}

http.createServer((req,res)=>{const url=req.url.split('?')[0];
  if(url==='/api/ask'&&req.method==='POST'){const o=req.headers.origin;if(o&&new URL(o).host!==req.headers.host){res.writeHead(403);return res.end()}return ask(req,res)}
  const f=FILES.get(url);if(!f){res.writeHead(404);return res.end('Not found')}
  const p=path.join(ROOT,f);res.writeHead(200,{'content-type':TYPES[path.extname(p)]||'application/octet-stream','content-length':fs.statSync(p).size,'cache-control':'no-cache'});fs.createReadStream(p).pipe(res);
}).listen(PORT,()=>{console.log(`Niàn is running.\n  On this computer: http://localhost:${PORT}`);for(const a of Object.values(os.networkInterfaces()).flat())if(a.family==='IPv4'&&!a.internal)console.log(`  On your phone (same Wi-Fi): http://${a.address}:${PORT}`)});
