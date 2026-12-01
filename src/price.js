// ---- Price tab: what a panel costs to make, and what to sell it for ----
// The pieces are the same white pieces the cut file uses: each one's glass area (out to the middle of the lead), the
// length of its edge (the foil that wraps it), the seams between pieces and the outside of the border are measured
// from the finished lines. Each piece is given one of your glasses, by clicking it or by the colours in your own
// picture; the price list (glass, foil, solder, came and anything else you use) and your rates are kept in this
// browser between visits, and go in the project file with the glass each piece was given.
const PRICE_DEF={method:'foil',minPer:10,setupMin:60,rate:15,countTime:true,waste:20,overhead:15,profit:15,untagged:18,
  glass:[],foil:[{id:'f1',name:'7/32" copper foil',yd:36,price:12.99}],defFoil:'f1',overlap:10,
  solderLb:1,solderPrice:33.99,ozFt:0.22,sides:2,ozJoint:0.05,
  cameHft:6,cameHprice:6.95,cameUft:6,cameUprice:5.95,cameWaste:10,
  extras:[{id:'x1',name:'Flux',price:1,per:'panel',use:'both'},{id:'x2',name:'Patina',price:1,per:'panel',use:'both'},
    {id:'x3',name:'Cleaner',price:0.5,per:'panel',use:'both'},{id:'x4',name:'Cement and whiting',price:2,per:'panel',use:'came'}],
  sqftRate:50,pieceRate:4,nums:true,beadSet:true,layGap:0.25,layEdge:0.25};
const PRICE_KEY='lll-price';
function priceLoadSettings(){let v=null;try{v=JSON.parse(localStorage.getItem(PRICE_KEY)||'null');}catch(e){}
  const o=JSON.parse(JSON.stringify(PRICE_DEF));if(v&&typeof v==='object')for(const k in o)if(k in v&&typeof v[k]===typeof o[k]&&(Array.isArray(o[k])===Array.isArray(v[k])))o[k]=v[k];
  for(const k of['glass','foil','extras'])o[k]=o[k].map(cleanItem).filter(Boolean);
  if(v&&!v.beadSet&&v.ozFt===0.16){o.ozFt=0.22;}o.beadSet=true;   // (the old ordinary-bead default becomes a raised bead)
  return o;}
// (an item from this browser or a project file: only plain ids, a real colour, numbers that are numbers)
function cleanItem(it){if(!it||typeof it!=='object'||typeof it.id!=='string'||!/^[\w-]{1,40}$/.test(it.id))return null;const o={id:it.id,name:String(it.name==null?'':it.name).slice(0,80)};
  if('color'in it||'sw'in it){o.color=/^#[0-9a-f]{6}$/i.test(it.color)?it.color:'#8fb3d9';o.sw=Math.max(0,+it.sw||12);o.sh=Math.max(0,+it.sh||12);o.grain=!!it.grain;o.rough=!!it.rough;if(typeof it.tex==='string'&&/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(it.tex)&&it.tex.length<600000)o.tex=it.tex;if(['strips','pairs','tight'].includes(it.lay))o.lay=it.lay;}
  if('yd'in it)o.yd=Math.max(0,+it.yd||36);o.price=Math.max(0,+it.price||0);
  if('per'in it){o.per=['panel','piece','inch'].includes(it.per)?it.per:'panel';o.use=['both','foil','came'].includes(it.use)?it.use:'both';}return o;}
function priceSaveSettings(){try{localStorage.setItem(PRICE_KEY,JSON.stringify(S.pr));}catch(e){}}
S.pr=priceLoadSettings();S.prTags=[];S.prRun=0;S.prM=null;S.priceOn=false;S.prBrush={kind:'glass',id:null};
const newId=p=>p+Date.now().toString(36)+Math.floor(Math.random()*1e4).toString(36);
const money=v=>'$'+(Math.round(v*100)/100).toFixed(2);
const num=(v,d)=>(+v).toFixed(d);
const escH=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

// (a piece's glass is kept as a spot inside it, in the source picture's own pixels, like the fixes: it stays with
// the piece when the size, the line width or other lines change)
function tagKey(){return S.fixKey?'lll-tags:'+S.fixKey.replace(/^lll-fixes:/,''):null;}
function priceLoadTags(){S.prTags=[];S.prUndo=[];
  // (a new pattern: the pieces measured for the last one are gone)
  if(S.prM&&S.prM.url!==S.resultURL){S.prM=null;S.prRun++;if(S.priceOn){$('priceLayer').innerHTML='';$('pricePanel').innerHTML='<p class="pp-wait">Make the lines first: on the Pattern tab, press Level lines or Change width only. The pieces are measured from the finished lines.</p>';}}const k=tagKey();try{const v=JSON.parse(k&&localStorage.getItem(k)||'[]');if(Array.isArray(v))S.prTags=v.filter(t=>t&&isFinite(t.sx)&&isFinite(t.sy));}catch(e){}
  if(S.prM)priceApplyTags();}
function priceSaveTags(){const k=tagKey();try{if(k)localStorage.setItem(k,JSON.stringify(S.prTags));}catch(e){}}
function srcToPage(sx,sy){return pageGeom().map(...outPos(...srcToWork(sx,sy)));}
function pageToSrc(px,py){return workToSrc(...pageToWorkInternal(px,py));}
function priceProjectData(){return{settings:S.pr,tags:S.prTags,layout:layoutProjectData()};}
function priceProjectLoad(P){if(!P||typeof P!=='object')return;
  // (the project's glass, foil and other materials are added to your list where they are missing; your own
  // prices and rates stay as they are)
  const s=P.settings||{};for(const k of['glass','foil','extras'])if(Array.isArray(s[k]))for(const raw of s[k]){const it=cleanItem(raw);if(it&&!S.pr[k].some(x=>x.id===it.id))S.pr[k].push(it);}
  layoutProjectLoad(P.layout);
  priceSaveSettings();S.prTags=Array.isArray(P.tags)?P.tags.filter(t=>t&&isFinite(t.sx)&&isFinite(t.sy)):[];priceSaveTags();
  if(S.prM)priceApplyTags();if(S.priceOn){priceRail();priceBar();}}

// ---- measuring the pieces ----
function loopLen(L){let s=0;for(let i=0;i<L.length;i++){const a=L[i],b=L[(i+1)%L.length];s+=Math.hypot(b[0]-a[0],b[1]-a[1]);}return s;}
function loopArea(L){let s=0;for(let i=0;i<L.length;i++){const a=L[i],b=L[(i+1)%L.length];s+=a[0]*b[1]-b[0]*a[1];}return Math.abs(s)/2;}
async function priceMeasure(){if(!S.resultURL||!S.strokes||!S.go)return;const url=S.resultURL;if(S.prM&&S.prM.url===url){priceDraw();priceRenderPanel();return;}
  const id=++S.prRun;$('pricePanel').innerHTML='<p class="pp-wait">Measuring the pieces…</p>';
  const c=await cutLoops(true,url);if(id!==S.prRun||url!==S.resultURL)return;
  const{lab,GW,GH,ppi,outside,area}=c,lw=widthIn();
  // (the spot deepest inside each piece: where its number goes and where its glass is remembered)
  const D=new Float32Array(GW*GH);for(let i=0;i<GW*GH;i++)D[i]=lab[i]>=0&&lab[i]!==outside?1e9:0;
  for(let y=1;y<GH-1;y++)for(let x=1;x<GW-1;x++){const i=y*GW+x;if(!D[i])continue;D[i]=Math.min(D[i],D[i-1]+1,D[i-GW]+1,D[i-GW-1]+1.4142,D[i-GW+1]+1.4142);}
  for(let y=GH-2;y>0;y--)for(let x=GW-2;x>0;x--){const i=y*GW+x;if(!D[i])continue;D[i]=Math.min(D[i],D[i+1]+1,D[i+GW]+1,D[i+GW+1]+1.4142,D[i+GW-1]+1.4142);}
  const deep=new Float32Array(area.length),at=new Int32Array(area.length).fill(-1);
  for(let i=0;i<GW*GH;i++){const l=lab[i];if(l>=0&&D[i]>deep[l]){deep[l]=D[i];at[l]=i;}}
  const by=new Map();c.loops.forEach((L,i)=>{const o=c.owners[i];(by.get(o)||by.set(o,[]).get(o)).push(L);});
  const pieces=[];for(const[o,Ls]of by){if(at[o]<0)continue;const per=Ls.reduce((s,L)=>s+loopLen(L),0),white=area[o]/(ppi*ppi);
    pieces.push({l:o,white,area:white+per*lw/2,perim:per,ip:[((at[o]%GW)-0.5)/ppi*OUT_PPI,(((at[o]/GW)|0)-0.5)/ppi*OUT_PPI],loops:Ls,g:null,f:null});}
  // (numbered in rows from the top, left to right)
  const band=0.6*OUT_PPI;pieces.sort((a,b)=>Math.floor(a.ip[1]/band)-Math.floor(b.ip[1]/band)||a.ip[0]-b.ip[0]);pieces.forEach((p,i)=>p.n=i+1);
  // (the panel: the outside edge of the border; the seams: every piece edge not on the border, counted once)
  const outer=c.outsideLoops.reduce((b,L)=>{const a=loopArea(L);return a>b.a?{L,a}:b;},{L:null,a:0});
  const border=outer.L?loopLen(outer.L):0,sumPer=pieces.reduce((s,p)=>s+p.perim,0);
  const byL=new Map(pieces.map(p=>[p.l,p]));
  S.prM={url,pieces,byL,lab,GW,GH,ppi,outside,border,interior:Math.max(0,(sumPer-border)/2),panelArea:outer.a,joints:countJoints(),lw};
  priceColours(D);priceApplyTags();priceDraw();priceRenderPanel();}
// (joints, where came strips meet and are soldered: the places where a line ends on another line, ends close
// together counted once. Read from the lines themselves, so it is the same whichever way they were made)
function countJoints(){const P=S.strokes,o=S.offs;if(!P||!o)return 0;const geo=pageGeom(),tol=Math.max(6,2*widthIn()*OUT_PPI),lines=[];
  for(let s=0;s+1<o.length;s++){if(o[s+1]-o[s]<2)continue;const L=[];let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(let j=o[s];j<o[s+1];j++){const q=geo.map(P[2*j],P[2*j+1]);L.push(q);x0=Math.min(x0,q[0]);y0=Math.min(y0,q[1]);x1=Math.max(x1,q[0]);y1=Math.max(y1,q[1]);}lines.push({L,b:[x0-tol,y0-tol,x1+tol,y1+tol]});}
  const near=(p,ln)=>{const L=ln.L;if(p[0]<ln.b[0]||p[0]>ln.b[2]||p[1]<ln.b[1]||p[1]>ln.b[3])return false;for(let k=0;k+1<L.length;k++){const a=L[k],b=L[k+1],ex=b[0]-a[0],ey=b[1]-a[1],l2=ex*ex+ey*ey;
      let t=l2>1e-9?((p[0]-a[0])*ex+(p[1]-a[1])*ey)/l2:0;t=Math.max(0,Math.min(1,t));if(Math.hypot(a[0]+t*ex-p[0],a[1]+t*ey-p[1])<tol)return true;}return false;};
  const pts=[];lines.forEach((ln,i)=>{const L=ln.L,a=L[0],b=L[L.length-1];if(Math.hypot(a[0]-b[0],a[1]-b[1])<tol)return;
    for(const p of[a,b])if(lines.some((m,k)=>k!==i&&near(p,m)))pts.push(p);});
  const used=new Uint8Array(pts.length);let n=0;for(let i=0;i<pts.length;i++){if(used[i])continue;n++;const st=[i];used[i]=1;
    while(st.length){const a=pts[st.pop()];for(let j=0;j<pts.length;j++)if(!used[j]&&Math.hypot(pts[j][0]-a[0],pts[j][1]-a[1])<2*tol){used[j]=1;st.push(j);}}}
  return n;}
// (each piece's colour in your own picture, away from its edges; pieces of about the same colour form a group)
function priceColours(D){const M=S.prM,src=S.srcRaw&&S.src&&S.srcRaw.width===S.src.width&&S.srcRaw.height===S.src.height?S.srcRaw:S.src;if(!src||!S.crop)return;
  const geo=pageGeom(),f=M.ppi/OUT_PPI,c=document.createElement('canvas');c.width=M.GW;c.height=M.GH;const g=c.getContext('2d',{willReadFrequently:true});
  g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.setTransform(f,0,0,f,1,1);const cr=S.crop;
  if(S.rot){const q=geo.map(S.work.w/2,S.work.h/2);g.translate(q[0],q[1]);g.rotate(-S.rot*Math.PI/180);g.translate(-q[0],-q[1]);}
  g.drawImage(src,cr.x,cr.y,cr.w,cr.h,geo.m,geo.m,geo.pw-2*geo.m,geo.ph-2*geo.m);
  // (the middle value of each colour, not the average: the dark of a line's edge or a speck of texture does not pull it)
  const d=g.getImageData(0,0,c.width,c.height).data,hist=new Map(),edge=Math.max(2,0.04*M.ppi);
  const addPx=(l,i)=>{let H=hist.get(l);if(!H)hist.set(l,H=new Uint32Array(769));H[d[4*i]]++;H[256+d[4*i+1]]++;H[512+d[4*i+2]]++;H[768]++;};
  for(let i=0;i<M.GW*M.GH;i++){const l=M.lab[i];if(l<0||D[i]<edge||!M.byL.has(l))continue;addPx(l,i);}
  // (a piece too thin to have any inside left: its colour is read from all of it)
  const thin=new Set();for(const l of M.byL.keys()){const H=hist.get(l);if(!H||H[768]<=8){thin.add(l);hist.delete(l);}}
  if(thin.size)for(let i=0;i<M.GW*M.GH;i++){const l=M.lab[i];if(l>=0&&thin.has(l))addPx(l,i);}
  const med=(H,o)=>{let k=H[768]/2,s=0;for(let v=0;v<256;v++){s+=H[o+v];if(s>=k)return v;}return 255;};
  for(const p of M.pieces){const H=hist.get(p.l);p.col=H&&H[768]?[med(H,0),med(H,256),med(H,512)]:[255,255,255];}
  const groups=[],dist=(a,b)=>{const r=(a[0]+b[0])/2,dr=a[0]-b[0],dg=a[1]-b[1],db=a[2]-b[2];return Math.sqrt((2+r/256)*dr*dr+4*dg*dg+(2+(255-r)/256)*db*db);};
  for(const p of[...M.pieces].sort((a,b)=>b.area-a.area)){let best=null,bd=60;for(const G of groups){const dd=dist(G.col,p.col);if(dd<bd){bd=dd;best=G;}}
    if(!best){best={col:p.col.slice(),w:0,pieces:[]};groups.push(best);}
    best.col=best.col.map((v,k)=>(v*best.w+p.col[k]*p.area)/(best.w+p.area));best.w+=p.area;best.pieces.push(p);}
  M.groups=groups.sort((a,b)=>b.w-a.w);}
const hex=c=>'#'+c.map(v=>Math.round(Math.max(0,Math.min(255,v))).toString(16).padStart(2,'0')).join('');
function priceApplyTags(){const M=S.prM;if(!M)return;for(const p of M.pieces){p.g=null;p.f=null;p.tag=null;}
  for(const t of S.prTags){const q=srcToPage(t.sx,t.sy),p=pieceAt(q[0],q[1],2);if(!p)continue;if(t.g)p.g=t.g;if(t.f)p.f=t.f;p.tag=t;}}
function pieceAt(px,py,reach){const M=S.prM;if(!M)return null;const gx=Math.round(px/OUT_PPI*M.ppi+1),gy=Math.round(py/OUT_PPI*M.ppi+1);
  for(let r=0;r<=reach;r++)for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){if(Math.max(Math.abs(dx),Math.abs(dy))!==r)continue;const x=gx+dx,y=gy+dy;if(x<0||y<0||x>=M.GW||y>=M.GH)continue;
    const p=M.byL.get(M.lab[y*M.GW+x]);if(p)return p;}return null;}
// (give a piece a glass or a foil; null takes it off)
function priceSet(p,kind,id){if(!p)return false;const cur=kind==='glass'?p.g:p.f;if(cur===id)return false;
  let t=p.tag;if(!t){const s=pageToSrc(p.ip[0],p.ip[1]);t={sx:s[0],sy:s[1]};S.prTags.push(t);p.tag=t;}
  if(kind==='glass'){p.g=id;if(id)t.g=id;else delete t.g;}else{p.f=id;if(id)t.f=id;else delete t.f;}
  if(!t.g&&!t.f){S.prTags=S.prTags.filter(x=>x!==t);p.tag=null;}return true;}

// ---- adding it up ----
function priceCalc(){const M=S.prM,P=S.pr;if(!M)return null;const came=P.method==='came',W=1+(+P.waste||0)/100,n=M.pieces.length;
  const G=new Map(P.glass.map(g=>[g.id,g])),F=new Map(P.foil.map(f=>[f.id,f])),rows=[];
  const glass=new Map();let untag=0,untagArea=0;
  for(const p of M.pieces){const g=G.get(p.g);if(g){const r=glass.get(g.id)||glass.set(g.id,{g,n:0,area:0}).get(g.id);r.n++;r.area+=p.area;}else{untag++;untagArea+=p.area;}}
  const glassRows=[...glass.values()].map(r=>{const sheet=Math.max(1e-6,(+r.g.sw||12)*(+r.g.sh||12)),need=r.area*W;return Object.assign(r,{need,sheets:need/sheet,cost:need*(+r.g.price||0)/sheet,sqft:(+r.g.price||0)/sheet*144});});
  if(untag)glassRows.push({g:null,n:untag,area:untagArea,need:untagArea*W,sheets:null,cost:untagArea*W*(+P.untagged||0)/144,sqft:+P.untagged||0});
  const glassCost=glassRows.reduce((s,r)=>s+r.cost,0);rows.push({k:'Glass',d:num(M.pieces.reduce((s,p)=>s+p.area,0),1)+' sq in + '+(+P.waste||0)+'% waste'+(untag?' ('+untag+' piece'+(untag>1?'s':'')+' with no glass yet, at '+money(+P.untagged||0)+'/sq ft)':''),c:glassCost});
  const ozPrice=(+P.solderPrice||0)/Math.max(1e-6,(+P.solderLb||1)*16),sides=+P.sides||2;
  const foilRows=[];
  if(!came){const use=new Map();for(const p of M.pieces){const f=F.get(p.f)||F.get(P.defFoil)||P.foil[0];if(!f)continue;const u=use.get(f.id)||use.set(f.id,{f,n:0,len:0}).get(f.id);u.n++;u.len+=p.perim*(1+(+P.overlap||0)/100);}
    for(const u of use.values()){u.cost=u.len*(+u.f.price||0)/Math.max(1e-6,(+u.f.yd||36)*36);foilRows.push(u);
      rows.push({k:'Foil: '+u.f.name,d:num(u.len,0)+' in of piece edges + '+(+P.overlap||0)+'% overlap',c:u.cost});}
    if(!use.size)rows.push({k:'Foil',d:'add a foil to the price list',c:0});
    const seam=M.interior+M.border,oz=seam/12*(+P.ozFt||0)*sides;rows.push({k:'Solder',d:num(seam,0)+' in of seams × '+sides+' sides × '+(+P.ozFt||0)+' oz/ft = '+num(oz,1)+' oz',c:oz*ozPrice});}
  else{const cw=1+(+P.cameWaste||0)/100,h=M.interior*cw,u=M.border*cw;
    rows.push({k:'H came (inside lines)',d:num(h,0)+' in, '+num(h/12/(+P.cameHft||6),1)+' strips',c:h/12/(+P.cameHft||6)*(+P.cameHprice||0)});
    rows.push({k:'U came (border)',d:num(u,0)+' in, '+num(u/12/(+P.cameUft||6),1)+' strips',c:u/12/(+P.cameUft||6)*(+P.cameUprice||0)});
    const oz=M.joints*sides*(+P.ozJoint||0);rows.push({k:'Solder',d:M.joints+' joints × '+sides+' sides × '+(+P.ozJoint||0)+' oz = '+num(oz,1)+' oz',c:oz*ozPrice});}
  for(const x of P.extras){if(x.use!=='both'&&x.use!==P.method)continue;const q=x.per==='piece'?n:x.per==='inch'?M.border:1;
    rows.push({k:x.name||'Other',d:x.per==='piece'?n+' pieces × '+money(+x.price||0):x.per==='inch'?num(M.border,0)+' in of border × '+money(+x.price||0):'per panel',c:q*(+x.price||0)});}
  const mat=rows.reduce((s,r)=>s+r.c,0),hrs=(n*(+P.minPer||0)+(+P.setupMin||0))/60,labor=hrs*(+P.rate||0),over=mat*(+P.overhead||0)/100;
  const before=mat+labor+over,profit=before*(+P.profit||0)/100,price=before+profit,mine=mat+over+(P.countTime?labor:0);
  const sqft=M.panelArea/144;
  return{rows,glassRows,foilRows,mat,hrs,labor,over,profit,price,mine,n,untag,sqft,
    bySqft:sqft*(+P.sqftRate||0),byPiece:n*(+P.pieceRate||0)+mat};}

// ---- the tab ----
function setPriceTab(on){S.priceOn=on;document.querySelector('.app').classList.toggle('pricing',on);
  $('tabPattern').setAttribute('aria-selected',String(!on));$('tabPattern').setAttribute('aria-pressed',String(!on));
  $('tabPrice').setAttribute('aria-selected',String(on));$('tabPrice').setAttribute('aria-pressed',String(on));
  $('patternRail').hidden=on;$('priceRail').hidden=!on;$('priceBar').hidden=!on;$('pricePanel').hidden=!on;$('priceLayer').toggleAttribute('hidden',!on);
  if(on){if(S.measure)setMeasure(false);if(S.go&&S.view!=='result'){S.view='result';document.querySelectorAll('[data-view]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.view==='result')));showView();}
    priceRail();priceBar();if(!S.go||!S.strokes){$('pricePanel').innerHTML='<p class="pp-wait">Make the lines first: on the Pattern tab, press Level lines or Change width only. The pieces are measured from the finished lines.</p>';priceDraw();}else priceMeasure();}
  else{$('priceLayer').innerHTML='';drawFixLayer();}
  applyZoom();}

// (the left rail: how you work, your rates and your price list)
function priceRail(){const P=S.pr,R=$('priceRail');
  const nf=(k,label,unit,step,hint)=>`<label class="pr-num"><span>${label}</span><span class="pr-in">${unit==='$'?'<i>$</i>':''}<input type="number" min="0" step="${step||'any'}" data-k="${k}" value="${escH(P[k])}">${unit&&unit!=='$'?'<i>'+unit+'</i>':''}</span></label>${hint?'<p class="hint">'+hint+'</p>':''}`;
  const li=(list,it,fields)=>`<div class="pr-item" data-list="${list}" data-id="${it.id}">${fields}<button class="pr-del" data-del="${list}" data-id="${it.id}" aria-label="Remove ${escH(it.name||'this')}" title="Remove">×</button></div>`;
  const tf=(f,v,label,w)=>`<input type="text" data-f="${f}" value="${escH(v)}" aria-label="${label}" placeholder="${label}"${w?' style="width:'+w+'"':''}>`;
  const nn=(f,v,label,w,unit)=>`<span class="pr-in">${unit==='$'?'<i>$</i>':''}<input type="number" min="0" step="any" data-f="${f}" value="${escH(v)}" aria-label="${label}" title="${label}"${w?' style="width:'+w+'"':''}>${unit&&unit!=='$'?'<i>'+unit+'</i>':''}</span>`;
  let h=`<section class="group"><div class="label">Lead</div><div class="seg" role="group" aria-label="Lead">
      <button data-method="foil" aria-pressed="${P.method==='foil'}">Copper foil</button><button data-method="came" aria-pressed="${P.method==='came'}">Lead came</button></div></section>`;
  h+=`<section class="group"><div class="label">Your time</div>${nf('minPer','Minutes per piece','min',1)}${nf('setupMin','Setup and finishing, per panel','min',5)}${nf('rate','Hourly rate','$',0.5)}
    <label class="check"><input type="checkbox" data-k="countTime"${P.countTime?' checked':''}><span>Count my time in my cost</span></label></section>`;
  h+=`<section class="group"><div class="label">Markup</div>${nf('waste','Glass cutting waste','%',1)}${nf('overhead','Overhead, on materials','%',1,'Blades, grinder bits, cutting oil, power, tool wear.')}${nf('profit','Profit, on everything','%',1)}</section>`;
  h+=`<section class="group"><div class="label">Glass</div>`+(P.glass.length?'':'<p class="hint">No glass yet. Add each glass you use with its sheet size and what you paid for the sheet.</p>')+
    P.glass.map(g=>li('glass',g,`<input type="color" data-f="color" value="${escH(g.color||'#8fb3d9')}" aria-label="Colour of ${escH(g.name)}" title="Colour on the pattern">${tf('name',g.name,'Name')}<span class="pr-sub">${nn('sw',g.sw,'Sheet width, inches','3.6em')}<i>×</i>${nn('sh',g.sh,'Sheet height, inches','3.6em','in')}${nn('price',g.price,'Price of the sheet','5.4em','$')}<span class="pr-per">${money((+g.price||0)/Math.max(1e-6,(+g.sw||12)*(+g.sh||12))*144)}/sq ft</span></span><span class="pr-tex">${g.tex?`<img src="${g.tex}" alt="Photo of ${escH(g.name)}"><button class="pr-untex" data-untex="${g.id}">Remove photo</button>`:''}<label class="pr-texbtn">${g.tex?'Change photo':'Add a photo of this glass'}<input type="file" accept="image/*" data-tex="${g.id}" hidden></label></span>`)).join('')+
    `<button class="pr-add" data-add="glass">Add glass</button>${nf('untagged','Price for pieces not given a glass yet','$/sq ft',0.5,'Until you click a piece with one of your glasses, it is counted at this price, so the total is never missing pieces.')}</section>`;
  if(P.method==='foil')h+=`<section class="group"><div class="label">Foil</div>`+P.foil.map(f=>li('foil',f,`<label class="pr-def" title="Used for every piece not set to another foil"><input type="radio" name="defFoil" data-deffoil="${f.id}"${P.defFoil===f.id?' checked':''}> usual</label>${tf('name',f.name,'Name')}<span class="pr-sub">${nn('yd',f.yd,'Roll length, yards','3.6em','yd')}${nn('price',f.price,'Price of the roll','5.4em','$')}<span class="pr-per">${((+f.price||0)/Math.max(1e-6,(+f.yd||36)*36)*100).toFixed(2)}¢/in</span></span>`)).join('')+
    `<button class="pr-add" data-add="foil">Add foil</button>${nf('overlap','Extra for overlap at each wrap','%',1)}</section>`;
  h+=`<section class="group"><div class="label">Solder</div>${nf('solderPrice','Price of a spool','$',0.01)}${nf('solderLb','Spool weight','lb',0.25)}`+
    (P.method==='foil'?`<label class="pr-num"><span>Bead</span><select data-bead aria-label="Bead">${[['0.11','Light (flat)'],['0.16','Standard'],['0.22','Raised']].map(([v,t])=>`<option value="${v}"${Math.abs((+P.ozFt||0)-v)<1e-9?' selected':''}>${t}</option>`).join('')}${[0.11,0.16,0.22].some(v=>Math.abs((+P.ozFt||0)-v)<1e-9)?'':'<option selected>Your own</option>'}</select></label>`+nf('ozFt','Solder per foot of seam, each side','oz',0.01,'About 0.11 oz for a light bead, 0.16 standard, 0.22 raised.'):nf('ozJoint','Solder per joint, each side','oz',0.01))+nf('sides','Sides soldered','',1)+`</section>`;
  if(P.method==='came')h+=`<section class="group"><div class="label">Came</div>${nf('cameHprice','H came (inside lines), per strip','$',0.01)}${nf('cameHft','H strip length','ft',1)}${nf('cameUprice','U came or zinc (border), per strip','$',0.01)}${nf('cameUft','U strip length','ft',1)}${nf('cameWaste','Extra for cut ends','%',1)}</section>`;
  h+=`<section class="group"><div class="label">Other materials</div>`+P.extras.map(x=>li('extras',x,`${tf('name',x.name,'Name')}<span class="pr-sub">${nn('price',x.price,'Price','4.6em','$')}<select data-f="per" aria-label="Charged"><option value="panel"${x.per==='panel'?' selected':''}>per panel</option><option value="piece"${x.per==='piece'?' selected':''}>per piece</option><option value="inch"${x.per==='inch'?' selected':''}>per inch of border</option></select><select data-f="use" aria-label="Used with"><option value="both"${x.use==='both'?' selected':''}>foil and came</option><option value="foil"${x.use==='foil'?' selected':''}>foil only</option><option value="came"${x.use==='came'?' selected':''}>came only</option></select></span>`)).join('')+
    `<button class="pr-add" data-add="extras">Add a material</button></section>`;
  h+=`<section class="group"><div class="label">Cross-check rates</div>${nf('sqftRate','Per square foot of panel','$',1)}${nf('pieceRate','Per piece, plus materials','$',0.5)}</section>`;
  R.innerHTML=h;}
{const R=$('priceRail');
  const changed=(rail)=>{priceSaveSettings();if(rail)priceRail();priceBar();priceDraw();priceRenderPanel();};
  R.addEventListener('input',e=>{const t=e.target,P=S.pr;
    if(t.dataset.k){if(t.type==='checkbox')P[t.dataset.k]=t.checked;else P[t.dataset.k]=Math.max(0,+t.value||0);changed(false);return;}
    const it=t.closest('.pr-item');if(it&&t.dataset.f){const o=P[it.dataset.list].find(x=>x.id===it.dataset.id);if(!o)return;o[t.dataset.f]=t.type==='number'?Math.max(0,+t.value||0):t.value;
      const per=it.querySelector('.pr-per');if(per)per.textContent=it.dataset.list==='glass'?money((+o.price||0)/Math.max(1e-6,(+o.sw||12)*(+o.sh||12))*144)+'/sq ft':((+o.price||0)/Math.max(1e-6,(+o.yd||36)*36)*100).toFixed(2)+'¢/in';changed(false);}});
  R.addEventListener('change',e=>{const t=e.target;if(t.dataset.deffoil){S.pr.defFoil=t.dataset.deffoil;changed(false);}
    if('bead'in t.dataset&&+t.value){S.pr.ozFt=+t.value;changed(true);}
    // (a photo of the glass, for the colour preview: made small, kept with the glass)
    if(t.dataset.tex&&t.files&&t.files[0]){const g=S.pr.glass.find(x=>x.id===t.dataset.tex),f=t.files[0];if(!g)return;const url=URL.createObjectURL(f),im=new Image();
      // (mirrored four ways into one tile, so the photo repeats across a big piece with no visible seams)
      im.onload=()=>{const k=Math.min(1,400/Math.max(im.width,im.height)),w=Math.max(1,Math.round(im.width*k)),h=Math.max(1,Math.round(im.height*k)),c=document.createElement('canvas');c.width=2*w;c.height=2*h;
        const x=c.getContext('2d');for(const[sx,sy]of[[1,1],[-1,1],[1,-1],[-1,-1]]){x.setTransform(sx,0,0,sy,sx<0?2*w:0,sy<0?2*h:0);x.drawImage(im,0,0,w,h);}URL.revokeObjectURL(url);g.tex=c.toDataURL('image/jpeg',0.85);texCache.delete(g.id);changed(true);};
      im.onerror=()=>{URL.revokeObjectURL(url);$('note').textContent='That photo could not be opened. Try a JPG or PNG.';};im.src=url;}});
  R.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const P=S.pr;
    if(b.dataset.method){P.method=b.dataset.method;changed(true);return;}
    if(b.dataset.untex){const g=P.glass.find(x=>x.id===b.dataset.untex);if(g){delete g.tex;texCache.delete(g.id);}changed(true);return;}
    if(b.dataset.add){const L=b.dataset.add,id=newId(L[0]);
      if(L==='glass'){const used=P.glass.length,cols=['#c0392b','#e67e22','#f1c40f','#27ae60','#2980b9','#8e44ad','#16a085','#7f8c8d'];P.glass.push({id,name:'Glass '+(used+1),color:cols[used%cols.length],sw:12,sh:12,price:18});S.prBrush={kind:'glass',id};}
      else if(L==='foil')P.foil.push({id,name:'Foil',yd:36,price:12.99});else P.extras.push({id,name:'',price:0,per:'panel',use:'both'});
      changed(true);const n=R.querySelector(`.pr-item[data-id="${id}"] input[data-f="name"]`);if(n){n.focus();n.select();}return;}
    if(b.dataset.del){const L=b.dataset.del,id=b.dataset.id;
      // (a glass on pieces already: the first click asks, naming it and how many pieces lose it)
      const on=L==='glass'&&S.prM?S.prM.pieces.filter(p=>p.g===id).length:L==='glass'?S.prTags.filter(t=>t.g===id).length:0;
      if(on&&b.dataset.sure!=='1'){const it=P.glass.find(x=>x.id===id);b.dataset.sure='1';b.classList.add('sure');b.textContent='Remove '+(it&&it.name?it.name:'this glass')+' from '+on+' piece'+(on>1?'s':'')+'?';
        setTimeout(()=>{if(b.isConnected&&b.dataset.sure==='1'){b.dataset.sure='';b.classList.remove('sure');b.textContent='×';}},5000);return;}
      if(L==='glass'){priceUndoPush();S.prTags.forEach(t=>{if(t.g===id)delete t.g;if(t.f===id)delete t.f;});S.prTags=S.prTags.filter(t=>t.g||t.f);priceSaveTags();if(S.prM)priceApplyTags();}
      P[L]=P[L].filter(x=>x.id!==id);if(L==='foil'&&P.defFoil===id)P.defFoil=P.foil[0]?P.foil[0].id:'';if(S.prBrush.id===id)S.prBrush.id=null;changed(true);}});}

// (undo for giving pieces their glass: what the pieces had before each click, drag or colour choice)
function priceUndoPush(){S.prUndo=S.prUndo||[];S.prUndo.push(JSON.stringify(S.prTags));if(S.prUndo.length>60)S.prUndo.shift();}
function priceUndo(){if(!S.prUndo||!S.prUndo.length)return;S.prTags=JSON.parse(S.prUndo.pop());priceSaveTags();priceApplyTags();priceBar();priceDraw();priceRenderPanel();}
document.addEventListener('keydown',e=>{if(!S.priceOn||!(e.ctrlKey||e.metaKey)||e.key.toLowerCase()!=='z'||e.shiftKey)return;if(/^(INPUT|SELECT|TEXTAREA)$/.test((e.target||{}).tagName||''))return;e.preventDefault();priceUndo();});
// (the bar over the picture: which glass (or foil) a click gives a piece)
function priceBar(){const B=$('priceBar'),P=S.pr,br=S.prBrush,list=br.kind==='foil'?P.foil:P.glass;
  if(br.id&&!list.some(x=>x.id===br.id))br.id=null;if(br.id===null&&list.length&&br.kind==='glass'&&!br.chose)br.id=list[0].id;
  let h=`<span class="pb-lab">Click or drag across pieces to give them</span>`;
  if(P.method==='foil')h+=`<div class="seg" role="group" aria-label="What a click sets"><button data-kind="glass" aria-pressed="${br.kind==='glass'}">glass</button><button data-kind="foil" aria-pressed="${br.kind==='foil'}">foil</button></div>`;
  h+=`<div class="pb-chips" role="group" aria-label="${br.kind==='foil'?'Foil':'Glass'} to give">`+(list.length?list.map(x=>`<button data-brush="${x.id}" title="${escH(x.name||'')}" aria-pressed="${br.id===x.id}">${br.kind==='glass'?`<span class="sw" style="background:${escH(x.color||'#8fb3d9')}"></span>`:''}<span class="nm">${escH(x.name||'(no name)')}</span></button>`).join(''):'<span class="hint">'+(br.kind==='glass'?'Add your glass in the list on the left first.':'Add a foil on the left first.')+'</span>')+
    `<button data-brush="" aria-pressed="${br.id===null&&br.chose===true}" title="${br.kind==='glass'?'Take the glass off a piece':'Back to the usual foil'}">${br.kind==='glass'?'no glass':'usual foil'}</button></div>`;
  h+=`<button id="prPreview" aria-pressed="${!!S.prPreview}" title="See the panel in its glass colours (or the glass photos you added)">Preview colours</button>`+(S.prPreview?`<button id="prPreviewSave">Save preview picture</button>`:'');
  h+=`<button id="prUndo"${S.prUndo&&S.prUndo.length?'':' disabled'} title="Undo the last pieces given a glass (Ctrl+Z)">Undo</button><label class="check pb-nums"><input type="checkbox" id="prNums"${P.nums?' checked':''}><span>Numbers</span></label>`;
  B.innerHTML=h;}
$('priceBar').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.id==='prUndo'){priceUndo();return;}
  if(b.id==='prPreview'){S.prPreview=!S.prPreview;if(S.prPreview&&!S.layPlan&&Object.values(S.lyPhoto).some(v=>v&&v.sheet))S.layPlan=layoutPlan();priceBar();priceDraw();return;}
  if(b.id==='prPreviewSave'){previewSave();return;}
  if(b.dataset.kind){S.prBrush={kind:b.dataset.kind,id:null,chose:b.dataset.kind==='foil'};priceBar();priceDraw();return;}
  if('brush' in b.dataset){S.prBrush.id=b.dataset.brush||null;S.prBrush.chose=true;priceBar();}});
$('priceBar').addEventListener('change',e=>{if(e.target.id==='prNums'){S.pr.nums=e.target.checked;priceSaveSettings();priceDraw();}});

// (the pieces over the picture: filled with their glass's colour; striped while they have none)
function placePriceLayer(){const L=$('priceLayer'),img=$('view');if(!S.priceOn||L.hasAttribute('hidden')||!img.naturalWidth)return;
  L.style.left=img.offsetLeft+'px';L.style.top=img.offsetTop+'px';L.style.width=img.offsetWidth+'px';L.style.height=img.offsetHeight+'px';
  L.setAttribute('viewBox','0 0 '+img.naturalWidth+' '+img.naturalHeight);L.setAttribute('preserveAspectRatio','xMidYMid meet');}
function piecePath(p){return p.loops.map(L=>'M'+L.map(q=>(q[0]*OUT_PPI).toFixed(1)+','+(q[1]*OUT_PPI).toFixed(1)).join('L')+'Z').join('');}
function pieceFill(p){const P=S.pr;if(S.prBrush.kind==='foil'&&P.method==='foil'){const f=p.f&&P.foil.find(x=>x.id===p.f);return f?{fill:FOILCOL[P.foil.indexOf(f)%FOILCOL.length],cls:'pc foil'}:{fill:'transparent',cls:'pc'};}
  const g=p.g&&P.glass.find(x=>x.id===p.g);
  if(S.prPreview)return g?{fill:sheetTexFor(p)?`url(#ps_${p.n})`:g.tex?`url(#tx_${g.id})`:(g.color||'#8fb3d9'),cls:'pc pv'}:{fill:'#ecebe6',cls:'pc pv'};
  return g?{fill:g.color||'#8fb3d9',cls:'pc'}:{fill:'url(#prStripe)',cls:'pc none'};}
// (a glass photo is laid on the pieces at about 4 inches across, the way a sheet's texture looks in a panel)
const TEX_IN=6,texCache=new Map();
const FOILCOL=['#b8733380','#d4a01780','#4f7cac80','#2e9d5a80'];
function priceDraw(){const L=$('priceLayer');if(!S.priceOn){return;}placePriceLayer();const M=S.prM;if(!M||!S.go){L.innerHTML='';return;}
  const k=1/layerScale();let h=`<defs><pattern id="prStripe" width="${14*k}" height="${14*k}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="${14*k}" height="${14*k}" fill="rgba(255,255,255,.0)"/><rect width="${5*k}" height="${14*k}" fill="rgba(210,57,44,.28)"/></pattern>`+
    (S.prPreview?M.pieces.map(p=>{const t=sheetTexFor(p);if(!t)return'';const{q,ph}=t;
      return`<pattern id="ps_${p.n}" patternUnits="userSpaceOnUse" width="${t.W}" height="${t.H}" patternTransform="scale(${OUT_PPI}) rotate(${(-q.a*180/Math.PI).toFixed(4)}) translate(${(-q.ox).toFixed(4)} ${(-q.oy).toFixed(4)})"><image href="${ph.sheet}" width="${t.W}" height="${t.H}" preserveAspectRatio="none"/></pattern>`;}).join(''):'')+
    (S.prPreview?S.pr.glass.filter(g=>g.tex).map(g=>{const w=TEX_IN*OUT_PPI;return`<pattern id="tx_${g.id}" patternUnits="userSpaceOnUse" width="${w}" height="${w}"><image href="${g.tex}" width="${w}" height="${w}" preserveAspectRatio="xMidYMid slice"/></pattern>`;}).join(''):'')+`</defs>`;
  for(const p of M.pieces){const f=pieceFill(p);h+=`<path id="pc${p.n}" class="${f.cls}" d="${piecePath(p)}" fill="${f.fill}" fill-rule="evenodd"/>`;}
  if(S.pr.nums&&!S.prPreview){const fs=Math.max(9*k,Math.min(14*k,0.12*OUT_PPI));
    for(const p of M.pieces){const r=Math.sqrt(p.white)*OUT_PPI;h+=`<text class="pc-num" x="${p.ip[0].toFixed(1)}" y="${(p.ip[1]+fs*0.35).toFixed(1)}" style="font-size:${Math.min(fs,r*0.6).toFixed(1)}px;stroke-width:${3*k}px">${p.n}</text>`;}}
  L.innerHTML=h;}
{let paint=null;const L=$('priceLayer');
  const at=e=>{const r=L.getBoundingClientRect(),img=$('view'),sc=layerScale(),ox=(r.width-img.naturalWidth*sc)/2,oy=(r.height-img.naturalHeight*sc)/2;return[(e.clientX-r.left-ox)/sc,(e.clientY-r.top-oy)/sc];};
  const hit=e=>{const q=at(e),p=pieceAt(q[0],q[1],3);if(!p)return;const br=S.prBrush;
    if(br.kind==='glass'&&!br.id&&!br.chose&&!S.pr.glass.length){$('note').textContent='Add your glass in the list on the left first, then click pieces to give them that glass.';return;}
    if(priceSet(p,br.kind,br.id)){paint.changed=true;const el=document.getElementById('pc'+p.n);if(el){const f=pieceFill(p);el.setAttribute('fill',f.fill);el.setAttribute('class',f.cls);}}};
  L.addEventListener('pointerdown',e=>{if(e.button!==0||!S.prM)return;
    // (a box still being typed in on the left lets go, so Ctrl+Z after painting undoes the painting)
    const ae=document.activeElement;if(ae&&ae!==document.body&&ae.blur)ae.blur();priceUndoPush();paint={changed:false};L.setPointerCapture(e.pointerId);hit(e);e.preventDefault();});
  L.addEventListener('pointermove',e=>{if(paint)hit(e);else{const q=at(e),p=pieceAt(q[0],q[1],1);L.title=p?priceTip(p):'';}});
  const end=()=>{if(paint&&paint.changed){priceSaveTags();priceRenderPanel();priceBar();}else if(paint)S.prUndo.pop();paint=null;};
  L.addEventListener('pointerup',end);L.addEventListener('pointercancel',end);}
function priceTip(p){const g=p.g&&S.pr.glass.find(x=>x.id===p.g);return'Piece '+p.n+': '+(g?g.name:'no glass yet')+', '+num(p.area,2)+' sq in, '+num(p.perim,1)+' in round the edge';}

// (the preview as a picture: each piece in its glass, the lead lines over it)
async function previewSave(){const M=S.prM;if(!M)return;const img=new Image();img.src=M.url;await img.decode();
  const sc=Math.min(1,3000/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement('canvas');c.width=Math.round(img.naturalWidth*sc);c.height=Math.round(img.naturalHeight*sc);const g=c.getContext('2d');
  g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.setTransform(sc,0,0,sc,0,0);
  const pats=new Map();for(const gl of S.pr.glass)if(gl.tex){const t=new Image();t.src=gl.tex;await t.decode();const p=g.createPattern(t,'repeat'),s=TEX_IN*OUT_PPI/Math.max(t.width,t.height);p.setTransform(new DOMMatrix([s,0,0,s,0,0]));pats.set(gl.id,p);}
  const sheets=new Map();
  for(const p of M.pieces){const gl=p.g&&S.pr.glass.find(x=>x.id===p.g),path=new Path2D(piecePath(p)),t=sheetTexFor(p);
    if(t){let im=sheets.get(t.ph.sheet);if(!im){im=new Image();im.src=t.ph.sheet;await im.decode();sheets.set(t.ph.sheet,im);}
      g.save();g.clip(path,'evenodd');g.scale(OUT_PPI,OUT_PPI);g.rotate(-t.q.a);g.translate(-t.q.ox,-t.q.oy);g.drawImage(im,0,0,t.W,t.H);g.restore();continue;}
    g.fillStyle=gl?(pats.get(gl.id)||gl.color||'#8fb3d9'):'#ecebe6';g.fill(path,'evenodd');}
  g.globalCompositeOperation='multiply';g.drawImage(img,0,0);g.globalCompositeOperation='source-over';
  const name=S.name+'-preview.png',tgt=saveTarget('png',name),bl=await new Promise(r=>c.toBlob(r,'image/png'));await save(bl,'png',tgt,name);}
// (the panel beside the picture: the price, what it is made of, and the lists)
function priceRenderPanel(){const E=$('pricePanel');if(!S.priceOn)return;const M=S.prM,C=priceCalc();if(!M||!C)return;const P=S.pr;
  const inSq=M.panelArea,wIn=(M.GW-2)/M.ppi-2*MARGIN_IN,hIn=(M.GH-2)/M.ppi-2*MARGIN_IN;
  let h=`<div class="pp-top"><div class="pp-big"><span>Price to sell</span><b>${money(C.price)}</b></div><div class="pp-big mine"><span>Your cost</span><b>${money(C.mine)}</b></div></div>
    <p class="pp-sub">${C.n} pieces · ${num(C.sqft,2)} sq ft of panel · ${P.method==='came'?'lead came':'copper foil'} · ${num(C.hrs,1)} hr of work</p>`;
  if(C.untag)h+=`<p class="pp-warn">${C.untag} of ${C.n} pieces have no glass yet (striped). They are priced at ${money(+P.untagged||0)}/sq ft until you give them one.</p>`;
  // colour groups
  const G=M.groups||[],useful=G.length>1||(G.length===1&&Math.max(...G[0].col)-Math.min(...G[0].col)>30);
  if(useful&&G.length<=40){h+=`<details class="pp-sec"${C.untag===C.n?' open':''}><summary>Colours in your picture</summary><p class="hint">Pieces of about the same colour in the picture you opened. Pick a glass for a colour to give it to all of them at once.</p><div class="pp-groups">`+
      G.map((g,i)=>`<div class="pp-grp"><span class="sw big" style="background:${hex(g.col)}"></span><span>${g.pieces.length} piece${g.pieces.length>1?'s':''}</span><select data-grp="${i}" aria-label="Glass for this colour"><option value="">choose glass…</option>${P.glass.map(x=>`<option value="${x.id}">${escH(x.name)}</option>`).join('')}<option value="+">new glass in this colour</option></select></div>`).join('')+`</div></details>`;}
  h+=`<div class="pp-sec"><div class="label">How it adds up</div><table class="pp-tbl"><tbody>`+C.rows.map(r=>`<tr><th>${escH(r.k)}<span>${escH(r.d)}</span></th><td>${money(r.c)}</td></tr>`).join('')+
    `<tr class="sum"><th>Materials</th><td>${money(C.mat)}</td></tr>
    <tr><th>Labor<span>(${C.n} × ${+P.minPer||0} min + ${+P.setupMin||0} min) = ${num(C.hrs,2)} hr × ${money(+P.rate||0)}</span></th><td>${money(C.labor)}</td></tr>
    <tr><th>Overhead<span>${+P.overhead||0}% of materials</span></th><td>${money(C.over)}</td></tr>
    <tr><th>Profit<span>${+P.profit||0}% of everything above</span></th><td>${money(C.profit)}</td></tr>
    <tr class="total"><th>Price to sell</th><td>${money(C.price)}</td></tr>
    <tr class="mine"><th>Your cost<span>materials + overhead${P.countTime?' + your time':''}</span></th><td>${money(C.mine)}</td></tr></tbody></table>
    <p class="hint">Cross-check: ${money(+P.sqftRate||0)} per sq ft would be ${money(C.bySqft)}; ${money(+P.pieceRate||0)} a piece plus materials would be ${money(C.byPiece)}.</p></div>`;
  h+=`<div class="pp-sec"><div class="label">Glass to cut</div><table class="pp-tbl list"><thead><tr><th>Glass</th><th>Pieces</th><th>With waste</th><th>Cost</th></tr></thead><tbody>`+
    C.glassRows.map(r=>`<tr><td>${r.g?`<span class="sw" style="background:${escH(r.g.color)}"></span>${escH(r.g.name)}`:'<span class="sw stripe"></span>No glass yet'}</td><td>${r.n}</td><td>${num(r.need,1)} sq in${r.sheets!=null?'<span>'+num(r.sheets,2)+' sheet'+(Math.abs(r.sheets-1)<0.005?'':'s')+'</span>':''}</td><td>${money(r.cost)}</td></tr>`).join('')+`</tbody></table><p class="hint">Glass is counted out to the middle of each line, plus ${+P.waste||0}% for cutting waste.</p></div>`;
  h+=`<div class="pp-actions"><button class="primary" id="prSave">Save price sheet</button><button id="prPrint">Print price sheet</button></div>`;
  h+=`<details class="pp-sec"><summary>Every piece</summary><table class="pp-tbl list pieces"><thead><tr><th>No.</th><th>Glass</th><th>Area</th><th>Edge</th></tr></thead><tbody>`+
    M.pieces.map(p=>{const g=p.g&&P.glass.find(x=>x.id===p.g);return`<tr><td>${p.n}</td><td>${g?`<span class="sw" style="background:${escH(g.color)}"></span>`:'<span class="sw stripe"></span>'}<select data-piece="${p.n}" aria-label="Glass for piece ${p.n}"><option value="">no glass</option>${P.glass.map(x=>`<option value="${x.id}"${x.id===p.g?' selected':''}>${escH(x.name)}</option>`).join('')}</select></td><td>${num(p.area,2)} sq in</td><td>${num(p.perim,1)} in</td></tr>`;}).join('')+`</tbody></table></details>`;
  h+=`<p class="hint">Measured from the finished lines at ${fit2(wIn)} × ${fit2(hIn)} in with ${widthIn().toFixed(3)} in lines: glass is counted out to the middle of each line; ${num(M.interior,0)} in of seams inside, ${num(M.border,0)} in round the border${P.method==='came'?', '+M.joints+' joints':''}.</p>`;
  const open=[...E.querySelectorAll('details')].map(d=>d.open);E.innerHTML=h;E.querySelectorAll('details').forEach((d,i)=>{if(open[i]!=null)d.open=open[i];});}
$('pricePanel').addEventListener('change',e=>{const t=e.target;
  if(t.dataset.piece){const p=S.prM&&S.prM.pieces[+t.dataset.piece-1];if(!p)return;priceUndoPush();priceSet(p,'glass',t.value||null);priceSaveTags();priceBar();priceDraw();priceRenderPanel();const n=document.querySelector(`[data-piece="${p.n}"]`);if(n)n.focus();return;}
  if(t.dataset.grp==null)return;const M=S.prM,g=M&&M.groups[+t.dataset.grp];if(!g)return;let id=t.value;if(!id)return;
  if(id==='+'){id=newId('g');S.pr.glass.push({id,name:'Glass '+(S.pr.glass.length+1),color:hex(g.col),sw:12,sh:12,price:18});priceSaveSettings();priceRail();
    $('note').textContent='Added a new glass in that colour: give it its name and price in the Glass list on the left.';}
  priceUndoPush();for(const p of g.pieces)priceSet(p,'glass',id);priceSaveTags();S.prBrush={kind:'glass',id,chose:true};priceBar();priceDraw();priceRenderPanel();});
$('pricePanel').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;
  if(b.id==='prSave'){const name=S.name+'-price-sheet.pdf',tgt=saveTarget('pdf',name);$('note').textContent='Making the price sheet…';const bytes=await priceSheet();if(!bytes)return;await save(new Blob([bytes],{type:'application/pdf'}),'pdf',tgt,name);}
  if(b.id==='prPrint'){$('note').textContent='Making the price sheet…';const bytes=await priceSheet();if(!bytes)return;priceOpenPrint(bytes);}});
// (printing: the sheet opens in the browser's own PDF viewer and its print box comes up)
function priceOpenPrint(bytes){const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));const fr=document.createElement('iframe');
  fr.style.cssText='position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0';fr.src=url;document.body.appendChild(fr);
  fr.onload=()=>{try{fr.contentWindow.focus();fr.contentWindow.print();$('note').textContent='Printing the price sheet.';}
    catch(e){const w=window.open(url,'_blank');$('note').textContent=w?'The price sheet opened in a new tab: print it from there.':'This view cannot print. Use Save price sheet and print the PDF.';}
    setTimeout(()=>{fr.remove();URL.revokeObjectURL(url);},60000);};}

// ---- the price sheet: a PDF with the price, the glass to cut, the pattern with every piece numbered and coloured,
// and the list of pieces ----
async function priceSheet(){const M=S.prM,C=priceCalc(),P=S.pr;if(!M||!C)return null;
  const pt=72,PW=PRINT.pw*pt,PH=PRINT.ph*pt,L=54,R=PW-54,pages=[];
  // (text in the sheet's own font: accented letters are written in its Latin-1 code, curly quotes made straight,
  // anything it has no letter for left out; names cut short so they stay in their column)
  const enc=(str,max)=>{str=String(str).replace(/×/g,'x').replace(/¢/g,'c').replace(/[—–]/g,'-').replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/[^\x20-\x7e\xa0-\xff]/g,'');
    if(max&&str.length>max)str=str.slice(0,max-1)+'.';return str;};
  const lit=str=>'('+str.replace(/[\\()]/g,m=>'\\'+m).replace(/[\xa0-\xff]/g,c=>'\\'+c.charCodeAt(0).toString(8))+')';
  const t=(x,y,s,str,right,max)=>{str=enc(str,max);const w=right?str.length*s*0.5:0;return'BT /F1 '+s+' Tf '+(x-w).toFixed(1)+' '+y.toFixed(1)+' Td '+lit(str)+' Tj ET\n';};
  const name=S.name.replace(/-\d.*$/,'')||S.name,z=sizeIn(),date=new Date().toLocaleDateString();
  // page 1: the price
  {let o='0 g\n'+t(L,PH-64,18,name+': price sheet')+t(L,PH-84,10,date+'   Panel '+fit2(z.w)+' x '+fit2(z.h)+' in, '+C.n+' pieces, '+(P.method==='came'?'lead came':'copper foil')+', lines '+widthIn().toFixed(3)+' in');
    let y=PH-124;o+=t(L,y,13,'Price to sell')+t(R,y,13,money(C.price),true);y-=18;o+=t(L,y,11,'Your cost ('+(P.countTime?'materials, overhead and your time':'materials and overhead')+')')+t(R,y,11,money(C.mine),true);y-=30;
    o+=t(L,y,11,'How it adds up');y-=6;o+='0.7 G 0.5 w '+L+' '+y+' m '+R+' '+y+' l S 0 G\n';y-=16;
    // (a long list carries on onto a page of its own)
    const brk=()=>{if(y>=60)return;pages.push({ops:o});o='0 g\n'+t(L,PH-50,11,name+': price sheet, continued');y=PH-80;};
    const row=(a,b,c,s)=>{brk();o+=t(L,y,s||10,a,false,26)+(b?t(L+150,y,8.5,b,false,72):'')+t(R,y,s||10,c,true);y-=15;};
    for(const r of C.rows)row(r.k,r.d,money(r.c));
    o+='0.7 G '+L+' '+(y+10)+' m '+R+' '+(y+10)+' l S 0 G\n';row('Materials','',money(C.mat));
    row('Labor','('+C.n+' x '+(+P.minPer||0)+' min + '+(+P.setupMin||0)+' min) = '+num(C.hrs,2)+' hr x '+money(+P.rate||0),money(C.labor));
    row('Overhead',(+P.overhead||0)+'% of materials',money(C.over));row('Profit',(+P.profit||0)+'% of everything above',money(C.profit));
    o+='0.7 G '+L+' '+(y+10)+' m '+R+' '+(y+10)+' l S 0 G\n';row('Price to sell','',money(C.price),11);
    y-=6;o+=t(L,y,8.5,'Cross-check: '+money(+P.sqftRate||0)+' per sq ft would be '+money(C.bySqft)+'; '+money(+P.pieceRate||0)+' a piece plus materials would be '+money(C.byPiece)+'.');y-=30;
    o+=t(L,y,11,'Glass to cut');y-=6;o+='0.7 G '+L+' '+y+' m '+R+' '+y+' l S 0 G\n';y-=16;
    o+=t(L+16,y,8.5,'Glass')+t(L+220,y,8.5,'Pieces',true)+t(L+300,y,8.5,'Area, sq in',true)+t(L+390,y,8.5,'With waste',true)+t(R,y,8.5,'Cost',true);y-=15;
    for(const r of C.glassRows){brk();const col=r.g?r.g.color:'#ffffff',rgb=[1,3,5].map(i=>parseInt((col||'#ffffff').slice(i,i+2),16)/255||0);
      o+=rgb.map(v=>v.toFixed(3)).join(' ')+' rg '+L+' '+(y-2)+' 10 10 re f 0 g 0.5 w '+L+' '+(y-2)+' 10 10 re S\n';
      o+=t(L+16,y,10,r.g?r.g.name:'No glass yet',false,32)+t(L+220,y,10,r.n,true)+t(L+300,y,10,num(r.area,1),true)+t(L+390,y,10,num(r.need,1)+(r.sheets!=null?'  ('+num(r.sheets,2)+' sh)':''),true)+t(R,y,10,money(r.cost),true);y-=15;}
    y-=14;brk();o+=t(L,y,8,'Glass is counted out to the middle of each lead line. Seams inside: '+num(M.interior,0)+' in; border: '+num(M.border,0)+' in'+(P.method==='came'?'; joints: '+M.joints:'')+'.');
    pages.push({ops:o});}
  // page 2: the pattern, every piece in its glass's colour and numbered
  {const img=new Image();img.src=M.url;await img.decode();const aw=(PRINT.pw-1)*pt,ah=(PRINT.ph-1.4)*pt,sc=Math.min(aw/img.naturalWidth,ah/img.naturalHeight),dpi=200,
      cw=Math.round(img.naturalWidth*sc/pt*dpi),ch=Math.round(img.naturalHeight*sc/pt*dpi),c=document.createElement('canvas');c.width=cw;c.height=ch;const g=c.getContext('2d');
    g.fillStyle='#fff';g.fillRect(0,0,cw,ch);const f=cw/img.naturalWidth;g.setTransform(f,0,0,f,0,0);
    for(const p of M.pieces){const gl=p.g&&P.glass.find(x=>x.id===p.g);if(!gl)continue;const path=new Path2D(piecePath(p));g.globalAlpha=0.6;g.fillStyle=gl.color||'#8fb3d9';g.fill(path,'evenodd');}
    // (the picture is black lines on white: laid over the colours with multiply, so the colours show through the white)
    g.globalAlpha=1;g.globalCompositeOperation='multiply';g.drawImage(img,0,0);g.globalCompositeOperation='source-over';
    const fs=9/sc;g.textAlign='center';g.textBaseline='middle';   // (about 9 point on the sheet)
    for(const p of M.pieces){const s=Math.max(4.5/sc,Math.min(fs,Math.sqrt(p.white)*OUT_PPI*0.6));g.font='600 '+s+'px Helvetica, Arial, sans-serif';g.lineWidth=s*0.25;g.strokeStyle='#fff';g.strokeText(String(p.n),p.ip[0],p.ip[1]);g.fillStyle='#000';g.fillText(String(p.n),p.ip[0],p.ip[1]);}
    const jpg=await new Promise(res=>c.toBlob(bl=>bl.arrayBuffer().then(ab=>res(new Uint8Array(ab))),'image/jpeg',0.9));
    const w=img.naturalWidth*sc,hgt=img.naturalHeight*sc,x0=(PW-w)/2,y0=36+(ah-hgt)/2;
    pages.push({ops:'q '+w.toFixed(2)+' 0 0 '+hgt.toFixed(2)+' '+x0.toFixed(2)+' '+y0.toFixed(2)+' cm /Im'+pages.length+' Do Q\n0 g '+t(L,PH-40,11,name+': pieces by number (not to scale; use Print on letter pages for the full-size pattern)'),img:{w:cw,h:ch,jpg}});}
  // pages 3 on: every piece
  {const per=46;for(let s=0;s<M.pieces.length;s+=per){let o='0 g\n'+t(L,PH-50,11,name+': every piece'+(M.pieces.length>per?' ('+(s/per+1)+' of '+Math.ceil(M.pieces.length/per)+')':''));let y=PH-76;
      o+=t(L+24,y,8.5,'No.',true)+t(L+40,y,8.5,'Glass')+t(L+330,y,8.5,'Area, sq in',true)+t(L+430,y,8.5,'Edge, in',true);y-=6;o+='0.7 G 0.5 w '+L+' '+y+' m '+R+' '+y+' l S 0 G\n';y-=14;
      for(const p of M.pieces.slice(s,s+per)){const g=p.g&&P.glass.find(x=>x.id===p.g);o+=t(L+24,y,10,p.n,true)+t(L+40,y,10,g?g.name:'-',false,44)+t(L+330,y,10,num(p.area,2),true)+t(L+430,y,10,num(p.perim,1),true);y-=14;}
      pages.push({ops:o});}}
  return pdfBytes(pages);}
