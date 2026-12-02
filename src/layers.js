// ---- Layers: drawings laid over the pattern ----
// Open a second picture (a drawing you traced over the pattern, a photo, another version) as a layer over the
// pattern. Each layer can be shown or hidden, faded, drawn in a colour of its own, moved, sized and turned to line
// up, and set either to look only (it is just shown, for comparing) or to join the lines (its lines are added to
// the pattern's before the lines are made, so they are levelled with the rest). The layers are kept in the project.
// A layer's place is kept as a map from its own pixels to the pattern picture's pixels: moved by x, y, turned by
// r (radians) about its top-left corner, and sized by s.
S.layers=S.layers||[];S.lyEditL=null;
function layersMerged(){return(S.layers||[]).some(l=>l.inc&&l.vis);}
function layerMat(l){const c=Math.cos(l.m.r)*l.m.s,s=Math.sin(l.m.r)*l.m.s;return[c,s,-s,c,l.m.x,l.m.y];}   // (a b c d e f, as canvas and SVG take it)
// (the pattern picture the lines are made from: your own picture, made lighter-lead if that is on, with the lines
// of every layer set to join the lines laid on it, darker wins)
function rebuildSrc(){if(!S.srcRaw)return;const base=$('lightLead').checked?lightLeadCanvas(S.srcRaw):S.srcRaw;const inc=(S.layers||[]).filter(l=>l.inc&&l.vis&&l.img);
  if(!inc.length){S.src=base;return;}
  const c=document.createElement('canvas');c.width=base.width;c.height=base.height;const g=c.getContext('2d');g.drawImage(base,0,0);g.globalCompositeOperation='darken';
  for(const l of inc){g.setTransform(...layerMat(l));g.drawImage(l.ink||l.img,0,0);}
  g.setTransform(1,0,0,1,0,0);g.globalCompositeOperation='source-over';S.src=c;}
// (the layer's lines alone, as dark on white, for joining: a coloured or tinted drawing counts by how dark it is)
function layerInk(img){const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0);
  const d=g.getImageData(0,0,c.width,c.height);for(let i=0;i<d.data.length;i+=4){const a=d.data[i+3]/255,v=Math.round(255-(255-(.299*d.data[i]+.587*d.data[i+1]+.114*d.data[i+2]))*a);d.data[i]=d.data[i+1]=d.data[i+2]=v;d.data[i+3]=255;}
  g.putImageData(d,0,0);return c;}
let layersRebuildT=0;
function layersChanged(remade){saveNote();layersBox();drawLayers();
  // (a layer that joins the lines: the lines are made again, a moment after the last change)
  if(remade){clearTimeout(layersRebuildT);layersRebuildT=setTimeout(()=>{rebuildSrc();const was=S.crop;findCrop();if($('lockRatio').checked&&was&&(was.w!==S.crop.w||was.h!==S.crop.h)){const z=sizeIn(),r=S.crop.h/S.crop.w;$('sizeH').value=fit2(z.w*r);updateLabels();}prepare();},250);}}
function saveNote(){}
// ---- the list in the left rail ----
const LAYER_COLS=[['#d62828','red'],['#1d6fd6','blue'],['#1a9b55','green'],['#8a3fd1','purple'],['#e07a00','orange'],['','as it is']];
function layersBox(){const B=$('layersBox');if(!B)return;const L=S.layers||[];
  let h=`<div class="label">Layers</div><p class="hint">Lay a drawing you traced, or any picture, over the pattern. Show or hide it, fade it, line it up, and choose whether its lines join the pattern’s.</p>`;
  h+=L.map((l,i)=>`<div class="lay-item${S.lyEditL===l.id?' editing':''}" data-lid="${l.id}">
    <div class="lay-row"><label class="lay-eye" title="Show or hide this layer"><input type="checkbox" data-lk="vis"${l.vis?' checked':''} aria-label="Show ${escH(l.name)}"></label>
      <input type="text" data-lk="name" value="${escH(l.name)}" aria-label="Layer name" class="lay-name">
      <button class="lay-del" data-lact="del" title="Remove this layer" aria-label="Remove ${escH(l.name)}">×</button></div>
    <div class="lay-row"><span class="hint">Fade</span><input type="range" min="0.1" max="1" step="0.05" data-lk="op" value="${l.op}" aria-label="How strongly ${escH(l.name)} shows">
      <select data-lk="col" aria-label="Colour of ${escH(l.name)}">${LAYER_COLS.map(([v,t])=>`<option value="${v}"${l.col===v?' selected':''}>${t}</option>`).join('')}</select></div>
    <div class="lay-row"><div class="seg" role="group" aria-label="What ${escH(l.name)} does"><button data-lact="look" aria-pressed="${!l.inc}">Look only</button><button data-lact="inc" aria-pressed="${!!l.inc}">Join the lines</button></div></div>
    <div class="lay-row"><button data-lact="align" aria-pressed="${S.lyEditL===l.id}">${S.lyEditL===l.id?'Done lining up':'Line it up'}</button>${i>0?`<button data-lact="up" title="Draw this layer under the one above">Move up</button>`:''}</div>
    ${S.lyEditL===l.id?`<div class="lay-align"><p class="hint">Drag the layer on the picture to move it.</p>
      <label class="pr-num"><span>Size</span><span class="pr-in"><input type="number" step="0.1" min="1" data-la="s" value="${(l.m.s*100/l.base).toFixed(1)}"><i>%</i></span></label>
      <label class="pr-num"><span>Turn</span><span class="pr-in"><input type="number" step="0.25" data-la="r" value="${(l.m.r*180/Math.PI).toFixed(2)}"><i>°</i></span></label>
      <div class="lay-row"><button data-lact="fit">Fit to the pattern</button><button data-lact="reset">Start over</button></div></div>`:''}
  </div>`).join('');
  h+=`<label class="lay-add">Add a layer<input type="file" accept="image/*,.svg,image/svg+xml" id="layerFile" hidden></label>`;
  B.innerHTML=h;}
{const B=$('layersBox');
  B.addEventListener('change',e=>{const t=e.target;
    if(t.id==='layerFile'){const f=t.files&&t.files[0];if(f)layerAdd(f);t.value='';return;}
    const it=t.closest('.lay-item');if(!it)return;const l=S.layers.find(x=>x.id===it.dataset.lid);if(!l)return;
    if(t.dataset.lk==='vis'){l.vis=t.checked;layersChanged(l.inc);}
    else if(t.dataset.lk==='col'){l.col=t.value;layersChanged(false);}
    else if(t.dataset.la){const v=+t.value;if(!isFinite(v))return;const cx=l.w/2,cy=l.h/2,before=applyM(l,[cx,cy]);
      if(t.dataset.la==='s')l.m.s=Math.max(0.01,v/100*l.base);else l.m.r=v*Math.PI/180;
      // (sized and turned about its middle, so it stays where it is)
      const after=applyM(l,[cx,cy]);l.m.x+=before[0]-after[0];l.m.y+=before[1]-after[1];layersChanged(l.inc);}});
  B.addEventListener('input',e=>{const t=e.target,it=t.closest('.lay-item');if(!it)return;const l=S.layers.find(x=>x.id===it.dataset.lid);if(!l)return;
    if(t.dataset.lk==='op'){l.op=+t.value;drawLayers();}else if(t.dataset.lk==='name'){l.name=t.value.slice(0,60);}});
  B.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const it=b.closest('.lay-item');if(!it)return;const i=S.layers.findIndex(x=>x.id===it.dataset.lid),l=S.layers[i];if(!l)return;
    const k=b.dataset.lact;
    if(k==='del'){if(b.dataset.sure!=='1'){b.dataset.sure='1';b.classList.add('sure');b.textContent='Remove '+(l.name||'this layer')+'?';setTimeout(()=>{if(b.isConnected){b.dataset.sure='';b.classList.remove('sure');b.textContent='×';}},4000);return;}
      S.layers.splice(i,1);if(S.lyEditL===l.id)S.lyEditL=null;layersChanged(l.inc);return;}
    if(k==='look'||k==='inc'){const was=l.inc;l.inc=k==='inc';if(was!==l.inc)layersChanged(true);return;}
    if(k==='align'){S.lyEditL=S.lyEditL===l.id?null:l.id;if(S.lyEditL&&S.view!=='original'&&!S.go){}layersChanged(false);return;}
    if(k==='up'){S.layers.splice(i,1);S.layers.splice(i-1,0,l);layersChanged(l.inc);return;}
    if(k==='fit'){layerFit(l);layersChanged(l.inc);return;}
    if(k==='reset'){layerFit(l);l.m.r=0;layerFit(l);layersChanged(l.inc);return;}});}
function applyM(l,[x,y]){const m=layerMat(l);return[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];}
// (fitted: sized so its drawing covers the pattern's drawing, the two drawings' middles together)
function inkBox(c){const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let x0=c.width,y0=c.height,x1=-1,y1=-1;
  for(let y=0;y<c.height;y+=2)for(let x=0;x<c.width;x+=2){const i=4*(y*c.width+x);if(d[i]<128){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;}}
  return x1<0?{x:0,y:0,w:c.width,h:c.height}:{x:x0,y:y0,w:x1-x0+1,h:y1-y0+1};}
function layerFit(l){const cr=S.crop||{x:0,y:0,w:S.srcRaw.width,h:S.srcRaw.height},ib=l.inkBox||(l.inkBox=inkBox(l.ink));
  const s=Math.min(cr.w/ib.w,cr.h/ib.h);l.m.s=s;l.base=l.base||s;
  const mid=applyM(l,[ib.x+ib.w/2,ib.y+ib.h/2]);l.m.x+=cr.x+cr.w/2-mid[0];l.m.y+=cr.y+cr.h/2-mid[1];}
function layerAdd(file){const isSvg=/svg/i.test(file.type)||/\.svg$/i.test(file.name||'');const url=URL.createObjectURL(file),img=new Image();
  img.onload=()=>{// (kept no larger than 2500 pixels across, on white)
    let w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;if(isSvg&&(!w||!h)){w=1000;h=1000;}
    const k=Math.min(isSvg?2500/Math.max(w,h):1,2500/Math.max(w,h)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));
    const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(url);
    const l=layerMake({name:(file.name||'Layer').replace(/\.[a-z0-9]+$/i,''),img:c});layerFit(l);l.base=l.m.s;S.layers.push(l);S.lyEditL=l.id;
    $('note').textContent='Added the layer '+l.name+'. It is sized to cover the pattern; drag it to line it up, or set its size and turn on the left.';layersChanged(false);};
  img.onerror=()=>{URL.revokeObjectURL(url);$('note').textContent='That picture could not be opened as a layer. Try a PNG, JPG or SVG.';};img.src=url;}
function layerMake(o){const l={id:'L'+Date.now().toString(36)+Math.floor(Math.random()*1e4).toString(36),name:o.name||'Layer',img:o.img,w:o.img.width,h:o.img.height,
    m:o.m||{x:0,y:0,s:1,r:0},base:o.base||1,vis:o.vis!==false,op:o.op!=null?o.op:0.7,col:o.col!=null?o.col:'#d62828',inc:!!o.inc};
  l.ink=layerInk(l.img);l.url=l.img.toDataURL(l.w*l.h>2e6?'image/jpeg':'image/png',0.9);return l;}
// ---- showing the layers over the picture ----
// (the map from the pattern picture's pixels to the picture on screen, from where three points land)
function srcToViewMat(){try{const a=srcToPage(0,0),b=srcToPage(1000,0),c=srcToPage(0,1000);return[(b[0]-a[0])/1000,(b[1]-a[1])/1000,(c[0]-a[0])/1000,(c[1]-a[1])/1000,a[0],a[1]];}catch(e){return null;}}
function mul(A,B){return[A[0]*B[0]+A[2]*B[1],A[1]*B[0]+A[3]*B[1],A[0]*B[2]+A[2]*B[3],A[1]*B[2]+A[3]*B[3],A[0]*B[4]+A[2]*B[5]+A[4],A[1]*B[4]+A[3]*B[5]+A[5]];}
function drawLayers(){const L=$('layersLayer'),img=$('view');if(!L)return;const vis=(S.layers||[]).filter(l=>l.vis);
  if(!vis.length||!img.naturalWidth||!S.crop||!S.sx||S.priceOn||S.layoutOn||S.view==='compare'){L.innerHTML='';L.style.display='none';return;}
  L.style.display='';L.style.left=img.offsetLeft+'px';L.style.top=img.offsetTop+'px';L.style.width=img.offsetWidth+'px';L.style.height=img.offsetHeight+'px';
  L.setAttribute('viewBox','0 0 '+img.naturalWidth+' '+img.naturalHeight);L.setAttribute('preserveAspectRatio','xMidYMid meet');
  const P=srcToViewMat();if(!P){L.innerHTML='';return;}
  let h='<defs>';for(const l of vis)if(l.col){const r=parseInt(l.col.slice(1,3),16)/255,g=parseInt(l.col.slice(3,5),16)/255,b=parseInt(l.col.slice(5,7),16)/255;
    // (the layer's dark lines in its colour; its white left clear, so the pattern shows through)
    h+=`<filter id="lt_${l.id}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0 0 0 0 ${r.toFixed(3)}  0 0 0 0 ${g.toFixed(3)}  0 0 0 0 ${b.toFixed(3)}  -0.299 -0.587 -0.114 1 0"/></filter>`;}
  h+='</defs>';
  // (drawn bottom of the list first, so the top of the list is on top)
  for(const l of vis.slice().reverse()){const M=mul(P,layerMat(l));
    h+=`<g class="lay-g${S.lyEditL===l.id?' editing':''}" data-lid="${l.id}" opacity="${l.op}"><image href="${l.url}" width="${l.w}" height="${l.h}" transform="matrix(${M.map(v=>+v.toFixed(5)).join(' ')})"${l.col?` filter="url(#lt_${l.id})"`:''} preserveAspectRatio="none"/>`+
      (S.lyEditL===l.id?`<polygon class="lay-frame" points="${[[0,0],[l.w,0],[l.w,l.h],[0,l.h]].map(([x,y])=>[M[0]*x+M[2]*y+M[4],M[1]*x+M[3]*y+M[5]].map(v=>v.toFixed(1)).join(',')).join(' ')}"/>`:'')+'</g>';}
  L.innerHTML=h;L.classList.toggle('aligning',!!S.lyEditL);}
{const L=$('layersLayer');let drag=null;
  const at=e=>{const r=L.getBoundingClientRect(),img=$('view'),sc=Math.min(r.width/img.naturalWidth,r.height/img.naturalHeight),ox=(r.width-img.naturalWidth*sc)/2,oy=(r.height-img.naturalHeight*sc)/2;return[(e.clientX-r.left-ox)/sc,(e.clientY-r.top-oy)/sc];};
  L.addEventListener('pointerdown',e=>{if(!S.lyEditL||e.button!==0)return;const l=S.layers.find(x=>x.id===S.lyEditL);if(!l)return;const P=srcToViewMat();if(!P)return;
    drag={l,p0:at(e),m0:{...l.m},P};L.setPointerCapture(e.pointerId);e.preventDefault();});
  L.addEventListener('pointermove',e=>{if(!drag)return;const q=at(e),dx=q[0]-drag.p0[0],dy=q[1]-drag.p0[1],P=drag.P,det=P[0]*P[3]-P[1]*P[2];
    // (the move on screen, back in the pattern picture's pixels)
    drag.l.m.x=drag.m0.x+(P[3]*dx-P[2]*dy)/det;drag.l.m.y=drag.m0.y+(-P[1]*dx+P[0]*dy)/det;
    const gEl=L.querySelector(`.lay-g[data-lid="${drag.l.id}"]`);if(gEl)gEl.setAttribute('transform',`translate(${dx} ${dy})`);});
  const end=()=>{if(!drag)return;const l=drag.l;drag=null;layersChanged(l.inc);};
  L.addEventListener('pointerup',end);L.addEventListener('pointercancel',end);}
// ---- in the project file ----
function layersProjectData(){return(S.layers||[]).map(l=>({name:l.name,image:l.url,m:l.m,base:l.base,vis:l.vis,op:l.op,col:l.col,inc:l.inc}));}
async function layersProjectLoad(list){S.layers=[];S.lyEditL=null;if(!Array.isArray(list)){layersBox();drawLayers();return;}
  for(const o of list){if(!o||typeof o.image!=='string'||!/^data:image\/(png|jpeg);base64,/.test(o.image))continue;const im=new Image();im.src=o.image;try{await im.decode();}catch(e){continue;}
    const c=document.createElement('canvas');c.width=im.naturalWidth;c.height=im.naturalHeight;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(im,0,0);
    const m=o.m&&['x','y','s','r'].every(k=>isFinite(o.m[k]))?{x:+o.m.x,y:+o.m.y,s:Math.max(1e-4,+o.m.s),r:+o.m.r}:null;
    S.layers.push(layerMake({name:String(o.name||'Layer').slice(0,60),img:c,m,base:isFinite(o.base)&&o.base>0?+o.base:(m?m.s:1),vis:o.vis!==false,op:isFinite(o.op)?Math.max(0.1,Math.min(1,+o.op)):0.7,
      col:typeof o.col==='string'&&(/^#[0-9a-f]{6}$/i.test(o.col)||o.col==='')?o.col:'#d62828',inc:!!o.inc}));}
  layersChanged(layersMerged());}
layersBox();
