import {mulberry32} from './util.js';

export function neighbors(i,n){
  const out=[];
  if(i%n) out.push(i-1);
  if(i%n<n-1) out.push(i+1);
  if(i>=n) out.push(i-n);
  if(i<n*(n-1)) out.push(i+n);
  return out;
}

export function cluster(a,n,i){
  const group=new Set([i]);
  for(const j of group) for(const k of neighbors(j,n))
    if(a[k]===a[i]) group.add(k);
  return group;
}

// Patches are joined when they have the same translation from the original.
export function seam(a,n,i,j){
  return a[j]-a[i]===j-i && a[j]%n-a[i]%n===j%n-i%n;
}
export function patch(a,n,i){
  const group=new Set([i]);
  for(const j of group) for(const k of neighbors(j,n))
    if(seam(a,n,j,k)) group.add(k);
  return group;
}
export function scramble(n,seed){
  const rand=mulberry32(seed);
  const a=Array.from({length:n*n},(_,i)=>i);
  for(let i=a.length-1;i>0;i--){
    const j=Math.floor(rand()*(i+1));
    [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
}

// Each line of overlapping source and destination cells is a cycle.
// Only the far end needs to wrap around into the newly vacant spot.
export function shift(a,n,group,from,to){
  const dx=to%n-from%n, delta=to-from;
  if(!delta) return null;
  const next=a.slice();
  for(const i of group){
    const j=i+delta;
    if(j<0||j>=a.length||j%n-i%n!==dx) return null;
    next[j]=a[i];
    if(!group.has(j)){
      let start=i;
      while(group.has(start-delta) && start%n-(start-delta)%n===dx) start-=delta;
      next[start]=a[j];
    }
  }
  return next;
}

// Reach grows from all previously revealed cells simultaneously.
export function frontier(a,n){
  const moves=new Map(), seen=new Set();
  // Each tap paints up to three squares deep from every open edge.
  let wave=[];
  for(let i=0;i<a.length;i++) if(a[i]<0) wave.push(i);
  for(let d=0;d<3;d++){
    const next=[];
    for(const i of wave) for(const k of neighbors(i,n)){
      if(seen.has(k)||a[k]<0||(d&&a[k]!==a[i]))continue;
      seen.add(k);
      if(!moves.has(a[k]))moves.set(a[k],[]);
      moves.get(a[k]).push(k);
      next.push(k);
    }
    wave=next;
  }
  return moves;
}
export function clear(a,group){
  const next=a.slice();
  for(const k of group) next[k]=-1;
  return next;
}
export function groups(a,n){
  const seen=new Set(), out=new Map();
  for(let i=0;i<a.length;i++) if(a[i]>=0&&!seen.has(i)){
    const g=cluster(a,n,i);
    out.set(i,[...g]);
    for(const j of g) seen.add(j);
  }
  return out;
}
export function drop(a,n,group,frames){
  // Track each old component so touching blocks only trigger when the
  // move brings previously separate groups together.
  for(;;){
    const labels=new Int16Array(a.length);
    for(const [id,g] of groups(a,n))for(const i of g)labels[i]=id;
    const next=clear(a,group), out=Array(a.length).fill(-1);
    const origins=new Int16Array(a.length);
    let col=0;
    for(let x=0;x<n;x++){
      let y=n-1;
      for(let i=x+n*(n-1);i>=0;i-=n) if(next[i]>=0){
        const j=y*n+col;
        origins[j]=labels[i];
        out[j]=next[i];
        y--;
      }
      if(y<n-1) col++;
    }
    frames?.push(out);
    group=[];
    for(const g of groups(out,n).values()){
      if(g.length>=5 && g.some(i=>origins[i]!==origins[g[0]]))group.push(...g);
    }
    if(!group.length)return out;
    a=out;
  }
}

// Bounded search for an attainable target, not a claim of optimal play.
// A route is also kept for hints. Every legal move removes at least one cell.
export function plan(a,n,pop,width=12){
  if(pop && groups(a,n).size>40)width=3;
  const choices=s=>pop?groups(s,n):frontier(s,n);
  let layer=[{a,path:[],choices:choices(a)}];
  while(layer.length){
    const unique=new Map();
    for(const state of layer){
      if(!state.choices.size) return state.path;
      for(const [id,g] of state.choices){
        const next=pop?drop(state.a,n,g):clear(state.a,g);
        const key=next.join(',');
        if(unique.has(key)) continue;
        const path=state.path.concat(id);
        const options=choices(next);
        if(!options.size) return path;
        const remaining=next.reduce((s,x)=>s+(x>=0),0);
        const score=pop?options.size+remaining*.02:remaining-Math.max(...Array.from(options.values(),v=>v.length))*.65;
        unique.set(key,{a:next,path,score,choices:options});
      }
    }
    layer=[...unique.values()].sort((a,b)=>a.score-b.score).slice(0,width);
  }
  return [];
}

// Split flat areas into shades. Using neighboring pairs keeps the
// original contours and avoids a board covered in specks.
export function shades(grid,seed){
  const {size:n,palette,cells}=grid, rand=mulberry32(seed);
  const a=Array.from(cells), dark=palette.map(col=>col.map(x=>Math.round(x*.64)));
  const light=palette.map(col=>col.map(x=>Math.round(255-(255-x)*.72)));
  const assigned=new Set();
  const triple=n>=14||palette.length<4;
  for(let i=0;i<a.length;i++){
    if(assigned.has(i))continue;
    const tone=(triple?Math.floor(rand()*3):Number(rand()<.43))*palette.length;
    const opts=neighbors(i,n).filter(j=>!assigned.has(j)&&cells[j]===cells[i]);
    const pair=opts[Math.floor(rand()*opts.length)];
    for(const j of pair===undefined?[i]:[i,pair]){
      assigned.add(j);a[j]+=tone;
    }
  }
  return {a,palette:triple?light.concat(dark,palette.map((col,i)=>col.map((_,j)=>Math.round((light[i][j]+dark[i][j])/2)))):light.concat(dark)};
}
