import { SandGame } from '../js/sand.js';
import { makeWorld, makeWave, drainsAt } from '../js/sand-core.js';
import { mulberry32, EMPTY } from '../js/util.js';
const rand=mulberry32(14)
let pours=0, buried=0, wins=0
for(let k=1;k<=10;k++){
 const N=32, GW=5, GH=5, spread=2
 const sand=Uint8Array.from({length:N*N},(_,i)=>i<512?Math.floor(rand()*4):i%3)
 const r=makeWave({N,GW,GH,spread,sand,colors:4,seed:k,spec:{par:[5,9],buckets:[4,5],empty:5,budget:300}})
 if(!r) throw Error('generator')
 for(let trial=0;trial<15;trial++){
 const g=Object.assign(Object.create(SandGame.prototype),{GW,GH,w:{...makeWorld(N,GW,GH,spread),gates:r.gates},sand:sand.slice(),time:0,ver:0,par:0,moves:0,left:N*N,barSegs:[],cb:{}})
 g.placeWave(r)
 function slide(b,dx,dy,n){
 for(let j=1;j<=n;j++) if(!g.canMove(b,dx*j,dy*j))throw Error('collision')
 const fill=drainsAt(r.gates,b,b.x+dx*n,b.y+dy*n)
 if(fill&&!g.sand.slice(-N).includes(b.color))buried++
 const old=g.left
 g.commit(b,dx*n,dy*n)
 if(fill){
 pours++
 if(b.cap||g.buckets.includes(b)||old-g.left!==b.full)throw Error('partial')
 }
 }
 for(let t=0;t<35&&g.buckets.some(b=>b.color!==-1);t++){
 const options=[]
 for(const b of g.buckets)for(const [dx,dy] of [[1,0],[0,1],[-1,0],[0,-1]])for(let n=1;g.canMove(b,n*dx,n*dy);n++) options.push([b,dx,dy,n])
 slide(...options[Math.floor(rand()*options.length)])
 }
 for(const m of g.fallback)slide(g.buckets.find(o=>o.id===m.id),m.dx,m.dy,m.n)
 if(g.buckets.some(b=>b.color!==-1)||g.left!==g.sand.filter(v=>v!==EMPTY).length)throw Error('stranded')
 wins++
 }
}
console.log({wins,pours,buried})
