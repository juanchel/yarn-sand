import {LEVELS} from './levels.js';
import {loadSource,imageToGrid} from './convert.js';
import {rgb,drawCover} from './util.js';
import {shades,patch,seam,shift,scramble,cluster,frontier,clear,drop,plan} from './try-core.js';

const $=id=>document.getElementById(id);
const canvas=document.querySelector('canvas'), c=canvas.getContext('2d'), W=canvas.width;
const tabs=[...document.querySelectorAll('nav button')];
const photo=$('photo'), difficulty=$('difficulty');
const image=document.createElement('canvas');
image.width=image.height=W;
const rules=[
  'Drag a patch onto another to swap. Matching edges join into a single piece. Put the whole photo together.',
  'Grow the photo from the middle. Pick a color to spread up to 3 squares into it from every open edge. Numbers show the gain.',
  'Tap a group or a single block. Blocks fall and columns close left. Groups that join into 5+ of one shade pop for free.'
];
let mode=0,n,s,a,palette,history,goal,drag,marked,peek,won,route,custom,version=0,equal;
const saves=new Map();
let timer,frame,press;
function stopPlayback(){
  clearTimeout(timer);
  frame=press=null;
}
function playback(frames){
  if(!frames.length)return;
  frame=frames.shift();
  draw();
  timer=setTimeout(()=>{
    frame=null;
    if(frames.length)playback(frames);
    else draw();
  },180);
}
let key;
LEVELS.forEach((l,i)=>photo.add(new Option(l.title,i)));
tabs.forEach((t,i)=>t.onclick=()=>{mode=i;start()});
photo.onchange=difficulty.onchange=()=>start();
$('reset').onclick=()=>start(true);
$('file').onchange=async e=>{
  const f=e.target.files[0];
  if(!f)return;
  const url=URL.createObjectURL(f);
  try{
    custom=await loadSource(url);
    for(const k of saves.keys()) if(k.startsWith('custom/')) saves.delete(k);
    if(!photo.querySelector('[value=custom]'))photo.add(new Option('My photo','custom'));
    photo.value='custom';e.target.value='';start();
  }catch{ $('msg').textContent='Could not open that photo.' }
  finally{URL.revokeObjectURL(url)}
};
function save(){
  saves.set(key,{a,history,goal,route});
}
async function start(reset=false){
  stopPlayback();
  const id=++version;
  drag=null;peek=false;marked=[];won=true;
  const hard=difficulty.selectedIndex;
  key=[photo.value,mode,hard].join('/');
  tabs.forEach((t,i)=>t.setAttribute('aria-pressed',mode===i));
  $('rules').textContent=rules[mode];
  $('stats').textContent='Loading…';
  $('colors').replaceChildren();
  const level = LEVELS[photo.selectedIndex];
  const src = photo.value === 'custom' ? custom : await loadSource(level.photo ?? level.pixelArt);
  if(id!==version)return;
  const ctx=image.getContext('2d');
  ctx.clearRect(0,0,W,W);
  drawCover(ctx,src,0,0,W,W);
  n=[[4,5],[16,24],[12,14]][mode][hard];s=W/n;
  history=[];route=[];goal=0;
  if(!mode){
    a=scramble(n,1024+hard+photo.selectedIndex*31);
    // Flat sky/background tiles can be visually interchangeable.
    equal=a.map((_,i)=>{
      const data=ctx.getImageData(i%n*s,Math.floor(i/n)*s,s,s).data;
      let hash=1;
      for(const v of data) hash=Math.imul(hash^v,16777619);
      return hash;
    });
    normalize();
  }else{
    const grid=imageToGrid(src,n,hard?6:5);
    a=Array.from(grid.cells);palette=grid.palette;
    if(mode===1) a=clear(a,[n/2*(n+1)]);
    else ({a,palette}=shades(grid,42+hard));
    if(reset||!saves.has(key)){
      route=plan(a,n,mode===2);
      goal=route.length;
    }
  }
  if(!reset&&saves.has(key))({a,history,goal,route}=saves.get(key));
  update();
}
function normalize(){
  for(let i=0;i<a.length;i++)if(a[i]!==i&&equal[i]===equal[a[i]]){
    const j=a.indexOf(i);
    [a[i],a[j]]=[a[j],a[i]];
  }
}
function update(message=''){
  stopPlayback();
  save();
  drag=null;peek=false;marked=[];
  const left=a.filter((v,i)=>mode?v>=0:v!==i).length;
  won=!left;
  $('stats').textContent=(won?'Complete!  ·  ':'')+history.length+' moves'+(mode?'  ·  Target '+goal+'  ·  '+left+' left':'  ·  '+(a.length-left)+'/'+a.length+' home');
  $('undo').disabled=!history.length;
  $('hint').disabled=$('peek').disabled=won;
  $('msg').textContent=won?(mode&&history.length<=goal?'Target reached!':'Picture complete!'):message;
  const bar=$('colors');bar.replaceChildren();
  if(mode===1&&!won){
    const moves=frontier(a,n);
    palette.forEach((col,i)=>{
      const b=document.createElement('button');
      b.style.background=rgb(col);
      b.style.color=col[0]*.3+col[1]*.6+col[2]*.1>145?'black':'white';
      b.textContent=moves.get(i)?.length??'–';
      b.disabled=!moves.has(i);
      b.onclick=()=>play(clear(a,moves.get(i)),i);
      bar.appendChild(b);
    });
  }
  draw();
}
function play(next,id){
  history.push({a,route});
  a=next;
  if(!mode)normalize();
  route=route[0]===id?route.slice(1):[];
  update();
}
$('undo').onclick=()=>{
  if(!history.length)return;
  ({a,route}=history.pop());update();
};
$('peek').onclick=()=>{peek=!peek;$('peek').setAttribute('aria-pressed',peek);draw()};
$('hint').onclick=()=>{
  stopPlayback();
  peek=false;
  if(!mode){
    const i=a.findIndex((v,j)=>v!==j);
    marked=[i,a[i]];
    $('msg').textContent='Move the yellow patch onto the pink square.';
  }else{
    if(!route.length)route=plan(a,n,mode===2);
    marked=mode===1?frontier(a,n).get(route[0]):[...cluster(a,n,route[0])];
    $('msg').textContent=mode===1?'Pick the outlined color.':'Try popping the outlined group.';
    if(mode===1)$('colors').children[route[0]].style.outline='3px solid #ffdb88';
  }
  draw();
};
function draw(aBoard=frame??a){
  const a=aBoard;
  $('peek').setAttribute('aria-pressed',peek);
  c.drawImage(image,0,0);
  if(peek||(won&&!frame))return;
  if(mode===2){c.fillStyle='#0008';c.fillRect(0,0,W,W)}
  const preview=drag?.next??a;
  for(let i=0;i<a.length;i++){
    const x=i%n*s,y=Math.floor(i/n)*s,v=preview[i];
    if(v<0)continue;
    if(!mode){
      c.drawImage(image,v%n*s,Math.floor(v/n)*s,s,s,x,y,s,s);
      c.fillStyle='#14202b';
      if(i%n&&!seam(preview,n,i-1,i))c.fillRect(x-5,y,10,s);
      if(i>=n&&!seam(preview,n,i-n,i))c.fillRect(x,y-5,s,10);
    }else{
      c.fillStyle=rgb(palette[v]);c.fillRect(x,y,s,s);
      c.fillStyle='#0005';
      if(i%n&&a[i-1]!==v)c.fillRect(x,y,3,s);
      if(i>=n&&a[i-n]!==v)c.fillRect(x,y,s,3);
      if(mode===2){
        c.fillStyle='#0004';c.fillRect(x,y,s,2);c.fillRect(x,y,2,s);
        c.fillStyle='#151e28';
        if(i%n&&a[i-1]!==v)c.fillRect(x,y,5,s);
        if(i>=n&&a[i-n]!==v)c.fillRect(x,y,s,5);
      }
    }
  }
  // Outline the expanding photo or remaining stack against the revealed image.
  if(mode)for(let i=0;i<a.length;i++)if(a[i]>=0){
    const x=i%n*s,y=Math.floor(i/n)*s;
    c.fillStyle='#fff';
    if(i%n&&a[i-1]<0)c.fillRect(x,y,5,s);
    if(i%n<n-1&&a[i+1]<0)c.fillRect(x+s-5,y,5,s);
    if(i>=n&&a[i-n]<0)c.fillRect(x,y,s,5);
    if(i+n<a.length&&a[i+n]<0)c.fillRect(x,y+s-5,s,5);
  }
  const highlights=drag?[...drag.group].map(i=>i+(drag.next?drag.to-drag.from:0)):marked;
  highlights.forEach((i,j)=>{
    const x=i%n*s,y=Math.floor(i/n)*s;
    c.lineWidth=8;c.strokeStyle='#202020';c.strokeRect(x+5,y+5,s-10,s-10);
    c.lineWidth=5;c.strokeStyle=!mode&&!drag&&j?'#ff619b':'#ffe342';c.strokeRect(x+5,y+5,s-10,s-10);
  });
}
function pos(e){
  const r=canvas.getBoundingClientRect();
  const x=Math.floor(n*(e.clientX-r.left)/r.width), y=Math.floor(n*(e.clientY-r.top)/r.height);
  return x<0||y<0||x>=n||y>=n?-1:y*n+x;
}
canvas.onpointerdown=e=>{
  if(won||frame||!e.isPrimary)return;
  if(peek){peek=false;draw();return}
  const i=pos(e);
  if(i<0||a[i]<0)return;
  if(mode===2){
    canvas.setPointerCapture(e.pointerId);
    press=e.pointerId;
    marked=[...cluster(a,n,i)];draw();return;
  }
  if(mode===1){
    const g=frontier(a,n).get(a[i]);
    if(g)play(clear(a,g),a[i]);
    else $('msg').textContent='Pick a color touching the revealed area.';
    return;
  }
  canvas.setPointerCapture(e.pointerId);
  drag={from:i,group:patch(a,n,i),id:e.pointerId};
  draw();
};
canvas.onpointermove=e=>{
  if(drag?.id!==e.pointerId)return;
  const to=pos(e);
  if(to===drag.to)return;
  drag.to=to;
  drag.next=to<0?null:shift(a,n,drag.group,drag.from,to);
  draw();
};
canvas.onpointerup=e=>{
  if(press===e.pointerId){
    press=null;
    if(!marked.includes(pos(e))){marked=[];draw();return}
    const frames=[],next=drop(a,n,marked,frames);
    const removed=a.filter(v=>v>=0).length-next.filter(v=>v>=0).length;
    play(next,Math.min(...marked));
    $('msg').textContent=(frames.length>1?frames.length+'× chain · ':'')+removed+' cleared'+(won?' · Picture complete!':'');
    if(frames.length>1)playback(frames.slice(0,-1));
    return;
  }
  if(drag?.id!==e.pointerId)return;
  canvas.onpointermove(e);
  if(drag.next)play(drag.next);
  else{drag=null;draw()}
};
canvas.onpointercancel=()=>{press=null;marked=[];drag=null;draw()};
start();
