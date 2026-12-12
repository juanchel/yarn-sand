import { Canvas, mulberry32 } from './util.js';
import { gridCanvas } from './convert.js';

const colors = ['#ff5252','#34cd79','#428cff','#ffcc32','#c872ff'];
export class Board {
  constructor({side, hues, moves}, seed) {
    this.n = side;
    this.left = moves;
    const random = mulberry32(seed);
    this.tile = () => ({ color: Math.floor(random()*hues) });
    this.tiles = Array.from({length:side*side}, this.tile);
    this.frost = new Set(this.tiles.keys());
    this.playable();
  }
  near(i) {
    const n = this.n;
    return [i-n,i+n,i-1,i+1].filter(j => this.tiles[j] && Math.abs(i%n-j%n)<=1);
  }
  group(i) {
    const a = this.tiles;
    const group = new Set([i]);
    if (!a[i].power) for (const j of group) {
      for (const k of this.near(j)) if (!a[k].power && a[k].color === a[i].color) group.add(k);
    }
    return group;
  }
  playable() {
    const a = this.tiles;
    if (a.some((t,i) => t.power || this.group(i).size>1)) return;
    // Bring an existing matching pair together on a dead board.
    const j = a.findIndex((t,i) => i && t.color === a[0].color);
    if (j>0) [a[1],a[j]] = [a[j],a[1]];
    else a[1].color = a[0].color;
  }
  pop(i) {
    const a = this.tiles, n = this.n, hit = this.group(i), count = hit.size;
    if (!this.left || !this.frost.size || (count<2 && !a[i].power)) return false;
    this.left--;
    // Adjacent specials chain, including specials reached by a blast.
    for (const j of hit) {
      const {power,color} = a[j];
      if (!power) continue;
      for (const k of this.near(j)) if (a[k].power) hit.add(k);
      a.forEach((t,k) => {
        const dx = Math.abs(j%n-k%n), dy = Math.abs(Math.floor(j/n)-Math.floor(k/n));
        if ((power==='↔' && !dy) || (power==='↕' && !dx) ||
            (power==='✹' && dx<=1 && dy<=1) || (power==='★' && t.color===color)) hit.add(k);
      });
    }
    const power = count>=9 ? '★' : count>=7 ? '✹' : count>=5 ? (count===5?'↔':'↕') : null;
    const color = a[i].color;
    for (const j of hit) { this.frost.delete(j); a[j]=null; }
    if (power) a[i] = {color,power};
    for (let x=0;x<n;x++) {
      let to = a.length-n+x;
      for (let j=to;j>=0;j-=n) if (a[j]) { a[to]=a[j]; to-=n; }
      for (;to>=0;to-=n) a[to]=this.tile();
    }
    this.playable();
    return true;
  }
}

export class FrostGame {
  constructor(stage,grid,d,cb,seed) {
    const b = this.board = new Board(d,seed);
    this.photo = gridCanvas(grid);
    this.cv = new Canvas(stage,()=>this.draw());
    this.draw();
    this.cv.canvas.onclick = e => {
      const p=this.cv.pos(e), x=Math.floor((p.x-this.x)/this.cell), y=Math.floor((p.y-this.y)/this.cell);
      if (x<0 || y<0 || x>=b.n || y>=b.n || !b.pop(y*b.n+x)) return;
      this.draw();
      if (!b.frost.size) cb.onWin();
      else if (!b.left) cb.onLose();
    };
  }
  draw() {
    const {ctx:c,W,H}=this.cv, b=this.board;
    const size=Math.max(1,Math.min(W-16,H-130,490)), s=this.cell=size/b.n;
    this.x=(W-size)/2; this.y=(H-size)/2-6;
    c.clearRect(0,0,W,H);
    c.drawImage(this.photo,this.x,this.y,size,size);
    c.textAlign='center'; c.textBaseline='middle'; c.font='bold 18px system-ui'; c.fillStyle='white';
    c.fillText(b.left+' moves left     ❄ '+b.frost.size+' ice left',W/2,this.y-28,W-8);
    b.tiles.forEach((t,i)=>{
      const x=this.x+(i%b.n)*s, y=this.y+Math.floor(i/b.n)*s;
      c.fillStyle=b.frost.has(i)?'#bcf1ff':'#16101d99';
      c.fillRect(x+1,y+1,s-2,s-2);
      c.fillStyle=colors[t.color]; c.strokeStyle='#272432'; c.lineWidth=2;
      c.beginPath(); c.arc(x+s/2,y+s/2,s*.35,0,Math.PI*2); c.fill(); c.stroke();
      if (t.power) {
        c.fillStyle='#111'; c.font='bold '+s*.46+'px system-ui';
        c.fillText(t.power,x+s/2,y+s/2);
      }
    });
    c.fillStyle='white'; c.font='14px system-ui';
    c.fillText('Tap 2+ touching colors to clear the blue ice.',W/2,this.y+size+21,W-10);
    c.fillText('5 ↔   6 ↕   7–8 ✹ area   9+ ★ color',W/2,this.y+size+43,W-10);
    c.fillText('Tap specials to fire. Touching specials chain.',W/2,this.y+size+64,W-10);
  }
  destroy(){ this.cv.destroy(); }
}
