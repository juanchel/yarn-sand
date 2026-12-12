import {boards,initial,moves,step,solve,colors,won} from './trials-core.js';

const $=id=>document.getElementById(id);
const tabs=[...document.querySelectorAll('nav button')], select=document.querySelector('select');
const paint=['#f77b73','#69b9ff','#ffda69','#65d399'], names=['Red','Blue','Yellow','Green'];
const arrows=['↓','↑','→','←'], sides=['top','bottom','left','right'];
const rules=[
 'Pick a roller, then sweep from an edge. Each lane clears matching tiles until another color blocks it. Gaps are transparent. Clear the board with the rollers shown.',
 'Tap a color group touching an edge or gap to ship it. The first two boxes are open. Extra blocks wait in the tray and ship automatically when a matching box opens. Dots mark buried groups.',
 'Drop every ★ by breaking its connection to the striped roof. Tap one exposed tile per hammer. Only side-to-side and vertical links hold ice up. Dots are buried. × means no hammer left.'
];
const games=new Map(), levels=[0,0,0];
let mode=0,stack,s,options,route,selected,buttons,directions;
function button(label,action,host){
 const el=document.createElement('button');
 el.textContent=label;el.onclick=action;host.append(el);return el;
}
function chip(col,label,host){
 const el=document.createElement('span');
 el.className='chip';el.style.background=paint[col];el.textContent=label;
 host.append(el);
}
function open(reset=false){
 tabs.forEach((el,i)=>el.classList.toggle('active',i===mode));
 select.replaceChildren(...boards[mode].map(([title],i)=>new Option((i+1)+' / 4    '+title,i)));
 select.selectedIndex=levels[mode];
 const id=mode+'-'+levels[mode];
 if(reset||!games.has(id))games.set(id,[initial(mode,levels[mode])]);
 stack=games.get(id);
 selected=null;
 render();
}
tabs.forEach((el,i)=>el.onclick=()=>{mode=i;open()});
select.onchange=()=>{levels[mode]=select.selectedIndex;open()};
$('restart').onclick=()=>open(true);
$('undo').onclick=()=>{if(stack.length>1)stack.pop();selected=null;render()};
$('next').onclick=()=>{
 if(levels[mode]===3)mode=(mode+1)%3;
 else levels[mode]++;
 open();
};
function play(m){
 if(!route||!m)return;
 const t=step(s,m);
 let note='';
 if(mode===2){
  const dropped=t.a.split('.').length-s.a.split('.').length-1;
  const stars=s.a.split('*').length-t.a.split('*').length;
  note=stars?stars+' ★ rescued':dropped?dropped+' fell':'1 tile broken';
 }
 if(mode===1){
  const sent=s.q.length-t.q.length;
  note=sent?sent+' shipped':'Collected '+m.cells.size;
 }
 if(!mode)note=m.cells.size+' cleared';
 stack.push(t);selected=null;render(note);
}
function mark(m){
 const next=m&&mode===2?step(s,m):null;
 buttons.forEach((b,i)=>{
  b.classList.toggle('mark',!!m?.cells.has(i));
  b.classList.toggle('drop',!!next&&s.a[i]!=='.'&&next.a[i]==='.'&&!m.cells.has(i));
 });
}
function preview(b,m){
 if(!m||!route)return;
 b.onpointerenter=()=>mark(m);
 b.onpointerdown=()=>mark(m);
 b.onpointerleave=b.onpointercancel=()=>mark(null);
}
function render(note=''){
 s=stack.at(-1);
 options=moves(s);
 route=solve(s);
 const done=won(s), blocked=!route;
 const grid=$('grid'),stock=$('stock'),queue=$('queue'),actions=$('actions');
 for(const el of [grid,stock,queue,actions])el.replaceChildren();
 $('rules').textContent=rules[mode];
 $('count').textContent=(stack.length-1)+(stack.length===2?' move':' moves');
 $('undo').disabled=stack.length===1;
 $('hint').disabled=done||blocked;
 $('next').hidden=!done;
 $('next').textContent=levels[mode]===3?'Next game':'Next';
 $('status').textContent=done?(mode===2?'All stars rescued!':'Board cleared!'):
 blocked?(s.lost?'Tray overflow. Undo to try another group.':'No solution from here. Tap Undo.'):note;
 if(mode===1){
  stock.append('Open ');
  s.q.slice(0,2).forEach(([c,n])=>chip(c,colors[c]+' ×'+n,stock));
  stock.append(' Tray '+s.stock.reduce((x,y)=>x+y,0)+'/'+s.limit);
  s.stock.forEach((n,c)=>{if(n)chip(c,colors[c]+n,stock)});
  if(s.q.length>2)queue.append('Next ');
  s.q.slice(2).forEach(([c,n])=>chip(c,colors[c]+n,queue));
 }else{
  stock.append(mode?'Hammers':'Rollers');
  s.stock.forEach((n,c)=>{
   if(!n)return;
   if(mode===2){chip(c,names[c]+' ×'+n,stock);return}
   const b=button(names[c]+' ×'+n,()=>{selected=c;render('Choose a sweep direction.')},stock);
   b.style.background=paint[c];b.classList.toggle('chosen',selected===c);
   b.disabled=blocked||done||!options.some(m=>m.col===c);
  });
 }
 grid.style.gridTemplateColumns='repeat('+s.n+',1fr)';
 grid.style.gridTemplateRows='repeat('+s.n+',1fr)';
 grid.classList.toggle('roof',mode===2);
 buttons=Array.from(s.a,(v,i)=>{
  const col=colors.indexOf(v);
  const m=mode?options.find(o=>o.cells.has(i)):null;
  const el=button(v==='*'?'★':'',()=>{
   if(mode)play(m);
   else{selected=col;render('Choose a sweep direction.')}
  },grid);
  el.style.background=col<0?'transparent':paint[col];
  if(v==='*')el.style.color='white';
  if(mode===2&&col>=0&&!s.stock[col])el.textContent='×';
  el.setAttribute('aria-label',(names[col]??(v==='*'?'Star':'Gap'))+' row '+(1+Math.floor(i/s.n))+' column '+(i%s.n+1));
  const available=mode===1||s.stock[col]>0;
  el.disabled=done||blocked||col<0||!available||!!mode&&!m;
  if(col>=0&&mode&&!m&&available)el.classList.add('locked');
  if(!mode&&selected===col)el.style.outline='2px solid white';
  preview(el,m);
  return el;
 });
 if(!mode&&!done){
  directions=arrows.map((arrow,d)=>{
   const m=options.find(o=>o.col===selected&&o.d===d);
   const b=button(arrow+' '+(m?.cells.size??'–'),()=>play(m),actions);
   b.disabled=blocked||!m;
   b.title='Sweep from '+sides[d];
   preview(b,m);
   return b;
  });
  if(!note&&!blocked)$('status').textContent='Arrow numbers show how many tiles will clear.';
 }
}
$('hint').onclick=()=>{
 const m=options.find(o=>o.id===route[0]);
 if(!mode){
  selected=m.col;
  render(names[m.col]+' from the '+sides[m.d]+' '+arrows[m.d]);
  directions[m.d].classList.add('active');
 }else $('status').textContent=mode===1?'Ship the outlined group.':'Break the outlined tile.';
 mark(m);
};
open();
