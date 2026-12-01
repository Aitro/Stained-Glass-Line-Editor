// Rounded corners where lines meet: kept from the drawing (Keep rounded corners where lines meet).
// -----------------------------------------------------------------------------------------------
// Where lines meet, many drawings round each inside corner a little (the glass piece's corner is rounded, which
// is kinder to cut and to foil). The new lines meet sharp, so each corner between two lines at a joint is
// measured in the drawing: the ink reaches further into the corner, along the line halving it, than a sharp
// corner's would. From how much further, the corner's roundness (a circle touching both lines' edges) is worked
// out, and the same rounding is drawn in at the new line width: a filled corner, its edge a smooth arc.
// Strokes are lists of [y, x] in work pixels; dmap is the drawing's distance to paper (0 on paper).
function findFillets(strokes,dmap,W,H,hs,hn){const out=[],tol=Math.max(2,1.6*hn,1.3*hs),L=Math.max(3*hs,4);
  const ink=(y,x)=>{const xi=Math.round(x),yi=Math.round(y);if(xi<0||yi<0||xi>=W||yi>=H)return false;return dmap[yi*W+xi]>0.35;};
  // a point along a stroke, a distance d on from index i going one way (dir +1 / -1)
  const along=(S,i,dir,d)=>{let acc=0,j=i;while(j+dir>=0&&j+dir<S.length){const a=S[j],b=S[j+dir],l=Math.hypot(b[0]-a[0],b[1]-a[1]);if(acc+l>=d){const f=(d-acc)/(l||1);return[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];}acc+=l;j+=dir;}return S[j];};
  const bb=strokes.map(S=>{let y0=1e9,x0=1e9,y1=-1e9,x1=-1e9;for(const[y,x]of S){if(y<y0)y0=y;if(x<x0)x0=x;if(y>y1)y1=y;if(x>x1)x1=x;}return[y0-tol,x0-tol,y1+tol,x1+tol];});
  const nearest=(p,s)=>{const S=strokes[s],b=bb[s];if(p[0]<b[0]||p[0]>b[2]||p[1]<b[1]||p[1]>b[3])return null;let best=null;
    for(let k=0;k+1<S.length;k++){const a=S[k],c=S[k+1],ey=c[0]-a[0],ex=c[1]-a[1],l2=ey*ey+ex*ex;let t=l2>1e-9?((p[0]-a[0])*ey+(p[1]-a[1])*ex)/l2:0;t=Math.max(0,Math.min(1,t));
      const q=[a[0]+t*ey,a[1]+t*ex],d=Math.hypot(q[0]-p[0],q[1]-p[1]);if(!best||d<best.d)best={d,k,t,q};}return best;};
  // the joints: stroke ends lying on another stroke, or near another stroke's end; ends close together are one joint
  const ends=[];strokes.forEach((S,s)=>{if(S.length<2)return;const closed=Math.hypot(S[0][0]-S[S.length-1][0],S[0][1]-S[S.length-1][1])<0.5;if(closed)return;ends.push({s,i:0,dir:1,p:S[0]},{s,i:S.length-1,dir:-1,p:S[S.length-1]});});
  const used=new Uint8Array(ends.length),groups=[];
  for(let a=0;a<ends.length;a++){if(used[a])continue;const g=[ends[a]];used[a]=1;for(let b=a+1;b<ends.length;b++)if(!used[b]&&Math.hypot(ends[b].p[0]-ends[a].p[0],ends[b].p[1]-ends[a].p[1])<tol){g.push(ends[b]);used[b]=1;}groups.push(g);}
  for(const g of groups){const mine=new Set(g.map(e=>e.s));let C=[g.reduce((t,e)=>t+e.p[0],0)/g.length,g.reduce((t,e)=>t+e.p[1],0)/g.length];
    // (each arm: its line, from two points along it, and the drawing's half-width there)
    const hd=q=>{const xi=Math.round(q[1]),yi=Math.round(q[0]);return xi>=0&&yi>=0&&xi<W&&yi<H?Math.max(0.5,dmap[yi*W+xi]-0.5):hs;};
    const arm=(S,i,dir)=>{const p1=along(S,i,dir,0.7*L),p2=along(S,i,dir,1.5*L),poly=[];let acc=0;
      for(let j=i;j>=0&&j<S.length;j+=dir){if(poly.length){const q=poly[poly.length-1];acc+=Math.hypot(S[j][0]-q[0],S[j][1]-q[1]);}poly.push(S[j]);if(acc>10*L)break;}
      return{p1,p2,poly,ang:Math.atan2(p1[0]-C[0],p1[1]-C[1]),h:hd(p2)};};
    const arms=g.map(e=>arm(strokes[e.s],e.i,e.dir));
    // (a line running on through the joint: two arms, one each way; the joint sits on it)
    for(let s=0;s<strokes.length;s++){if(mine.has(s))continue;const n=nearest(C,s);if(!n||n.d>tol)continue;const S=strokes[s];
      if(n.k===0&&n.t<0.05||n.k===S.length-2&&n.t>0.95)continue;C=n.q;
      const S2=S.slice(0,n.k+1).concat([C],S.slice(n.k+1)),ci=n.k+1;arms.push(arm(S2,ci,-1),arm(S2,ci,1));}
    if(arms.length<2||(g.length<2&&arms.length<3))continue;
    arms.sort((a,b)=>a.ang-b.ang);
    for(let k=0;k<arms.length;k++){const A1=arms[k],A2=arms[(k+1)%arms.length],a1=A1.ang,a2=k+1<arms.length?A2.ang:A2.ang+2*Math.PI,th=a2-a1;
      if(th<20*Math.PI/180||th>155*Math.PI/180)continue;
      const bi=(a1+a2)/2,by=Math.sin(bi),bx=Math.cos(bi),sh=Math.sin(th/2);
      // (the corner's own point: where the two arms' lines cross, not where the trace happened to join them)
      let P0=C;{const d1=[A1.p2[0]-A1.p1[0],A1.p2[1]-A1.p1[1]],d2=[A2.p2[0]-A2.p1[0],A2.p2[1]-A2.p1[1]],den=d1[1]*d2[0]-d1[0]*d2[1];
        if(Math.abs(den)>1e-6){const t=((A2.p1[1]-A1.p1[1])*d2[0]-(A2.p1[0]-A1.p1[0])*d2[1])/den,X=[A1.p1[0]+d1[0]*t,A1.p1[1]+d1[1]*t];if(Math.hypot(X[0]-C[0],X[1]-C[1])<1.5*tol)P0=X;}}
      // (how far the drawing's ink reaches into the corner, against a sharp corner's reach with these lines' widths)
      const hl=Math.max(A1.h,A2.h);let e=0;for(let d=0;d<14*hl;d+=0.25){if(!ink(P0[0]+by*d,P0[1]+bx*d))break;e=d;}
      const e0=hl/sh,r=(e-e0)/(1/sh-1);if(!(r>=0.6*hl)||r>4*hl)continue;
      // (a real rounding is round: either side of the halving line the ink also reaches past a sharp corner's
      // edge. A blob of ink, or a joint drawn a little off, does not)
      let round=true;for(const f of[-0.12,0.12]){const be=th/2+f*th,dir=a1+be,dy=Math.sin(dir),dx=Math.cos(dir),sharp=hl/Math.min(Math.sin(be),Math.sin(th-be));
        let ee=0;for(let d=0;d<14*hl;d+=0.25){if(!ink(P0[0]+dy*d,P0[1]+dx*d))break;ee=d;}if(ee<sharp+0.1*hl){round=false;break;}}
      if(!round)continue;
      // the rounded corner at the new width, fitted to the new lines themselves (which may curve): the circle's
      // centre is walked out from the corner, keeping level between the two lines, until it is the radius plus the
      // new half-width from both; it touches each line's inside edge there
      const near=(P,X)=>{let b=null;for(let q=0;q+1<P.length;q++){const a=P[q],c=P[q+1],ey=c[0]-a[0],ex=c[1]-a[1],l2=ey*ey+ex*ex;let t=l2>1e-9?((X[0]-a[0])*ey+(X[1]-a[1])*ex)/l2:0;t=Math.max(0,Math.min(1,t));
        const Q=[a[0]+t*ey,a[1]+t*ex],d=Math.hypot(Q[0]-X[0],Q[1]-X[1]);if(!b||d<b.d)b={d,k:q,Q,end:q+2>=P.length&&t>0.999};}return b;};
      const R=r+hn;let X=[P0[0]+by*hn/sh,P0[1]+bx*hn/sh],n1=null,n2=null,ok=false;
      for(let it=0;it<4000;it++){n1=near(A1.poly,X);n2=near(A2.poly,X);if(!n1||!n2||n1.end||n2.end)break;
        if(Math.min(n1.d,n2.d)>=R){ok=Math.abs(n1.d-n2.d)<0.6;break;}
        const u1=[(X[0]-n1.Q[0])/(n1.d||1),(X[1]-n1.Q[1])/(n1.d||1)],u2=[(X[0]-n2.Q[0])/(n2.d||1),(X[1]-n2.Q[1])/(n2.d||1)];
        let v=[u1[0]+u2[0],u1[1]+u2[1]];const vl=Math.hypot(v[0],v[1]);if(vl<1e-6)break;v=[v[0]/vl,v[1]/vl];
        X=[X[0]+v[0]*0.2,X[1]+v[1]*0.2];if(n1.d<n2.d-0.2)X=[X[0]+u1[0]*0.1,X[1]+u1[1]*0.1];else if(n2.d<n1.d-0.2)X=[X[0]+u2[0]*0.1,X[1]+u2[1]*0.1];}
      if(!ok)continue;
      const T1=[n1.Q[0]+(X[0]-n1.Q[0])*hn/n1.d,n1.Q[1]+(X[1]-n1.Q[1])*hn/n1.d],T2=[n2.Q[0]+(X[0]-n2.Q[0])*hn/n2.d,n2.Q[1]+(X[1]-n2.Q[1])*hn/n2.d];
      const s1=Math.atan2(T1[0]-X[0],T1[1]-X[1]),s2=Math.atan2(T2[0]-X[0],T2[1]-X[1]);
      // (the short way round, the side facing the corner)
      let sw=s2-s1;while(sw>Math.PI)sw-=2*Math.PI;while(sw<-Math.PI)sw+=2*Math.PI;
      const rr=(n1.d+n2.d)/2-hn,N=Math.max(6,Math.ceil(Math.abs(sw)*rr/1.5)),arc=[],cur=[];
      for(let i=0;i<=N;i++){const t=s1+sw*i/N,u=[Math.sin(t),Math.cos(t)];arc.push([X[0]+u[0]*rr,X[1]+u[1]*rr]);cur.push([X[0]+u[0]*(rr+hn),X[1]+u[1]*(rr+hn)]);}
      // (filled from the joint out along each line's centre to where the circle touches, round the arc, and back)
      const leg=(P,n)=>P.slice(0,n.k+1).concat([n.Q]);
      out.push({fill:[...leg(A1.poly,n1),T1,...arc,T2,...leg(A2.poly,n2).reverse()],curve:cur});}}
  return out;}
