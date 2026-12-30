// Turns CC-CEDICT into the small dictionary the app ships: traditional, simplified, pinyin, one short meaning.
// usage: node build-dict.mjs cedict.json <pinyin-pro/dist/index.js> out.txt
import fs from 'fs';import{createRequire}from'module';
const [,,src,pp,out]=process.argv,{pinyin}=createRequire(import.meta.url)(pp);
const M={a:'āáǎà',e:'ēéěè',i:'īíǐì',o:'ōóǒò',u:'ūúǔù','ü':'ǖǘǚǜ'};
const mark=s=>{s=s.toLowerCase().replace(/u:|v/g,'ü');const t=+s.slice(-1);if(!/\d$/.test(s))return s;s=s.slice(0,-1);if(t===5||!t)return s;const i=/[ae]/.test(s)?s.search(/[ae]/):s.includes('ou')?s.indexOf('o'):Math.max(...[...'aeiouü'].map(v=>s.lastIndexOf(v)));return i<0?s:s.slice(0,i)+M[s[i]][t-1]+s.slice(i+1)};
const bad=/^(variant of|old variant|archaic|surname|used in|see\b|also written|abbr\. |Japanese variant|erhua|\(archaic|\(bound form\)$|Kangxi|CL:|classifier|Taiwan pr|also pr)/i;
const short=g=>{for(const r of g){for(let s of r.split(';')){s=s.replace(/\([^)]*\)|\[[^\]]*\]|[㐀-鿿|]+/g,'').replace(/^to /,'').replace(/\s+/g,' ').trim().replace(/[,:]$/,'');if(!s||bad.test(s))continue;if(s.length>34){const c=s.split(',')[0].trim();s=c.length<=34?c:s.slice(0,34).replace(/\s\S*$/,'')+'…'}return s}}return''};
const by=new Map;
for(const e of JSON.parse(fs.readFileSync(src))){const t=e.traditional,n=[...t].length;if(n>8||!/^[㐀-鿿〇]+$/.test(t))continue;
  const g=short(e.english),p=e.pinyin.split(' ').map(mark).join(' ');let sc=0;if(!g)sc-=5;if(bad.test(e.english[0]))sc-=3;if(/^[A-Z]/.test(e.pinyin))sc-=2;sc+=Math.min(e.english.length,8)*.2;
  if(n===1){if(pinyin(e.simplified)===p)sc+=4;if(pinyin(t)===p)sc+=1}
  const a=[t,e.simplified===t?'':e.simplified,p,g];if(!by.has(t)||by.get(t).sc<sc)by.set(t,{sc,a})}
// everyday signs and menus: pin the reading and meaning travellers will actually meet
const fix='只 zhǐ only|后 hòu behind|後 hòu behind|里 lǐ inside|裡 lǐ inside|裏 lǐ inside|干 gān dry|乾 gān dry|面 miàn noodles|麵 miàn noodles|了 le |的 de |得 de |地 dì place|份 fèn portion|個 gè |个 gè |飯 fàn rice|饭 fàn rice|號 hào number|号 hào number|于 yú at|於 yú at|燙 tàng blanched|烫 tàng blanched|位 wèi person|樓 lóu floor|楼 lóu floor|元 yuán yuan|塊 kuài piece|块 kuài piece|杯 bēi cup|碗 wǎn bowl|盤 pán plate|盘 pán plate|張 zhāng |张 zhāng |收 shōu accept|站 zhàn station|口 kǒu exit/entrance|行 xíng go|廳 tīng hall|厅 tīng hall|店 diàn shop|號 hào number|時 shí time|时 shí time|分 fēn minute|炒 chǎo stir-fried|炸 zhá deep-fried|烤 kǎo roasted|蒸 zhēng steamed|煎 jiān pan-fried|滷 lǔ braised|卤 lǔ braised|辣 là spicy|冰 bīng iced|熱 rè hot|热 rè hot|大 dà large|中 zhōng medium|小 xiǎo small|發 fā send|发 fā send|為 wèi for|为 wèi for|長 cháng long|长 cháng long|重 zhòng heavy|還 hái still|还 hái still|都 dōu all|與 yǔ and|与 yǔ and|和 hé and';
for(const f of fix.split('|')){const [t,p,...g]=f.split(' ');by.set(t,{sc:99,a:[t,'',p,g.join(' ')]})}
// a simplified form shared by several entries should find the likeliest one first
fs.writeFileSync(out,[...by.values()].sort((x,y)=>y.sc-x.sc).map(x=>x.a.join('\t')).join('\n'));console.log(by.size,fs.statSync(out).size);
