// ---- crop: cut the pattern down to a box or an oval ----
// The box starts round the whole pattern: pull its sides or corners in, drag inside it to move it (or type its size), choose a box or an oval, and Crop: everything outside is cleared
// and, if wanted, a lead line is drawn round the cut edge so the pieces cut through stay closed. The cut picture
// becomes the pattern (named -cropped) at the same scale, so a piece measures the same before and after. Layers
// that join the lines are cut in with it; look-only layers stay, moved to match. Undo crop goes back.
S.cropOn=false;S.cropBox=null;S.cropUndo=[];
// (the box is kept as parts of the pattern's area on the page, so it stays put when the size is changed)
function cropArea(){const g=pageGeom();return{x:g.m,y:g.m,w:g.pw-2*g.m,h:g.ph-2*g.m};}
function cropPx(){const A=cropArea(),b=S.cropBox;return{x:A.x+b.x*A.w,y:A.y+b.y*A.h,w:b.w*A.w,h:b.h*A.h};}
function cropSetPx(p){const A=cropArea();S.cropBox={x:(p.x-A.x)/A.w,y:(p.y-A.y)/A.h,w:p.w/A.w,h:p.h/A.h};}
function cropShape(){return $('cropShape').value;}
function setCrop(on){if(on&&(!S.src||!S.work))return;S.cropOn=on;$('cropBtn').setAttribute('aria-pressed',String(on));$('cropBar').hidden=!on;
  // (like a photo app: the box starts round the whole pattern and its sides are pulled in)
  if(on){if(S.measure)setMeasure(false);if(S.fixMode)$('fixBtn').click();if(!S.cropBox)S.cropBox={x:0,y:0,w:1,h:1};if($('cropSquare').checked)cropMakeSquare();}
  cropSync();drawCrop();}
function cropSync(){$('cropUndo').disabled=!S.cropUndo.length;$('cropApply').disabled=!S.cropBox;if(!S.cropOn)return;if(!S.cropBox){$('cropW').value='';$('cropH').value='';return;}const p=cropPx();
  if(document.activeElement!==$('cropW'))$('cropW').value=fit2(p.w/OUT_PPI);if(document.activeElement!==$('cropH'))$('cropH').value=fit2(p.h/OUT_PPI);}
function drawCrop(){const R=$('cropLayer'),img=$('view');
  if(!S.cropOn||!img.naturalWidth||!S.cropBox){R.setAttribute('hidden','');return;}
  R.removeAttribute('hidden');R.style.left=img.offsetLeft+'px';R.style.top=img.offsetTop+'px';R.style.width=img.offsetWidth+'px';R.style.height=img.offsetHeight+'px';
  const W=img.naturalWidth,H=img.naturalHeight;R.setAttribute('viewBox','0 0 '+W+' '+H);R.setAttribute('preserveAspectRatio','xMidYMid meet');
  const k=1/layerScale(),b=cropPx(),oval=cropShape()==='oval',cx=b.x+b.w/2,cy=b.y+b.h/2,x1=b.x+b.w,y1=b.y+b.h;
  const shape=oval?`M${b.x},${cy}a${b.w/2},${b.h/2} 0 1,0 ${b.w},0a${b.w/2},${b.h/2} 0 1,0 ${-b.w},0Z`:`M${b.x},${b.y}h${b.w}v${b.h}h${-b.w}Z`;
  let h=`<path class="cr-dim" fill-rule="evenodd" d="M${-W},${-H}h${3*W}v${3*H}h${-3*W}Z${shape}"/>`;
  // (thirds, as a photo app shows them, to help place the box)
  for(const f of[1/3,2/3])h+=`<line class="cr-third" x1="${b.x+f*b.w}" y1="${b.y}" x2="${b.x+f*b.w}" y2="${y1}" style="stroke-width:${k}px"/><line class="cr-third" x1="${b.x}" y1="${b.y+f*b.h}" x2="${x1}" y2="${b.y+f*b.h}" style="stroke-width:${k}px"/>`;
  if(oval)h+=`<path class="cr-edge" d="${shape}" style="stroke-width:${2*k}px;stroke-dasharray:${8*k} ${5*k}"/>`;
  h+=`<rect class="cr-frame" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" style="stroke-width:${1.5*k}px"/>`;
  // (thick corner brackets and a bar in the middle of each side: the parts to pull)
  const L=Math.min(24*k,b.w/3,b.h/3),M=Math.min(28*k,b.w/3,b.h/3),sw=`stroke-width:${5*k}px`;
  h+=`<path class="cr-grip" style="${sw}" d="M${b.x},${b.y+L}V${b.y}H${b.x+L}M${x1-L},${b.y}H${x1}V${b.y+L}M${x1},${y1-L}V${y1}H${x1-L}M${b.x+L},${y1}H${b.x}V${y1-L}`+
    `M${cx-M/2},${b.y}H${cx+M/2}M${cx-M/2},${y1}H${cx+M/2}M${b.x},${cy-M/2}V${cy+M/2}M${x1},${cy-M/2}V${cy+M/2}"/>`;
  const t=`${fit2(b.w/OUT_PPI)} × ${fit2(b.h/OUT_PPI)} in`;
  h+=`<text class="cr-text" x="${cx}" y="${cy}" dy=".35em" text-anchor="middle" style="font-size:${15*k}px;stroke-width:${4*k}px">${t}</text>`;
  R.innerHTML=h;cropSync();}
// (a square of the box's smaller side, about its middle)
function cropMakeSquare(){const p=cropPx(),s=Math.min(p.w,p.h),cx=p.x+p.w/2,cy=p.y+p.h/2;cropSetPx({x:cx-s/2,y:cy-s/2,w:s,h:s});}
$('cropBtn').addEventListener('click',()=>setCrop(!S.cropOn));
$('cropShape').addEventListener('change',drawCrop);
$('cropCancel').addEventListener('click',()=>setCrop(false));
$('cropAll').addEventListener('click',()=>{S.cropBox={x:0,y:0,w:1,h:1};if($('cropSquare').checked)cropMakeSquare();drawCrop();});
$('cropSquare').addEventListener('change',()=>{if($('cropSquare').checked&&S.cropBox)cropMakeSquare();drawCrop();});
// (typed sizes keep the box's middle where it is)
for(const id of['cropW','cropH'])$(id).addEventListener('change',()=>{if(!S.cropBox)S.cropBox={x:0,y:0,w:1,h:1};const p=cropPx(),cx=p.x+p.w/2,cy=p.y+p.h/2,v=parseFloat($(id).value);if(!(v>0))return cropSync();
  const A=cropArea(),min=0.25*OUT_PPI;
  // (a typed size is kept on the pattern: no bigger than it, at least 1/4", and moved in from the sides if it would run off)
  if(id==='cropW')p.w=Math.max(min,Math.min(A.w,v*OUT_PPI));else p.h=Math.max(min,Math.min(A.h,v*OUT_PPI));
  if($('cropSquare').checked){const q=id==='cropW'?Math.min(p.w,A.h):Math.min(p.h,A.w);p.w=p.h=q;}
  const mx=Math.max(A.x+p.w/2,Math.min(A.x+A.w-p.w/2,cx)),my=Math.max(A.y+p.h/2,Math.min(A.y+A.h-p.h/2,cy));p.x=mx-p.w/2;p.y=my-p.h/2;
  cropSetPx(p);drawCrop();});
{const L=$('cropLayer');let drag=null;
  const pt=e=>{const r=L.getBoundingClientRect(),img=$('view'),sc=layerScale(),offx=(r.width-img.naturalWidth*sc)/2,offy=(r.height-img.naturalHeight*sc)/2;return[(e.clientX-r.left-offx)/sc,(e.clientY-r.top-offy)/sc];};
  // (which sides a point grabs: near a corner, both of its sides; near a side, that side; inside, the whole box)
  const grab=p=>{if(!S.cropBox)return null;const b=cropPx(),n=14/layerScale(),x1=b.x+b.w,y1=b.y+b.h;
    const inX=p[0]>b.x-n&&p[0]<x1+n,inY=p[1]>b.y-n&&p[1]<y1+n;if(!inX||!inY)return null;
    const sd={l:Math.abs(p[0]-b.x)<=n,r:Math.abs(p[0]-x1)<=n,t:Math.abs(p[1]-b.y)<=n,b:Math.abs(p[1]-y1)<=n};
    if(sd.l&&sd.r){sd.l=p[0]<b.x+b.w/2;sd.r=!sd.l;}if(sd.t&&sd.b){sd.t=p[1]<b.y+b.h/2;sd.b=!sd.t;}
    if(sd.l||sd.r||sd.t||sd.b)return sd;return p[0]>b.x&&p[0]<x1&&p[1]>b.y&&p[1]<y1?'move':null;};
  const cursor=g=>!g?'default':g==='move'?'move':(g.l&&g.t)||(g.r&&g.b)?'nwse-resize':(g.r&&g.t)||(g.l&&g.b)?'nesw-resize':g.l||g.r?'ew-resize':'ns-resize';
  L.addEventListener('pointerdown',e=>{if(e.button!==0)return;const p=pt(e),g=grab(p);if(!g)return;e.preventDefault();e.stopPropagation();L.setPointerCapture(e.pointerId);
    drag={g,p0:p,b0:cropPx()};L.style.cursor=cursor(g);});
  L.addEventListener('pointermove',e=>{const p=pt(e);if(!drag){L.style.cursor=cursor(grab(p));return;}
    const A=cropArea(),b=drag.b0,dx=p[0]-drag.p0[0],dy=p[1]-drag.p0[1],min=0.25*OUT_PPI,AX=A.x+A.w,AY=A.y+A.h;
    if(drag.g==='move'){const x=Math.max(A.x,Math.min(AX-b.w,b.x+dx)),y=Math.max(A.y,Math.min(AY-b.h,b.y+dy));cropSetPx({x,y,w:b.w,h:b.h});drawCrop();return;}
    const g=drag.g;let l=b.x,t=b.y,r=b.x+b.w,bt=b.y+b.h;
    // (each pulled side stays on the pattern and keeps the box at least 1/4" across)
    if(g.l)l=Math.max(A.x,Math.min(r-min,l+dx));if(g.r)r=Math.min(AX,Math.max(l+min,r+dx));
    if(g.t)t=Math.max(A.y,Math.min(bt-min,t+dy));if(g.b)bt=Math.min(AY,Math.max(t+min,bt+dy));
    // (square, for a circle: the side pulled sets the size; the other way follows, from the fixed corner or about the middle)
    if($('cropSquare').checked||e.shiftKey){const hz=g.l||g.r,vt=g.t||g.b;let s=hz&&vt?Math.max(r-l,bt-t):hz?r-l:bt-t;
      const room=(lo,hi,fixLo,fixHi,mid)=>fixLo!=null?hi-fixLo:fixHi!=null?fixHi-lo:2*Math.min(mid-lo,hi-mid);
      s=Math.min(s,room(A.x,AX,g.r?l:null,g.l?r:null,(l+r)/2),room(A.y,AY,g.b?t:null,g.t?bt:null,(t+bt)/2));
      if(g.l)l=r-s;else if(g.r)r=l+s;else{const c=(l+r)/2;l=c-s/2;r=c+s/2;}
      if(g.t)t=bt-s;else if(g.b)bt=t+s;else{const c=(t+bt)/2;t=c-s/2;bt=c+s/2;}}
    cropSetPx({x:l,y:t,w:r-l,h:bt-t});drawCrop();});
  L.addEventListener('pointerup',()=>{drag=null;});}
try{new ResizeObserver(()=>drawCrop()).observe($('view'));}catch(_){}
document.addEventListener('keydown',e=>{if(!S.cropOn)return;if(e.key==='Escape'){setCrop(false);return;}
  // (Enter crops, also straight after the Crop button was pressed; in a box being typed in, or on another button, it does that instead)
  const t=e.target||{},tag=t.tagName||'';
  if(e.key==='Enter'&&(t===$('cropBtn')||!/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(tag))){e.preventDefault();applyCrop();}});
// (the box on the page, as an outline in the picture's own pixels: four corners, or many points round an oval)
function cropOutline(){const b=cropPx(),out=[];
  if(cropShape()==='oval'){const n=360,cx=b.x+b.w/2,cy=b.y+b.h/2;for(let i=0;i<n;i++){const t=2*Math.PI*i/n;out.push([cx+b.w/2*Math.cos(t),cy+b.h/2*Math.sin(t)]);}}
  else out.push([b.x,b.y],[b.x+b.w,b.y],[b.x+b.w,b.y+b.h],[b.x,b.y+b.h]);
  return out.map(p=>pageToSrc(p[0],p[1]));}
// (the drawing's own line width: the middle length of dark runs across its lines)
function srcLineWidth(c){const W=c.width,H=c.height,d=c.getContext('2d').getImageData(0,0,W,H).data,inv=$('invert').checked,runs=[];
  for(let y=0;y<H;y+=Math.max(1,H>>8)){let k=0;for(let x=0;x<W;x++){const i=4*(y*W+x),l=.299*d[i]+.587*d[i+1]+.114*d[i+2],on=inv?l>128:l<128;
      if(on)k++;else{if(k>0&&k<0.05*W)runs.push(k);k=0;}}}
  runs.sort((a,b)=>a-b);return runs.length?runs[runs.length>>1]:0;}
function inkBox(c){const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,inv=$('invert').checked;let x0=c.width,y0=c.height,x1=-1,y1=-1;
  for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){const i=4*(y*c.width+x);const l=d[i+3]<128?(inv?0:255):Math.min(.299*d[i]+.587*d[i+1]+.114*d[i+2],Math.max(d[i],d[i+1],d[i+2])+40);
    if(inv?l>128:l<128){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;}}
  return x1<0?null:{x:x0,y:y0,w:x1-x0+1,h:y1-y0+1};}
function applyCrop(){if(!S.cropOn||!S.cropBox||!S.srcRaw)return;const b=cropPx();if(b.w<0.25*OUT_PPI||b.h<0.25*OUT_PPI){setStatus('Make the crop box bigger first',false);return;}
  const poly=cropOutline(),border=$('cropBorder').checked,inv=$('invert').checked,bg=inv?'#000':'#fff',fg=inv?'#fff':'#000';
  const z=sizeIn(),ppx=S.crop.w/z.w,ppy=S.crop.h/z.h;
  // (the border line: as wide as the drawing's own lines, so it looks like them before the lines are levelled)
  let lw=srcLineWidth(S.src);const want=widthIn()*(ppx+ppy)/2;if(!(lw>=2))lw=want;lw=Math.max(2,Math.min(lw,Math.max(3*want,4)));
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const[x,y]of poly){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}
  const pad=Math.ceil(lw)+4,ox=Math.floor(x0)-pad,oy=Math.floor(y0)-pad,W=Math.ceil(x1)+pad-ox,H=Math.ceil(y1)+pad-oy;
  const path=new Path2D();poly.forEach(([x,y],i)=>i?path.lineTo(x-ox,y-oy):path.moveTo(x-ox,y-oy));path.closePath();
  // (layers that join the lines are cut in with the picture; look-only layers are kept, moved to match)
  const joined=(S.layers||[]).filter(l=>l.inc&&l.vis&&l.img),kept=(S.layers||[]).filter(l=>!joined.includes(l));
  const c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d');g.fillStyle=bg;g.fillRect(0,0,W,H);
  g.save();g.clip(path);g.drawImage(S.srcRaw,-ox,-oy);
  if(joined.length){g.globalCompositeOperation=inv?'lighten':'darken';for(const l of joined){const m=layerMat(l);g.setTransform(m[0],m[1],m[2],m[3],m[4]-ox,m[5]-oy);g.drawImage(l.ink||l.img,0,0);}g.setTransform(1,0,0,1,0,0);g.globalCompositeOperation='source-over';}
  // (stroked twice as wide and clipped to the inside, so the line's outer edge is the cut edge: the panel is the size of the box)
  if(border){g.lineWidth=2*lw;g.strokeStyle=fg;g.lineJoin='miter';g.stroke(path);}
  g.restore();
  const box=inkBox(c);if(!box){setStatus('Nothing left inside the crop box',false);return;}
  S.cropUndo.push({raw:S.srcRaw,name:S.name,svg:S.svgLines,layers:S.layers,mode:S.go?S.mode:null,size:{w:z.w,h:z.h,lock:$('lockRatio').checked},crop:S.cropBox});
  const name=/-cropped$/.test(S.name)?S.name:S.name+'-cropped',lock=Math.abs(ppx/ppy-1)<0.01;
  // (the same scale as before: the size is the cut picture's inked area at the old pixels per inch)
  try{localStorage.setItem('lll-size:'+name+':'+W+'x'+H,JSON.stringify({w:box.w/ppx,h:box.h/ppy,lock}));}catch(e){}
  if(S.cropUndo.length>10)S.cropUndo.shift();
  // (fixes and glass picks move with the picture; the ones for parts cut off are dropped, and so are mirror-half
  // fixes, whose middle line is a different one on the cut picture)
  const ins=(x,y)=>g.isPointInPath(path,x-ox,y-oy),mv=(x,y)=>[x-ox,y-oy];let dropped=0;
  const fixes=[];for(const f of S.fixes||[]){const n=JSON.parse(JSON.stringify(f));let ok;
    if(f.mode==='half')ok=false;
    else if(f.mode==='area'){ok=ins(f.x0,f.y0)||ins(f.x1,f.y1)||ins(f.x0,f.y1)||ins(f.x1,f.y0)||ins((f.x0+f.x1)/2,(f.y0+f.y1)/2);[n.x0,n.y0]=mv(f.x0,f.y0);[n.x1,n.y1]=mv(f.x1,f.y1);}
    else if(f.mode==='line'){ok=ins(f.ax,f.ay)||ins(f.bx,f.by);[n.ax,n.ay]=mv(f.ax,f.ay);[n.bx,n.by]=mv(f.bx,f.by);}
    else if(Array.isArray(f.pts)){ok=false;for(let i=0;i<f.pts.length;i+=2){if(ins(f.pts[i],f.pts[i+1]))ok=true;n.pts[i]=f.pts[i]-ox;n.pts[i+1]=f.pts[i+1]-oy;}}
    else if(isFinite(f.sx)&&isFinite(f.sy)){ok=ins(f.sx,f.sy);[n.sx,n.sy]=mv(f.sx,f.sy);}
    else ok=false;
    if(ok)fixes.push(n);else dropped++;}
  const tags=(S.prTags||[]).filter(t=>ins(t.sx,t.sy)).map(t=>({...t,sx:t.sx-ox,sy:t.sy-oy}));
  const mode=S.go?S.mode:null;S.cropOn=false;S.cropBox=null;
  S.cropLoading=true;try{loadImage(c,name,false);}finally{S.cropLoading=false;}
  S.fixes=fixes;S.undo=[];saveFixes();S.prTags=tags;priceSaveTags();if(S.fixMode||fixes.length)drawFixLayer();
  if(kept.length){S.layers=kept.map(l=>({...l,m:{...l.m,x:l.m.x-ox,y:l.m.y-oy}}));rebuildSrc();layersBox();drawLayers();}
  if(mode)setMode(mode);
  setCrop(false);setStatus('Cropped to '+fit2(box.w/ppx)+' × '+fit2(box.h/ppy)+' in'+(border?', with a lead line round the edge':''),false);}
$('cropApply').addEventListener('click',applyCrop);
$('cropUndo').addEventListener('click',()=>{const u=S.cropUndo.pop();if(!u)return;
  try{localStorage.setItem('lll-size:'+u.name+':'+u.raw.width+'x'+u.raw.height,JSON.stringify(u.size));}catch(e){}
  const c=u.raw;c.__svgLines=u.svg;S.cropLoading=true;try{loadImage(c,u.name,false);}finally{S.cropLoading=false;}
  if(u.layers&&u.layers.length){S.layers=u.layers;rebuildSrc();findCrop();prepare();layersBox();drawLayers();}
  if(u.mode)setMode(u.mode);
  S.cropBox=u.crop;cropSync();drawCrop();setStatus('Crop undone',false);});
