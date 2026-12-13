// ---- Cut layout tab: where to cut each piece on your sheets of glass ----
// The pieces given a glass on the Price tab are laid out on that glass's sheets (the sheet size from your glass list).
// The layout is made to be cut with straight breaks: the sheet is broken into strips across its width first, each
// strip into blocks, and a block holding more than one piece is broken across once more; every piece then sits on
// its own small piece of glass. Big pieces go first; small ones fill the room left beside them. Pieces of glass
// with a grain keep the direction they have in the pattern; the others are turned to sit flat in their strip.
S.layoutOn=false;S.tab='pattern';S.layRun=0;S.lyPhoto={};S.lyManual={};S.lyEdit=null;const FLAW_PPI=10,SHEET_PPI=50;
if(!('layGap'in S.pr))S.pr.layGap=0.25;if(!('layEdge'in S.pr))S.pr.layEdge=0.25;
function setTab(t){if(t!=='pattern'&&t!=='price'&&t!=='layout')t='pattern';if(t!=='pattern'&&S.cropOn)setCrop(false);S.tab=t;const app=document.querySelector('.app');
  if(t==='price')setPriceTab(true);else if(S.priceOn)setPriceTab(false);
  S.layoutOn=t==='layout';app.classList.toggle('laying',S.layoutOn);$('layoutRail').hidden=!S.layoutOn;$('layoutView').hidden=!S.layoutOn;
  if(t==='pattern')$('patternRail').hidden=false;
  if(S.layoutOn){$('patternRail').hidden=true;if(S.measure)setMeasure(false);layoutRail();layoutShow();}
  for(const n of['Pattern','Price','Layout']){const on=String(t===n.toLowerCase());$('tab'+n).setAttribute('aria-selected',on);$('tab'+n).setAttribute('aria-pressed',on);}}
$('tabPattern').addEventListener('click',()=>setTab('pattern'));
$('tabPrice').addEventListener('click',()=>setTab('price'));
$('tabLayout').addEventListener('click',()=>setTab('layout'));

// ---- the layout ----
function hull(P){const p=P.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]);if(p.length<3)return p;const cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
  const lo=[],up=[];for(const q of p){while(lo.length>=2&&cr(lo[lo.length-2],lo[lo.length-1],q)<=0)lo.pop();lo.push(q);}
  for(let i=p.length-1;i>=0;i--){const q=p[i];while(up.length>=2&&cr(up[up.length-2],up[up.length-1],q)<=0)up.pop();up.push(q);}
  return lo.slice(0,-1).concat(up.slice(0,-1));}
function rotPts(P,a){const c=Math.cos(a),s=Math.sin(a);return P.map(([x,y])=>[x*c-y*s,x*s+y*c]);}
function bbox(P){let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const[x,y]of P){if(x<x0)x0=x;if(y<y0)y0=y;if(x>x1)x1=x;if(y>y1)y1=y;}return{x0,y0,x1,y1,w:x1-x0,h:y1-y0};}
// (the turn that puts a piece in its smallest box, lying flat: wider than tall)
function flatTurn(P){const H=hull(P);let best={a:0,area:1e18};
  for(let i=0;i<H.length;i++){const a=H[i],b=H[(i+1)%H.length],ang=-Math.atan2(b[1]-a[1],b[0]-a[0]),bb=bbox(rotPts(H,ang)),ar=bb.w*bb.h;if(ar<best.area-1e-9)best={a:ang,area:ar,bb};}
  if(best.bb&&best.bb.h>best.bb.w)best.a+=Math.PI/2;return best.a;}
// (a block to lay out: one piece, or two that share a box with a straight score between them; each way it can sit is
// an "opt": its box w x h, the pieces' outlines and numbers' spots inside it, and the score line if paired)
function mkOpt(parts,a,splits){const R=parts.map(q=>({p:q.p,loops:q.loops.map(L=>rotPts(L,a)),lab:rotPts([q.lab],a)[0],outer:q.outer}));
  const bb=bbox(R.flatMap(q=>q.loops[q.outer]));const sh=([x,y])=>[x-bb.x0,y-bb.y0];
  return{a,w:bb.w,h:bb.h,parts:R.map(q=>({p:q.p,loops:q.loops.map(L=>L.map(sh)),lab:sh(q.lab)})),splits:(splits||[]).map(([P0,P1])=>[sh(rotPts([P0],a)[0]),sh(rotPts([P1],a)[0])])};}
function pieceBase(p){let oi=0;p.loops.forEach((L,i)=>{if(L.length>p.loops[oi].length)oi=i;});return{p,loops:p.loops,outer:oi,lab:[p.ip[0]/OUT_PPI,p.ip[1]/OUT_PPI]};}
// (each way a block can sit: lying flat or standing, either way up; grained glass only the right way or half round,
// which keeps the grain running the same way. Each knows how much straight side lies along its top and left)
function itemOpts(parts,grain,splits){const pts=parts.flatMap(q=>q.loops[q.outer]),a=grain?0:flatTurn(pts),Q=Math.PI/2;
  return(grain?[0,2*Q]:[a,a+Q,a+2*Q,a+3*Q]).map(t=>edgeContact(mkOpt(parts,t,splits)));}
function edgeContact(o){let top=0,left=0;const tol=0.03;
  for(const q of o.parts)for(const L of q.loops)for(let i=0;i<L.length;i++){const a=L[i],b=L[(i+1)%L.length],d=Math.hypot(b[0]-a[0],b[1]-a[1]);
    if(a[1]<tol&&b[1]<tol)top+=d;if(a[0]<tol&&b[0]<tol)left+=d;}
  o.topC=top;o.leftC=left;return o;}
// (pairing: a piece and another, the second as it is or turned half round, set side by side along some direction so a
// straight line separates them with the spacing between; kept where the two share a much smaller box than apart)
function pairUp(bases,grain,gap){const n=bases.length,info=bases.map(b=>{const a=grain?0:flatTurn(b.loops[b.outer]),H=hull(rotPts(b.loops[b.outer],a)),bb=bbox(H);return{a,H,box:(bb.w+gap)*(bb.h+gap),ha:loopArea(H)};});
  const cands=[];const dirs=[];for(let k=0;k<16;k++)dirs.push(k*Math.PI/8);
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){const A=info[i].H,alone=info[i].box+info[j].box;if(Math.max(info[i].box,info[j].box)>alone*0.92)continue;
    // (two shapes kept apart by a straight line need at least their two outlines' room: no saving possible, skip)
    if(info[i].ha+info[j].ha>alone*0.8)continue;
    let best=null;
    for(const flip of[0,Math.PI]){const B=rotPts(info[j].H,flip);
      // (the box is measured square to the pattern for grained glass; otherwise lined up with any edge of either
      // piece, or every eighth of a turn, whichever is smallest)
      let th=[0];if(!grain){const set=new Set();const add=a=>{let r=((a%(Math.PI/2))+Math.PI/2)%(Math.PI/2);set.add(Math.round(r*1000)/1000);};
        for(const P of[A,B])for(let k=0;k<P.length;k++){const a=P[k],b=P[(k+1)%P.length];add(Math.atan2(b[1]-a[1],b[0]-a[0]));}for(let k=0;k<4;k++)add(k*Math.PI/8);th=[...set];}
      const ext=P=>th.map(t=>{const c=Math.cos(t),sn=Math.sin(t);let a0=1e9,a1=-1e9,b0=1e9,b1=-1e9;for(const[x,y]of P){const u=x*c+y*sn,v=-x*sn+y*c;if(u<a0)a0=u;if(u>a1)a1=u;if(v<b0)b0=v;if(v>b1)b1=v;}return[a0,a1,b0,b1,c,sn];});
      const EA=ext(A),EB=ext(B);
      for(const f of dirs){const nx=Math.cos(f),ny=Math.sin(f),tx=-ny,ty=nx;let aN=-1e9,bN=1e9,aT0=1e9,aT1=-1e9,bT0=1e9,bT1=-1e9;
        for(const[x,y]of A){const u=x*nx+y*ny,v=x*tx+y*ty;if(u>aN)aN=u;if(v<aT0)aT0=v;if(v>aT1)aT1=v;}
        for(const[x,y]of B){const u=x*nx+y*ny,v=x*tx+y*ty;if(u<bN)bN=u;if(v<bT0)bT0=v;if(v>bT1)bT1=v;}
        const du=aN+gap-bN;
        for(const dv of[aT0-bT0,aT1-bT1,(aT0+aT1-bT0-bT1)/2]){const dx=du*nx+dv*tx,dy=du*ny+dv*ty;let box=1e18;
          for(let k=0;k<th.length;k++){const a=EA[k],b=EB[k],s1=dx*a[4]+dy*a[5],s2=-dx*a[5]+dy*a[4];
            const w=Math.max(a[1],b[1]+s1)-Math.min(a[0],b[0]+s1),h=Math.max(a[3],b[3]+s2)-Math.min(a[2],b[2]+s2),bx=(w+gap)*(h+gap);if(bx<box)box=bx;}
          if(!best||box<best.box)best={box,flip,dx,dy,cut:aN+gap/2,nx,ny,tx,ty};}}}
    if(best&&best.box<alone*0.82)cands.push({i,j,save:alone-best.box,...best});}
  cands.sort((a,b)=>b.save-a.save);const used=new Uint8Array(n),out=[];
  for(const c of cands){if(used[c.i]||used[c.j])continue;used[c.i]=used[c.j]=1;
    const A=bases[c.i],B=bases[c.j],aA=info[c.i].a,aB=info[c.j].a+c.flip;
    const tA=q=>({p:q.p,outer:q.outer,loops:q.loops.map(L=>rotPts(L,aA)),lab:rotPts([q.lab],aA)[0]});
    const tB=q=>{const mv=([x,y])=>[x+c.dx,y+c.dy];return{p:q.p,outer:q.outer,loops:q.loops.map(L=>rotPts(L,aB).map(mv)),lab:mv(rotPts([q.lab],aB)[0])};};
    // (the hulls were laid out in each piece's own turn, around the origin; the outlines turn the same way)
    const parts=[tA(A),tB(B)],L=60,c0=[c.cut*c.nx,c.cut*c.ny];
    out.push({parts,splits:[[[c0[0]-L*c.tx,c0[1]-L*c.ty],[c0[0]+L*c.tx,c0[1]+L*c.ty]]]});}
  for(let i=0;i<n;i++)if(!used[i])out.push({parts:[bases[i]],splits:[]});return out;}
function layoutPlan(){const M=S.prM,P=S.pr;if(!M)return null;const gap=Math.max(0,+P.layGap||0),roughEdge=Math.max(0,+P.layEdge||0);
  const out={glasses:[],untagged:0,tooBig:[]};
  for(const g of P.glass){const ps=M.pieces.filter(p=>p.g===g.id);if(!ps.length)continue;const W=+g.sw||12,H=+g.sh||12,mode=g.lay||'tight',edge=g.rough?roughEdge:0;   // (clean, straight sheet edges: pieces may sit right on them)
    const bases=ps.map(pieceBase);let sheets,tooBig;const ph=S.lyPhoto[g.id]&&S.lyPhoto[g.id].sheet?S.lyPhoto[g.id]:null;
    if(mode==='tight'||ph){let ex=null;
      if(ph){const man=S.lyManual[g.id]||{},fixed=[];for(const b of bases){const m=man[b.p.n];if(m)fixed.push({b,a:m.a,ox:m.ox,oy:m.oy});}
        ex={fixed,flaw:ph.flaw?(x,y)=>{const i=Math.floor(y*FLAW_PPI)*ph.fw+Math.floor(x*FLAW_PPI);return ph.flaw[i]===1;}:null};}
      const r=nestSheets(bases,W,H,gap,edge,g.grain,ex);sheets=r.sheets.map((sh,i)=>({g,W,H,n:i+1,mode:'tight',photo:i===0&&!!ph,pieces:sh.pieces,cuts:[],left:sh.left}));tooBig=r.tooBig;}
    else{
      const groups=mode==='pairs'?pairUp(bases,g.grain,gap):bases.map(b=>({parts:[b],splits:[]}));
      const uw=W-2*edge,uh=H-2*edge,fitsAny=o=>(o.w<=uw+1e-9&&o.h<=uh+1e-9)||(!g.grain&&o.h<=uw+1e-9&&o.w<=uh+1e-9);
      const items=[];for(const G of groups){const opts=itemOpts(G.parts,g.grain,G.splits);
        // (a pair too big for the sheet goes back to two pieces)
        if(G.parts.length>1&&!opts.some(fitsAny)){for(const q of G.parts)items.push({parts:[q],opts:itemOpts([q],g.grain,[]),area:q.p.white});continue;}
        items.push({parts:G.parts,opts,area:G.parts.reduce((t,q)=>t+q.p.white,0)});}
      // (several ways are tried: biggest first by height, by area or by length, on the sheet as it stands or, for glass
      // with no grain, turned a quarter; the one using the fewest sheets, then the least glass, is kept)
      const orders=[(a,b)=>b.opts[0].h-a.opts[0].h||b.area-a.area,(a,b)=>b.area-a.area,(a,b)=>Math.max(b.opts[0].w,b.opts[0].h)-Math.max(a.opts[0].w,a.opts[0].h)||b.area-a.area];
      let best=null;
      for(const turn of g.grain?[false]:[false,true])for(const ord of orders)for(const low of[true,false]){
        const FW=turn?H:W,FH=turn?W:H,r=packSheets(items.slice().sort(ord),FW,FH,gap,edge,low,g.grain,true);
        const ls=r.sheets[r.sheets.length-1],score=r.tooBig.length*1e9+r.sheets.length*1e6+(ls?ls.pieces.reduce((t,q)=>t+q.p.white,0)*100+(ls.used+2*edge):0)+(turn?0.01:0);
        if(!best||score<best.score)best={score,r,turn,FW,FH};}
      sheets=best.r.sheets.map((sh,i)=>{const sht={g,W,H,n:i+1,mode,fills:sh.fills,pieces:sh.pieces,cuts:layoutCuts(sh,best.FW,best.FH,gap,edge),usedFrame:sh.used+2*edge};
        if(best.turn){// (laid out on the sheet turned a quarter: turned back, the same way round, so no piece is flipped)
          const R=([x,y])=>[W-y,x];sht.pieces=sht.pieces.map(q=>({p:q.p,loops:q.loops.map(Lp=>Lp.map(R)),lab:R(q.lab),fill:q.fill}));
          sht.cuts=sht.cuts.map(c=>{const a=R([c.x0,c.y0]),b=R([c.x1,c.y1]);return{k:c.k,x0:a[0],y0:a[1],x1:b[0],y1:b[1]};});
          sht.left=W-sht.usedFrame>0.5?{w:W-sht.usedFrame,h:H,side:'left'}:null;}
        else sht.left=H-sht.usedFrame>0.5?{w:W,h:H-sht.usedFrame,side:'bottom'}:null;
        return sht;});
      tooBig=best.r.tooBig;}
    for(const s of sheets)s.area=s.pieces.reduce((t,q)=>t+q.p.white,0);
    for(const t of tooBig)out.tooBig.push({p:t.p,g,w:t.w,h:t.h});
    out.glasses.push({g,sheets,area:ps.reduce((t,p)=>t+p.white,0)});}
  out.untagged=M.pieces.filter(p=>!P.glass.some(g=>g.id===p.g)).length;return out;}
// (clip the line a-b to the box x0..x1, y0..y1)
function clipSeg(a,b,x0,y0,x1,y1){let t0=0,t1=1;const dx=b[0]-a[0],dy=b[1]-a[1];
  for(const[p,q]of[[-dx,a[0]-x0],[dx,x1-a[0]],[-dy,a[1]-y0],[dy,y1-a[1]]]){if(Math.abs(p)<1e-12){if(q<0)return null;continue;}const r=q/p;if(p<0){if(r>t1)return null;if(r>t0)t0=r;}else{if(r<t0)return null;if(r<t1)t1=r;}}
  return[[a[0]+t0*dx,a[1]+t0*dy],[a[0]+t1*dx,a[1]+t1*dy]];}
// (one way of laying the blocks on sheets FW wide and FH high: in strips across, in the order given)
// (filling: the room inside a block that its own pieces leave, the corner beside a curve or the notch in a piece,
// takes smaller pieces fitted by shape. Kept on a grid of tenths of an inch: only the inside of blocks is open,
// each piece is marked taken out to the spacing, and so is a pair's score line, so a filled piece never crosses a
// break line and never comes closer than the spacing to anything)
const LRES=10;let lyCv=null,lyCx=null;
function lyMask(loops,outer,grow){if(!lyCv){lyCv=document.createElement('canvas');lyCx=lyCv.getContext('2d',{willReadFrequently:true});}
  const bb=bbox(loops[outer]),pad=grow+2,w=Math.ceil(bb.w*LRES)+2*pad,h=Math.ceil(bb.h*LRES)+2*pad;lyCv.width=w;lyCv.height=h;const cx=lyCx;cx.clearRect(0,0,w,h);
  cx.fillStyle=cx.strokeStyle='#000';cx.lineJoin='round';cx.lineWidth=1.5+2*grow;const path=new Path2D();
  for(const L of loops){L.forEach(([x,y],i)=>{const X=(x-bb.x0)*LRES+pad,Y=(y-bb.y0)*LRES+pad;i?path.lineTo(X,Y):path.moveTo(X,Y);});path.closePath();}
  cx.fill(path,'evenodd');cx.stroke(path);const d=cx.getImageData(0,0,w,h).data,rows=[];
  for(let y=0;y<h;y++){const runs=[];let a=-1;for(let x=0;x<=w;x++){const on=x<w&&d[4*(y*w+x)+3]>20;if(on&&a<0)a=x;if(!on&&a>=0){runs.push([a,x-1]);a=-1;}}rows.push(runs);}
  return{w,h,pad,rows,bb};}
function lyGrid(FW,FH){const GW=Math.ceil(FW*LRES),GH=Math.ceil(FH*LRES),g={GW,GH,occ:new Uint8Array(GW*GH).fill(1),pre:new Int32Array(GH*(GW+1))};for(let y=0;y<GH;y++)lyPre(g,y);return g;}
function lyPre(g,y){const o=y*(g.GW+1),r=y*g.GW;g.pre[o]=0;for(let x=0;x<g.GW;x++)g.pre[o+x+1]=g.pre[o+x]+g.occ[r+x];}
function lyOpen(g,x0,y0,x1,y1){const X0=Math.max(0,Math.ceil(x0*LRES)),Y0=Math.max(0,Math.ceil(y0*LRES)),X1=Math.min(g.GW,Math.floor(x1*LRES)),Y1=Math.min(g.GH,Math.floor(y1*LRES));
  for(let y=Y0;y<Y1;y++){for(let x=X0;x<X1;x++)g.occ[y*g.GW+x]=0;lyPre(g,y);}}
function lyStamp(g,m,X,Y){for(let r=0;r<m.rows.length;r++){const yy=Y+r;if(yy<0||yy>=g.GH||!m.rows[r].length)continue;for(const[a,b]of m.rows[r])for(let x=Math.max(0,X+a);x<=Math.min(g.GW-1,X+b);x++)g.occ[yy*g.GW+x]=1;lyPre(g,yy);}}
function lyStampSeg(g,a,b,rad){const n=Math.max(2,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])*LRES*2)),R=Math.ceil(rad*LRES)+1,touched=new Set();
  for(let i=0;i<=n;i++){const cx=(a[0]+(b[0]-a[0])*i/n)*LRES,cy=(a[1]+(b[1]-a[1])*i/n)*LRES;for(let dy=-R;dy<=R;dy++)for(let dx=-R;dx<=R;dx++){if(dx*dx+dy*dy>R*R)continue;const x=Math.floor(cx+dx),y=Math.floor(cy+dy);if(x<0||y<0||x>=g.GW||y>=g.GH)continue;g.occ[y*g.GW+x]=1;touched.add(y);}}
  for(const y of touched)lyPre(g,y);}
function lyFits(g,m,X,Y){for(let r=0;r<m.rows.length;r++){const runs=m.rows[r];if(!runs.length)continue;const yy=Y+r;if(yy<0||yy>=g.GH)return false;const o=yy*(g.GW+1);
    for(const[a,b]of runs){const xa=X+a,xb=X+b;if(xa<0||xb>=g.GW)return false;if(g.pre[o+xb+1]-g.pre[o+xa])return false;}}return true;}
function packSheets(items,FW,FH,gap,edge,low,grain,fill){const uw=FW-2*edge,uh=FH-2*edge,sheets=[],tooBig=[],gc=Math.ceil(gap*LRES)+1;
  const newSheet=()=>{const s={shelves:[],used:0,pieces:[],splits:[],fills:0,grid:fill?lyGrid(FW,FH):null};sheets.push(s);return s;};
  // (a block just placed: its box opened on the grid, its pieces and score line marked taken)
  const openBlock=(s,X,Y,o,placed)=>{if(!s.grid)return;lyOpen(s.grid,X,Y,X+o.w,Y+o.h);
    for(const q of placed){const m=lyMask(q.loops,q.outer,gc);lyStamp(s.grid,m,Math.round(m.bb.x0*LRES)-m.pad,Math.round(m.bb.y0*LRES)-m.pad);}
    for(const sp of s.splits.slice(s.splits.length-o.splits.length))lyStampSeg(s.grid,sp[0],sp[1],gap/2);};
  // (a single piece fitted by shape into the open room of a block, on the first sheet with room for it)
  const tryFill=it=>{if(!fill||it.parts.length>1||!sheets.length)return false;const q=it.parts[0];
    if(!it.fm){const turns=grain?[0,Math.PI]:(()=>{const f=flatTurn(q.loops[q.outer]),t=[];for(let k=0;k<8;k++)t.push(f+k*Math.PI/4);return t;})();
      it.fm=turns.map(a=>{const loops=q.loops.map(L=>rotPts(L,a));return{a,loops,m:lyMask(loops,q.outer,0),big:lyMask(loops,q.outer,gc)};});}
    for(const s of sheets){let best=null;
      for(const o of it.fm){const m=o.m;for(let Y=0;Y<=s.grid.GH-m.h&&!(best&&Y>best.Y);Y++)for(let X=0;X<=s.grid.GW-m.w;X++)if(lyFits(s.grid,m,X,Y)){if(!best||Y<best.Y||(Y===best.Y&&X<best.X))best={o,X,Y};Y=1e9;break;}}
      if(!best)continue;const{o,X,Y}=best,ox=(X+o.m.pad)/LRES-o.m.bb.x0,oy=(Y+o.m.pad)/LRES-o.m.bb.y0,mv=([x,y])=>[x+ox,y+oy];
      s.pieces.push({p:q.p,loops:o.loops.map(L=>L.map(mv)),lab:mv(rotPts([q.lab],o.a)[0]),fill:true});s.fills++;
      lyStamp(s.grid,o.big,X-(o.big.pad-o.m.pad),Y-(o.big.pad-o.m.pad));return true;}
    return false;};const fits=o=>o.w<=uw+1e-9&&o.h<=uh+1e-9;
  const place=(s,o,x,y,col)=>{const X=edge+x,Y=edge+y,placed=o.parts.map(q=>({p:q.p,outer:0,lab:[q.lab[0]+X,q.lab[1]+Y],loops:q.loops.map(L=>L.map(([u,v])=>[u+X,v+Y]))}));
    for(const q of placed){q.outer=q.loops.reduce((bi,L,i,A)=>L.length>A[bi].length?i:bi,0);s.pieces.push({p:q.p,lab:q.lab,loops:q.loops});}
    let ns=0;for(const[a,b]of o.splits){const c=clipSeg([a[0]+X,a[1]+Y],[b[0]+X,b[1]+Y],X-gap/2,Y-gap/2,X+o.w+gap/2,Y+o.h+gap/2);if(c){s.splits.push(c);ns++;}}
    col.items.push({y:Y,h:o.h});openBlock(s,X,Y,{w:o.w,h:o.h,splits:{length:ns}},placed);};
  for(const it of items){if(tryFill(it))continue;const ok=it.opts.filter(fits);if(!ok.length){for(const q of it.parts){const bb=bbox(q.loops[q.outer]);tooBig.push({p:q.p,w:Math.min(bb.w,bb.h),h:Math.max(bb.w,bb.h)});}continue;}
    // (1) on top of a block already in a column, if it is wide enough and has the height left;
    // (2) beside the last column of a strip it is no taller than; (3) a new strip below; (4) a new sheet.
    let best=null;
    for(const s of sheets)for(const sh of s.shelves){
      for(const col of sh.cols)for(const o of ok){if(o.w<=col.w+1e-9&&col.y+gap+o.h<=sh.h+1e-9){const waste=(col.w-o.w)*o.h;if(!best||waste<best.waste)best={kind:'col',s,sh,col,o,waste};}}
      const xr=sh.cols.length?sh.cols[sh.cols.length-1].x+sh.cols[sh.cols.length-1].w+gap:0;
      for(const o of ok)if(o.h<=sh.h+1e-9&&xr+o.w<=uw+1e-9){const waste=(sh.h-o.h)*o.w+1e-3-1e-3*((sh.y===0?o.topC:0)+(xr===0?o.leftC:0));if(!best||waste<best.waste)best={kind:'shelf',s,sh,x:xr,o,waste};}}
    if(best&&best.kind==='col'){const{col,o}=best;place(best.s,o,col.x,best.sh.y+col.y+gap,col);col.y+=gap+o.h;continue;}
    if(best){const{sh,o}=best;const col={x:best.x,w:o.w,y:o.h,items:[]};sh.cols.push(col);place(best.s,o,best.x,sh.y,col);continue;}
    // a new strip: the lowest turn (or the first, lying flat)
    // (a straight side on the sheet edge saves a cut: among the turns as low (or as flat), the one with most straight side
    // along the top, if this strip starts a sheet, and along the left)
    const h0=low?Math.min(...ok.map(o=>o.h)):ok[0].h,sNew=sheets.find(s=>s.used+(s.shelves.length?gap:0)+h0<=uh+1e-9),onTop=!sNew||!sNew.shelves.length;
    const o=ok.filter(o=>Math.abs(o.h-h0)<1e-6||(!low&&Math.abs(o.w-ok[0].w)<1e-6&&Math.abs(o.h-ok[0].h)<1e-6)).sort((a,b)=>((onTop?b.topC:0)+b.leftC)-((onTop?a.topC:0)+a.leftC))[0]||ok[0];
    let s=sheets.find(s=>s.used+(s.shelves.length?gap:0)+o.h<=uh+1e-9);
    if(!s)s=newSheet();const y=s.used+(s.shelves.length?gap:0),col={x:0,w:o.w,y:o.h,items:[]};s.shelves.push({y,h:o.h,cols:[col]});s.used=y+o.h;place(s,o,0,y,col);}
  return{sheets,tooBig};}
// (the break lines, in the order to break them: across the sheet between strips, then down between blocks in each
// strip, then across between blocks stacked in a column; last, the straight score splitting a pair)
function layoutCuts(s,W,H,gap,edge){const c=[];
  s.shelves.forEach((sh,i)=>{if(i<s.shelves.length-1){const y=edge+sh.y+sh.h+gap/2;c.push({k:1,x0:0,y0:y,x1:W,y1:y});}});
  const last=s.shelves[s.shelves.length-1];if(last){const y=edge+last.y+last.h+gap/2;if(y<H-edge)c.push({k:1,x0:0,y0:y,x1:W,y1:y,rest:true});}
  s.shelves.forEach((sh,i)=>{const top=i?edge+sh.y-gap/2:0,bot=i<s.shelves.length-1||edge+sh.y+sh.h+gap/2<H-edge?edge+sh.y+sh.h+gap/2:H;
    sh.cols.forEach((col,j)=>{const x=edge+col.x+col.w+gap/2;if(j<sh.cols.length-1||x<W-edge)c.push({k:2,x0:x,y0:top,x1:x,y1:bot});
      const x0=j?edge+sh.cols[j-1].x+sh.cols[j-1].w+gap/2:0,its=col.items.slice().sort((a,b)=>a.y-b.y);
      for(let k=0;k<its.length-1;k++){const y=its[k].y+its[k].h+gap/2;c.push({k:3,x0,y0:y,x1:x,y1:y});}});});
  for(const[a,b]of s.splits)c.push({k:4,x0:a[0],y0:a[1],x1:b[0],y1:b[1]});
  return c;}
// (tighter: each piece fitted by its own shape, not its box, as high and then as far left on the sheet as it will go,
// big pieces first. Worked on a grid of sixteenths of an inch: a piece is drawn a little large, and each piece already
// placed is drawn larger again by the spacing, so the real gaps are never less than the spacing.)
// (several orders are tried, the first three set (biggest by area, by length, by width), then shuffled ones for as long
// as there is time; kept: the one with fewest sheets and, of those, the least glass on the last sheet. The shapes of
// each piece at each turn are worked out once and shared by every try.)
function nestSheets(bases,W,H,gap,edge,grain,ex){let best=null;const fixedSet=new Set(ex&&ex.fixed?ex.fixed.map(f=>f.b):[]);bases=bases.filter(b=>!fixedSet.has(b));const cache=new Map(),t0=performance.now();let seed=1;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
  const bw=b=>{const A=bbox(b.loops[b.outer]);return A;};
  const orders=[a=>a.slice().sort((a,b)=>b.p.white-a.p.white),a=>a.slice().sort((a,b)=>{const A=bw(a),B=bw(b);return Math.max(B.w,B.h)-Math.max(A.w,A.h);}),a=>a.slice().sort((a,b)=>{const A=bw(a),B=bw(b);return Math.min(B.w,B.h)-Math.min(A.w,A.h);})];
  for(let k=0;;k++){if(k>=3&&performance.now()-t0>(ex?600:2500))break;if(k>=60)break;
    const order=k<3?orders[k](bases):bases.map(b=>({b,k:b.p.white*(0.55+0.9*rnd())})).sort((x,y)=>y.k-x.k).map(x=>x.b);
    const r=nestOnce(order,W,H,gap,edge,grain,cache,ex),last=r.sheets[r.sheets.length-1];
    const sc=r.tooBig.length*1e9+r.sheets.length*1e6+(last?last.pieces.reduce((t,q)=>t+q.p.white,0)*100+last.maxY:0);if(!best||sc<best.sc)best={sc,r};}
  return best.r;}
function nestOnce(order,W,H,gap,edge,grain,cache,ex){const res=16,GW=Math.floor(W*res),GH=Math.floor(H*res),gc=Math.ceil(gap*res),ec=Math.ceil(edge*res),sheets=[],tooBig=[];
  const cv=document.createElement('canvas'),cx=cv.getContext('2d',{willReadFrequently:true});
  const mask=(loops,bb,grow)=>{const pad=grow+2,w=Math.ceil(bb.w*res)+2*pad,h=Math.ceil(bb.h*res)+2*pad;cv.width=w;cv.height=h;cx.clearRect(0,0,w,h);cx.fillStyle=cx.strokeStyle='#000';
    cx.lineJoin='round';cx.lineWidth=1+2*grow;const path=new Path2D();for(const L of loops){L.forEach(([x,y],i)=>{const X=(x-bb.x0)*res+pad,Y=(y-bb.y0)*res+pad;i?path.lineTo(X,Y):path.moveTo(X,Y);});path.closePath();}
    cx.fill(path,'evenodd');cx.stroke(path);const d=cx.getImageData(0,0,w,h).data,rows=[];let y0=-1,y1=-1;
    for(let y=0;y<h;y++){const runs=[];let a=-1;for(let x=0;x<=w;x++){const on=x<w&&d[4*(y*w+x)+3]>20;if(on&&a<0)a=x;if(!on&&a>=0){runs.push([a,x-1]);a=-1;}}rows.push(runs);if(runs.length){if(y0<0)y0=y;y1=y;}}
    return{w,h,pad,rows};};
  const turns=b=>{if(grain)return[0,Math.PI];const f=flatTurn(b.loops[b.outer]);const t=[];for(let k=0;k<16;k++)t.push(f+k*Math.PI/8);return t;};
  const newSheet=()=>{const occ=new Uint8Array(GW*GH);for(let y=0;y<GH;y++)for(let x=0;x<GW;x++)if(x<ec||y<ec||x>=GW-ec||y>=GH-ec)occ[y*GW+x]=1;
    // (the sheet in your photo, the first one: its flaws are no-go, and pieces you placed yourself are there first)
    if(ex&&!sheets.length&&ex.flaw)for(let y=0;y<GH;y++)for(let x=0;x<GW;x++)if(ex.flaw((x+0.5)/res,(y+0.5)/res))occ[y*GW+x]=1;
    const pre=new Int32Array(GH*(GW+1));const s={occ,pre,pieces:[],maxY:0};for(let y=0;y<GH;y++)rowPre(s,y);
    if(ex&&!sheets.length&&ex.fixed)for(const f of ex.fixed){const loops=f.b.loops.map(L=>rotPts(L,f.a)),bb=bbox(loops[f.b.outer]),big=mask(loops,bb,gc),mv=([x,y])=>[x+f.ox,y+f.oy];
      s.pieces.push({p:f.b.p,loops:loops.map(L=>L.map(mv)),lab:mv(rotPts([f.b.lab],f.a)[0]),a:f.a,ox:f.ox,oy:f.oy,fixed:true});
      const BX=Math.round((bb.x0+f.ox)*res)-big.pad,BY=Math.round((bb.y0+f.oy)*res)-big.pad;
      for(let r=0;r<big.rows.length;r++){const yy=BY+r;if(yy<0||yy>=GH)continue;for(const[a,c]of big.rows[r])for(let x=Math.max(0,BX+a);x<=Math.min(GW-1,BX+c);x++)occ[yy*GW+x]=1;rowPre(s,yy);}
      s.maxY=Math.max(s.maxY,bb.y1+f.oy);}
    sheets.push(s);return s;};
  const rowPre=(s,y)=>{const o=y*(GW+1);s.pre[o]=0;for(let x=0;x<GW;x++)s.pre[o+x+1]=s.pre[o+x]+s.occ[y*GW+x];};
  // (how much of the band just round a piece's spaced-out shape is already taken: 0 in open glass, 1 boxed in)
  const touch=(s,m,X,Y)=>{let n=0,t=0;for(let r=0;r<m.rows.length;r++){const yy=Y+r;for(const[a,b]of m.rows[r]){t+=b-a+1;if(yy<0||yy>=GH){n+=b-a+1;continue;}const o=yy*(GW+1),xa=Math.max(0,X+a),xb=Math.min(GW-1,X+b);
        n+=(X+a<0?-(X+a):0)+(X+b>=GW?X+b-GW+1:0);if(xb>=xa)n+=s.pre[o+xb+1]-s.pre[o+xa];}}return t?n/t:0;};
  const fitsAt=(s,m,X,Y)=>{for(let r=0;r<m.rows.length;r++){const runs=m.rows[r];if(!runs.length)continue;const yy=Y+r;if(yy<0||yy>=GH)return false;const o=yy*(GW+1);
      for(const[a,b]of runs){const xa=X+a,xb=X+b;if(xa<0||xb>=GW)return false;if(s.pre[o+xb+1]-s.pre[o+xa])return false;}}return true;};
  for(const b of order){let placed=null;let opts=cache&&cache.get(b);if(!opts){opts=turns(b).map(a=>{const loops=b.loops.map(L=>rotPts(L,a)),bb=bbox(loops[b.outer]);return{a,loops,bb,m:mask(loops,bb,0),big:mask(loops,bb,gc),ring:mask(loops,bb,gc+2)};});if(cache)cache.set(b,opts);}
    if(!opts.some(o=>o.bb.w<=W-2*edge+1e-9&&o.bb.h<=H-2*edge+1e-9)){const bb=bbox(b.loops[b.outer]);tooBig.push({p:b.p,w:Math.min(bb.w,bb.h),h:Math.max(bb.w,bb.h)});continue;}
    for(const s of sheets.concat([null])){const sh=s||newSheet();let best=null;
      // (for each turn, the first places it fits, row by row from the top; of all of them, the one sitting highest
      // and most snugly against what is already there: its bottom edge, less a credit for the neighbours it touches)
      for(const o of opts){const m=o.m;let found=0;for(let Y=-m.pad;Y<=GH-m.h+m.pad&&found<10;Y++){if(best&&(Y+m.h)/GH-0.6>best.sc)break;
          for(let X=-m.pad;X<=GW-m.w+m.pad;X++)if(fitsAt(sh,m,X,Y)){found++;const c=touch(sh,o.ring,X-(o.ring.pad-m.pad),Y-(o.ring.pad-m.pad)),sc=(Y+m.h)/GH-0.6*c;
            if(!best||sc<best.sc)best={o,X,Y,sc};break;}}}
      if(best){placed={s:sh,...best};break;}
      if(!s){sheets.pop();break;}}
    if(!placed){const bb=bbox(b.loops[b.outer]);tooBig.push({p:b.p,w:Math.min(bb.w,bb.h),h:Math.max(bb.w,bb.h)});continue;}
    // (the piece's outline where it now sits, in inches; and the spaced-out shape marked taken on the grid)
    const{s,o,X,Y}=placed,ox=(X+o.m.pad)/res-o.bb.x0,oy=(Y+o.m.pad)/res-o.bb.y0,mv=([x,y])=>[x+ox,y+oy];
    s.pieces.push({p:b.p,loops:o.loops.map(L=>L.map(mv)),lab:mv(rotPts([b.lab],o.a)[0]),a:o.a,ox,oy});
    const BX=X-(o.big.pad-o.m.pad),BY=Y-(o.big.pad-o.m.pad);
    for(let r=0;r<o.big.rows.length;r++){const yy=BY+r;if(yy<0||yy>=GH)continue;for(const[a,c]of o.big.rows[r])for(let x=Math.max(0,BX+a);x<=Math.min(GW-1,BX+c);x++)s.occ[yy*GW+x]=1;rowPre(s,yy);}
    s.maxY=Math.max(s.maxY,oy+o.bb.y1);}
  for(const s of sheets){const left=H-s.maxY-edge;s.left=left>0.5?{w:W,h:left,side:'bottom'}:null;}
  if(ex&&!sheets.length&&ex.fixed&&ex.fixed.length)newSheet();
  return{sheets:sheets.filter(s=>s.pieces.length),tooBig};}

// ---- showing it ----
function layoutRail(){const P=S.pr,R=$('layoutRail');
  let h=`<section class="group"><div class="label">Spacing</div>
    <label class="pr-num"><span>Between pieces</span><span class="pr-in"><input type="number" min="0" step="0.0625" data-lk="layGap" value="${escH(P.layGap)}"><i>in</i></span></label>
    <label class="pr-num"><span>From the sheet edge</span><span class="pr-in"><input type="number" min="0" step="0.0625" data-lk="layEdge" value="${escH(P.layEdge)}"><i>in</i></span></label>
    <p class="hint">Between pieces: room for the score and the break. From the edge: only for glass marked below as having rough edges; on clean, straight sheet edges pieces sit right on the edge, a straight side along it where they have one.</p></section>`;
  h+=`<section class="group"><div class="label">Your glass</div>`+(P.glass.length?'':'<p class="hint">No glass yet. Add your glass on the Price tab and give the pieces their glass there.</p>')+
    P.glass.map(g=>`<div class="pr-item" data-id="${g.id}"><span class="sw" style="background:${escH(g.color)}"></span><b class="ly-name">${escH(g.name||'(no name)')}</b><span class="pr-sub">
      <span class="pr-in"><input type="number" min="1" step="any" data-lf="sw" value="${escH(g.sw)}" aria-label="Sheet width of ${escH(g.name)}, inches" style="width:3.6em"></span><i>×</i>
      <span class="pr-in"><input type="number" min="1" step="any" data-lf="sh" value="${escH(g.sh)}" aria-label="Sheet height of ${escH(g.name)}, inches" style="width:3.6em"><i>in sheet</i></span></span>
      <label class="ly-mode"><span>Lay out</span><select data-lf="lay" aria-label="How to lay out ${escH(g.name)}">${[['tight','tightest: fitted by shape, score round each piece'],['pairs','in strips, pieces paired, small ones in the gaps'],['strips','in strips, small ones in the gaps']].map(([v,t])=>`<option value="${v}"${(g.lay||'tight')===v?' selected':''}>${t}</option>`).join('')}</select></label>
      <label class="check"><input type="checkbox" data-lf="rough"${g.rough?' checked':''}><span>Rough or uneven sheet edges (keep pieces off them)</span></label>
      <label class="check"><input type="checkbox" data-lf="grain"${g.grain?' checked':''}><span>Has a grain (keep pieces the way they face in the pattern)</span></label></div>`).join('')+`</section>`;
  R.innerHTML=h;}
$('layoutRail').addEventListener('input',e=>{const t=e.target,P=S.pr;
  if(t.dataset.lk){P[t.dataset.lk]=Math.max(0,+t.value||0);}
  else if(t.dataset.lf){const g=P.glass.find(x=>x.id===t.closest('.pr-item').dataset.id);if(!g)return;g[t.dataset.lf]=t.type==='checkbox'?t.checked:t.tagName==='SELECT'?t.value:Math.max(0,+t.value||0);}else return;
  priceSaveSettings();clearTimeout(S.layT);S.layT=setTimeout(layoutRender,t.tagName==='SELECT'||t.type==='checkbox'?0:350);});
async function layoutShow(){const V=$('layoutView');if(!S.layoutOn)return;
  if(!S.go||!S.strokes){V.innerHTML='<p class="pp-wait">Make the lines first: on the Pattern tab, press Level lines or Change width only. Then give the pieces their glass on the Price tab.</p>';return;}
  if(!S.prM||S.prM.url!==S.resultURL){V.innerHTML='<p class="pp-wait">Measuring the pieces…</p>';await priceMeasure();}
  layoutRender();}
function sheetSVG(s,opt){opt=opt||{};const g=s.g,pad=0.15;
  let h=`<svg class="ly-svg" viewBox="${-pad} ${-pad} ${s.W+2*pad} ${s.H+2*pad}" role="img" aria-label="${escH(g.name)} sheet ${s.n}: ${s.pieces.length} pieces">`;
  h+=`<rect x="0" y="0" width="${s.W}" height="${s.H}" fill="${escH(g.color)}" fill-opacity=".14" stroke="${escH(g.color)}" stroke-width="0.04"/>`;
  if(g.grain)for(let x=0.4;x<s.W;x+=0.6)h+=`<line x1="${x}" y1="0.1" x2="${x}" y2="${s.H-0.1}" class="ly-grain"/>`;
  for(const c of s.cuts)h+=`<line x1="${c.x0.toFixed(3)}" y1="${c.y0.toFixed(3)}" x2="${c.x1.toFixed(3)}" y2="${c.y1.toFixed(3)}" class="ly-cut k${c.k}"/>`;
  for(const q of s.pieces){h+=`<path d="${q.loops.map(L=>'M'+L.map(([x,y])=>x.toFixed(3)+','+y.toFixed(3)).join('L')+'Z').join('')}" class="ly-pc" fill="${escH(g.color)}" fill-rule="evenodd"><title>Piece ${q.p.n}</title></path>`;
    const fs=Math.max(0.16,Math.min(0.34,Math.sqrt(q.p.white)*0.35));h+=`<text x="${q.lab[0].toFixed(3)}" y="${(q.lab[1]+fs*0.35).toFixed(3)}" class="ly-num" style="font-size:${fs.toFixed(3)}px">${q.p.n}</text>`;}
  return h+'</svg>';}
function layoutRender(){const V=$('layoutView');if(!S.layoutOn||!S.prM)return;const P=S.pr;
  // (worked out again only when something it depends on changed)
  const key=JSON.stringify([S.prM.url,P.layGap,P.layEdge,S.lyRev||0,P.glass.map(g=>[g.id,g.sw,g.sh,g.grain,g.rough,g.lay,g.color,g.name]),S.prM.pieces.map(p=>p.g)]);
  if(S.layKey!==key||!S.layPlan){if(!V.querySelector('.ly-working'))V.insertAdjacentHTML('afterbegin','<p class="pp-wait ly-working">Laying the pieces out…</p>');
    const run=++S.layRun;setTimeout(()=>{if(run!==S.layRun)return;S.layPlan=layoutPlan();S.layKey=key;layoutRender();},30);return;}
  const L=S.layPlan;
  const nSheets=L.glasses.reduce((t,G)=>t+G.sheets.length,0);
  let h=`<div class="ly-bar"><div class="ly-sum"><b>${nSheets} sheet${nSheets===1?'':'s'} of glass</b>`+(nSheets?` · ${L.glasses.map(G=>`${G.sheets.length} ${escH(G.g.name)}`).join(', ')}`:'')+`</div>
    <div class="ly-acts"><button class="primary" id="lyPics"${nSheets?'':' disabled'}>Save sheet pictures</button><button id="lyPrint"${nSheets?'':' disabled'}>Full-size print</button><button id="lyDxf"${nSheets?'':' disabled'}>Save DXF for each sheet</button></div></div>`;
  if(L.untagged)h+=`<p class="pp-warn">${L.untagged} piece${L.untagged>1?'s have':' has'} no glass yet, so ${L.untagged>1?'they are':'it is'} not laid out. Give ${L.untagged>1?'them':'it'} a glass on the Price tab.</p>`;
  for(const t of L.tooBig)h+=`<p class="pp-warn">Piece ${t.p.n} (${num(t.w,2)} × ${num(t.h,2)} in) does not fit on a ${fit2(+t.g.sw||12)} × ${fit2(+t.g.sh||12)} in sheet of ${escH(t.g.name)} with the spacing set.</p>`;
  if(!nSheets&&!L.tooBig.length)h+=`<p class="pp-wait">${P.glass.length?'Give the pieces their glass on the Price tab, and they are laid out here on that glass’s sheets.':'Add your glass on the Price tab (name, sheet size, price), give the pieces their glass there, and they are laid out here.'}</p>`;
  h+=`<p class="hint ly-key"><span class="ly-k k1"></span>break first, across the sheet <span class="ly-k k2"></span>then down each strip <span class="ly-k k3"></span>then across a block <span class="ly-k k4"></span>then the straight score between two paired pieces. Each piece then sits on its own piece of glass to cut it from. On sheets laid out tighter, score round each piece where it sits.</p>`;
  for(const G of L.glasses){h+=`<h3 class="ly-glass"><span class="sw" style="background:${escH(G.g.color)}"></span>${escH(G.g.name)} <span>${fit2(+G.g.sw||12)} × ${fit2(+G.g.sh||12)} in sheets${G.g.grain?', grain kept':''}, ${G.sheets[0]&&G.sheets[0].photo?'fitted on your sheet photo':({strips:'in strips',pairs:'in strips, pieces paired',tight:'fitted by shape'})[G.g.lay||'tight']}</span><button class="ly-photo" data-photo="${G.g.id}">${S.lyPhoto[G.g.id]&&S.lyPhoto[G.g.id].sheet?'Your sheet photo…':'Lay out on a photo of my sheet…'}</button></h3><div class="ly-grid">`;
    for(const s of G.sheets){const pct=s.area/(s.W*s.H)*100;
      h+=`<figure class="ly-card">${sheetSVG(s)}<figcaption><div><b>Sheet ${s.n} of ${G.sheets.length}</b> · ${s.pieces.length} piece${s.pieces.length>1?'s':''} · pieces cover ${Math.round(pct)}% of the sheet</div>`+
        (s.mode==='tight'?`<span>Score round each piece where it sits; no straight breaks across.</span>`:s.fills?`<span>${s.fills} smaller piece${s.fills>1?'s sit':' sits'} in the room beside bigger ones (no break line through ${s.fills>1?'them':'it'}): score round ${s.fills>1?'those':'it'} once its block is broken off.</span>`:'')+(s.left?`<span>A ${fit2(s.left.w)} × ${fit2(s.left.h)} in strip along the ${s.left.side} is left over.</span>`:'')+
        `<span class="ly-one"><button data-png="${G.g.id}:${s.n}">Picture</button><button data-dxf1="${G.g.id}:${s.n}">DXF</button><button data-print1="${G.g.id}:${s.n}">Full-size print</button></span></figcaption></figure>`;}
    h+='</div>';}
  if(S.lyEdit)h=lyEditorHTML()+h;
  V.innerHTML=h;if(S.lyEdit)lyEditorWire();}
function lySheet(key){const[id,n]=key.split(':');const G=S.layPlan&&S.layPlan.glasses.find(G=>G.g.id===id);return G&&G.sheets[+n-1];}
const lyName=(s,ext)=>(S.name.replace(/-\d.*$/,'')||S.name)+'-'+(s.g.name||'glass').replace(/[^\w.-]+/g,'-').replace(/^-|-$/g,'').slice(0,40)+'-sheet'+s.n+'.'+ext;
const lyAll=()=>S.layPlan?S.layPlan.glasses.flatMap(G=>G.sheets):[];

// ---- files ----
// (a sheet drawn at a scale, for the picture and the full-size print: white, the sheet edge, the pieces' outlines,
// their numbers and the break lines)
function sheetCanvas(s,ppi,forPrint){const c=document.createElement('canvas');c.width=Math.round(s.W*ppi);c.height=Math.round(s.H*ppi);const g=c.getContext('2d');
  g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.scale(ppi,ppi);
  if(!forPrint){g.fillStyle=s.g.color;g.globalAlpha=0.12;g.fillRect(0,0,s.W,s.H);g.globalAlpha=1;}
  g.lineWidth=2/ppi;g.strokeStyle='#555';g.strokeRect(0,0,s.W,s.H);
  for(const k of[1,2,3,4]){g.setLineDash(k===1?[0.16,0.08]:k===4?[0.03,0.06]:[0.08,0.08]);g.strokeStyle=k===1?'#c0392b':k===2?'#d35400':k===4?'#2471a3':'#7f8c8d';g.lineWidth=(k===1?2.5:1.6)/ppi*(ppi/100);
    for(const cu of s.cuts)if(cu.k===k){g.beginPath();g.moveTo(cu.x0,cu.y0);g.lineTo(cu.x1,cu.y1);g.stroke();}}
  g.setLineDash([]);
  for(const q of s.pieces){const p=new Path2D(q.loops.map(L=>'M'+L.map(([x,y])=>x+','+y).join('L')+'Z').join(''));
    if(!forPrint){g.fillStyle=s.g.color;g.globalAlpha=0.55;g.fill(p,'evenodd');g.globalAlpha=1;}g.strokeStyle='#000';g.lineWidth=forPrint?1.5/ppi*(ppi/100):2.4/ppi;g.stroke(p);
    const fs=Math.max(0.16,Math.min(0.32,Math.sqrt(q.p.white)*0.35));g.font='600 '+fs+'px Helvetica, Arial, sans-serif';g.textAlign='center';g.textBaseline='middle';
    g.lineWidth=fs*0.22;g.strokeStyle='#fff';g.strokeText(String(q.p.n),q.lab[0],q.lab[1]);g.fillStyle='#000';g.fillText(String(q.p.n),q.lab[0],q.lab[1]);}
  return c;}
function sheetDXF(s){// (the pieces on layer PIECES, where they go on the sheet; the sheet's edge on its own layer SHEET)
  const o=['0','SECTION','2','HEADER','9','$ACADVER','1','AC1009','9','$INSUNITS','70','1','9','$EXTMIN','10','0','20','0','9','$EXTMAX','10',s.W.toFixed(4),'20',s.H.toFixed(4),'0','ENDSEC',
    '0','SECTION','2','TABLES','0','TABLE','2','LAYER','70','2','0','LAYER','2','PIECES','70','0','62','7','6','CONTINUOUS','0','LAYER','2','SHEET','70','0','62','8','6','CONTINUOUS','0','ENDTAB','0','ENDSEC','0','SECTION','2','ENTITIES'];
  const poly=(L,lay)=>{o.push('0','POLYLINE','8',lay,'66','1','70','1','10','0','20','0','30','0');for(const[x,y]of L)o.push('0','VERTEX','8',lay,'10',x.toFixed(4),'20',(s.H-y).toFixed(4),'30','0');o.push('0','SEQEND','8',lay);};
  poly([[0,0],[s.W,0],[s.W,s.H],[0,s.H]],'SHEET');for(const q of s.pieces)for(const L of q.loops)poly(L,'PIECES');
  o.push('0','ENDSEC','0','EOF');return o.join('\r\n')+'\r\n';}
// (sheet pictures: one page each, drawn as lines so they stay sharp)
function sheetPicturesPDF(list){const pt=72,PW=PRINT.pw*pt,PH=PRINT.ph*pt,pages=[];
  const s2=t=>'('+String(t).replace(/[×]/g,'x').replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/[^\x20-\x7e\xa0-\xff]/g,'').replace(/[\\()]/g,m=>'\\'+m).replace(/[\xa0-\xff]/g,c=>'\\'+c.charCodeAt(0).toString(8))+')';
  for(const s of list){const sc=Math.min((PW-108)/s.W,(PH-160)/s.H),x0=(PW-s.W*sc)/2,y0=PH-96,X=x=>(x0+x*sc).toFixed(2),Y=y=>(y0-y*sc).toFixed(2);
    const G=S.layPlan.glasses.find(G=>G.sheets.includes(s)),cv=[1,3,5].map(i=>parseInt(s.g.color.slice(i,i+2),16)/255||0),rgb=cv.map(v=>v.toFixed(3)).join(' '),soft=cv.map(v=>(0.45+0.55*v).toFixed(3)).join(' ');
    let o='0 g BT /F1 15 Tf 54 '+(PH-54)+' Td '+s2((S.name.replace(/-\d.*$/,'')||S.name)+': '+s.g.name+', sheet '+s.n+' of '+G.sheets.length)+' Tj ET\n';
    o+='BT /F1 9.5 Tf 54 '+(PH-70)+' Td '+s2(fit2(s.W)+' x '+fit2(s.H)+' in sheet, '+s.pieces.length+' pieces, '+Math.round(s.area/(s.W*s.H)*100)+'% of the sheet'+(s.g.grain?', grain runs up and down':'')+'. Not to scale: use Full-size print to trace.')+' Tj ET\n';
    o+=rgb+' RG 1.2 w '+X(0)+' '+Y(s.H)+' '+(s.W*sc).toFixed(2)+' '+(s.H*sc).toFixed(2)+' re S\n';
    for(const k of[1,2,3,4]){o+=(k===1?'0.75 0.22 0.17 RG [6 3] 0 d 1.4 w ':k===2?'0.83 0.33 0 RG [3 3] 0 d 1 w ':k===4?'0.14 0.44 0.64 RG [1 2] 0 d 1.2 w ':'0.5 0.55 0.55 RG [3 3] 0 d 0.8 w ');for(const c of s.cuts)if(c.k===k)o+=X(c.x0)+' '+Y(c.y0)+' m '+X(c.x1)+' '+Y(c.y1)+' l S\n';}
    o+='[] 0 d 0 G 0.9 w '+soft+' rg\n';
    for(const q of s.pieces){for(const L of q.loops){o+=L.map(([x,y],i)=>X(x)+' '+Y(y)+(i?' l':' m')).join(' ')+' h ';}o+='B*\n';}
    o+='0 g\n';for(const q of s.pieces){const fs=Math.max(7,Math.min(12,Math.sqrt(q.p.white)*sc*0.3)),str=String(q.p.n);o+='BT /F1 '+fs.toFixed(1)+' Tf '+(+X(q.lab[0])-str.length*fs*0.28).toFixed(1)+' '+(+Y(q.lab[1])-fs*0.35).toFixed(1)+' Td '+s2(str)+' Tj ET\n';}
    o+='BT /F1 8.5 Tf 54 40 Td '+s2(''+(s.mode==='tight'?'Score around each piece where it sits.':'Red dashes: break across the sheet first. Orange: then down each strip. Grey: then across a block. Blue dots: the straight score between two paired pieces.')+'')+' Tj ET\n';
    pages.push({ops:o});}
  return pdfBytes(pages);}
// (several PDFs' pages in one file: each page's picture keeps its own name)
function joinPages(lists){const out=[];for(const list of lists)for(const pg of list){const i=out.length;out.push({ops:pg.img?pg.ops.replace(/\/Im\d+ Do/g,'/Im'+i+' Do'):pg.ops,img:pg.img});}return out;}
async function sheetPrint(list){const lists=[];for(const s of list){const G=S.layPlan.glasses.find(G=>G.sheets.includes(s));
    const r=await printPages({big:sheetCanvas(s,PRINT.ppi,true),Wi:s.W,Hi:s.H,title:(S.name.replace(/-\d.*$/,'')||S.name)+': '+s.g.name+', sheet '+s.n+' of '+G.sheets.length,what:'Sheet',tag:'S'+(lyAll().indexOf(s)+1)});
    if(!r)return null;lists.push(r.pages);}
  return pdfBytes(joinPages(lists));}
$('layoutView').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||!S.layPlan)return;
  if(b.dataset.photo){S.lyEdit={gid:b.dataset.photo,step:S.lyPhoto[b.dataset.photo]&&S.lyPhoto[b.dataset.photo].sheet?'sheet':'load'};layoutRender();$('layoutView').scrollTop=0;return;}const note=$('note'),base=S.name.replace(/-\d.*$/,'')||S.name;
  try{
    if(b.id==='lyPics'){const name=base+'-sheets.pdf',tgt=saveTarget('pdf',name);await save(new Blob([sheetPicturesPDF(lyAll())],{type:'application/pdf'}),'pdf',tgt,name);}
    else if(b.id==='lyPrint'){const name=base+'-sheets-full-size-letter.pdf',tgt=saveTarget('pdf',name);note.textContent='Laying the sheets out on letter pages…';const bytes=await sheetPrint(lyAll());
      if(!bytes){note.textContent='This browser could not draw the sheets that large.';return;}await save(new Blob([bytes],{type:'application/pdf'}),'pdf',tgt,name);note.textContent+=' Print at Actual size / 100%.';}
    else if(b.id==='lyDxf'){const all=lyAll();for(const s of all){await save(sheetDXF(s),'dxf',null,lyName(s,'dxf'));}note.textContent='Saved '+all.length+' DXF file'+(all.length>1?'s':'')+', one for each sheet. The sheet edge is on its own layer, SHEET, so it can be hidden or left uncut.';}
    else if(b.dataset.png){const s=lySheet(b.dataset.png);if(!s)return;const name=lyName(s,'png'),tgt=saveTarget('png',name);const c=sheetCanvas(s,100,false);const bl=await new Promise(r=>c.toBlob(r,'image/png'));await save(bl,'png',tgt,name);}
    else if(b.dataset.dxf1){const s=lySheet(b.dataset.dxf1);if(!s)return;const name=lyName(s,'dxf'),tgt=saveTarget('dxf',name);await save(sheetDXF(s),'dxf',tgt,name);note.textContent+=' The sheet edge is on its own layer, SHEET.';}
    else if(b.dataset.print1){const s=lySheet(b.dataset.print1);if(!s)return;const name=lyName(s,'pdf').replace(/\.pdf$/,'-full-size-letter.pdf'),tgt=saveTarget('pdf',name);const bytes=await sheetPrint([s]);if(!bytes)return;await save(new Blob([bytes],{type:'application/pdf'}),'pdf',tgt,name);note.textContent+=' Print at Actual size / 100%.';}
  }catch(err){note.textContent='Could not save that: '+(err&&err.message||err);}});

// ---- laying out on a photo of your own sheet ----
// Take a photo of the sheet you are about to cut, from above. Drag four dots onto its corners and it is
// straightened to the sheet's real size. Paint over any flaw (a bubble, a chip, a streak you don't want) and
// pieces keep off it. Drag any piece to the part of the glass you want it cut from (say, a streak running down
// a fin), turn it, and the rest are fitted round it. The colour preview then shows each piece in the very bit of
// glass it will be cut from.
function lyEditorHTML(){const E=S.lyEdit,g=S.pr.glass.find(x=>x.id===E.gid);if(!g){S.lyEdit=null;return'';}const ph=S.lyPhoto[g.id],W=+g.sw||12,H=+g.sh||12;
  let h=`<section class="ly-ed" aria-label="Sheet photo for ${escH(g.name)}"><div class="ly-ed-top"><h3>${escH(g.name)}: your ${fit2(W)} × ${fit2(H)} in sheet</h3><button data-ed="close">Done</button></div>`;
  if(E.step==='load'||!ph||!ph.src){h+=`<p>Take a photo of the sheet from straight above, on a plain table, with all four corners in view. Then open it here.</p>
      <label class="primary-like"><input type="file" accept="image/*" data-ed="file" hidden>Open the photo</label>`;}
  else if(E.step==='corners'){h+=`<p>Drag the four dots onto the sheet’s corners: <b>1</b> top-left, <b>2</b> top-right, <b>3</b> bottom-right, <b>4</b> bottom-left (as the sheet sits, ${fit2(W)} in across, ${fit2(H)} in down).</p>
      <svg class="ly-ed-svg" id="lyCorners" viewBox="0 0 ${ph.iw} ${ph.ih}"><image href="${ph.src}" width="${ph.iw}" height="${ph.ih}"/><polygon points="${ph.corners.map(c=>c.join(',')).join(' ')}" class="ly-quad"/>`+
      ph.corners.map((c,i)=>`<g class="ly-dot" data-i="${i}" transform="translate(${c[0]},${c[1]})"><circle r="${Math.max(ph.iw,ph.ih)/60}"/><text y="${Math.max(ph.iw,ph.ih)/140}" style="font-size:${Math.max(ph.iw,ph.ih)/45}px">${i+1}</text></g>`).join('')+`</svg>
      <div class="ly-ed-acts"><button class="primary" data-ed="straighten">Straighten the sheet</button><label><input type="file" accept="image/*" data-ed="file" hidden><span class="linkish">Use another photo</span></label></div>`;}
  else{const sh=S.layPlan&&S.layPlan.glasses.find(G=>G.g.id===g.id),s1=sh&&sh.sheets[0]&&sh.sheets[0].photo?sh.sheets[0]:null,man=S.lyManual[g.id]||{};
    h+=`<p>${E.flaw?'Paint over any flaw to keep pieces off it. ':'Drag a piece to where you want it cut from; it stays there and the rest fit round it. '}Click a piece, then <b>Turn</b> to turn it${g.grain?' half round (grain kept)':''}.</p>
      <div class="ly-ed-acts"><button data-ed="flaw" aria-pressed="${!!E.flaw}">Mark flaws</button><button data-ed="clearflaw">Clear flaws</button><button data-ed="turn"${E.sel?'':' disabled'}>Turn</button><button data-ed="free"${E.sel&&man[E.sel]?'':' disabled'}>Let it move again</button><button data-ed="freeall"${Object.keys(man).length?'':' disabled'}>Let them all move</button><button data-ed="corners">Move the corners</button><button data-ed="remove">Stop using this photo</button></div>
      <svg class="ly-ed-svg sheet" id="lySheetEd" viewBox="0 0 ${W} ${H}"><image href="${ph.sheet}" width="${W}" height="${H}" preserveAspectRatio="none"/>`+
      (ph.flawURL?`<image href="${ph.flawURL}" width="${W}" height="${H}" preserveAspectRatio="none" class="ly-flawimg"/>`:'')+
      (s1?s1.pieces.map(q=>`<g class="ly-epc${E.sel===q.p.n?' sel':''}${man[q.p.n]?' fixed':''}" data-n="${q.p.n}"><path d="${q.loops.map(L=>'M'+L.map(([x,y])=>x.toFixed(3)+','+y.toFixed(3)).join('L')+'Z').join('')}" fill-rule="evenodd"/><text x="${q.lab[0].toFixed(3)}" y="${(q.lab[1]+0.08).toFixed(3)}">${q.p.n}</text></g>`).join(''):'')+`</svg>
      <p class="hint">Pieces with a solid outline are where you put them; the dashed ones are fitted round them. ${sh&&sh.sheets.length>1?(sh.sheets.length-1)+' more sheet'+(sh.sheets.length>2?'s':'')+' of this glass below.':''}</p>`;}
  return h+'</section>';}
function lyBump(){S.lyRev=(S.lyRev||0)+1;}
function homography(src,dst){// (the 3x3 map taking four points src to four points dst, solved as 8 equations)
  const A=[],B=[];for(let i=0;i<4;i++){const[x,y]=src[i],[u,v]=dst[i];A.push([x,y,1,0,0,0,-u*x,-u*y]);B.push(u);A.push([0,0,0,x,y,1,-v*x,-v*y]);B.push(v);}
  const n=8;for(let c=0;c<n;c++){let p=c;for(let r=c+1;r<n;r++)if(Math.abs(A[r][c])>Math.abs(A[p][c]))p=r;[A[c],A[p]]=[A[p],A[c]];[B[c],B[p]]=[B[p],B[c]];
    for(let r=0;r<n;r++){if(r===c)continue;const f=A[r][c]/A[c][c];for(let k=c;k<n;k++)A[r][k]-=f*A[c][k];B[r]-=f*B[c];}}
  const h=B.map((b,i)=>b/A[i][i]);return[...h,1];}
async function lyStraighten(g){const ph=S.lyPhoto[g.id],W=+g.sw||12,H=+g.sh||12,img=new Image();img.src=ph.src;await img.decode();
  const c0=document.createElement('canvas');c0.width=ph.iw;c0.height=ph.ih;const x0=c0.getContext('2d');x0.drawImage(img,0,0);const sd=x0.getImageData(0,0,ph.iw,ph.ih).data;
  const ow=Math.round(W*SHEET_PPI),oh=Math.round(H*SHEET_PPI),Hm=homography([[0,0],[ow,0],[ow,oh],[0,oh]],ph.corners),c=document.createElement('canvas');c.width=ow;c.height=oh;const cx=c.getContext('2d'),od=cx.createImageData(ow,oh);
  for(let y=0;y<oh;y++)for(let x=0;x<ow;x++){const X=x+0.5,Y=y+0.5,w=Hm[6]*X+Hm[7]*Y+1,u=(Hm[0]*X+Hm[1]*Y+Hm[2])/w-0.5,v=(Hm[3]*X+Hm[4]*Y+Hm[5])/w-0.5;
    const u0=Math.max(0,Math.min(ph.iw-2,Math.floor(u))),v0=Math.max(0,Math.min(ph.ih-2,Math.floor(v))),fu=Math.max(0,Math.min(1,u-u0)),fv=Math.max(0,Math.min(1,v-v0)),o=4*(y*ow+x);
    for(let k=0;k<3;k++){const a=sd[4*(v0*ph.iw+u0)+k],b=sd[4*(v0*ph.iw+u0+1)+k],cc=sd[4*((v0+1)*ph.iw+u0)+k],d=sd[4*((v0+1)*ph.iw+u0+1)+k];od.data[o+k]=(a*(1-fu)+b*fu)*(1-fv)+(cc*(1-fu)+d*fu)*fv;}od.data[o+3]=255;}
  cx.putImageData(od,0,0);ph.sheet=c.toDataURL('image/jpeg',0.88);ph.W=W;ph.H=H;
  if(!ph.flaw||ph.fw!==Math.ceil(W*FLAW_PPI)){ph.fw=Math.ceil(W*FLAW_PPI);ph.fh=Math.ceil(H*FLAW_PPI);ph.flaw=new Uint8Array(ph.fw*ph.fh);ph.flawURL=null;}
  texSheet.delete(g.id);lyBump();}
function lyFlawURL(ph){const c=document.createElement('canvas');c.width=ph.fw;c.height=ph.fh;const x=c.getContext('2d'),d=x.createImageData(ph.fw,ph.fh);let any=false;
  for(let i=0;i<ph.flaw.length;i++)if(ph.flaw[i]){any=true;d.data[4*i]=220;d.data[4*i+1]=40;d.data[4*i+2]=40;d.data[4*i+3]=150;}x.putImageData(d,0,0);ph.flawURL=any?c.toDataURL():null;}
function lyEditorWire(){const E=S.lyEdit,g=S.pr.glass.find(x=>x.id===E.gid),ph=S.lyPhoto[E.gid];
  const V=$('layoutView'),fileIn=V.querySelector('input[data-ed="file"]');
  if(fileIn)fileIn.addEventListener('change',()=>{const f=fileIn.files&&fileIn.files[0];if(!f)return;const url=URL.createObjectURL(f),im=new Image();
    im.onload=()=>{const k=Math.min(1,2000/Math.max(im.width,im.height)),c=document.createElement('canvas');c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);c.getContext('2d').drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(url);
      const iw=c.width,ih=c.height;S.lyPhoto[g.id]={src:c.toDataURL('image/jpeg',0.9),iw,ih,corners:[[iw*0.1,ih*0.1],[iw*0.9,ih*0.1],[iw*0.9,ih*0.9],[iw*0.1,ih*0.9]]};E.step='corners';layoutRender();};
    im.onerror=()=>{URL.revokeObjectURL(url);$('note').textContent='That photo could not be opened. Try a JPG or PNG.';};im.src=url;});
  const svgPt=(svg,e)=>{const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;return p.matrixTransform(svg.getScreenCTM().inverse());};
  const cs=$('lyCorners');if(cs){let drag=null;cs.addEventListener('pointerdown',e=>{const d=e.target.closest('.ly-dot');if(!d)return;drag=+d.dataset.i;cs.setPointerCapture(e.pointerId);e.preventDefault();});
    cs.addEventListener('pointermove',e=>{if(drag==null)return;const q=svgPt(cs,e);ph.corners[drag]=[Math.max(0,Math.min(ph.iw,q.x)),Math.max(0,Math.min(ph.ih,q.y))];
      cs.querySelector(`.ly-dot[data-i="${drag}"]`).setAttribute('transform',`translate(${ph.corners[drag][0]},${ph.corners[drag][1]})`);cs.querySelector('.ly-quad').setAttribute('points',ph.corners.map(c=>c.join(',')).join(' '));});
    const end=()=>{drag=null;};cs.addEventListener('pointerup',end);cs.addEventListener('pointercancel',end);}
  const es=$('lySheetEd');if(es){let drag=null,paint=false;const W=+g.sw||12,H=+g.sh||12;
    const dab=q=>{const r=0.3*FLAW_PPI,cx=q.x*FLAW_PPI,cy=q.y*FLAW_PPI;for(let y=Math.max(0,Math.floor(cy-r));y<Math.min(ph.fh,Math.ceil(cy+r));y++)for(let x=Math.max(0,Math.floor(cx-r));x<Math.min(ph.fw,Math.ceil(cx+r));x++)if((x+0.5-cx)**2+(y+0.5-cy)**2<=r*r)ph.flaw[y*ph.fw+x]=1;
      const c=document.createElementNS('http://www.w3.org/2000/svg','circle');c.setAttribute('cx',q.x);c.setAttribute('cy',q.y);c.setAttribute('r',0.3);c.setAttribute('class','ly-dab');es.appendChild(c);};
    es.addEventListener('pointerdown',e=>{const q=svgPt(es,e);es.setPointerCapture(e.pointerId);e.preventDefault();
      if(E.flaw){paint=true;dab(q);return;}
      const gp=e.target.closest('.ly-epc');if(!gp){E.sel=null;layoutRender();return;}
      const n=+gp.dataset.n,G=S.layPlan.glasses.find(G=>G.g.id===g.id),pc=G.sheets[0].pieces.find(x=>x.p.n===n);E.sel=n;drag={n,gp,q0:q,pc,dx:0,dy:0};gp.classList.add('sel');});
    es.addEventListener('pointermove',e=>{const q=svgPt(es,e);if(paint){dab(q);return;}if(!drag)return;drag.dx=q.x-drag.q0.x;drag.dy=q.y-drag.q0.y;drag.gp.setAttribute('transform',`translate(${drag.dx},${drag.dy})`);});
    const end=()=>{if(paint){paint=false;lyFlawURL(ph);lyBump();layoutRender();return;}if(!drag)return;const d=drag;drag=null;
      if(Math.hypot(d.dx,d.dy)<0.02){layoutRender();return;}
      // (kept where it was dropped, as long as it stays on the sheet)
      const bb=bbox(d.pc.loops.flat());const dx=Math.max(-bb.x0,Math.min(W-bb.x1,d.dx)),dy=Math.max(-bb.y0,Math.min(H-bb.y1,d.dy));
      (S.lyManual[g.id]=S.lyManual[g.id]||{})[d.n]={a:d.pc.a||0,ox:(d.pc.ox||0)+dx,oy:(d.pc.oy||0)+dy};lyBump();layoutRender();};
    es.addEventListener('pointerup',end);es.addEventListener('pointercancel',end);}
  V.querySelectorAll('[data-ed]').forEach(b=>{if(b.tagName!=='BUTTON')return;b.addEventListener('click',async()=>{const k=b.dataset.ed,man=S.lyManual[g.id]=S.lyManual[g.id]||{};
    if(k==='close'){S.lyEdit=null;layoutRender();return;}
    if(k==='straighten'){b.disabled=true;b.textContent='Straightening…';await new Promise(r=>setTimeout(r,20));await lyStraighten(g);E.step='sheet';layoutRender();return;}
    if(k==='corners'){E.step='corners';layoutRender();return;}
    if(k==='flaw'){E.flaw=!E.flaw;layoutRender();return;}
    if(k==='clearflaw'){if(ph.flaw)ph.flaw.fill(0);ph.flawURL=null;lyBump();layoutRender();return;}
    if(k==='remove'){delete S.lyPhoto[g.id];delete S.lyManual[g.id];texSheet.delete(g.id);S.lyEdit=null;lyBump();layoutRender();return;}
    if(k==='freeall'){S.lyManual[g.id]={};lyBump();layoutRender();return;}
    if(k==='free'&&E.sel){delete man[E.sel];lyBump();layoutRender();return;}
    if(k==='turn'&&E.sel){const G=S.layPlan.glasses.find(G=>G.g.id===g.id),pc=G&&G.sheets[0].pieces.find(x=>x.p.n===E.sel);if(!pc)return;
      // (turned about its own middle, so it stays where it is)
      const da=g.grain?Math.PI:Math.PI/8,bb=bbox(pc.loops.flat()),cx=(bb.x0+bb.x1)/2,cy=(bb.y0+bb.y1)/2,a=(pc.a||0)+da;
      const base=pc.p.loops,ob=bbox(rotPts(base.flat(),a)),c2=[(ob.x0+ob.x1)/2,(ob.y0+ob.y1)/2];man[E.sel]={a,ox:cx-c2[0],oy:cy-c2[1]};lyBump();layoutRender();}});});}
function layoutProjectData(){const ph={};for(const[k,v]of Object.entries(S.lyPhoto))if(v&&v.src)ph[k]={src:v.src,iw:v.iw,ih:v.ih,corners:v.corners,sheet:v.sheet||null,W:v.W,H:v.H,fw:v.fw,fh:v.fh,flaw:v.flaw?Array.from(v.flaw).join(''):null};return{photos:ph,manual:S.lyManual};}
function layoutProjectLoad(L){S.lyPhoto={};S.lyManual={};if(!L||typeof L!=='object')return;
  for(const[k,v]of Object.entries(L.photos||{})){if(!/^[\w-]{1,40}$/.test(k)||!v||typeof v.src!=='string'||!/^data:image\/(jpeg|png);base64,/.test(v.src))continue;
    const ph={src:v.src,iw:+v.iw||1,ih:+v.ih||1,corners:Array.isArray(v.corners)&&v.corners.length===4?v.corners.map(c=>[+c[0]||0,+c[1]||0]):[[0,0],[1,0],[1,1],[0,1]]};
    if(typeof v.sheet==='string'&&/^data:image\/(jpeg|png);base64,/.test(v.sheet)){ph.sheet=v.sheet;ph.W=+v.W;ph.H=+v.H;ph.fw=+v.fw||0;ph.fh=+v.fh||0;ph.flaw=new Uint8Array(ph.fw*ph.fh);
      if(typeof v.flaw==='string'&&v.flaw.length===ph.flaw.length)for(let i=0;i<ph.flaw.length;i++)ph.flaw[i]=v.flaw.charCodeAt(i)===49?1:0;lyFlawURL(ph);}
    S.lyPhoto[k]=ph;}
  for(const[k,v]of Object.entries(L.manual||{})){if(!/^[\w-]{1,40}$/.test(k)||!v||typeof v!=='object')continue;const m={};for(const[n,t]of Object.entries(v))if(t&&isFinite(t.a)&&isFinite(t.ox)&&isFinite(t.oy))m[+n]={a:+t.a,ox:+t.ox,oy:+t.oy};S.lyManual[k]=m;}
  lyBump();}
// (the preview's glass for a piece cut from the photographed sheet: the photo itself, turned and moved so the bit
// under the piece on the sheet is the bit that shows in the panel)
const texSheet=new Map();
function sheetTexFor(p){const g=p.g&&S.pr.glass.find(x=>x.id===p.g),ph=g&&S.lyPhoto[g.id];if(!ph||!ph.sheet||!S.layPlan)return null;
  const G=S.layPlan.glasses.find(G=>G.g.id===g.id),q=G&&G.sheets[0]&&G.sheets[0].photo&&G.sheets[0].pieces.find(x=>x.p===p);if(!q||q.a==null)return null;return{ph,q,W:ph.W,H:ph.H};}
