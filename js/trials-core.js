const rows=s=>s.split('/');
export const boards=[
[
 ['Stripes','RRRRR/BBRBB/BBYBB/BBYBB/YYYYY',[1,1,1,0]],
 ['Window','BBRRBB/BRYYRB/RYYYYR/RYYYYR/BRYYRB/BBRRBB',[2,2,1,0]],
 ['Divide','RRBRYY/RBBYYR/BGGRRR/BGGYYR/RBBYYB/RRBBYB',[2,2,1,1]],
 ['Ribbon','RYBBGY/RYYBGG/GGRRBG/GBBRRY/BBYYRR/RRGGBB',[3,2,2,1]]
],[
 ['First shipment','RRBBY/RBBYY/GGYRR/GGBBR/YYBBG','R3 B4 Y3 G4 R3 B4 Y3 G1',3],
 ['Two doors','RYBBG/RYYBG/BGGRR/BBYRR/GGYYB','G2 R3 B3 Y3 B1 R3 G2 B3 Y3 G2',2],
 ['Corners','RRGGBB/RYYGGB/BBRYYR/GBRRYY/GGGBBR/YYBBRR','Y3 G3 B3 R4 G2 Y2 B3 G3 R3 R3 B4 Y3',2],
 ['Rush order','BBRYYG/GRRYGG/GBBYYR/RBBGGR/RYYBBG/GGRRYY','B2 Y3 R3 B3 R3 G4 Y3 G3 B3 G3 Y3 R3',1]
],[
 ['Thin ice','RR.BB/RR.BB/.Y.Y./.B*R./.GGG.',[0,0,2,0]],
 ['Twin peaks','BB..RR/YR..GB/.R..G./.BYRB./R*..*G/BB..YY',[1,1,0,0]],
 ['Crossbar','BBR.GG/RYY.BG/.RGGY./.B.YR./G*BR*Y/YGGYBB',[0,1,1,1]],
 ['Fault line','RBB.YGG/RYG.RRB/.GBBBY./.RG.YB./GGYRBYY/B*G.*R*/RRR.GGG',[2,1,0,1]]
]];
export const colors='RBYG';
export function initial(mode,k){
 const [,grid,budget,limit]=boards[mode][k], n=rows(grid)[0].length;
 const s={mode,n,a:rows(grid).join(''),stock:[0,0,0,0],limit};
 if(mode===1){
  s.q=budget.split(' ').map(x=>[colors.indexOf(x[0]),+x.slice(1)]);
 }else s.stock=budget.slice();
 return s;
}
export function near(i,n){
 const out=[];
 if(i>=n)out.push(i-n);
 if(i<n*(n-1))out.push(i+n);
 if(i%n)out.push(i-1);
 if(i%n<n-1)out.push(i+1);
 return out;
}
const empty=(a,cells)=>Array.from(a,(v,i)=>cells.has(i)?'.':v).join('');
export function moves(s){
 const {mode,n,a,stock}=s, out=[];
 if(mode===0){
  for(let col=0;col<4;col++) if(stock[col])for(let d=0;d<4;d++){
   const cells=new Set();
   for(let i=0;i<n;i++)for(let j=0;j<n;j++){
    const k=[j*n+i,(n-1-j)*n+i,i*n+j,i*n+n-1-j][d];
    if(a[k]==='.')continue;
    if(a[k]!==colors[col])break;
    cells.add(k);
   }
   if(cells.size)out.push({id:col*4+d,col,d,cells});
  }
  return out;
 }
 const seen=new Set();
 for(let i=0;i<a.length;i++){
  const col=colors.indexOf(a[i]);
  if(col<0||seen.has(i))continue;
  const cells=new Set([i]);
  if(mode===1)for(const j of cells)for(const k of near(j,n))if(a[k]===a[i])cells.add(k);
  let exposed=false;
  for(const j of cells){
   seen.add(j);
   const ns=near(j,n);
   if(ns.length<4||ns.some(k=>a[k]==='.'))exposed=true;
  }
  if(exposed&&(mode===1||stock[col]))out.push({id:i,col,cells});
 }
 return out;
}
export function step(s,m){
 const stock=s.stock.slice(), t={...s,stock,a:empty(s.a,m.cells)};
 if(s.mode===1){
  const q=t.q=s.q.map(x=>x.slice());
  stock[m.col]+=m.cells.size;
  for(let i=0;i<Math.min(2,q.length);){
   const [c,n]=q[i],use=Math.min(n,stock[c]);
   stock[c]-=use;q[i][1]-=use;
   if(!q[i][1])q.splice(i,1);else i++;
  }
  t.lost=stock.reduce((a,b)=>a+b,0)>s.limit;
 }else{
  stock[m.col]--;
  if(s.mode===2){
   const held=new Set();
   for(let i=0;i<s.n;i++)if(t.a[i]!=='.')held.add(i);
   for(const i of held)for(const j of near(i,s.n))if(t.a[j]!=='.')held.add(j);
   t.a=Array.from(t.a,(v,i)=>held.has(i)?v:'.').join('');
  }
 }
 return t;
}
export const won=s=>s.mode===2?!s.a.includes('*'):!s.lost&&!s.a.replaceAll('.','')&&(!s.q||!s.q.length);
export function solve(start){
 const memo=new Map();
 function search(s){
  if(s.lost)return null;
  if(won(s))return [];
  const key=s.a+'|'+s.stock+'|'+s.q;
  if(memo.has(key))return memo.get(key);
  if(!s.mode&&s.stock.some((x,i)=>!x&&s.a.includes(colors[i])))return null;
  const options=moves(s).sort((a,b)=>b.cells.size-a.cells.size);
  for(const m of options){
   const path=search(step(s,m));
   if(path){memo.set(key,[m.id,...path]);return memo.get(key)}
  }
  memo.set(key,null);return null;
 }
 return search(start);
}
