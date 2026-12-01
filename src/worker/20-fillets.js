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
    const arm=(S,i,dir)=>{const p1=along(S,i,dir,0.7*L),p2=along(S,i,dir,1.5*L);return{p1,p2,ang:Math.atan2(p1[0]-C[0],p1[1]-C[1]),h:hd(p2)};};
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
      const e0=hl/sh,r=(e-e0)/(1/sh-1);if(!(r>=0.6*hl)||r>10*hl)continue;
      // the rounded corner at the new width: the corner point of the two lines' inside edges, where the circle
      // touches each edge, and the arc between
      const A=[P0[0]+by*hn/sh,P0[1]+bx*hn/sh],tn=r/Math.tan(th/2),Cc=[A[0]+by*r/sh,A[1]+bx*r/sh];
      const T1=[A[0]+Math.sin(a1)*tn,A[1]+Math.cos(a1)*tn],T2=[A[0]+Math.sin(a2)*tn,A[1]+Math.cos(a2)*tn];
      const s1=Math.atan2(T1[0]-Cc[0],T1[1]-Cc[1]);let s2=Math.atan2(T2[0]-Cc[0],T2[1]-Cc[1]);
      // (the short way round, the side facing the corner)
      let sw=s2-s1;while(sw>Math.PI)sw-=2*Math.PI;while(sw<-Math.PI)sw+=2*Math.PI;
      const N=Math.max(6,Math.ceil(Math.abs(sw)*r/1.5)),arc=[],cur=[];
      for(let i=0;i<=N;i++){const t=s1+sw*i/N,u=[Math.sin(t),Math.cos(t)];arc.push([Cc[0]+u[0]*r,Cc[1]+u[1]*r]);cur.push([Cc[0]+u[0]*(r+hn),Cc[1]+u[1]*(r+hn)]);}
      out.push({fill:[P0,...arc],curve:cur});}}
  return out;}
