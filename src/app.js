
(function(){
const $=id=>document.getElementById(id);
const OUT_PPI=300, MARGIN_IN=0.25, MAX_WORK=3000, PAD=6, SVG_LONG=3600;
const S={name:'sample-pattern',src:null,crop:null,work:null,workPPI:0,strokes:null,offs:null,stats:null,
  view:'result',zoom:'fit',running:false,pending:false,loadId:0,runId:0,otsu:128,sample:true,dl:null,
  resultBlob:null,resultURL:null,overlayURL:null,origURL:null,svg:null,borderFlags:null,
  fixes:[],fixKey:null,junctions:[],fixMode:false,fixSel:null};

const worker=new Worker(URL.createObjectURL(new Blob([$('worker-src').textContent],{type:'text/javascript'})));
worker.onmessage=e=>{const m=e.data;
  if(m.type==='progress')setStatus(m.text,true);
  else if(m.type==='previewGuides'){if(typeof penPreviewDone==='function')penPreviewDone(m);}
  else if(m.type==='loaded'){if(m.id!==S.loadId)return;S.otsu=m.otsu;if($('threshAuto').checked)$('thresh').value=m.otsu;updateLabels();S.running=false;run();}
  else if(m.type==='done'){S.running=false;if(!S.go){S.pending=false;return;}
    if(S.pending){S.pending=false;run();return;}
    S.rawStrokes=m.pts;S.rawOffs=m.offs;S.rawHw=m.hw;S.rawFill=m.fill;S.rawFcurve=m.fcurve;S.areaCache=null;S.offs=m.offs;S.hw=m.hw;S.stats=m.stats;S.rot=m.rot||0;if(m.axes)S.axes=m.axes;S.fill=m.fill;S.fcurve=m.fcurve;S.junctions=m.junctions||[];S.strokes=applyDrags();markBorder();render();drawFixLayer();
    if(S.symWaiting&&S.symPending){S.symWaiting=false;if(symAxisOf(S.symPending)){drawFixLayer();symMenu();}}
    if(m.rect&&!m.rect.ok){setStatus('No oval border found to make rectangular ('+(m.ms/1000).toFixed(1)+' s)',false);return;}
    setStatus('Done in '+(m.ms/1000).toFixed(1)+' s'+(m.rect&&m.rect.ok?' · border made rectangular, '+m.rect.pieces+' border pieces':''),false);}
  else if(m.type==='error'){S.running=false;setStatus('Could not process this image: '+m.message,false);}};
function setStatus(t,busy){$('statusText').textContent=t;$('status').classList.toggle('busy',!!busy);}

// ---- units ----
const UNIT={in:1,pt:1/72,mm:1/25.4};
function toIn(v){return(+v)*UNIT[$('unit').value];}
function fromIn(v){return v/UNIT[$('unit').value];}
function fmtUnit(inches){const u=$('unit').value;const v=fromIn(inches);return(u==='in'?v.toFixed(4):v.toFixed(2))+' '+u;}
function widthIn(){const v=toIn($('widthNum').value);return v>0?v:0.03125;}
function borderIn(){const v=toIn($('borderNum').value);return v>0?v:0.125;}
function sizeIn(){const w=+$('sizeW').value,h=+$('sizeH').value;return{w:w>0?w:9,h:h>0?h:12};}
function fit2(v){return Math.round(v*100)/100;}
function syncSize(changed){if(!S.crop||!$('lockRatio').checked)return;const r=S.crop.h/S.crop.w;
  if(changed==='w')$('sizeH').value=fit2(sizeIn().w*r);else $('sizeW').value=fit2(sizeIn().h/r);}

// ---- load & prepare ----
function loadImage(img,name,isSample){
  // (marks painted with the pens and not applied belong to the picture they were painted on)
  if(S.penMarks&&S.penMarks.length){S.penMarks=[];S.penPreview=[];if(typeof penBar==='function')penBar();}
  const c=document.createElement('canvas');c.width=img.width||img.naturalWidth;c.height=img.height||img.naturalHeight;
  const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0,c.width,c.height);
  S.svgLines=img.__svgLines||null;
  S.srcRaw=c;S.layers=[];S.lyEditL=null;rebuildSrc();S.name=name;S.sample=isSample;S.go=false;S.strokes=null;if(S.resultURL)URL.revokeObjectURL(S.resultURL);S.resultURL=null;S.resultBlob=null;S.svg=null;
  if(S.fixMode)$('fixBtn').click();closeFixPop();waitForGo();
  loadFixes(name,c.width,c.height);
  $('fileName').textContent=name;$('sampleTag').hidden=!isSample;$('saveProject').disabled=false;$('sSize').textContent=c.width+' × '+c.height+' px';
  // (the old picture is let go only once the view shows the new one: let go while still showing, the browser asks for it again and fails)
  if(!S.cropLoading)S.cropUndo=[];const oldURL=S.origURL;S.origURL=null;c.toBlob(b=>{S.origURL=URL.createObjectURL(b);if(S.view==='original')showView();if(oldURL)setTimeout(()=>URL.revokeObjectURL(oldURL),2000);});
  findCrop();
  // (the size this picture was last used at here, or the size a saved PNG says it was made at; otherwise the
  // longest side stays as it is and the other follows the picture)
  let known=null;try{known=JSON.parse(localStorage.getItem(sizeKey())||'null');}catch(e){}if(!known&&!isSample)known=S.fileSize;S.fileSize=null;
  if(!known&&S.pdfDpi)known={w:S.crop.w/S.pdfDpi,h:S.crop.h/S.pdfDpi,lock:true};S.pdfDpi=0;
  if(known&&known.w>0&&known.h>0){$('lockRatio').checked=!!known.lock;$('sizeW').value=fit2(known.w);$('sizeH').value=fit2(known.h);updateLabels();}
  else if(!isSample||$('lockRatio').checked){$('lockRatio').checked=true;const z=sizeIn(),L=Math.max(z.w,z.h);const r=S.crop.h/S.crop.w;
    if(r>=1){$('sizeH').value=fit2(L);$('sizeW').value=fit2(L/r);}else{$('sizeW').value=fit2(L);$('sizeH').value=fit2(L*r);}}
  prepare();}
// A photo of a finished panel soldered with silver or copper: the lines are lighter than dark glass and greyer
// than coloured glass. Each pixel that is grey (little colour) and not dark counts as line. The panel is the glass
// with those thin lines closed over; a band of grey round its edge is the outer came, and the line where that band
// meets the glass is the panel's outer line (made an exact oval when the edge is one). The picture is turned into
// a plain black line drawing of that, which the rest of the tool works on as it would any drawing.
function lightLeadCanvas(c){const W=c.width,H=c.height,N=W*H,d=c.getContext('2d').getImageData(0,0,W,H).data;
  const lead=new Uint8Array(N);for(let i=0;i<N;i++){const r=d[4*i],g=d[4*i+1],b=d[4*i+2],mx=Math.max(r,g,b),mn=Math.min(r,g,b);lead[i]=d[4*i+3]>=128&&mx>=55&&(mx-mn)<0.55*mx?1:0;}
  // (distance to the nearest set pixel: two passes)
  const dist=a=>{const D=new Float32Array(N),INF=1e9;for(let i=0;i<N;i++)D[i]=a[i]?0:INF;
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=y*W+x;if(!D[i])continue;let v=D[i];if(x>0)v=Math.min(v,D[i-1]+1);if(y>0){v=Math.min(v,D[i-W]+1);if(x>0)v=Math.min(v,D[i-W-1]+1.4142);if(x<W-1)v=Math.min(v,D[i-W+1]+1.4142);}D[i]=v;}
    for(let y=H-1;y>=0;y--)for(let x=W-1;x>=0;x--){const i=y*W+x;if(!D[i])continue;let v=D[i];if(x<W-1)v=Math.min(v,D[i+1]+1);if(y<H-1){v=Math.min(v,D[i+W]+1);if(x<W-1)v=Math.min(v,D[i+W+1]+1.4142);if(x>0)v=Math.min(v,D[i+W-1]+1.4142);}D[i]=v;}return D;};
  const grow=(a,r)=>{const D=dist(a),o=new Uint8Array(N);for(let i=0;i<N;i++)o[i]=D[i]<=r?1:0;return o;};
  const shrink=(a,r)=>{const b=new Uint8Array(N);for(let i=0;i<N;i++)b[i]=a[i]?0:1;const D=dist(b),o=new Uint8Array(N);for(let i=0;i<N;i++)o[i]=D[i]>r?1:0;return o;};
  // (holes filled, then only the largest piece kept)
  const solid=a=>{const out=new Uint8Array(N),st=[];for(let x=0;x<W;x++){st.push(x,(H-1)*W+x);}for(let y=0;y<H;y++){st.push(y*W,y*W+W-1);}
      const seen=new Uint8Array(N);while(st.length){const i=st.pop();if(seen[i]||a[i])continue;seen[i]=1;const y=(i/W)|0,x=i-y*W;if(x>0)st.push(i-1);if(x<W-1)st.push(i+1);if(y>0)st.push(i-W);if(y<H-1)st.push(i+W);}
      for(let i=0;i<N;i++)out[i]=seen[i]?0:1;
      const lab=new Int32Array(N);let best=0,bs=0,n=0;for(let s0=0;s0<N;s0++){if(!out[s0]||lab[s0])continue;n++;let c=0;st.push(s0);lab[s0]=n;
        while(st.length){const i=st.pop();c++;const y=(i/W)|0,x=i-y*W;for(const j of[x>0?i-1:-1,x<W-1?i+1:-1,y>0?i-W:-1,y<H-1?i+W:-1])if(j>=0&&out[j]&&!lab[j]){lab[j]=n;st.push(j);}}
        if(c>bs){bs=c;best=n;}}
      for(let i=0;i<N;i++)out[i]=lab[i]===best?1:0;return out;};
  // (the lines' width: the middle run of line across)
  const runs=[];for(let y=0;y<H;y+=2){let k=0;for(let x=0;x<W;x++){if(lead[y*W+x])k++;else{if(k>0&&k<40)runs.push(k);k=0;}}}runs.sort((a,b)=>a-b);
  const lw=runs.length?Math.max(2,runs[runs.length>>1]):3,r=Math.max(2,Math.round(0.9*lw));
  const glass=new Uint8Array(N);for(let i=0;i<N;i++)glass[i]=lead[i]?0:1;
  let panel=solid(shrink(grow(glass,r),r));panel=solid(grow(shrink(panel,2*r),2*r));
  const out=new Uint8Array(N);for(let i=0;i<N;i++)out[i]=panel[i]?0:1;let inside=dist(out);
  // (an oval edge: fitted, so the outer line is exact; where the panel runs off the picture the fit leaves that part out)
  {const P=[];for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){const i=y*W+x;if(panel[i]&&(!panel[i-1]||!panel[i+1]||!panel[i-W]||!panel[i+W]))P.push(x,y);}
    if(P.length>40){const M=Array.from({length:5},()=>new Float64Array(6)),cx=W/2,cy=H/2,sc=2/Math.max(W,H);
      for(let k=0;k<P.length;k+=2){const x=(P[k]-cx)*sc,y=(P[k+1]-cy)*sc,v=[x*x,x*y,y*y,x,y];for(let a=0;a<5;a++){for(let b=0;b<5;b++)M[a][b]+=v[a]*v[b];M[a][5]+=v[a];}}
      for(let a=0;a<5;a++){let piv=a;for(let b=a+1;b<5;b++)if(Math.abs(M[b][a])>Math.abs(M[piv][a]))piv=b;[M[a],M[piv]]=[M[piv],M[a]];const q=M[a][a];if(Math.abs(q)<1e-12)break;for(let b=a;b<6;b++)M[a][b]/=q;for(let e=0;e<5;e++)if(e!==a){const f=M[e][a];for(let b=a;b<6;b++)M[e][b]-=f*M[a][b];}}
      const[A,B,C,D,E]=M.map(row=>row[5]);
      if(4*A*C-B*B>0){const g=(x,y)=>{const X=(x-cx)*sc,Y=(y-cy)*sc,F=A*X*X+B*X*Y+C*Y*Y+D*X+E*Y-1,gx=(2*A*X+B*Y+D)*sc,gy=(B*X+2*C*Y+E)*sc;return-F/(Math.hypot(gx,gy)||1e-9);};
        let err=0;for(let k=0;k<P.length;k+=2)err+=Math.abs(g(P[k],P[k+1]));err/=P.length/2;
        if(err<0.01*Math.max(W,H)){const I=new Float32Array(N);for(let y=0;y<H;y++)for(let x=0;x<W;x++)I[y*W+x]=g(x,y);inside=I;}}}}
  // (the outer came: a band round the edge where grey runs high; its inner side is the outer line)
  const lim=Math.max(6,Math.round(0.06*Math.max(W,H))),fr=new Float64Array(lim),ct=new Float64Array(lim);
  for(let i=0;i<N;i++){const k=Math.floor(inside[i]);if(k>=0&&k<lim){ct[k]++;fr[k]+=lead[i];}}for(let k=0;k<lim;k++)fr[k]=ct[k]?fr[k]/ct[k]:0;
  let base=0,nb=0;for(let k=lim>>1;k<lim;k++){base+=fr[k];nb++;}base/=nb||1;
  // (the band runs from the edge in for as long as grey stays well above what the glass further in has)
  const hi=Math.max(0.2,3*base);let pk=0;if(fr[0]>=hi||fr[1]>=hi)for(let k=0;k<(lim>>1);k++)if(fr[k]>=hi)pk=k;
  const o=document.createElement('canvas');o.width=W;o.height=H;const g=o.getContext('2d'),im=g.createImageData(W,H),q=im.data;
  for(let i=0;i<N;i++){const t=inside[i],on=(lead[i]&&t>pk+(pk?1.5:0.5)*lw)||Math.abs(t-pk-lw/2)<lw/2;const v=on?0:255;q[4*i]=q[4*i+1]=q[4*i+2]=v;q[4*i+3]=255;}
  g.putImageData(im,0,0);return o;}
function findCrop(){const c=S.src,d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;const inv=$('invert').checked;
  let x0=c.width,y0=c.height,x1=-1,y1=-1;
  for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){const i=4*(y*c.width+x);const l=d[i+3]<128?(inv?0:255):Math.min(.299*d[i]+.587*d[i+1]+.114*d[i+2],Math.max(d[i],d[i+1],d[i+2])+40);
    if(inv?l>128:l<128){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;}}
  S.crop=x1<0?{x:0,y:0,w:c.width,h:c.height}:{x:x0,y:y0,w:x1-x0+1,h:y1-y0+1};}
function prepare(){if(!S.src)return;if(S.go)holdSaves();
  const cr=S.crop,z=sizeIn();
  // work at 300 px per inch, or less for very large panels; stretching (if any) happens here,
  // before the lines are rebuilt, so every line still comes out at one width
  S.workPPI=Math.min(OUT_PPI,MAX_WORK/Math.max(z.w,z.h));
  S.sx=z.w*S.workPPI/cr.w;S.sy=z.h*S.workPPI/cr.h;
  const ww=Math.round((cr.w+2*PAD)*S.sx),wh=Math.round((cr.h+2*PAD)*S.sy);
  const w=document.createElement('canvas');w.width=ww;w.height=wh;const g=w.getContext('2d');
  g.fillStyle=$('invert').checked?'#000':'#fff';g.fillRect(0,0,ww,wh);g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';
  g.drawImage(S.src,cr.x-PAD,cr.y-PAD,cr.w+2*PAD,cr.h+2*PAD,0,0,ww,wh);
  const d=g.getImageData(0,0,ww,wh).data;const gr=new Uint8Array(ww*wh);
  // A colored pattern (glass filled in with color) has dark colors, like deep blue or green, that are
  // as dark as a gray line once the color is dropped. Lead lines are dark in every color, glass is not,
  // so for those patterns each pixel counts as dark only as far as its brightest color is dark.
  // (Line drawings done in colored ink keep the usual brightness, so their lines still show.)
  let colored=0,seen=0;for(let i=0;i<ww*wh;i+=7){const r=d[4*i],gg=d[4*i+1],b=d[4*i+2],mx=Math.max(r,gg,b),mn=Math.min(r,gg,b);seen++;if(mx-mn>60&&mx>70)colored++;}
  S.colorFill=colored>0.15*seen;
  // (also each pixel's brightest colour and how coloured it is, for a photo of a finished panel)
  const mxa=new Uint8Array(ww*wh),cha=new Uint8Array(ww*wh);for(let i=0;i<ww*wh;i++){const r=d[4*i],g2=d[4*i+1],b=d[4*i+2],mx=Math.max(r,g2,b);mxa[i]=mx;cha[i]=mx-Math.min(r,g2,b);}
  for(let i=0;i<ww*wh;i++)gr[i]=S.colorFill?Math.max(d[4*i],d[4*i+1],d[4*i+2]):Math.round(.299*d[4*i]+.587*d[4*i+1]+.114*d[4*i+2]);
  S.work={w:ww,h:wh};S.lastGray=gr.slice();S.loadId++;S.running=true;setStatus('Enlarging…',true);
  worker.postMessage({type:'load',id:S.loadId,w:ww,h:wh,colored:S.colorFill,buf:gr.buffer,mx:mxa.buffer,ch:cha.buffer},[gr.buffer,mxa.buffer,cha.buffer]);
  updateLabels();}
function params(){return{auto:$('threshAuto').checked,threshold:+$('thresh').value,invert:$('invert').checked,smooth:+$('smooth').value,exact:$('exactShapes').checked,dropText:$('dropText').checked,ovalToRect:$('ovalToRect').checked,photo:$('photoIn').checked&&!$('lightLead').checked,keepGaps:$('keepGaps').checked,joinPieces:$('joinPieces').checked,dropIslands:$('dropIslands').checked,keepRound:$('keepRound').checked,square:$('squareUp').checked,fixes:fixesForWorker(),areas:areasForWorker(),halves:halvesForWorker(),inkAxes:!!S.wantInk||S.fixes.some(f=>f.mode==='half'),
  lines:linesForWorker(),guides:guidesForWorker(),asDrawn:S.mode==='drawn',newHalf:widthIn()*S.workPPI/2,vecLines:vecLinesForWorker()};}
// (Change width only on an SVG that is nothing but lines: the lines are taken from the file itself, exactly, rather
// than traced back from a picture of them, which wobbled a little and blurred where lines meet at a sharp angle.
// Not when a fix redraws part of the picture first, such as a mirrored area or a line drawn on a photo: then the
// picture is traced as usual)
function vecLinesForWorker(){const V=S.svgLines;if(!V||layersMerged()||S.mode!=='drawn'||!S.crop||!S.sx||$('lightLead').checked||$('photoIn').checked||$('invert').checked)return null;
  // (point fixes such as a corner are for Level lines only; Change width only leaves them be)
  if(areasForWorker().length||halvesForWorker().length||linesForWorker().length||guidesForWorker().length)return null;
  const cr=S.crop,kx=S.src.width/V.vb[2],ky=S.src.height/V.vb[3];
  return V.paths.map(P=>{const out=[];for(let i=0;i<P.length;i+=2){const sx=(P[i]-V.vb[0])*kx,sy=(P[i+1]-V.vb[1])*ky;out.push([(sy-cr.y+PAD)*S.sy-0.5,(sx-cr.x+PAD)*S.sx-0.5]);}return out;});}
// (an SVG made of plain stroked lines and nothing else: each path's points, in the drawing's own units)
function svgCenterLines(txt){try{const doc=new DOMParser().parseFromString(txt,'image/svg+xml'),svg=doc.documentElement;if(!svg||svg.nodeName!=='svg'||doc.querySelector('parsererror'))return null;
    const vb=(svg.getAttribute('viewBox')||'').trim().split(/[\s,]+/).map(Number);if(vb.length!==4||!vb.every(isFinite)||vb[2]<=0||vb[3]<=0)return null;
    for(const e of svg.querySelectorAll('*'))if(!['g','path','title','desc','metadata','defs'].includes(e.localName)&&e.namespaceURI==='http://www.w3.org/2000/svg')return null;
    const paths=[];
    for(const e of svg.querySelectorAll('path')){let n=e,fill=null,stroke=null;
      while(n&&n.nodeType===1){if(n.getAttribute('transform')||n.getAttribute('style'))return null;if(fill==null&&n.hasAttribute('fill'))fill=n.getAttribute('fill');if(stroke==null&&n.hasAttribute('stroke'))stroke=n.getAttribute('stroke');n=n.parentNode;}
      if(fill!=='none'||!stroke||stroke==='none')return null;
      const d=e.getAttribute('d')||'';if(/[^MLZ0-9.,\s+\-eE]/.test(d))return null;
      let cur=null;const toks=d.match(/[MLZ]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g)||[];let cmd=null;
      for(let i=0;i<toks.length;){const t=toks[i];if(t==='M'||t==='L'||t==='Z'){cmd=t;i++;if(t==='Z'&&cur&&cur.length>=4){cur.push(cur[0],cur[1]);}continue;}
        const x=+toks[i],y=+toks[i+1];i+=2;if(!isFinite(x)||!isFinite(y))return null;
        if(cmd==='M'){if(cur&&cur.length>=4)paths.push(cur);cur=[x,y];cmd='L';}else if(cmd==='L'&&cur)cur.push(x,y);else return null;}
      if(cur&&cur.length>=4)paths.push(cur);}
    // (the drawing's width and height, when given, must have the viewBox's shape: otherwise the browser fits the
    // viewBox inside with space round it, and the lines would not sit where the picture has them)
    const wa=parseFloat(svg.getAttribute('width')),ha=parseFloat(svg.getAttribute('height'));
    if(wa>0&&ha>0&&Math.abs(wa/ha-vb[2]/vb[3])>0.005*(vb[2]/vb[3]))return null;
    return paths.length?{vb,paths}:null;}catch(e){return null;}}
let timer=null;
// A new picture is only shown at first. Level lines redraws it tidied (smooth curves, rebuilt joints, exact lines
// and circles); Change width only keeps every line exactly as drawn and just changes its width. Fix lines works
// with either, and on a picture not yet redrawn it uses Change width only. Either can be switched to at any time;
// from then on every change to the settings or fixes redraws it as before.
function waitForGo(){S.view='original';document.querySelectorAll('[data-view]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.view==='original')));
  showMode();['savePng','saveSvg','saveDxf','savePrint'].forEach(id=>$(id).disabled=true);showView();
  setStatus('Ready: choose Level lines or Change width only',false);}
function showMode(){$('levelBtn').setAttribute('aria-pressed',String(S.go&&S.mode==='level'));$('drawnBtn').setAttribute('aria-pressed',String(S.go&&S.mode==='drawn'));
  const off=S.go&&S.mode==='drawn';['smooth','exactShapes','squareUp','keepGaps'].forEach(id=>{$(id).disabled=off;const r=$(id).closest('.slider-row,.check');if(r)r.classList.toggle('is-off',off);});}
function setMode(mode){const was=S.go&&S.mode;S.go=true;S.mode=mode;showMode();if(was===mode)return;
  if(S.view==='original'){S.view='result';document.querySelectorAll('[data-view]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.view==='result')));}
  setStatus('Working…',true);schedule(run,0);}
$('levelBtn').addEventListener('click',()=>setMode('level'));
$('drawnBtn').addEventListener('click',()=>setMode('drawn'));
function schedule(fn,ms){clearTimeout(timer);if(S.go&&S.strokes&&(fn===prepare||fn===run||fn===render))holdSaves();timer=setTimeout(fn,ms);}
// (the saves wait while the lines are being redrawn: a save in between would put the old lines at the new size)
const SAVES=['savePng','saveSvg','saveDxf','savePrint'];
function holdSaves(){S.holdN=(S.holdN||0)+1;SAVES.forEach(id=>$(id).disabled=true);}
function run(){if(!S.work)return;if(!S.go){waitForGo();return;}if(S.running){S.pending=true;return;}S.running=true;S.runId++;holdSaves();setStatus('Working…',true);
  worker.postMessage({type:'run',id:S.runId,params:params()});}

// ---- geometry: work px -> output px on the page ----
function pageGeom(){const cr=S.crop;const k=OUT_PPI/S.workPPI;const m=MARGIN_IN*OUT_PPI;const ox=PAD*S.sx,oy=PAD*S.sy;
  const pw=Math.round(cr.w*S.sx*k+2*m),ph=Math.round(cr.h*S.sy*k+2*m);
  return{k,m,pw,ph,map:(x,y)=>[(x-ox)*k+m,(y-oy)*k+m]};}
// ---- saving at exactly the pattern's size ----
// The saved page is exactly the width and height typed in, with no margin, and the lines are spread or drawn in
// a hair (well under 1% as a rule) so the outside edge of the outermost lead lands exactly on the page's edge.
// The lead keeps its width; only where the lines run moves. The preview on screen keeps its margin.
function exactGeo(){const base=pageGeom(),wIn=widthIn(),bIn=borderIn(),useB=$('borderOn').checked&&S.hasBorder,P=allStrokePts(base,wIn,bIn);
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity,hL=0,hR=0,hT=0,hB=0;
  P.forEach((L,s)=>{const h=((useB&&S.borderFlags[s])?bIn:wIn)*OUT_PPI/2;for(const p of L){if(p[0]-h<x0){x0=p[0]-h;hL=h;}if(p[0]+h>x1){x1=p[0]+h;hR=h;}if(p[1]-h<y0){y0=p[1]-h;hT=h;}if(p[1]+h>y1){y1=p[1]+h;hB=h;}}});
  const Wt=base.pw-2*base.m,Ht=base.ph-2*base.m;if(!isFinite(x0)||x1-x0<1||y1-y0<1)return Object.assign(base,{sx:1,sy:1});
  const cL=x0+hL,cR=x1-hR,cT=y0+hT,cB=y1-hB,sx=(Wt-hL-hR)/Math.max(1,cR-cL),sy=(Ht-hT-hB)/Math.max(1,cB-cT);
  return{k:base.k*(sx+sy)/2,m:0,pw:Math.round(Wt),ph:Math.round(Ht),sx,sy,map:(x,y)=>{const q=base.map(x,y);return[hL+(q[0]-cL)*sx,hT+(q[1]-cT)*sy];}};}
const exactOn=()=>$('exactSize').checked;
function saveGeom(){return exactOn()?exactGeo():pageGeom();}
function drawPage(geo,f){const c=document.createElement('canvas');c.width=Math.round(geo.pw*f);c.height=Math.round(geo.ph*f);const g=c.getContext('2d');if(!g)return null;
  g.setTransform(f,0,0,f,0,0);if(!$('transparent').checked){g.fillStyle='#fff';g.fillRect(0,0,geo.pw,geo.ph);}
  drawStrokes(g,geo,'#000',widthIn(),borderIn());drawFillets(g,geo,'#000',widthIn());return c;}
function markBorder(){const pts=S.strokes,offs=S.offs,n=offs.length-1;const flags=new Uint8Array(n);
  if(!n){S.borderFlags=flags;return;}
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(let i=0;i<pts.length;i+=2){x0=Math.min(x0,pts[i]);x1=Math.max(x1,pts[i]);y0=Math.min(y0,pts[i+1]);y1=Math.max(y1,pts[i+1]);}
  const tol=0.015*Math.max(x1-x0,y1-y0);let any=false;
  for(let s=0;s<n;s++){let near=0,tot=0;for(let j=offs[s];j<offs[s+1];j++){const x=pts[2*j],y=pts[2*j+1];tot++;
      if(Math.min(x-x0,x1-x,y-y0,y1-y)<tol)near++;}
    if(tot>1&&near/tot>0.95){flags[s]=1;any=true;}}
  S.borderFlags=flags;S.hasBorder=any;
  const geo=pageGeom();const c0=geo.map(x0,y0),c1=geo.map(x1,y1);S.center=[(c0[0]+c1[0])/2,(c0[1]+c1[1])/2];}

// points of stroke s on the page; a border line can be shifted so that its outer (or inner) edge
// lands where the original border's edge was, using the original line's measured half-width
function strokePts(s,geo,wOutPx){const pts=S.strokes,a=S.offs[s],b=S.offs[s+1];const P=[];
  for(let j=a;j<b;j++)P.push(geo.map(pts[2*j],pts[2*j+1]));
  const mode=$('borderPos').value;if(mode==='center'||!S.hasBorder||!S.borderFlags[s]||P.length<2||!S.hw)return P;
  const n=P.length,segN=[];for(let i=0;i<n-1;i++){const dx=P[i+1][0]-P[i][0],dy=P[i+1][1]-P[i][1],l=Math.hypot(dx,dy);segN.push(l>1e-9?[-dy/l,dx/l]:null);}
  for(let i=0;i<segN.length;i++)if(!segN[i])segN[i]=segN[i-1]||[0,0];
  // outward = away from the middle of the drawing
  const c=S.center;let sg=0;for(let i=0;i<n-1;i++)sg+=segN[i][0]*(P[i][0]-c[0])+segN[i][1]*(P[i][1]-c[1]);const out=sg>=0?1:-1;
  const sign=mode==='outer'?1:-1;
  const hs=Array.from(S.hw.subarray(a,S.offs[s+1])).sort((p,q)=>p-q);const hwMed=hs[hs.length>>1];
  return P.map((p,i)=>{const n1=segN[Math.max(0,i-1)],n2=segN[Math.min(segN.length-1,i)];let nx=n1[0]+n2[0],ny=n1[1]+n2[1];const nl=Math.hypot(nx,ny);
    if(nl<1e-9){nx=n2[0];ny=n2[1];}else{nx/=nl;ny/=nl;}
    const miter=1/Math.max(0.35,nx*n2[0]+ny*n2[1]);            // keep square corners square
    const shift=sign*out*(hwMed*geo.k-wOutPx/2)*miter;
    return[p[0]+nx*shift,p[1]+ny*shift];});}
let ptsCache=null;
function allStrokePts(geo,wIn,bIn){const useB=$('borderOn').checked&&S.hasBorder;const mode=$('borderPos').value;
  // (the lines themselves are matched by identity below: putting them in the key turned every point into text, every call)
  const ck=[geo.pw,geo.ph,mode,wIn,bIn,useB].join('|');if(ptsCache&&ptsCache.k===ck&&ptsCache.s===S.strokes)return ptsCache.v;
  const n=S.offs.length-1,orig=[],out=[];
  for(let s=0;s<n;s++){const a=S.offs[s],b=S.offs[s+1];const P=[];for(let j=a;j<b;j++)P.push(geo.map(S.strokes[2*j],S.strokes[2*j+1]));orig.push(P);
    out.push(S.offs[s+1]-S.offs[s]<1?P:strokePts(s,geo,(S.borderFlags[s]&&useB?bIn:wIn)*OUT_PPI));}
  if(mode!=='center'&&S.hasBorder){const wpx=wIn*OUT_PPI,near=Math.max(3*wpx,30);
    const endDir=(P,atStart)=>{const n=P.length;if(n<2)return null;const a=atStart?P[0]:P[n-1],b=atStart?P[Math.min(n-1,3)]:P[Math.max(0,n-4)];
      const d=[a[0]-b[0],a[1]-b[1]],l=Math.hypot(d[0],d[1]);return l>1e-9?[d[0]/l,d[1]/l]:null;};
    const lineHit=(p,d,q,e)=>{const det=d[0]*(-e[1])+e[0]*d[1];if(Math.abs(det)<1e-9)return null;const rx=q[0]-p[0],ry=q[1]-p[1];const t=(rx*(-e[1])+e[0]*ry)/det;return[p[0]+t*d[0],p[1]+t*d[1]];};
    const polyHit=(p,d,P)=>{let best=null,bt=Infinity;for(let i=0;i<P.length-1;i++){const a=P[i],b=P[i+1],e=[b[0]-a[0],b[1]-a[1]];const det=d[0]*(-e[1])+e[0]*d[1];if(Math.abs(det)<1e-9)continue;
        const rx=a[0]-p[0],ry=a[1]-p[1];const t=(rx*(-e[1])+e[0]*ry)/det,s_=(d[0]*ry-d[1]*rx)/det;if(s_>=-0.01&&s_<=1.01&&Math.abs(t)<near&&Math.abs(t)<Math.abs(bt)){bt=t;best=[p[0]+t*d[0],p[1]+t*d[1]];}}return best;};
    // move an end to q: extend, or trim away any points that would now stick out past q
    const setEnd=(P,atStart,q)=>{const d=endDir(P,atStart);
      if(d){if(atStart){while(P.length>2&&((P[0][0]-q[0])*d[0]+(P[0][1]-q[1])*d[1])>=0&&((P[1][0]-q[0])*d[0]+(P[1][1]-q[1])*d[1])>=0)P.shift();}
        else{while(P.length>2&&((P[P.length-1][0]-q[0])*d[0]+(P[P.length-1][1]-q[1])*d[1])>=0&&((P[P.length-2][0]-q[0])*d[0]+(P[P.length-2][1]-q[1])*d[1])>=0)P.pop();}}
      if(atStart)P[0]=q;else P[P.length-1]=q;};
    const B=[];for(let s=0;s<n;s++)if(S.borderFlags[s]&&out[s].length>1)B.push(s);
    // border sides meet their neighbours exactly at the corners
    for(let x=0;x<B.length;x++)for(const ax of[true,false]){const sx=B[x],ox=orig[sx],ex=ax?ox[0]:ox[ox.length-1];
      for(let y=x+1;y<B.length;y++)for(const ay of[true,false]){const sy=B[y],oy=orig[sy],ey=ay?oy[0]:oy[oy.length-1];
        if(Math.hypot(ex[0]-ey[0],ex[1]-ey[1])>near)continue;
        const dx=endDir(out[sx],ax),dy=endDir(out[sy],ay);if(!dx||!dy)continue;
        const px=ax?out[sx][0]:out[sx][out[sx].length-1],py=ay?out[sy][0]:out[sy][out[sy].length-1];
        const q=lineHit(px,dx,py,dy);if(!q||Math.hypot(q[0]-px[0],q[1]-px[1])>2*near)continue;setEnd(out[sx],ax,q);setEnd(out[sy],ay,q.slice());}}
    // lines that end on the border end exactly on the moved border
    // (each border line's box, so the ends far from it are passed over at once)
    const bbB=new Map();for(const b of B){let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(const p of orig[b]){if(p[0]<x0)x0=p[0];if(p[0]>x1)x1=p[0];if(p[1]<y0)y0=p[1];if(p[1]>y1)y1=p[1];}bbB.set(b,[x0-near,y0-near,x1+near,y1+near]);}
    for(let s=0;s<n;s++){if(S.borderFlags[s]||out[s].length<2)continue;
      for(const at0 of[true,false]){const o=orig[s],e=at0?o[0]:o[o.length-1];
        let hit=null;for(const b of B){const bx=bbB.get(b);if(e[0]<bx[0]||e[0]>bx[2]||e[1]<bx[1]||e[1]>bx[3])continue;
          const ob=orig[b];let close=false;for(const p of ob)if(Math.hypot(p[0]-e[0],p[1]-e[1])<=near){close=true;break;}if(!close)continue;
          const d=endDir(out[s],at0);if(!d)continue;const p0=at0?out[s][0]:out[s][out[s].length-1];const h=polyHit(p0,d,out[b]);if(h)hit=h;}
        if(hit)setEnd(out[s],at0,hit);}}}
  ptsCache={k:ck,s:S.strokes,v:out};return out;}
function filletPaths(geo){const out=[];if(!S.fill)return out;const F=S.fill,C=S.fcurve;
  for(let i=0;i<F.offs.length-1;i++){const poly=[],cur=[];for(let j=F.offs[i];j<F.offs[i+1];j++)poly.push(geo.map(F.pts[2*j],F.pts[2*j+1]));
    for(let j=C.offs[i];j<C.offs[i+1];j++)cur.push(geo.map(C.pts[2*j],C.pts[2*j+1]));out.push({poly,cur});}
  return out;}
function drawFillets(g,geo,color,wIn){g.fillStyle=color;g.strokeStyle=color;g.lineWidth=wIn*OUT_PPI;g.lineCap='round';g.lineJoin='round';
  for(const f of filletPaths(geo)){if(f.poly.length<3)continue;g.beginPath();g.moveTo(f.poly[0][0],f.poly[0][1]);for(const p of f.poly.slice(1))g.lineTo(p[0],p[1]);g.closePath();g.fill();
    g.beginPath();g.moveTo(f.cur[0][0],f.cur[0][1]);for(const p of f.cur.slice(1))g.lineTo(p[0],p[1]);g.stroke();}}
function drawStrokes(g,geo,color,wIn,bIn){const offs=S.offs,n=offs.length-1;const useB=$('borderOn').checked&&S.hasBorder;
  g.lineCap='round';g.lineJoin='miter';g.miterLimit=10;g.strokeStyle=color;
  for(const pass of [0,1]){g.lineWidth=(pass&&useB?bIn:wIn)*OUT_PPI;g.beginPath();
    for(let s=0;s<n;s++){if((useB?S.borderFlags[s]:0)!==pass)continue;if(offs[s+1]-offs[s]<1)continue;
      const P=allStrokePts(geo,wIn,bIn)[s];
      g.moveTo(P[0][0],P[0][1]);if(P.length===1)g.lineTo(P[0][0]+.01,P[0][1]);
      for(let j=1;j<P.length;j++)g.lineTo(P[j][0],P[j][1]);if(isLoop(P,wIn))g.closePath();}
    g.stroke();}}
// (a line that ends where it began, like a whole border, is closed, so the spot where its ends meet is drawn as a
// corner like any other, not as two line ends side by side)
function isLoop(P,wIn){return P.length>3&&Math.hypot(P[0][0]-P[P.length-1][0],P[0][1]-P[P.length-1][1])<0.5*wIn*OUT_PPI;}

function render(){if(!S.strokes)return;const geo=pageGeom(),holdAt=S.holdN||0;
  const c=document.createElement('canvas');c.width=geo.pw;c.height=geo.ph;const g=c.getContext('2d');
  if(!$('transparent').checked){g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);}
  drawStrokes(g,geo,'#000',widthIn(),borderIn());drawFillets(g,geo,'#000',widthIn());
  $('borderWarn').hidden=!($('borderOn').checked&&!S.hasBorder);
  c.toBlob(async b=>{S.resultBlob=await withPPI(b,OUT_PPI);if(S.resultURL)URL.revokeObjectURL(S.resultURL);S.resultURL=URL.createObjectURL(S.resultBlob);
    if(S.overlayURL){URL.revokeObjectURL(S.overlayURL);S.overlayURL=null;}
    if(S.origPageURL&&S.origPageKey!==origPageKey()){URL.revokeObjectURL(S.origPageURL);S.origPageURL=null;}
    // (unless a newer change came in while this picture was being made: that one will turn them back on)
    if((S.holdN||0)===holdAt&&!S.running)SAVES.forEach(id=>$(id).disabled=false);showView();if(S.checkOn)runCheck();if(S.priceOn)priceMeasure();if(S.layoutOn)layoutShow();},'image/png');
  S.svg=buildSVG(geo);showStats(geo);}

// ---- before and after: the original on the left of a divider, the new lines on the right ----
// The original is drawn on a page of its own exactly like the result's page (same size and margin), so the two
// line up; dragging anywhere on the picture moves the divider.
const origPageKey=()=>{const g=pageGeom(),c=S.crop;return[g.pw,g.ph,S.rot||0,S.name,c.x,c.y,c.w,c.h,S.src&&S.src.width].join(':');};
function makeOrigPage(cb){S.origPageKey=origPageKey();const geo=pageGeom(),c=document.createElement('canvas');c.width=geo.pw;c.height=geo.ph;const g=c.getContext('2d');
  g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.imageSmoothingQuality='high';const cr=S.crop;g.save();
  if(S.rot){const q=geo.map(S.work.w/2,S.work.h/2);g.translate(q[0],q[1]);g.rotate(-S.rot*Math.PI/180);g.translate(-q[0],-q[1]);}
  g.drawImage(S.src,cr.x,cr.y,cr.w,cr.h,geo.m,geo.m,geo.pw-2*geo.m,geo.ph-2*geo.m);g.restore();
  c.toBlob(b=>{if(S.origPageURL)URL.revokeObjectURL(S.origPageURL);S.origPageURL=URL.createObjectURL(b);cb();});}
S.cmp=0.5;
function placeCompare(){const L=$('cmpLayer'),img=$('view');if(L.hidden||!img.naturalWidth)return;
  L.style.left=img.offsetLeft+'px';L.style.top=img.offsetTop+'px';L.style.width=img.offsetWidth+'px';L.style.height=img.offsetHeight+'px';
  const sc=layerScale(),dw=img.naturalWidth*sc,dh=img.naturalHeight*sc,ox=(img.offsetWidth-dw)/2,oy=(img.offsetHeight-dh)/2,x=ox+S.cmp*dw;
  const ci=$('cmpImg');ci.style.left=ox+'px';ci.style.top=oy+'px';ci.style.width=dw+'px';ci.style.height=dh+'px';ci.style.clipPath=`inset(0 ${(1-S.cmp)*dw}px 0 0)`;
  const bar=$('cmpBar');bar.style.left=x+'px';bar.style.top=oy+'px';bar.style.height=dh+'px';}
{let drag=false;const L=$('cmpLayer'),at=e=>{const img=$('view'),r=L.getBoundingClientRect(),sc=layerScale(),dw=img.naturalWidth*sc,ox=(r.width-dw)/2;
    S.cmp=Math.max(0,Math.min(1,(e.clientX-r.left-ox)/(dw||1)));placeCompare();};
  L.addEventListener('pointerdown',e=>{if(e.button!==0)return;drag=true;L.setPointerCapture(e.pointerId);at(e);e.preventDefault();});
  L.addEventListener('pointermove',e=>{if(drag)at(e);});
  L.addEventListener('pointerup',()=>{drag=false;});L.addEventListener('pointercancel',()=>{drag=false;});
  L.tabIndex=0;L.setAttribute('role','slider');L.setAttribute('aria-label','Divider between the original and the new lines');
  L.addEventListener('keydown',e=>{const d=e.key==='ArrowLeft'?-0.05:e.key==='ArrowRight'?0.05:0;if(!d)return;e.preventDefault();S.cmp=Math.max(0,Math.min(1,S.cmp+d));placeCompare();});}
window.addEventListener('resize',()=>{placeCompare();priceDraw();drawLayers();});
function makeOverlay(cb){const geo=pageGeom();const c=document.createElement('canvas');c.width=geo.pw;c.height=geo.ph;const g=c.getContext('2d');
  g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.globalAlpha=.45;g.imageSmoothingQuality='high';
  const cr=S.crop;g.save();if(S.rot){const c=geo.map(S.work.w/2,S.work.h/2);g.translate(c[0],c[1]);g.rotate(-S.rot*Math.PI/180);g.translate(-c[0],-c[1]);}
  g.drawImage(S.src,cr.x,cr.y,cr.w,cr.h,geo.m,geo.m,geo.pw-2*geo.m,geo.ph-2*geo.m);g.restore();g.globalAlpha=.8;
  drawStrokes(g,geo,'rgb(205,28,58)',widthIn(),borderIn());drawFillets(g,geo,'rgb(205,28,58)',widthIn());
  c.toBlob(b=>{S.overlayURL=URL.createObjectURL(b);cb();});}

function buildSVG(geo){const offs=S.offs,n=offs.length-1;const useB=$('borderOn').checked&&S.hasBorder;
  const group=(pass,w)=>{let out=`<g fill="none" stroke="#000" stroke-width="${(w*OUT_PPI).toFixed(3)}" stroke-linecap="round" stroke-linejoin="miter" stroke-miterlimit="10">\n`;
    for(let s=0;s<n;s++){if((useB?S.borderFlags[s]:0)!==pass)continue;if(offs[s+1]-offs[s]<2)continue;let d='';
      // (thinned to the points the curve needs, a third of a pixel either way: cutter programs choke on a point every pixel)
      const P=rdp(allStrokePts(geo,widthIn(),borderIn())[s],0.35);
      P.forEach((p,j)=>{d+=(j===0?'M':'L')+p[0].toFixed(2)+','+p[1].toFixed(2);});if(isLoop(P,w))d+='Z';
      out+=`<path d="${d}"/>\n`;}return out+'</g>\n';};
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${(geo.pw/OUT_PPI).toFixed(4)}in" height="${(geo.ph/OUT_PPI).toFixed(4)}in" viewBox="0 0 ${geo.pw} ${geo.ph}">\n`+
group(0,widthIn())+(useB?group(1,borderIn()):'')+filletSVG(geo)+'</svg>\n';}
function filletSVG(geo){const fp=filletPaths(geo);if(!fp.length)return'';const d=P=>P.map((p,j)=>(j?'L':'M')+p[0].toFixed(2)+','+p[1].toFixed(2)).join('');
  return '<g fill="#000" stroke="none">\n'+fp.map(f=>'<path d="'+d(f.poly)+'Z"/>').join('\n')+'\n</g>\n<g fill="none" stroke="#000" stroke-width="'+(widthIn()*OUT_PPI).toFixed(3)+'" stroke-linecap="round">\n'+fp.map(f=>'<path d="'+d(f.cur)+'"/>').join('\n')+'\n</g>\n';}

// add a pHYs chunk so the PNG prints at the right size
const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0;}return t;})();
function crc32(b){let c=0xffffffff;for(let i=0;i<b.length;i++)c=CRC[(c^b[i])&255]^(c>>>8);return(c^0xffffffff)>>>0;}
// (a saved PNG also carries the pattern size it was made at, so opening it again here keeps that size)
function textChunk(key,val){const t=new TextEncoder().encode(key+'\0'+val),c=new Uint8Array(12+t.length),dv=new DataView(c.buffer);dv.setUint32(0,t.length);c.set([116,69,88,116],4);c.set(t,8);dv.setUint32(8+t.length,crc32(c.subarray(4,8+t.length)));return c;}
function readPngSize(buf){try{const b=new Uint8Array(buf),dv=new DataView(buf);if(b[1]!==80||b[2]!==78)return null;let i=8;
  while(i+8<=b.length){const n=dv.getUint32(i),type=String.fromCharCode(b[i+4],b[i+5],b[i+6],b[i+7]);
    if(type==='tEXt'){const t=new TextDecoder().decode(b.subarray(i+8,i+8+n)),z=t.indexOf('\0');if(t.slice(0,z)==='LeadLineLeveler'){const m=JSON.parse(t.slice(z+1));if(m.w>0&&m.h>0)return m;}}
    if(type==='IEND'||type==='IDAT')break;i+=12+n;}}catch(e){}return null;}
async function withPPI(blob,ppi){try{const buf=new Uint8Array(await blob.arrayBuffer());const ppm=Math.round(ppi/0.0254);
  const chunk=new Uint8Array(21);const dv=new DataView(chunk.buffer);dv.setUint32(0,9);chunk.set([112,72,89,115],4);dv.setUint32(8,ppm);dv.setUint32(12,ppm);chunk[16]=1;
  dv.setUint32(17,crc32(chunk.subarray(4,17)));const z=sizeIn(),tx=textChunk('LeadLineLeveler',JSON.stringify({w:z.w,h:z.h,lock:$('lockRatio').checked})),out=new Uint8Array(buf.length+21+tx.length);out.set(buf.subarray(0,33));out.set(chunk,33);out.set(tx,54);out.set(buf.subarray(33),54+tx.length);
  return new Blob([out],{type:'image/png'});}catch(e){return blob;}}

function showView(){const img=$('view');
  if(!S.go&&S.view!=='original'){S.view='original';document.querySelectorAll('[data-view]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.view==='original')));}
  if(!S.fixMode||S.view==='original'||S.view==='compare')$('fixLayer').setAttribute('hidden','');
  $('cmpLayer').hidden=S.view!=='compare';
  if(S.view==='original'){if(S.origURL)img.src=S.origURL;img.alt='Original pattern';}
  else if(S.view==='overlay'){if(!S.strokes)return;if(!S.overlayURL){makeOverlay(showView);return;}img.src=S.overlayURL;img.alt='New lines in red over the original';}
  else if(S.view==='compare'){if(!S.strokes)return;if(!S.origPageURL){makeOrigPage(showView);return;}if(S.resultURL)img.src=S.resultURL;img.alt='Pattern with even line width';$('cmpImg').src=S.origPageURL;}
  else{if(S.resultURL)img.src=S.resultURL;img.alt='Pattern with even line width';}
  applyZoom();}
function applyZoom(){requestAnimationFrame(()=>{placeFixLayer();placeCompare();drawRuler();priceDraw();drawLayers();});const mat=$('mat'),img=$('view');mat.classList.toggle('fit',S.zoom==='fit');
  if(S.zoom==='fit'){img.style.width='';img.style.height='';}
  else{const z=+S.zoom;img.onload=()=>{if(S.zoom!=='fit'){img.style.width=img.naturalWidth*z+'px';img.style.height=img.naturalHeight*z+'px';}};
    if(img.complete&&img.naturalWidth){img.style.width=img.naturalWidth*z+'px';img.style.height=img.naturalHeight*z+'px';}}}

function updateLabels(){const w=widthIn();
  $('widthConv').textContent='= '+w.toFixed(4)+' in · '+(w*72).toFixed(2)+' pt · '+(w*25.4).toFixed(2)+' mm';
  document.querySelectorAll('#presets button').forEach(b=>b.setAttribute('aria-pressed',String(Math.abs(+b.dataset.in-w)<0.0006)));
  $('borderRow').hidden=!$('borderOn').checked;$('borderUnit').textContent=$('unit').value;
  $('threshVal').textContent=$('threshAuto').checked?'auto ('+S.otsu+')':$('thresh').value;
  const sm=+$('smooth').value;$('smoothVal').textContent=sm<0.8?'light':sm>1.4?'strong':'normal';
  if(S.crop){const cr=S.crop,z=sizeIn();const stretch=(z.h/z.w)/(cr.h/cr.w);
    const pct=Math.round((stretch-1)*100);
    $('panelNote').textContent='Source has '+Math.round(Math.max(cr.w/z.w,cr.h/z.h))+' px per inch at this size; preview is drawn at 300 px per inch.'+
      (Math.abs(pct)>=1?' Stretched '+Math.abs(pct)+'% '+(pct>0?'taller':'wider')+' than the original.':'');}}
function showStats(geo){const s=S.stats;if(!s||!S.offs||S.offs.length<2){['sThin','sMid','sThick'].forEach(i=>$(i).textContent='no lines found');return;}
  const f=v=>fmtUnit(Math.max(1,v)/S.workPPI);$('sThin').textContent=f(s.thin);$('sMid').textContent=f(s.mid);$('sThick').textContent=f(s.thick);
  $('sOut').textContent=exactOn()?((geo.pw-2*geo.m)/OUT_PPI).toFixed(2)+' × '+((geo.ph-2*geo.m)/OUT_PPI).toFixed(2)+' in':(geo.pw/OUT_PPI).toFixed(2)+' × '+(geo.ph/OUT_PPI).toFixed(2)+' in';}


// ---- fix lines: the user's own choices at junctions and along lines ----
// A fix is kept in the source picture's own pixels, so it stays put when the size or line width changes,
// and it is remembered in this browser for the same picture.
const PAGE_FIX=new Set(['drag','mirror','smooth','straight','fillet','joint','remove','add','move']);   // fixes applied to the finished lines (no re-run needed)
const FIXCOL=['#d2392c','#1f6fd1','#e08a00','#7b3fbf','#13917b','#c2185b','#5d6b70'];
function srcToWork(sx,sy){const cr=S.crop;return[(sx-cr.x+PAD)*S.sx-0.5,(sy-cr.y+PAD)*S.sy-0.5];}   // -> worker's own x,y
function workToSrc(wx,wy){const cr=S.crop;return[(wx+0.5)/S.sx+cr.x-PAD,(wy+0.5)/S.sy+cr.y-PAD];}
function areasForWorker(){if(!S.crop||!S.sx)return[];return S.fixes.filter(f=>f.mode==='area').map(f=>{const c=[[f.x0,f.y0],[f.x1,f.y1]].map(([x,y])=>srcToWork(x,y));
  return{x0:Math.min(c[0][0],c[1][0]),y0:Math.min(c[0][1],c[1][1]),x1:Math.max(c[0][0],c[1][0]),y1:Math.max(c[0][1],c[1][1]),flip:f.flip||'lr',ox:(f.ox||0)*S.sx,oy:(f.oy||0)*S.sy};});}
function halvesForWorker(){if(!S.crop||!S.sx)return[];return S.fixes.filter(f=>f.mode==='half').map(f=>({flip:f.flip,keep:f.keep,off:(f.off||0)*(f.flip==='tb'?S.sy:S.sx)}));}
function fixesForWorker(){if(!S.crop||!S.sx)return[];return S.fixes.filter(f=>!PAGE_FIX.has(f.mode)&&f.mode!=='area'&&f.mode!=='half'&&f.mode!=='line'&&f.mode!=='guide').map(f=>{const[x,y]=srcToWork(f.sx,f.sy);return{x,y,mode:f.mode,arms:f.arms,sharp:f.sharp};});}
function guidesForWorker(){if(!S.crop||!S.sx)return[];return S.fixes.filter(f=>f.mode==='guide').map(f=>{const o=f.exact?[-1e9]:[];for(let i=0;i<f.pts.length;i+=2)o.push(...srcToWork(f.pts[i],f.pts[i+1]));return o;});}
function linesForWorker(){if(!S.crop||!S.sx)return[];return S.fixes.filter(f=>f.mode==='line').map(f=>{const a=srcToWork(f.ax,f.ay),b=srcToWork(f.bx,f.by);return{ax:a[0],ay:a[1],bx:b[0],by:b[1]};});}
function saveFixes(){try{if(S.fixKey)localStorage.setItem(S.fixKey,JSON.stringify(S.fixes));}catch(e){}updateFixBar();}
function loadFixes(name,w,h){S.fixKey='lll-fixes:'+name+':'+w+'x'+h;S.fixes=[];S.fixSel=null;S.undo=[];
  try{const v=JSON.parse(localStorage.getItem(S.fixKey)||'[]');if(Array.isArray(v))S.fixes=v.filter(f=>f&&f.mode&&(f.mode==='half'?(f.flip==='lr'||f.flip==='tb'):f.mode==='area'?[f.x0,f.y0,f.x1,f.y1].every(isFinite):f.mode==='line'?[f.ax,f.ay,f.bx,f.by].every(isFinite):(f.mode==='guide'||f.mode==='add'||f.mode==='move')?Array.isArray(f.pts)&&f.pts.length>=4&&f.pts.every(isFinite):isFinite(f.sx)&&isFinite(f.sy)));}catch(e){}
  closeFixPop();updateFixBar();priceLoadTags();}
function updateFixBar(){const n=S.fixes.length;$('fixCount').textContent=n?n+(n===1?' fix':' fixes'):'';
  $('fixClear').disabled=!n;$('fixUndo').disabled=!(S.undo&&S.undo.length);}
function changeFixes(fn){S.undo=S.undo||[];S.undo.push(JSON.stringify(S.fixes));if(S.undo.length>50)S.undo.shift();fn();saveFixes();closeFixPop();setStatus('Applying your fix…',true);schedule(run,0);}

// where things are on the preview: page px of the result picture
function jPage(J){const geo=pageGeom();let[x,y]=[J.x,J.y];
  // (a junction the user dragged is shown where they put it)
  for(const f of S.fixes){if(f.mode!=='drag'||!f.j)continue;const a=outPos(...srcToWork(f.sx,f.sy));
    if(Math.hypot(a[0]-x,a[1]-y)<3*Math.max(2,widthIn()*S.workPPI)){const v=rotVec(f.dx*S.sx,f.dy*S.sy);x+=v[0];y+=v[1];}}
  return geo.map(x,y);}
function pageToWorkInternal(px,py){const geo=pageGeom();const ox=PAD*S.sx,oy=PAD*S.sy;
  let x=(px-geo.m)/geo.k+ox-0.5,y=(py-geo.m)/geo.k+oy-0.5;          // output position, worker coords
  if(S.rot){const a=-S.rot*Math.PI/180,ca=Math.cos(a),sa=Math.sin(a),cy=S.work.h/2,cx=S.work.w/2;   // undo the squaring-up turn
    const Y=y-cy,X=x-cx;x=cx+X*ca+Y*sa;y=cy-X*sa+Y*ca;}
  return[x,y];}
function placeFixLayer(){const L=$('fixLayer'),img=$('view');if(L.hasAttribute('hidden')||!img.naturalWidth)return;
  L.style.left=img.offsetLeft+'px';L.style.top=img.offsetTop+'px';L.style.width=img.offsetWidth+'px';L.style.height=img.offsetHeight+'px';
  L.setAttribute('viewBox','0 0 '+img.naturalWidth+' '+img.naturalHeight);L.setAttribute('preserveAspectRatio','xMidYMid meet');}
// ---- ruler: inch marks along the top and left of the pattern, a light grid every inch, and where the pointer is ----
// The page is drawn at 300 px per inch with a quarter-inch margin, so the marks sit in that margin and count from the
// pattern's top left corner.
function drawRuler(){const R=$('rulerLayer'),img=$('view');
  if(!S.ruler||!img.naturalWidth||!S.strokes||S.view==='original'){R.setAttribute('hidden','');$('rulerRead').hidden=true;return;}
  R.removeAttribute('hidden');R.style.left=img.offsetLeft+'px';R.style.top=img.offsetTop+'px';R.style.width=img.offsetWidth+'px';R.style.height=img.offsetHeight+'px';
  const W=img.naturalWidth,H=img.naturalHeight;R.setAttribute('viewBox','0 0 '+W+' '+H);R.setAttribute('preserveAspectRatio','xMidYMid meet');
  const k=1/layerScale(),m=MARGIN_IN*OUT_PPI,ppi=OUT_PPI,wIn=(W-2*m)/ppi,hIn=(H-2*m)/ppi;let h='';
  // (finer marks only where they would not run together on screen)
  const step=ppi/8/k>=5?8:ppi/4/k>=5?4:ppi/2/k>=5?2:1;
  h+=`<rect class="rl-band" x="0" y="0" width="${W}" height="${m}"/><rect class="rl-band" x="0" y="0" width="${m}" height="${H}"/>`;
  for(let i=0;i<=Math.floor(wIn+1e-6)*step+(wIn%1>0?Math.floor((wIn%1)*step+1e-6):0);i++){const x=m+i*ppi/step,isIn=i%step===0,half=step>=2&&i%(step/2)===0;
    const L=isIn?m*0.8:half?m*0.5:m*0.3;h+=`<line class="rl-tick" x1="${x}" y1="${m}" x2="${x}" y2="${m-L}" style="stroke-width:${(isIn?1.6:1)*k}px"/>`;
    if(isIn){if(i>0&&x<W-m+1)h+=`<line class="rl-grid" x1="${x}" y1="${m}" x2="${x}" y2="${H-m}" style="stroke-width:${k}px"/>`;
      h+=`<text class="rl-num" x="${x+3*k}" y="${m*0.45}" style="font-size:${Math.min(m*0.42,12*k)}px">${i/step}</text>`;}}
  for(let i=0;i<=Math.floor(hIn+1e-6)*step+(hIn%1>0?Math.floor((hIn%1)*step+1e-6):0);i++){const y=m+i*ppi/step,isIn=i%step===0,half=step>=2&&i%(step/2)===0;
    const L=isIn?m*0.8:half?m*0.5:m*0.3;h+=`<line class="rl-tick" x1="${m}" y1="${y}" x2="${m-L}" y2="${y}" style="stroke-width:${(isIn?1.6:1)*k}px"/>`;
    if(isIn){if(i>0&&y<H-m+1)h+=`<line class="rl-grid" x1="${m}" y1="${y}" x2="${W-m}" y2="${y}" style="stroke-width:${k}px"/>`;
      if(i>0)h+=`<text class="rl-num" x="${m*0.08}" y="${y-3*k}" style="font-size:${Math.min(m*0.42,12*k)}px">${i/step}</text>`;}}
  h+=`<g id="rulerCursor"></g>`;R.innerHTML=h;}
// (the pointer's place on the pattern, in inches from its top left corner, with guide lines out to both rulers)
function rulerCursor(e){if(!S.ruler)return;const R=$('rulerLayer'),g=document.getElementById('rulerCursor'),img=$('view');if(!g||R.hasAttribute('hidden'))return;
  const r=R.getBoundingClientRect(),sc=layerScale(),offx=(r.width-img.naturalWidth*sc)/2,offy=(r.height-img.naturalHeight*sc)/2,
    px=(e.clientX-r.left-offx)/sc,py=(e.clientY-r.top-offy)/sc,m=MARGIN_IN*OUT_PPI,k=1/sc;
  if(px<0||py<0||px>img.naturalWidth||py>img.naturalHeight){g.innerHTML='';$('rulerRead').hidden=true;return;}
  g.innerHTML=`<line class="rl-cur" x1="${px}" y1="0" x2="${px}" y2="${m}" style="stroke-width:${2*k}px"/><line class="rl-cur" x1="0" y1="${py}" x2="${m}" y2="${py}" style="stroke-width:${2*k}px"/>`;
  const rd=$('rulerRead');rd.hidden=false;rd.textContent=`${((px-m)/OUT_PPI).toFixed(2)} in across, ${((py-m)/OUT_PPI).toFixed(2)} in down`;}
// ---- measuring tape: drag across the picture to see a length and angle; nothing is added to the pattern ----
function measurePt(e){const R=$('measureLayer'),img=$('view'),r=R.getBoundingClientRect(),sc=layerScale(),offx=(r.width-img.naturalWidth*sc)/2,offy=(r.height-img.naturalHeight*sc)/2;
  return[(e.clientX-r.left-offx)/sc,(e.clientY-r.top-offy)/sc];}
function drawMeasure(){const R=$('measureLayer'),img=$('view');
  if(!S.measure||!img.naturalWidth){R.setAttribute('hidden','');return;}
  R.removeAttribute('hidden');R.style.left=img.offsetLeft+'px';R.style.top=img.offsetTop+'px';R.style.width=img.offsetWidth+'px';R.style.height=img.offsetHeight+'px';
  R.setAttribute('viewBox','0 0 '+img.naturalWidth+' '+img.naturalHeight);R.setAttribute('preserveAspectRatio','xMidYMid meet');
  const M=S.measureLine;if(!M){R.innerHTML='';return;}const k=1/layerScale(),a=M.a,b=M.b;
  const len=Math.hypot(b[0]-a[0],b[1]-a[1])/OUT_PPI,dx=Math.abs(b[0]-a[0])/OUT_PPI,dy=Math.abs(b[1]-a[1])/OUT_PPI;
  const txt=`${len.toFixed(3)} in  ·  ${fmtAngle(lineAngle(a,b))}  ·  ${dx.toFixed(2)} across, ${dy.toFixed(2)} down`;
  R.innerHTML=`<line class="ms-line" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" style="stroke-width:${2.5*k}px;stroke-dasharray:${8*k} ${5*k}"/>`+
    [a,b].map(q=>`<circle class="ms-end" cx="${q[0]}" cy="${q[1]}" r="${5*k}" style="stroke-width:${2*k}px"/>`).join('')+
    `<text class="ms-text" x="${(a[0]+b[0])/2}" y="${(a[1]+b[1])/2-12*k}" text-anchor="middle" style="font-size:${15*k}px;stroke-width:${4*k}px">${len.toFixed(3)} in  ${fmtAngle(lineAngle(a,b))}</text>`;
  $('rulerRead').hidden=false;$('rulerRead').textContent='Measured '+txt;}
function setMeasure(on){if(on&&S.cropOn)setCrop(false);S.measure=on;S.measureLine=null;$('measureBtn').setAttribute('aria-pressed',String(on));drawMeasure();if(!on)$('rulerRead').hidden=true;}
function layerScale(){const img=$('view');return img.naturalWidth?Math.min(img.offsetWidth/img.naturalWidth,img.offsetHeight/img.naturalHeight):1;}
function fixAtJunction(J){return S.fixes.filter(f=>{const[x,y]=srcToWork(f.sx,f.sy);return Math.hypot(x-J.wx,y-J.wy)<8;});}
function drawFixLayer(){const L=$('fixLayer');if(!S.fixMode||!S.strokes||S.view==='original'||S.view==='compare'){L.setAttribute('hidden','');return;}
  L.removeAttribute('hidden');placeFixLayer();const k=1/layerScale(),r=7*k;let h='';
  const areaFx=S.fixes.filter(f=>f.mode==='area');
  areaFx.forEach((f,i)=>{const b=areaPageBox(f);h+=`<rect class="area" x="${b[0]}" y="${b[1]}" width="${b[2]-b[0]}" height="${b[3]-b[1]}" style="stroke-width:${2*k}px"/>`;
    // (the spot it copies from, with a handle to move it)
    const moving=press&&press.grip===f,d=moving?press.d||[0,0]:[0,0],poly=areaSrcPoly(f,i).map(q=>[q[0]+d[0],q[1]+d[1]]),g=gripAt(poly);
    h+=`<polygon class="area src" points="${poly.map(q=>q[0]+','+q[1]).join(' ')}" style="stroke-width:${2*k}px;stroke-dasharray:${6*k} ${4*k}"/>`;
    h+=`<g class="area-grip" transform="translate(${g[0]} ${g[1]})"><title>Drag to move the spot this box copies from</title><circle r="${11*k}" style="stroke-width:${2*k}px"/><path d="M${-6*k},0H${6*k}M0,${-6*k}V${6*k}" style="stroke-width:${2*k}px"/></g>`;});
  if(S.areaPending){const f=S.areaPending,b=areaPageBox(f),moving=press&&press.grip===f,d=moving?press.d||[0,0]:[0,0],poly=areaSrcPoly(f,-1).map(q=>[q[0]+d[0],q[1]+d[1]]),g=gripAt(poly);
    h+=`<rect class="area" x="${b[0]}" y="${b[1]}" width="${b[2]-b[0]}" height="${b[3]-b[1]}" style="stroke-width:${2*k}px"/>`;
    h+=`<polygon class="area src pending" points="${poly.map(q=>q[0]+','+q[1]).join(' ')}" style="stroke-width:${2.5*k}px;stroke-dasharray:${6*k} ${4*k}"/>`;
    h+=`<g class="area-grip" transform="translate(${g[0]} ${g[1]})"><circle r="${11*k}" style="stroke-width:${2*k}px"/><path d="M${-6*k},0H${6*k}M0,${-6*k}V${6*k}" style="stroke-width:${2*k}px"/></g>`;
    h+=seamDots(b,k,f,d);}
  // (the centre line of a symmetric pattern; while choosing, the half that will be replaced is shaded)
  {const img=$('view'),hv=S.symPending||S.fixes.find(f=>f.mode==='half');if(hv){const ln=symLine(hv,S.symPending&&press&&press.sym?press.off:0);if(ln){
      const W_=img.naturalWidth,H_=img.naturalHeight;h+=`<clipPath id="imgClip"><rect width="${W_}" height="${H_}"/></clipPath>`;
      if(S.symPending)h+=`<polygon clip-path="url(#imgClip)" class="sym-shade" points="${ln.shade.map(q=>q[0]+','+q[1]).join(' ')}"/>`;
      h+=`<line clip-path="url(#imgClip)" class="sym-line${S.symPending?' pending':''}" x1="${ln.a[0]}" y1="${ln.a[1]}" x2="${ln.b[0]}" y2="${ln.b[1]}" style="stroke-width:${2.5*k}px;stroke-dasharray:${10*k} ${6*k}"/>`;
      if(S.symPending)h+=`<g class="area-grip" transform="translate(${ln.mid[0]} ${ln.mid[1]})"><circle r="${12*k}" style="stroke-width:${2*k}px"/><path d="M${-7*k},0H${7*k}M0,${-7*k}V${7*k}" style="stroke-width:${2*k}px"/></g>`;}}}
  // (pieces that are hard to cut in glass)
  if(S.checkOn&&S.checkMarks)h+=checkMarkup(k);
  h+=addedLinesMarkup(k);h+=tidyMarkup(k);
  // (while painting with a pen the joint dots are left off, so they do not hide what is being marked)
  if(!S.penMode)for(let i=0;i<S.junctions.length;i++){const J=S.junctions[i],p=jPage(J),fx=fixAtJunction(J).length>0;
    h+=`<circle class="jn${fx?' fixed':''}${S.fixSel&&S.fixSel.j===i?' sel':''}" cx="${p[0]}" cy="${p[1]}" r="${r}" style="stroke-width:${(fx?2:2.5)*k}"/>`;}
  // fixes that sit on a line rather than at a junction
  const geo=pageGeom();
  for(const f of S.fixes){if(f.mode==='area'||f.mode==='add'||f.mode==='move'||f.mode==='guide')continue;if(f.mode!=='corner'&&f.mode!=='round'&&!PAGE_FIX.has(f.mode))continue;if(f.mode==='drag'&&f.j)continue;   // (a dragged junction shows as its dot)
let[x,y]=srcToWork(f.sx+(f.mode==='drag'?f.dx:0),f.sy+(f.mode==='drag'?f.dy:0));
    if(!PAGE_FIX.has(f.mode)&&S.junctions.some(J=>Math.hypot(J.wx-x,J.wy-y)<12))continue;const q=outPos(x,y);const p=geo.map(q[0],q[1]);
    h+=f.mode==='joint'?`<rect class="pt joint" x="${p[0]-r*.6}" y="${p[1]-r*.6}" width="${r*1.2}" height="${r*1.2}" style="stroke-width:${2*k}"/>`:`<rect class="pt" x="${p[0]-r*.8}" y="${p[1]-r*.8}" width="${r*1.6}" height="${r*1.6}" transform="rotate(45 ${p[0]} ${p[1]})" style="stroke-width:${2*k}"/>`;}
  if(S.fixSel&&S.fixSel.j!=null){const J=S.junctions[S.fixSel.j];if(J){const p=jPage(J),len=46*k;
    J.arms.forEach((a,i)=>{const t=a*Math.PI/180;h+=`<line class="spoke" x1="${p[0]}" y1="${p[1]}" x2="${p[0]+Math.cos(t)*len}" y2="${p[1]+Math.sin(t)*len}" stroke="${FIXCOL[i%FIXCOL.length]}" style="stroke-width:${7*k}"/>`;});}}
  if(S.fixSel&&S.fixSel.pt){const q=S.fixSel.pt;h+=`<circle cx="${q[0]}" cy="${q[1]}" r="${r}" fill="none" stroke="var(--fix)" style="stroke-width:${3*k}"/>`;}
  h+=`<g id="penG" pointer-events="none">${penMarkup()}</g>`;
  L.innerHTML=h;}
// worker x,y (before squaring up) -> output x,y
function outPos(x,y){if(!S.rot)return[x+0.5,y+0.5];const a=-S.rot*Math.PI/180,ca=Math.cos(a),sa=Math.sin(a),cy=S.work.h/2,cx=S.work.w/2;
  const Y=y-cy,X=x-cx;return[cx+X*ca-Y*sa+0.5,cy+X*sa+Y*ca+0.5];}
function nearestStroke(px,py,lim){let best=null,bd=lim;const pts=S.strokes,geo=pageGeom();
  for(let j=0;j<pts.length/2;j++){const p=geo.map(pts[2*j],pts[2*j+1]);const d=Math.hypot(p[0]-px,p[1]-py);if(d<bd){bd=d;best=p;}}return best;}

function closeFixPop(){$('fixPop').hidden=true;S.fixSel=null;S.tidy=null;if(S.fixMode)drawFixLayer();}
function openFixPop(html,px,py,left){const pop=$('fixPop'),img=$('view'),mat=$('mat'),sc=layerScale();
  // (the picture may be letterboxed inside its box; the layer sits exactly on that box)
  const L={offsetLeft:img.offsetLeft+(img.offsetWidth-img.naturalWidth*sc)/2,offsetTop:img.offsetTop+(img.offsetHeight-img.naturalHeight*sc)/2};
  pop.innerHTML='<button class="close" aria-label="Close">×</button>'+html;pop.hidden=false;
  let x=left?L.offsetLeft+px*sc-pop.offsetWidth-18:L.offsetLeft+px*sc+18,y=L.offsetTop+py*sc-20;if(left&&x<mat.scrollLeft+8)x=L.offsetLeft+px*sc+18;const mw=mat.scrollLeft+mat.clientWidth,mh=mat.scrollTop+mat.clientHeight;
  if(x+pop.offsetWidth>mw-8)x=L.offsetLeft+px*sc-pop.offsetWidth-18;if(x<mat.scrollLeft+8)x=mat.scrollLeft+8;
  if(y+pop.offsetHeight>mh-8)y=mh-pop.offsetHeight-8;if(y<mat.scrollTop+8)y=mat.scrollTop+8;
  pop.style.left=x+'px';pop.style.top=y+'px';pop.querySelector('.close').onclick=closeFixPop;
  const first=pop.querySelector('button:not(.close)');if(first)first.focus({preventScroll:true});}
const sw=i=>`<span class="sw" style="background:${FIXCOL[i%FIXCOL.length]}"></span>`;
function junctionMenu(i){const J=S.junctions[i];if(!J)return;S.fixSel={j:i};drawFixLayer();
  const here=fixAtJunction(J),has=m=>here.some(f=>f.mode===m),pairFix=(a,b)=>here.some(f=>f.mode==='pair'&&f.arms&&[f.arms[0],f.arms[1]].every(v=>[J.arms[a],J.arms[b]].some(w=>Math.abs(((v-w+540)%360)-180)<15)));
  const cur=new Set(J.pairs.map(p=>p[0]+'-'+p[1]));
  let h=`<h3>Junction of ${J.arms.length} lines</h3><p>Pick which two lines are one line running straight through. The colors match the spokes on the picture.</p><div class="row">`;
  for(let a=0;a<J.arms.length;a++)for(let b=a+1;b<J.arms.length;b++){const on=cur.has(a+'-'+b);
    h+=`<button data-pair="${a},${b}" aria-pressed="${on}">${sw(a)}${sw(b)} ${on?'run through (now)':'run through'}</button>`;}
  h+=`</div><button data-act="apart" aria-pressed="${has('apart')}">No line runs through: they all just meet here</button>`;
  h+=`<button data-act="corner" aria-pressed="${has('corner')}">Make it a sharp corner</button>`;
  h+=`<button data-act="round" aria-pressed="${has('round')}">Make it a smooth curve</button>`;
  const jf=S.fixes.filter(f=>f.mode==='fillet'&&(()=>{const[x,y]=srcToWork(f.sx,f.sy);return Math.hypot(x-J.wx,y-J.wy)<20;})());
  if(J.arms.length===2){const FSEL=z=>jf.some(f=>f.size===z);h+=`<div class="row"><span class="row-label">Rounded corner:</span>${["small","medium","large"].map(z=>`<button data-fillet="${z}" aria-pressed="${FSEL(z)}">${z}</button>`).join("")}</div>`;}
  // (more lines: each corner between two neighbouring lines can be rounded on its own)
  const corners=[];if(J.arms.length>=3){const ord=J.arms.map((a,i)=>[((a%360)+360)%360,i]).sort((p,q)=>p[0]-q[0]);
    for(let k=0;k<ord.length;k++){const[a1,i1]=ord[k],[a2,i2]=ord[(k+1)%ord.length],g=((a2-a1)+360)%360;if(g>=175)continue;corners.push({i1,i2,mid:(a1+g/2)*Math.PI/180});}
    corners.forEach((c,ci)=>{h+=`<div class="row"><span class="row-label">Round the corner ${sw(c.i1)}${sw(c.i2)}:</span>${["small","medium","large"].map(z=>`<button data-fillet="${z}" data-corner="${ci}">${z}</button>`).join("")}</div>`;});}
  h+=`<button data-act="auto" aria-pressed="${!here.length&&!jf.length}">Automatic${here.length||jf.length?' (remove my fix)':''}</button>`;
  const p=jPage(J);openFixPop(h,p[0],p[1]);
  const [sx,sy]=workToSrc(J.wx,J.wy);
  $('fixPop').querySelectorAll('[data-fillet]').forEach(bt=>bt.onclick=()=>{let f={sx,sy,mode:'fillet',size:bt.dataset.fillet};
    // (a corner of a joint of more lines: kept as a spot just inside that corner, so the right two lines are rounded)
    if(bt.dataset.corner!==undefined){const c=corners[+bt.dataset.corner],lw=Math.max(2,widthIn()*S.workPPI),q=workToSrc(J.wx+Math.cos(c.mid)*0.8*lw,J.wy+Math.sin(c.mid)*0.8*lw);f={sx:q[0],sy:q[1],mode:'fillet',size:bt.dataset.fillet};}
    if(!changesLines(f)){closeFixPop();setStatus('Could not round this corner: the two lines here are too short.',false);return;}
    const before=S.fixes.slice();S.undo=S.undo||[];S.undo.push(JSON.stringify(S.fixes));
    S.fixes=S.fixes.filter(x=>!jf.includes(x));S.fixes.push(f);saveFixes();closeFixPop();afterFixChange(before);});
  $('fixPop').querySelectorAll('[data-pair]').forEach(bt=>bt.onclick=()=>{const[a,b]=bt.dataset.pair.split(',').map(Number);
    changeFixes(()=>{// a line can only run through one way: drop my other pairings that use either of these two lines
      S.fixes=S.fixes.filter(f=>!(here.includes(f)&&(f.mode==='pair'?f.arms.some(v=>[J.arms[a],J.arms[b]].some(w=>Math.abs(((v-w+540)%360)-180)<15)):f.mode==='apart')));
      S.fixes.push({sx,sy,mode:'pair',arms:[J.arms[a],J.arms[b]]});});});
  $('fixPop').querySelectorAll('[data-act]').forEach(bt=>bt.onclick=()=>{const act=bt.dataset.act;
    changeFixes(()=>{if(act==='auto'){S.fixes=S.fixes.filter(f=>!here.includes(f)&&!jf.includes(f));return;}
      if(act==='apart')S.fixes=S.fixes.filter(f=>!here.includes(f));
      else S.fixes=S.fixes.filter(f=>!(here.includes(f)&&(f.mode==='corner'||f.mode==='round')));
      S.fixes.push({sx,sy,mode:act});});});}
function pointMenu(px,py){const[wx,wy]=pageToWorkInternal(px,py);const[sx,sy]=workToSrc(wx,wy);
  const near=S.fixes.filter(f=>(f.mode==='corner'||f.mode==='round'||PAGE_FIX.has(f.mode))&&f.mode!=='add'&&(()=>{const m=f.mode==='drag';const[x,y]=srcToWork(f.sx+(m?f.dx:0),f.sy+(m?f.dy:0));return Math.hypot(x-wx,y-wy)<(m?2.5:1)*20;})());
  S.fixSel={pt:[px,py]};drawFixLayer();
  let h=`<h3>This spot on the line</h3><p>Choose how the line should look here.</p>`;
  h+=`<button data-act="corner" aria-pressed="${near.some(f=>f.mode==='corner')}">Sharp corner here</button>`;
  h+=`<button data-act="round" aria-pressed="${near.some(f=>f.mode==='round')}">Smooth curve here (no corner)</button>`;
  {const FSEL=z=>near.some(f=>f.mode==='fillet'&&f.size===z);h+=`<div class="row"><span class="row-label">Rounded corner:</span>${["small","medium","large"].map(z=>`<button data-fillet="${z}" aria-pressed="${FSEL(z)}">${z}</button>`).join("")}</div>`;}
  h+=`<button data-act="smooth" aria-pressed="${near.some(f=>f.mode==='smooth')}">Smooth this line (one even curve between its joints)</button>`;
  h+=`<button data-act="straight" aria-pressed="${near.some(f=>f.mode==='straight')}">Straighten this line (between its joints)</button>`;
  h+=`<button data-act="remove">Remove this line (between its joints)</button>`;
  h+=`<button data-act="joint" aria-pressed="${near.some(f=>f.mode==='joint')}">${near.some(f=>f.mode==='joint')?'Take away the dot here':'Add a dot here (drag it to bend the line between its joints; Smooth and Straighten stop at it)'}</button>`;
  h+=`<button data-act="mirror" aria-pressed="${near.some(f=>f.mode==='mirror')}">Mirror the matching line from the other side…</button>`;
  h+=`<div class="row"><span class="row-label">Copy this line to the other side:</span><button data-copyside="lr">left ↔ right</button><button data-copyside="tb">top ↔ bottom</button></div>`;
  const areasHere=S.fixes.filter(f=>{if(f.mode!=='area')return false;const b=areaPageBox(f);return px>b[0]&&px<b[2]&&py>b[1]&&py<b[3];});
  if(areasHere.length)h+=`<button data-act="unarea">Remove the mirrored area here</button>`;
  h+=`<button data-act="auto" aria-pressed="${!near.length}">Automatic${near.length?(near.some(f=>PAGE_FIX.has(f.mode))?' (undo my changes here)':' (remove my fix)'):''}</button>`;
  openFixPop(h,px,py);
  $('fixPop').querySelectorAll('[data-fillet]').forEach(bt=>bt.onclick=()=>{const f={sx,sy,mode:'fillet',size:bt.dataset.fillet};
    if(!changesLines(f)){closeFixPop();setStatus('No corner to round there. Click right on the point of the corner.',false);return;}
    const before=S.fixes.slice();S.undo=S.undo||[];S.undo.push(JSON.stringify(S.fixes));
    S.fixes=S.fixes.filter(x=>!(near.includes(x)&&x.mode==='fillet'));S.fixes.push(f);saveFixes();closeFixPop();afterFixChange(before);});
  {const ua=$('fixPop').querySelector('[data-act="unarea"]');if(ua)ua.onclick=()=>{closeFixPop();S.undo=S.undo||[];S.undo.push(JSON.stringify(S.fixes));
    const before=S.fixes;S.fixes=S.fixes.filter(f=>!areasHere.includes(f));saveFixes();afterFixChange(before);};}
  $('fixPop').querySelectorAll('[data-copyside]').forEach(bt=>bt.onclick=()=>{const f=copyToOtherSide(sx,sy,bt.dataset.copyside);closeFixPop();
    if(!f){setStatus('Could not copy that line: click right on it.',false);return;}
    const before=S.fixes.slice();S.undo=S.undo||[];S.undo.push(JSON.stringify(S.fixes));S.fixes.push(f);saveFixes();afterFixChange(before);
    setStatus('Line copied to the other side',false);});
  $('fixPop').querySelector('[data-act="mirror"]').onclick=()=>{closeFixPop();S.mirrorPick={sx,sy,px,py,near};S.fixSel={pt:[px,py]};drawFixLayer();
    setStatus('Now click the line on the other side to copy (Esc to cancel)');};
  $('fixPop').querySelectorAll('[data-act]:not([data-act="mirror"]):not([data-act="unarea"])').forEach(bt=>bt.onclick=()=>{const act=bt.dataset.act;
    {const before=S.fixes.slice();S.undo=S.undo||[];S.undo.push(JSON.stringify(S.fixes));
    // (each choice replaces only fixes of its own kind here: a joint sits alongside the others and pressing it
    // again takes it away; Smooth or Straighten replaces a Smooth or Straighten of the same stretch only, so
    // the stretches on either side of a joint keep theirs; Automatic takes everything here away)
    if(act==='remove'){const mine=stretchAt(sx,sy);if(!S.fixes.some(f=>f.mode==='remove'&&stretchAt(f.sx,f.sy)===mine))S.fixes.push({sx,sy,mode:'remove'});}
    else if(act==='joint'){const had=near.filter(f=>f.mode==='joint');S.fixes=S.fixes.filter(f=>!had.includes(f));if(!had.length)S.fixes.push({sx,sy,mode:'joint',id:'d'+Date.now().toString(36)+Math.random().toString(36).slice(2,6)});}
    else if(act==='auto')S.fixes=S.fixes.filter(f=>!near.includes(f));
    else{const kinds=act==='smooth'||act==='straight'?['smooth','straight']:['corner','round','fillet'];
      const mine=stretchAt(sx,sy),gone=S.fixes.filter(f=>kinds.includes(f.mode)&&(act==='smooth'||act==='straight'?stretchAt(f.sx,f.sy)===mine:near.includes(f)));
      const f={sx,sy,mode:act};
      if((act==='smooth'||act==='straight')&&!changesLines(f)){S.undo.pop();closeFixPop();setStatus(act==='smooth'?'That stretch has nothing to smooth (a whole closed loop, or too short).':'That stretch cannot be straightened (a whole closed loop, or too short).',false);return;}
      S.fixes=S.fixes.filter(x=>!gone.includes(x));S.fixes.push(f);}
    saveFixes();closeFixPop();afterFixChange(before);}});}
// (a copy of the stretch of line at a spot, flipped to the other side of the pattern: across its upright centre line
// for left-right, kept at the same height, or across its level centre line for top-bottom, kept at the same place
// across; each end is then run on or cut back, along the line, to meet the line it reaches there. It is added as a
// line drawn exactly, so nothing else moves)
function copyToOtherSide(sx,sy,flip){if(!S.strokes)return null;const lw=Math.max(2,widthIn()*S.workPPI),[tx,ty]=outPos(...srcToWork(sx,sy)),P=S.strokes,o=S.offs;
  let bs=-1,bi=-1,bd=3*lw;for(let s=0;s+1<o.length;s++)for(let j=o[s];j<o[s+1];j++){const d=Math.hypot(P[2*j]-tx,P[2*j+1]-ty);if(d<bd){bd=d;bs=s;bi=j;}}
  if(bs<0)return null;const[i0,i1]=stretchTools(P,o,lw).piece(bs,bi);
  let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;for(let i=0;i<P.length;i+=2){x0=Math.min(x0,P[i]);x1=Math.max(x1,P[i]);y0=Math.min(y0,P[i+1]);y1=Math.max(y1,P[i+1]);}
  const cx=(x0+x1)/2,cy=(y0+y1)/2,L=[];for(let j=i0;j<=i1;j++)L.push(flip==='tb'?[P[2*j],2*cy-P[2*j+1]]:[2*cx-P[2*j],P[2*j+1]]);
  if(L.length<2)return null;
  // (an end's meeting point: the nearest place, either way along the line from that end, where it crosses another line)
  const meet=(e,u)=>{let best=null,bk=4*lw;for(let s=0;s+1<o.length;s++)for(let j=o[s]+1;j<o[s+1];j++){const ax=P[2*j-2],ay=P[2*j-1],ex=P[2*j]-ax,ey=P[2*j+1]-ay,den=u[0]*ey-u[1]*ex;if(Math.abs(den)<1e-9)continue;
      const wx=ax-e[0],wy=ay-e[1],k=(wx*ey-wy*ex)/den,m=(wx*u[1]-wy*u[0])/den;if(m>=0&&m<=1&&Math.abs(k)<bk){bk=Math.abs(k);best=[e[0]+k*u[0],e[1]+k*u[1]];}}return best;};
  const dirAt=(a,b)=>{const dx=a[0]-b[0],dy=a[1]-b[1],d=Math.hypot(dx,dy)||1;return[dx/d,dy/d];};
  const back=k=>{let i=k===0?0:L.length-1,st=k===0?1:-1,j=i;while(j+st>=0&&j+st<L.length&&Math.hypot(L[j][0]-L[i][0],L[j][1]-L[i][1])<1.5*lw)j+=st;return L[j];};
  for(const k of[0,L.length-1]){const q=meet(L[k],dirAt(L[k],back(k)));if(q)L[k]=q;}
  const geo=pageGeom(),pts=[];for(const q of L){const g=geo.map(q[0],q[1]),w=pageToWorkInternal(g[0],g[1]),r=workToSrc(w[0],w[1]);pts.push(r[0],r[1]);}
  return{mode:'add',pts};}
// (which stretch of which line a spot is on, as a key, in the lines as they are now)
function stretchAt(sx,sy){if(!S.strokes)return'';const lw=Math.max(2,widthIn()*S.workPPI),[tx,ty]=outPos(...srcToWork(sx,sy)),P=S.strokes,o=S.offs;let bs=-1,bi=-1,bd=3*lw;
  for(let s=0;s+1<o.length;s++)for(let j=o[s];j<o[s+1];j++){const d=Math.hypot(P[2*j]-tx,P[2*j+1]-ty);if(d<bd){bd=d;bs=s;bi=j;}}
  if(bs<0)return'';const[i0,i1]=stretchTools(P,o,lw).piece(bs,bi);return bs+':'+i0+':'+i1;}
// (whether a fix on the finished lines would change them at all)
function changesLines(f){const P=Float32Array.from(S.strokes);const m=f.mode==='fillet'?applyOneFillet(P,S.offs,f):f.mode==='smooth'||f.mode==='straight'?applyOneSmooth(P,S.offs,f):new Set([1]);return m.size>0;}
function fixClick(px,py){const sc=layerScale(),lim=16/sc;
  if(S.mirrorPick){const m=S.mirrorPick;S.mirrorPick=null;const q=nearestStroke(px,py,16/sc);S.fixSel=null;
    if(!q){drawFixLayer();setStatus('No line there: mirror cancelled');return;}
    const[wx,wy]=pageToWorkInternal(q[0],q[1]);const[msx,msy]=workToSrc(wx,wy);
    const f={mode:'mirror',sx:m.sx,sy:m.sy,msx,msy};
    // (it must actually change something)
    const test=Float32Array.from(applyDrags());if(!applyOneMirror(test,S.offs,f).size){drawFixLayer();setStatus('Could not mirror that line onto the first one: mirror cancelled');return;}
    S.undo=S.undo||[];S.undo.push(JSON.stringify(S.fixes));if(S.undo.length>50)S.undo.shift();
    S.fixes=S.fixes.filter(x=>!m.near.includes(x)||x.mode!=='mirror');S.fixes.push(f);saveFixes();redrawDrags();setStatus('Mirrored');return;}
  // (a joint takes the click when it is right on it; otherwise a line nearby does, so lines close to a joint can
  // still be picked; failing both, a joint a little further off)
  let bi=-1,bd=lim;S.junctions.forEach((J,i)=>{const p=jPage(J);const d=Math.hypot(p[0]-px,p[1]-py);if(d<bd){bd=d;bi=i;}});
  if(bi>=0&&bd<7/sc){junctionMenu(bi);return;}
  if(S.tidy){const c=tidyAt(px,py,12/sc);if(c){c.on=!c.on;drawFixLayer();tidyMenu();}return;}
  {const ln=addedLineAt(px,py,10/sc);if(ln){addedLineMenu(ln,px,py);return;}}
  const q=nearestStroke(px,py,12/sc);if(q){pointMenu(q[0],q[1]);return;}
  if(bi>=0){junctionMenu(bi);return;}
  closeFixPop();}

// ---- dragging a line to reshape it ----
// A drag is kept like the other fixes, in the source picture's pixels: where the line was grabbed, how far it
// was moved, and how far along the line the pull reaches. It is applied to the program's finished lines, so
// it never changes any of the program's own decisions, and redrawing after a drag needs no re-run.
const REACH={short:5,medium:14,wide:34};           // in line widths
function reachWork(){return (REACH[$('fixReach').value]||REACH.medium)*Math.max(2,widthIn()*S.workPPI);}
function rotVec(vx,vy){if(!S.rot)return[vx,vy];const a=-S.rot*Math.PI/180,ca=Math.cos(a),sa=Math.sin(a);return[vx*ca-vy*sa,vx*sa+vy*ca];}
function unrotVec(vx,vy){if(!S.rot)return[vx,vy];const a=S.rot*Math.PI/180,ca=Math.cos(a),sa=Math.sin(a);return[vx*ca-vy*sa,vx*sa+vy*ca];}
const smooth01=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
// move the lines in P (flat x,y in output working pixels) for one drag; returns the strokes it moved
function applyOneDrag(P,offs,d){const n=offs.length-1;const[ax,ay]=outPos(...srcToWork(d.sx,d.sy));const[vx,vy]=rotVec(d.dx*S.sx,d.dy*S.sy);
  const R=Math.max(4,d.r*S.sx),lw=Math.max(2,widthIn()*S.workPPI),orig=Float32Array.from(P),moved=new Set();
  const arc=s=>{const a=offs[s],b=offs[s+1],L=new Float64Array(b-a);for(let j=a+1;j<b;j++)L[j-a]=L[j-a-1]+Math.hypot(P[2*j]-P[2*j-2],P[2*j+1]-P[2*j-1]);return L;};
  // move stroke s by (vx,vy) times a weight that falls off along the line from index i0 (or ramps for a straight line)
  const pull=(s,i0,ux,uy,reach)=>{const a=offs[s],b=offs[s+1];if(b-a<2)return;const L=arc(s),tot=L[L.length-1],s0=L[i0-a];
    let x0=P[2*a],y0=P[2*a+1],x1=P[2*b-2],y1=P[2*b-1],lx=x1-x0,ly=y1-y0,ll=Math.hypot(lx,ly),dev=0;
    for(let j=a;j<b;j++)dev=Math.max(dev,ll>1e-6?Math.abs((P[2*j]-x0)*ly-(P[2*j+1]-y0)*lx)/ll:0);
    const straight=ll>4*lw&&dev<0.35*lw;const t0=tot>0?s0/tot:0;
    for(let j=a;j<b;j++){const t=tot>0?L[j-a]/tot:0;let w;
      if(straight){w=t0<0.3?(1-t)/(1-t0):t0>0.7?t/t0:1;}            // a straight line stays straight: it turns about its far end, or moves as a whole
      else w=1-smooth01(Math.abs(L[j-a]-s0)/reach);
      if(w<=0)continue;P[2*j]+=ux*w;P[2*j+1]+=uy*w;}moved.add(s);};
  if(d.j){// a junction: every line ending there moves its end, easing off along the line
    for(let s=0;s<n;s++){const a=offs[s],b=offs[s+1];if(b-a<2)continue;
      for(const e of[a,b-1]){if(Math.hypot(orig[2*e]-ax,orig[2*e+1]-ay)>1.5*lw)continue;pull(s,e,vx,vy,Math.min(R,arc(s)[b-a-1]*0.6));}}
    // ...and a line running through it bends there
    let bs=-1,bi=-1,bd=1.2*lw;for(let s=0;s<n;s++){if(moved.has(s))continue;for(let j=offs[s]+1;j<offs[s+1]-1;j++){const dd=Math.hypot(orig[2*j]-ax,orig[2*j+1]-ay);if(dd<bd){bd=dd;bs=s;bi=j;}}}
    if(bs>=0)pull(bs,bi,vx,vy,R);}
  else{let bs=-1,bi=-1,bd=2*lw;for(let s=0;s<n;s++)for(let j=offs[s];j<offs[s+1];j++){const dd=Math.hypot(P[2*j]-ax,P[2*j+1]-ay);if(dd<bd){bd=dd;bs=s;bi=j;}}
    if(bs<0)return moved;
    if(d.dot){// a dot the person added: the line bends there, easing off to nothing at the joints on either side
      const T=stretchTools(orig,offs,lw),[i0,i1]=T.piece(bs,bi,d.dot),a=offs[bs],L=arc(bs);
      for(let j=i0;j<=i1;j++){const w=j===bi?1:j<bi?1-smooth01((L[bi-a]-L[j-a])/((L[bi-a]-L[i0-a])||1)):1-smooth01((L[j-a]-L[bi-a])/((L[i1-a]-L[bi-a])||1));
        if(w>0){P[2*j]+=vx*w;P[2*j+1]+=vy*w;}}moved.add(bs);}
    else if(d.whole){// the whole stretch between its joints moves as one; past a joint the line eases back, and lines
      // that meet it at a joint move their ends with it
      const T=stretchTools(orig,offs,lw),[i0,i1]=T.piece(bs,bi),a=offs[bs],b=offs[bs+1],L=arc(bs),ease=Math.min(R,14*lw);
      for(let j=a;j<b;j++){const g=j<i0?L[i0-a]-L[j-a]:j>i1?L[j-a]-L[i1-a]:0,w=1-smooth01(g/ease);if(w>0){P[2*j]+=vx*w;P[2*j+1]+=vy*w;}}moved.add(bs);
      for(const e0 of[i0,i1]){for(let s=0;s<n;s++){if(s===bs)continue;const sa=offs[s],sb=offs[s+1];if(sb-sa<2)continue;
          for(const e of[sa,sb-1]){if(!(Math.hypot(orig[2*e]-orig[2*e0],orig[2*e0+1]-orig[2*e+1])<1.5*lw)||moved.has(s))continue;
            // (it turns about its own next joint, so a straight line stays straight)
            const[p0,p1]=T.piece(s,e),Ls=arc(s),far=e===sa?p1:p0,span=Math.abs(Ls[far-sa]-Ls[e-sa])||1;
            for(let j=sa;j<sb;j++){const w=1-Math.abs(Ls[j-sa]-Ls[e-sa])/span;if(w>0&&(e===sa?j<=far:j>=far)){P[2*j]+=vx*w;P[2*j+1]+=vy*w;}}moved.add(s);}}}}
    else pull(bs,bi,vx,vy,R);}
  // lines that end on a moved line stay on it: their end moves with the spot they land on
  const movedNow=[...moved];
  for(let s=0;s<n;s++){if(moved.has(s))continue;const a=offs[s],b=offs[s+1];if(b-a<2)continue;
    for(const e of[a,b-1]){let best=null,bd=0.8*lw;for(const m of movedNow)for(let j=offs[m];j<offs[m+1];j++){const dd=Math.hypot(orig[2*j]-orig[2*e],orig[2*j+1]-orig[2*e+1]);if(dd<bd){bd=dd;best=j;}}
      if(best==null)continue;const ux=P[2*best]-orig[2*best],uy=P[2*best+1]-orig[2*best+1];if(Math.hypot(ux,uy)<0.05)continue;
      const L=arc(s);pull(s,e,ux,uy,Math.min(R,L[L.length-1]*0.6));}}
  return moved;}
// ---- mirroring a line from the other side of the pattern ----
// A mirror fix is kept as two spots in the source picture's pixels: on the line to change, and on the line to copy.
// Each picked line is taken between its joints (its own ends and the spots where other lines end on it). The line
// to copy is flipped across the pattern's upright centre line, and the line to change takes its shape exactly.
// Where it meets other lines it still meets them (see hold below), and lines that end on it stay on it.
// (the flip used for mirroring an area, in the finished lines' own coordinates: across the centre line the worker
// found, once it has run with an area; until then across the middle of the drawing)
function mirrorFn(flip){const A=S.axes&&S.axes[flip==='tb'?'tb':'lr'];
  if(A){const c=outPos(A.cx,A.cy),u=rotVec(A.u[0],A.u[1]);return(x,y)=>{const dx=x-c[0],dy=y-c[1],k=2*(dx*u[0]+dy*u[1]);return[c[0]+k*u[0]-dx,c[1]+k*u[1]-dy];};}
  const cx=patternMidX(),cy=patternMidY();return flip==='tb'?(x,y)=>[x,2*cy-y]:(x,y)=>[2*cx-x,y];}
function patternMidY(){const P=S.rawStrokes;let lo=Infinity,hi=-Infinity;for(let j=1;j<P.length;j+=2){if(P[j]<lo)lo=P[j];if(P[j]>hi)hi=P[j];}return(lo+hi)/2;}
function patternMidX(){const P=S.rawStrokes;let lo=Infinity,hi=-Infinity;for(let j=0;j<P.length;j+=2){if(P[j]<lo)lo=P[j];if(P[j]>hi)hi=P[j];}return(lo+hi)/2;}
// (shared by the fixes that reshape one stretch of a line between its joints: mirror, smooth, straighten)
function stretchTools(P,offs,lw){const n=offs.length-1,orig=Float32Array.from(P);
  // (each line's box, so lines nowhere near the one picked are passed over at once)
  const bb=new Float32Array(4*Math.max(0,n));for(let s=0;s<n;s++){let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(let j=offs[s];j<offs[s+1];j++){const x=orig[2*j],y=orig[2*j+1];if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;}bb[4*s]=x0;bb[4*s+1]=y0;bb[4*s+2]=x1;bb[4*s+3]=y1;}
  // each picked line is taken between its joints: its own ends, and the spots where other lines end on it
  // (where along a line the others meet it does not depend on the spot picked, so it is found once per line)
  const bpCache=new Map();
  const breaks=s0=>{let B=bpCache.get(s0);if(B)return B;B=[];const a=offs[s0],b=offs[s0+1]-1;const g=1.5*lw,X0=bb[4*s0]-g,Y0=bb[4*s0+1]-g,X1=bb[4*s0+2]+g,Y1=bb[4*s0+3]+g;
    // (the picked line's points in cells, so only those near a spot are measured, in the same order as before)
    const gc=1.2*lw,cells=new Map();for(let j=a;j<=b;j++){const k=Math.floor(orig[2*j]/gc)+','+Math.floor(orig[2*j+1]/gc);let L=cells.get(k);if(!L)cells.set(k,L=[]);L.push(j);}
    const near=(x,y)=>{const cx=Math.floor(x/gc),cy=Math.floor(y/gc),o=[];for(let u=cx-1;u<=cx+1;u++)for(let w=cy-1;w<=cy+1;w++){const L=cells.get(u+','+w);if(L)for(const j of L)o.push(j);}return o.length>1?o.sort((p,q)=>p-q):o;};
    for(let s=0;s<n;s++){if(s===s0)continue;const sa=offs[s],sb=offs[s+1];if(sb-sa<2)continue;if(bb[4*s]>X1||bb[4*s+2]<X0||bb[4*s+1]>Y1||bb[4*s+3]<Y0)continue;
      for(const e of[sa,sb-1]){let bj=-1,bd=1.2*lw;for(const j of near(orig[2*e],orig[2*e+1])){const d=Math.hypot(orig[2*j]-orig[2*e],orig[2*j+1]-orig[2*e+1]);if(d<bd){bd=d;bj=j;}}
        if(bj<0)continue;const fromA=Math.hypot(orig[2*bj]-orig[2*a],orig[2*bj+1]-orig[2*a+1]),fromB=Math.hypot(orig[2*bj]-orig[2*b],orig[2*bj+1]-orig[2*b+1]);
        if(fromA<1.5*lw||fromB<1.5*lw)continue;B.push(bj);}
      // (and where another line runs right through it, a crossing)
      if(sb-sa>4){let bj=-1,bd=0.8*lw;for(let e=sa+2;e<sb-2;e+=2){const ex=orig[2*e],ey=orig[2*e+1];if(ex<X0||ex>X1||ey<Y0||ey>Y1)continue;
          if(Math.hypot(ex-orig[2*sa],ey-orig[2*sa+1])<1.5*lw||Math.hypot(ex-orig[2*sb-2],ey-orig[2*sb-1])<1.5*lw)continue;
          for(const j of near(ex,ey)){const d=Math.hypot(orig[2*j]-ex,orig[2*j+1]-ey);if(d<bd){bd=d;bj=j;}}}
        if(bj>=0){const fromA=Math.hypot(orig[2*bj]-orig[2*a],orig[2*bj+1]-orig[2*a+1]),fromB=Math.hypot(orig[2*bj]-orig[2*b],orig[2*bj+1]-orig[2*b+1]);
          if(fromA>=1.5*lw&&fromB>=1.5*lw)B.push(bj);}}}
    // (and every joint dot that sits on it: a line picked runs from dot to dot, as the person sees it, even where
    // the line meeting it there stops a little short)
    const dots=new Set();if(S.junctions)for(const J of S.junctions){if(J.x<X0||J.x>X1||J.y<Y0||J.y>Y1)continue;let bj=-1,bd=0.7*lw;
      for(const j of near(J.x,J.y)){const d=Math.hypot(orig[2*j]-J.x,orig[2*j+1]-J.y);if(d<bd){bd=d;bj=j;}}
      if(bj<0)continue;const fromA=Math.hypot(orig[2*bj]-orig[2*a],orig[2*bj+1]-orig[2*a+1]),fromB=Math.hypot(orig[2*bj]-orig[2*b],orig[2*bj+1]-orig[2*b+1]);
      if(fromA>=1.5*lw&&fromB>=1.5*lw)dots.add(bj);}
    // (two marks for the one joint, a line's end and its dot a few points apart, count once, at the dot: else a
    // click there would pick the scrap between them)
    for(const j of dots)B.push(j);B.sort((p,q)=>p-q);const B2=[];
    for(const j of B){const l=B2[B2.length-1];if(l!==undefined&&Math.hypot(orig[2*j]-orig[2*l],orig[2*j+1]-orig[2*l+1])<1.5*lw){if(dots.has(j)&&!dots.has(l))B2[B2.length-1]=j;continue;}B2.push(j);}B=B2;
    bpCache.set(s0,B);return B;};
  const piece=(s0,i,skip)=>{const a=offs[s0],b=offs[s0+1]-1;let lo=a,hi=b;for(const bj of breaks(s0)){if(bj<i&&bj>lo)lo=bj;if(bj>i&&bj<hi)hi=bj;}

    // (joints the person added on this line count too)
    for(const f of S.fixes){if(f.mode!=='joint'||(skip&&f.id===skip))continue;const[jx,jy]=outPos(...srcToWork(f.sx,f.sy));let bj=-1,bd=1.5*lw;
      for(let j=a;j<=b;j++){const d=Math.hypot(orig[2*j]-jx,orig[2*j+1]-jy);if(d<bd){bd=d;bj=j;}}if(bj<0||bj===i)continue;if(bj<i&&bj>lo)lo=bj;if(bj>i&&bj<hi)hi=bj;}
    return[lo,hi];};
  // how each end of the stretch is held: partway along the line, or where other lines end too (the point of a
  // V), it stays exactly where it is; an end that rests on another line slides along the copy to meet that
  // line again; a loose end goes where the copy puts it
  const hold=(e,isEnd)=>{if(!isEnd)return{pin:true};const ex=orig[2*e],ey=orig[2*e+1];let onLine=-1;
    for(let s=0;s<n;s++){if(s===T.ts)continue;const sa=offs[s],sb=offs[s+1];if(sb-sa<2)continue;
      for(const e2 of[sa,sb-1])if(Math.hypot(orig[2*e2]-ex,orig[2*e2+1]-ey)<1.2*lw)return{pin:true};
      for(let j=sa+1;j<sb-1;j++)if(Math.hypot(orig[2*j]-ex,orig[2*j+1]-ey)<1.2*lw){onLine=s;break;}}
    return onLine>=0?{on:onLine}:{};};
  // (an end resting on another line: carried on, or cut back, along its own direction to meet that line)
  const meetLine=(Q,s)=>{const E=Q[Q.length-1];let k=Q.length-2;while(k>0&&Math.hypot(Q[k][0]-E[0],Q[k][1]-E[1])<2*lw)k--;
    const dx=E[0]-Q[k][0],dy=E[1]-Q[k][1],dl=Math.hypot(dx,dy);if(dl<1e-6)return Q;let len=0;for(let i=1;i<Q.length;i++)len+=Math.hypot(Q[i][0]-Q[i-1][0],Q[i][1]-Q[i-1][1]);const reach=Math.max(8*lw,0.45*len);const u=[dx/dl,dy/dl];let best=null;
    for(let j=offs[s];j+1<offs[s+1];j++){const ax=P[2*j],ay=P[2*j+1],ex=P[2*j+2]-ax,ey=P[2*j+3]-ay,den=u[0]*ey-u[1]*ex;if(Math.abs(den)<1e-9)continue;
      const t=((ax-E[0])*ey-(ay-E[1])*ex)/den,r=((ax-E[0])*u[1]-(ay-E[1])*u[0])/den;if(r<0||r>1||Math.abs(t)>reach)continue;if(!best||Math.abs(t)<Math.abs(best[0]))best=[t,[E[0]+t*u[0],E[1]+t*u[1]]];}
    if(!best)return Q;const[t,X]=best;if(t>=0)return[...Q,X];
    const R=Q.slice();let cut=-t;while(R.length>2){const l=Math.hypot(R[R.length-1][0]-R[R.length-2][0],R[R.length-1][1]-R[R.length-2][1]);if(l>cut)break;cut-=l;R.pop();}R[R.length-1]=X;return R;};
  // (laid back onto a stretch's own points j0..j1, evenly along its length)
  const layBack=(j0,j1,Q)=>{const LQ=[0];for(let k=1;k<Q.length;k++)LQ.push(LQ[k-1]+Math.hypot(Q[k][0]-Q[k-1][0],Q[k][1]-Q[k-1][1]));const totQ=LQ[LQ.length-1]||1;
    for(let j=j0,k=1;j<=j1;j++){const d=(j-j0)/(j1-j0)*totQ;while(k<Q.length-1&&LQ[k]<d)k++;const f=(d-LQ[k-1])/((LQ[k]-LQ[k-1])||1);
      P[2*j]=Q[k-1][0]+(Q[k][0]-Q[k-1][0])*f;P[2*j+1]=Q[k-1][1]+(Q[k][1]-Q[k-1][1])*f;}};
  // lines that end on the changed stretch stay on it
  const follow=(ts,i0,i1,moved)=>{
  for(let s=0;s<n;s++){if(s===ts)continue;const sa=offs[s],sb=offs[s+1];if(sb-sa<2)continue;
    for(const e of[sa,sb-1]){let best=-1,bd=0.8*lw;for(let j=i0+1;j<i1;j++){const d=Math.hypot(orig[2*j]-orig[2*e],orig[2*j+1]-orig[2*e+1]);if(d<bd){bd=d;best=j;}}
      if(best<0)continue;const ux=P[2*best]-orig[2*best],uy=P[2*best+1]-orig[2*best+1];if(Math.hypot(ux,uy)<0.05)continue;
      {const F=[];for(let j=sa;j<sb;j++)F.push([P[2*j],P[2*j+1]]);if(e===sa)F.reverse();const G=meetLine(F,ts);
        if(G!==F){layBack(sa,sb-1,e===sa?G.reverse():G);moved.add(s);continue;}}
      const L=[0];for(let j=sa+1;j<sb;j++)L.push(L[j-sa-1]+Math.hypot(P[2*j]-P[2*j-2],P[2*j+1]-P[2*j-1]));const tot=L[L.length-1],reach=Math.min(14*lw,0.6*tot),s0e=L[e-sa];
      for(let j=sa;j<sb;j++){const w=1-smooth01(Math.abs(L[j-sa]-s0e)/reach);if(w>0){P[2*j]+=ux*w;P[2*j+1]+=uy*w;}}moved.add(s);}}
  };
  const T={ts:-1};return{orig,piece,hold,meetLine,layBack,follow,T};}
function applyOneMirror(P,offs,m){const n=offs.length-1,lw=Math.max(2,widthIn()*S.workPPI),moved=new Set();
  const cx=patternMidX(),[tx,ty]=outPos(...srcToWork(m.sx,m.sy)),[qx,qy]=outPos(...srcToWork(m.msx,m.msy));
  const near=(x,y,lim)=>{let bs=-1,bi=-1,bd=lim;for(let s=0;s<n;s++)for(let j=offs[s];j<offs[s+1];j++){const d=Math.hypot(P[2*j]-x,P[2*j+1]-y);if(d<bd){bd=d;bs=s;bi=j;}}return[bs,bi];};
  const[ts,ti]=near(tx,ty,3*lw),[ss,si]=near(qx,qy,3*lw);if(ts<0||ss<0)return moved;
  const K=stretchTools(P,offs,lw),{orig,piece,hold,meetLine,layBack,follow}=K;K.T.ts=ts;
  const[i0,i1]=piece(ts,ti),[k0,k1]=piece(ss,si);if(i1-i0<3||k1-k0<2||(ts===ss&&!(k1<i0||k0>i1)))return moved;
  // the line to copy, flipped across the centre, running the same way as the line to change
  let C=[];for(let j=k0;j<=k1;j++)C.push([2*cx-orig[2*j],orig[2*j+1]]);
  const dd=(p,j)=>Math.hypot(p[0]-orig[2*j],p[1]-orig[2*j+1]);if(dd(C[0],i0)+dd(C[C.length-1],i1)>dd(C[C.length-1],i0)+dd(C[0],i1))C.reverse();
  const a=offs[ts],b=offs[ts+1];
  const LC=[0];for(let k=1;k<C.length;k++)LC.push(LC[k-1]+Math.hypot(C[k][0]-C[k-1][0],C[k][1]-C[k-1][1]));const totC=LC[LC.length-1];if(totC<1)return moved;
  const h0=hold(i0,i0===a),h1=hold(i1,i1===b-1);
  const s0=[P[2*i0],P[2*i0+1]],s1=[P[2*i1],P[2*i1+1]],c0=C[0],c1=C[C.length-1];
  const d0=h0.pin?[s0[0]-c0[0],s0[1]-c0[1]]:[0,0],d1=h1.pin?[s1[0]-c1[0],s1[1]-c1[1]]:[0,0];
  let Q=C.map((c,k)=>{const t=LC[k]/totC;return[c[0]+d0[0]*(1-t)+d1[0]*t,c[1]+d0[1]*(1-t)+d1[1]*t];});
  if(h1.on!=null)Q=meetLine(Q,h1.on);if(h0.on!=null)Q=meetLine(Q.slice().reverse(),h0.on).reverse();
  layBack(i0,i1,Q);moved.add(ts);
  follow(ts,i0,i1,moved);
  return moved;}
// ---- smoothing or straightening one stretch of a line ----
// The stretch between the line's joints is redrawn as one even curve (or a ruler-straight line) between the same
// two ends; lines that end on it stay on it.
function applyOneSmooth(P,offs,m){const n=offs.length-1,lw=Math.max(2,widthIn()*S.workPPI),moved=new Set();const[tx,ty]=outPos(...srcToWork(m.sx,m.sy));
  let ts=-1,ti=-1,bd=3*lw;for(let s=0;s<n;s++)for(let j=offs[s];j<offs[s+1];j++){const d=Math.hypot(P[2*j]-tx,P[2*j+1]-ty);if(d<bd){bd=d;ts=s;ti=j;}}if(ts<0)return moved;
  const K=stretchTools(P,offs,lw);K.T.ts=ts;const[i0,i1]=K.piece(ts,ti);if(i1-i0<3)return moved;
  let A=[P[2*i0],P[2*i0+1]],B=[P[2*i1],P[2*i1+1]],Q;
  // (a whole closed loop with no joint on it has no two ends to run between: left as it is)
  if(Math.hypot(A[0]-B[0],A[1]-B[1])<lw)return moved;
  // (an end that rests on another line close to that line's point, as at the bottom of a V, goes to the point)
  const toTip=(E,on)=>{const a=offs[on],b=offs[on+1];if(b-a<5)return E;const L=[0];for(let j=a+1;j<b;j++)L.push(L[L.length-1]+Math.hypot(P[2*j]-P[2*j-2],P[2*j+1]-P[2*j-1]));
    let jn=a,dn=Infinity;for(let j=a;j<b;j++){const d=Math.hypot(P[2*j]-E[0],P[2*j+1]-E[1]);if(d<dn){dn=d;jn=j;}}
    const at=(l)=>{let j=a;while(j<b-1&&L[j-a+1]<l)j++;return j;},h=2*lw;let best=null,bt=Math.sin(45*Math.PI/180);
    for(let j=a;j<b;j++){if(Math.abs(L[j-a]-L[jn-a])>10*lw||L[j-a]<h||L[j-a]>L[b-a-1]-h)continue;const p=at(L[j-a]-h),q=at(L[j-a]+h);
      const ux=P[2*j]-P[2*p],uy=P[2*j+1]-P[2*p+1],vx=P[2*q]-P[2*j],vy=P[2*q+1]-P[2*j+1],nu=Math.hypot(ux,uy),nv=Math.hypot(vx,vy);if(nu<1e-6||nv<1e-6)continue;
      const c=(ux*vx+uy*vy)/(nu*nv),turn=Math.sqrt(Math.max(0,1-Math.min(1,c)*Math.min(1,c)))*(c<0?1:1)+(c<0?1:0);if(turn>bt){bt=turn;best=[P[2*j],P[2*j+1]];}}
    return best||E;};
  {const h0=K.hold(i0,i0===offs[ts]),h1=K.hold(i1,i1===offs[ts+1]-1);if(h0.on!=null)A=toTip(A,h0.on);if(h1.on!=null)B=toTip(B,h1.on);}
  if(m.mode==='straight'){const N=Math.max(2,i1-i0);Q=[];for(let k=0;k<=N;k++)Q.push([A[0]+(B[0]-A[0])*k/N,A[1]+(B[1]-A[1])*k/N]);}
  else{// (one cubic curve through both ends, its two middle handles fitted to the line by least squares)
    const L=[0];for(let j=i0+1;j<=i1;j++)L.push(L[L.length-1]+Math.hypot(P[2*j]-P[2*j-2],P[2*j+1]-P[2*j-1]));const tot=L[L.length-1]||1;
    let a11=0,a12=0,a22=0,rx1=0,ry1=0,rx2=0,ry2=0;
    const dA=[A[0]-P[2*i0],A[1]-P[2*i0+1]],dB=[B[0]-P[2*i1],B[1]-P[2*i1+1]];
    for(let j=i0;j<=i1;j++){const t=L[j-i0]/tot,u=1-t,b0=u*u*u,b1=3*u*u*t,b2=3*u*t*t,b3=t*t*t,px=P[2*j]+u*dA[0]+t*dB[0]-b0*A[0]-b3*B[0],py=P[2*j+1]+u*dA[1]+t*dB[1]-b0*A[1]-b3*B[1];
      a11+=b1*b1;a12+=b1*b2;a22+=b2*b2;rx1+=b1*px;ry1+=b1*py;rx2+=b2*px;ry2+=b2*py;}
    const det=a11*a22-a12*a12;if(Math.abs(det)<1e-9)return moved;
    const C1=[(a22*rx1-a12*rx2)/det,(a22*ry1-a12*ry2)/det],C2=[(a11*rx2-a12*rx1)/det,(a11*ry2-a12*ry1)/det],N=Math.max(8,2*(i1-i0));Q=[];
    for(let k=0;k<=N;k++){const t=k/N,u=1-t,b0=u*u*u,b1=3*u*u*t,b2=3*u*t*t,b3=t*t*t;Q.push([b0*A[0]+b1*C1[0]+b2*C2[0]+b3*B[0],b0*A[1]+b1*C1[1]+b2*C2[1]+b3*B[1]]);}}
  K.layBack(i0,i1,Q);moved.add(ts);K.follow(ts,i0,i1,moved);return moved;}
// ---- rounding a corner ----
// A sharp corner, in one line or where two lines end together, is replaced by an even curve that leaves each
// side the chosen distance back from the point (small, medium or large: 2, 4 or 8 line widths).
const FILLET={small:2,medium:4,large:8};
function applyOneFillet(P,offs,m){const n=offs.length-1,lw=Math.max(2,widthIn()*S.workPPI),moved=new Set(),[tx,ty]=outPos(...srcToWork(m.sx,m.sy)),R0=(FILLET[m.size]||4)*lw;
  const arcFrom=(s,e,dir)=>{const a=offs[s],b=offs[s+1],out=[];let L=0;for(let j=e;j>=a&&j<b;j+=dir){if(j!==e)L+=Math.hypot(P[2*j]-P[2*(j-dir)],P[2*j+1]-P[2*(j-dir)+1]);out.push([j,L]);}return out;};
  // the two sides of the corner, each a run of [index, distance from the corner] going away from it
  let sides=null;
  {const ends=[];for(let s=0;s<n;s++){const a=offs[s],b=offs[s+1];if(b-a<3)continue;for(const e of[a,b-1])if(Math.hypot(P[2*e]-tx,P[2*e+1]-ty)<1.5*lw)ends.push([s,e,e===a?1:-1]);}
    if(ends.length===2&&(ends[0][0]!==ends[1][0]||ends[0][1]!==ends[1][1]))sides=ends.map(([s,e,d])=>({s,run:arcFrom(s,e,d)}));
    // (three or more lines meeting: the corner between the two lines either side of the spot clicked, or, clicked right on
    // the joint, the sharpest one; the other lines are carried on to meet the rounded corner)
    else{// (a line running on through the joint counts as two lines, one each way)
      const J=ends.slice(),endS=new Set(ends.map(q=>q[0]));
      for(let s=0;s<n;s++){if(endS.has(s))continue;const a=offs[s],b=offs[s+1];let bj=-1,bd=1.5*lw;for(let j=a+1;j<b-1;j++){const d=Math.hypot(P[2*j]-tx,P[2*j+1]-ty);if(d<bd){bd=d;bj=j;}}
        if(bj>=0)J.push([s,bj,-1],[s,bj,1]);}
      if(J.length>=3&&ends.length>=1){const ends2=J;
      const cx=ends2.reduce((a,q)=>a+P[2*q[1]],0)/ends2.length,cy=ends2.reduce((a,q)=>a+P[2*q[1]+1],0)/ends2.length;
      const arms=ends2.map(([s,e,d])=>{const r=arcFrom(s,e,d),q=r.find(z=>z[1]>=1.5*lw)||r[r.length-1];return{s,e,d,run:r,ang:Math.atan2(P[2*q[0]+1]-cy,P[2*q[0]]-cx)};}).sort((a,b)=>a.ang-b.ang);
      const gap=i=>{const a=arms[i].ang,b=arms[(i+1)%arms.length].ang;return((b-a)%(2*Math.PI)+2*Math.PI)%(2*Math.PI);};
      let pick=-1;const vx=tx-cx,vy=ty-cy;
      if(Math.hypot(vx,vy)>0.2*lw){const va=Math.atan2(vy,vx);for(let i=0;i<arms.length;i++){const a=arms[i].ang,t=((va-a)%(2*Math.PI)+2*Math.PI)%(2*Math.PI);if(t<gap(i)){pick=i;break;}}}
      if(pick<0){let bg=Infinity;for(let i=0;i<arms.length;i++)if(gap(i)<bg){bg=gap(i);pick=i;}}
      const A1=arms[pick],A2=arms[(pick+1)%arms.length];if(gap(pick)<Math.PI*0.97){sides=[A1,A2].map(a=>({s:a.s,run:a.run}));
        // (another line's end is run on to the rounded corner; a line running through is carried by the corner itself)
        sides.others=arms.filter(a=>a!==A1&&a!==A2&&a.s!==A1.s&&a.s!==A2.s&&(a.e===offs[a.s]||a.e===offs[a.s+1]-1));
        sides.through=arms.find(a=>a!==A1&&a!==A2&&(a.s===A1.s||a.s===A2.s));}}}}
  // (only a real corner: the line turns at least 30 degrees there)
  if(!sides){let bs=-1,bi=-1,bt=1-Math.cos(30*Math.PI/180);const lim=3*lw;
    for(let s=0;s<n;s++){const a=offs[s],b=offs[s+1];for(let j=a+1;j<b-1;j++){if(Math.hypot(P[2*j]-tx,P[2*j+1]-ty)>lim)continue;
      const f=arcFrom(s,j,-1).find(q=>q[1]>=lw),g=arcFrom(s,j,1).find(q=>q[1]>=lw);if(!f||!g)continue;
      const ux=P[2*j]-P[2*f[0]],uy=P[2*j+1]-P[2*f[0]+1],vx=P[2*g[0]]-P[2*j],vy=P[2*g[0]+1]-P[2*j+1],c=(ux*vx+uy*vy)/((Math.hypot(ux,uy)*Math.hypot(vx,vy))||1),t=1-c;if(t>bt){bt=t;bs=s;bi=j;}}}
    if(bs<0)return moved;sides=[{s:bs,run:arcFrom(bs,bi,-1)},{s:bs,run:arcFrom(bs,bi,1)}];}
  const C=[(P[2*sides[0].run[0][0]]+P[2*sides[1].run[0][0]])/2,(P[2*sides[0].run[0][0]+1]+P[2*sides[1].run[0][0]+1])/2];
  const R=Math.min(R0,...sides.map(q=>0.45*q.run[q.run.length-1][1]));if(R<lw)return moved;
  const at=run=>{for(let k=1;k<run.length;k++)if(run[k][1]>=R){const[j0,l0]=run[k-1],[j1,l1]=run[k],f=(R-l0)/((l1-l0)||1);return[P[2*j0]+(P[2*j1]-P[2*j0])*f,P[2*j0+1]+(P[2*j1+1]-P[2*j0+1])*f];}};
  const A=at(sides[0].run),B=at(sides[1].run);if(!A||!B)return moved;
  const bz=u=>[(1-u)*(1-u)*A[0]+2*u*(1-u)*C[0]+u*u*B[0],(1-u)*(1-u)*A[1]+2*u*(1-u)*C[1]+u*u*B[1]];
  // (each other line at the joint: run on, the way it heads, to where it meets the rounded corner)
  const others=(sides.others||[]).map(o=>{const q=o.run.find(z=>z[1]>=2*lw)||o.run[o.run.length-1],ex=P[2*o.e],ey=P[2*o.e+1],dx=ex-P[2*q[0]],dy=ey-P[2*q[0]+1],dl=Math.hypot(dx,dy)||1;return{o,ex,ey,ux:dx/dl,uy:dy/dl};});
  // (a line running on through the joint, past the corner: the joint itself goes to where that line, held straight,
  // meets the rounded corner, so it carries on without a kink)
  let um=0.5;if(sides.through){const t=sides.through,q=t.run.find(z=>z[1]>=2*lw)||t.run[t.run.length-1],ex=P[2*t.e],ey=P[2*t.e+1],dx=ex-P[2*q[0]],dy=ey-P[2*q[0]+1],dl=Math.hypot(dx,dy)||1;
    let bd=Infinity;for(let i=5;i<=195;i++){const z=bz(i/200),d=Math.abs((z[0]-ex)*dy/dl-(z[1]-ey)*dx/dl);if(d<bd){bd=d;um=i/200;}}}
  sides.forEach((sd,k)=>{for(const[j,l]of sd.run){if(l>=R)break;const u=k===0?um*(1-l/R):um+(1-um)*(l/R),q=bz(u);P[2*j]=q[0];P[2*j+1]=q[1];}moved.add(sd.s);});
  for(const{o,ex,ey,ux,uy}of others){let best=null,bd=Infinity;for(let i=0;i<=200;i++){const q=bz(i/200),d=Math.abs((q[0]-ex)*uy-(q[1]-ey)*ux);if(d<bd){bd=d;best=q;}}
    if(best&&bd<lw){P[2*o.e]=best[0];P[2*o.e+1]=best[1];moved.add(o.s);}}
  return moved;}
// ---- mirroring an area ----
// An area fix is a box, kept as two corners in the source picture's pixels. The worker replaces the picture
// inside it with the matching spot on the other side of the pattern's centre line, flipped, and traces it all
// afresh (see 03-process.js).
function areaWorkBox(f){const c=[[f.x0,f.y0],[f.x1,f.y0],[f.x0,f.y1],[f.x1,f.y1]].map(([x,y])=>outPos(...srcToWork(x,y)));
  return[Math.min(...c.map(q=>q[0])),Math.min(...c.map(q=>q[1])),Math.max(...c.map(q=>q[0])),Math.max(...c.map(q=>q[1]))];}
// (the corners of the spot an area copies from, on the page: its box flipped across the centre line the worker
// used for it, then moved by however far the person dragged it)
function areaSrcPoly(f,i){const geo=pageGeom(),c=[[f.x0,f.y0],[f.x1,f.y0],[f.x1,f.y1],[f.x0,f.y1]].map(([x,y])=>srcToWork(x,y)),ox=(f.ox||0)*S.sx,oy=(f.oy||0)*S.sy;
  const A=S.axes&&S.axes.areas&&S.axes.areas[i]&&!(Math.hypot(ox,oy)>0.5)?S.axes.areas[i]:S.axes&&S.axes[f.flip==='tb'?'tb':'lr'];
  if(A)return c.map(([x,y])=>{const dx=x-A.cx,dy=y-A.cy,k=2*(dx*A.u[0]+dy*A.u[1]),q=outPos(A.cx+k*A.u[0]-dx+ox,A.cy+k*A.u[1]-dy+oy);return geo.map(q[0],q[1]);});
  const mf=mirrorFn(f.flip),o=rotVec(ox,oy);return c.map(([x,y])=>{const q=mf(...outPos(x,y));return geo.map(q[0]+o[0],q[1]+o[1]);});}
function inPoly(poly,x,y){let c=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const[a,b]=poly[i],[d,e]=poly[j];if((b>y)!==(e>y)&&x<(d-a)*(y-b)/(e-b)+a)c=!c;}return c;}
function gripAt(poly){return[poly.reduce((t,q)=>t+q[0],0)/poly.length,poly.reduce((t,q)=>t+q[1],0)/poly.length];}
function areaPageBox(f){const geo=pageGeom(),b=areaWorkBox(f),p=geo.map(b[0],b[1]),q=geo.map(b[2],b[3]);return[Math.min(p[0],q[0]),Math.min(p[1],q[1]),Math.max(p[0],q[0]),Math.max(p[1],q[1])];}
function applyDrags(extra){if(!S.rawStrokes)return S.rawStrokes;const B={P:S.rawStrokes};S.offs=S.rawOffs;S.hw=S.rawHw;S.fill=S.rawFill;S.fcurve=S.rawFcurve;const ds=S.fixes.filter(f=>PAGE_FIX.has(f.mode));if(extra)ds.push(extra);if(!ds.length)return B.P;
  const P=Float32Array.from(B.P);for(const d of ds){if(d.mode==='mirror')applyOneMirror(P,S.offs,d);else if(d.mode==='smooth'||d.mode==='straight')applyOneSmooth(P,S.offs,d);else if(d.mode==='fillet')applyOneFillet(P,S.offs,d);else if(d.mode==='drag')applyOneDrag(P,S.offs,d);}// (lines taken out and lines added with the exact pen, in the order they were made: a line added can itself be
  // taken out by a later purple mark)
  let Q=P,rm=[];for(const d of ds){if(d.mode==='remove')rm.push(d);else if(d.mode==='add'){Q=removeLines(Q,rm);rm=[];Q=addLines(Q,d);}else if(d.mode==='move'){Q=removeLines(Q,rm);rm=[];Q=moveLines(Q,d);}}
  return removeLines(Q,rm);}
// (a line drawn with the exact pen: put in just as drawn, smoothed a little, its ends carried onto the line each
// reaches; nothing in the tracing can move it or swallow it)
function addLines(P,f){if(!f||!Array.isArray(f.pts)||f.pts.length<4)return P;
  const L=[];for(let i=0;i+1<f.pts.length;i+=2)L.push(outPos(...srcToWork(f.pts[i],f.pts[i+1])));return addPath(P,L);}
function addPath(P,L,ends){const lw=Math.max(2,widthIn()*S.workPPI),o=S.offs,n=o.length-1;
  const snap=q=>{let bd=3*lw,bp=null;for(let i=0;i<P.length;i+=2){const d=Math.hypot(P[i]-q[0],P[i+1]-q[1]);if(d<bd){bd=d;bp=[P[i],P[i+1]];}}return bp;};
  // (where it replaces part of a line: each end runs on to where that line carries on, so the line keeps its shape
  // right up to there)
  const toEnd=q=>{let bd=3*lw,bp=null;for(const e of ends||[]){const d=Math.hypot(e[0]-q[0],e[1]-q[1]);if(d<bd){bd=d;bp=e.slice();}}return bp;};
  const closed=L.length>3&&Math.hypot(L[0][0]-L[L.length-1][0],L[0][1]-L[L.length-1][1])<1.5*lw;
  if(closed)L[L.length-1]=L[0].slice();else{const ea=toEnd(L[0]),eb=toEnd(L[L.length-1]);
    if(ea){if(Math.hypot(ea[0]-L[0][0],ea[1]-L[0][1])>0.3*lw)L.unshift(ea);else L[0]=ea;}else{const a=snap(L[0]);if(a)L[0]=a;}
    if(eb){if(Math.hypot(eb[0]-L[L.length-1][0],eb[1]-L[L.length-1][1])>0.3*lw)L.push(eb);else L[L.length-1]=eb;}else{const b=snap(L[L.length-1]);if(b)L[L.length-1]=b;}}
  // (points every lead-width third or so, then two rounds of smoothing that keep the ends)
  const D=[L[0]];for(let i=1;i<L.length;i++){const a=L[i-1],b=L[i],k=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/(lw/3)));for(let j=1;j<=k;j++)D.push([a[0]+(b[0]-a[0])*j/k,a[1]+(b[1]-a[1])*j/k]);}
  for(let pass=0;pass<3;pass++){const c=D.map(q=>q.slice());for(let i=1;i<D.length-1;i++){D[i]=[(c[i-1][0]+2*c[i][0]+c[i+1][0])/4,(c[i-1][1]+2*c[i][1]+c[i+1][1])/4];}if(closed&&D.length>3){D[0]=[(c[D.length-2][0]+2*c[0][0]+c[1][0])/4,(c[D.length-2][1]+2*c[0][1]+c[1][1])/4];D[D.length-1]=D[0].slice();}}
  const H=S.hw;let hm=0;if(H&&H.length){const t=Array.from(H).filter(v=>v>0).sort((a,b)=>a-b);hm=t.length?t[t.length>>1]:0;}
  const NP=new Float32Array(P.length+2*D.length);NP.set(P);for(let i=0;i<D.length;i++){NP[P.length+2*i]=D[i][0];NP[P.length+2*i+1]=D[i][1];}
  const NO=new Int32Array(n+2);NO.set(o);NO[n+1]=o[n]+D.length;const NH=new Float32Array(NP.length/2);if(H)NH.set(H.subarray?H.subarray(0,P.length/2):H.slice(0,P.length/2));for(let i=P.length/2;i<NH.length;i++)NH[i]=hm;
  S.offs=NO;S.hw=NH;return NP;}
// (a blue line on a drawing shows where a line should go: the part of a line running alongside it, close by and the
// same way, is taken out and the blue line put in its place, joined to where the old line carries on beyond it;
// lines that ended on the old line are carried over to end on the new one. Lines crossing it are left alone)
function moveLines(P,f){if(!f||!Array.isArray(f.pts)||f.pts.length<4)return P;
  // (a line drawn with Draw a line is always added, never put in place of lines near it)
  if(f.hand)return addLines(P,f);const lw=Math.max(2,widthIn()*S.workPPI),o=S.offs,n=o.length-1,H=S.hw;
  const L0=[];for(let i=0;i+1<f.pts.length;i+=2)L0.push(outPos(...srcToWork(f.pts[i],f.pts[i+1])));
  const L=[L0[0]];for(let i=1;i<L0.length;i++){const a=L0[i-1],b=L0[i],k=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/(lw/2)));for(let j=1;j<=k;j++)L.push([a[0]+(b[0]-a[0])*j/k,a[1]+(b[1]-a[1])*j/k]);}
  if(L.length<2)return addPath(P,L0);
  // (nearest point of the blue line, and its way there)
  const near=(x,y)=>{let bd=Infinity,bk=0,bq=null,bt=0;for(let k=1;k<L.length;k++){const a=L[k-1],dx=L[k][0]-a[0],dy=L[k][1]-a[1],l2=dx*dx+dy*dy||1;let t=((x-a[0])*dx+(y-a[1])*dy)/l2;const t0=t;t=Math.max(0,Math.min(1,t));const qx=a[0]+t*dx,qy=a[1]+t*dy,d=Math.hypot(x-qx,y-qy);if(d<bd){bd=d;bk=k;bq=[qx,qy];bt=t0;}}
    const dx=L[bk][0]-L[bk-1][0],dy=L[bk][1]-L[bk-1][1],l=Math.hypot(dx,dy)||1;
    // (beside the blue line, not off past one of its ends; a little way past, so the new line eases into the old)
    const sl=Math.hypot(L[bk][0]-L[bk-1][0],L[bk][1]-L[bk-1][1]);const beyond=(bk===1&&-bt*sl>2*lw)||(bk===L.length-1&&(bt-1)*sl>2*lw);let at=0;for(let k=1;k<bk;k++)at+=Math.hypot(L[k][0]-L[k-1][0],L[k][1]-L[k-1][1]);at+=Math.max(0,Math.min(1,bt))*sl;return{d:bd,u:[dx/l,dy/l],q:bq,beyond,at};};
  // (how far off the old line may be: a few lead widths for a line drawn by hand; more when asked)
  const R=Math.max(3.5,Math.min(15,+f.reach||0))*lw,drop=new Uint8Array(P.length/2);let any=false;
  for(let s=0;s<n;s++){const a=o[s],b=o[s+1]-1;const along=[];
    for(let i=a;i<=b;i++){const x=P[2*i],y=P[2*i+1],r=near(x,y);if(r.d>R||r.beyond){along.push(false);continue;}
      const i0=Math.max(a,i-2),i1=Math.min(b,i+2),tx=P[2*i1]-P[2*i0],ty=P[2*i1+1]-P[2*i0+1],tl=Math.hypot(tx,ty);
      along.push(tl>1e-6&&Math.abs((tx*r.u[0]+ty*r.u[1])/tl)>=0.8);}
    // (only a real stretch alongside, not where a crossing line passes close)
    for(let i=0;i<along.length;){if(!along[i]){i++;continue;}let j=i;while(j+1<along.length&&along[j+1])j++;
      let len=0;for(let k=i+1;k<=j;k++)len+=Math.hypot(P[2*(a+k)]-P[2*(a+k-1)],P[2*(a+k)+1]-P[2*(a+k-1)+1]);
      if(len>=1.5*lw){for(let k=i;k<=j;k++)drop[a+k]=1;any=true;}i=j+1;}
    // (and between two such stretches of one line, where the blue line bows further off it, that part too)
    let last=-1;for(let k=0;k<along.length;k++){if(!drop[a+k])continue;if(last>=0&&k>last+1){let ok=true;for(let m=last+1;m<k&&ok;m++){const r=near(P[2*(a+m)],P[2*(a+m)+1]);if(r.d>Math.max(8*lw,R+lw)||r.beyond)ok=false;}
        if(ok)for(let m=last+1;m<k;m++)drop[a+m]=1;}last=k;}
    // (a short line between two joints mostly beside it goes whole, its end points too)
    {let nd=0;for(let k=a;k<=b;k++)nd+=drop[k];if(nd>0&&nd<b-a+1&&nd>=0.6*(b-a+1)){let ok=true;for(let k=a;k<=b&&ok;k++)if(!drop[k]){const r=near(P[2*k],P[2*k+1]);if(r.d>Math.max(8*lw,R+lw)||r.beyond)ok=false;}if(ok)for(let k=a;k<=b;k++)drop[k]=1;}}}
  // (where several lines run close together beside the new one, only the nearest is the one it replaces: along the
  // new line, a place at a time, any line further off than the nearest there by more than a lead's width stays)
  if(any){const bin=Math.max(1,lw),best=new Map(),info=new Map();
    for(let i=0;i<drop.length;i++)if(drop[i]){const r=near(P[2*i],P[2*i+1]),k=Math.floor(r.at/bin);info.set(i,[k,r.d]);const b=best.get(k);if(b===undefined||r.d<b)best.set(k,r.d);}
    for(const[i,[k,d]]of info){let m=Infinity;for(const kk of[k-1,k,k+1]){const b=best.get(kk);if(b!==undefined&&b<m)m=b;}if(d>m+lw)drop[i]=0;}
    // (and a stretch left with only a few points marked is not a stretch alongside)
    for(let s=0;s<n;s++){let i=o[s];while(i<o[s+1]){if(!drop[i]){i++;continue;}let j=i;while(j+1<o[s+1]&&drop[j+1])j++;let len=0;for(let k=i+1;k<=j;k++)len+=Math.hypot(P[2*k]-P[2*k-2],P[2*k+1]-P[2*k-1]);if(len<1.5*lw)for(let k=i;k<=j;k++)drop[k]=0;i=j+1;}}
    any=drop.some(v=>v);}
  // (only when the new line runs along an old one for most of its length does it take that line's place: a line that
  // merely meets another at a slant, or ends close beside it, is added and the old line left whole)
  if(any){let pl=0;for(let k=1;k<L.length;k++)pl+=Math.hypot(L[k][0]-L[k-1][0],L[k][1]-L[k-1][1]);let dl=0;
    for(let s=0;s<n;s++)for(let i=o[s]+1;i<o[s+1];i++)if(drop[i]&&drop[i-1])dl+=Math.hypot(P[2*i]-P[2*i-2],P[2*i+1]-P[2*i-1]);
    if(dl<0.5*pl)any=false;}
  if(!any)return addPath(P,L0);
  // (the old line's ends where it carries on beyond the blue line, and the other lines' ends that were on it)
  const ends=[],runs=[];
  for(let s=0;s<n;s++){let run=[];const flush=()=>{if(run.length>=2){runs.push({run,cutA:run[0]-1>=o[s]&&drop[run[0]-1],cutB:run[run.length-1]+1<o[s+1]&&drop[run[run.length-1]+1]});}run=[];};
    for(let i=o[s];i<o[s+1];i++){if(drop[i]){flush();continue;}run.push(i);}flush();}
  // (a line that ended on the old line now ends on the new one: cut back to where it comes closest, then carried onto it)
  const gone=[];for(let i=0;i<drop.length;i++)if(drop[i])gone.push([P[2*i],P[2*i+1]]);
  const nearGone=(x,y)=>gone.some(g=>Math.hypot(g[0]-x,g[1]-y)<1.2*lw);
  const NP=[],NH=[],NO=[0];
  for(const{run,cutA,cutB}of runs){let pts=run.map(i=>[P[2*i],P[2*i+1],H?H[i]:0]);
    for(const atEnd of[false,true]){if(atEnd?cutB:cutA)continue;if(atEnd)pts.reverse();const e=pts[0];
      if(nearGone(e[0],e[1])){let k=0,d=near(e[0],e[1]).d;while(k+1<pts.length-1){const d2=near(pts[k+1][0],pts[k+1][1]).d;if(d2>=d)break;d=d2;k++;}
        const r=near(pts[k][0],pts[k][1]);if(r.d<=R){pts=pts.slice(k);pts[0]=[r.q[0],r.q[1],pts[0][2]];}}
      if(atEnd)pts.reverse();}
    if(cutA)ends.push([pts[0][0],pts[0][1]]);if(cutB)ends.push([pts[pts.length-1][0],pts[pts.length-1][1]]);
    for(const q of pts){NP.push(q[0],q[1]);NH.push(q[2]);}NO.push(NP.length/2);}
  S.offs=Int32Array.from(NO);S.hw=Float32Array.from(NH);return addPath(Float32Array.from(NP),L0,ends);}
// (lines taken out: the stretch between two joints, or a whole ring, that each Remove fix points at. Done last,
// on the lines as every other fix left them; the strokes either side of a removed stretch carry on as lines of
// their own)
function removeLines(P,rm){if(!rm.length)return P;const o=S.offs,n=o.length-1,lw=Math.max(2,widthIn()*S.workPPI),K=stretchTools(P,o,lw),cut=[];
  for(const f of rm){const[tx,ty]=outPos(...srcToWork(f.sx,f.sy));let bs=-1,bi=-1,bd=3*lw;
    for(let s=0;s<n;s++)for(let i=o[s];i<o[s+1];i++){const d=Math.hypot(P[2*i]-tx,P[2*i+1]-ty);if(d<bd){bd=d;bs=s;bi=i;}}
    if(bs<0)continue;const[lo,hi]=K.piece(bs,bi);cut.push([bs,lo,hi]);}
  if(!cut.length)return P;
  const drop=new Uint8Array(P.length/2);for(const[,lo,hi]of cut)for(let i=lo+1;i<hi;i++)drop[i]=1;
  // (a stretch's own two end points belong to the joints there, unless the whole line goes)
  for(const[s,lo,hi]of cut)if(lo===o[s]&&hi===o[s+1]-1){drop[lo]=1;drop[hi]=1;}
  const NP=[],NH=[],NO=[0],H=S.hw;
  for(let s=0;s<n;s++){let run=[];const flush=()=>{if(run.length>=2){for(const i of run){NP.push(P[2*i],P[2*i+1]);NH.push(H?H[i]:0);}NO.push(NP.length/2);}run=[];};
    for(let i=o[s];i<o[s+1];i++){if(drop[i]){flush();continue;}
      // (a removed stretch's end point stays on both sides' strokes: it is the joint)
      run.push(i);const nxtGone=i+1<o[s+1]&&drop[i+1]&&cut.some(([cs,lo])=>cs===s&&lo===i);if(nxtGone){flush();}}
    flush();}
  S.offs=Int32Array.from(NO);S.hw=Float32Array.from(NH);return Float32Array.from(NP);}
function redrawDrags(){if(!S.rawStrokes)return;S.strokes=applyDrags();ptsCache=null;markBorder();render();drawFixLayer();}
// pointer handling on the layer: a press that doesn't move is a click (menus); one that moves is a drag
var press=null;
function layerPoint(e){const L=$('fixLayer'),r=L.getBoundingClientRect(),sc=layerScale(),img=$('view');
  const offx=(r.width-img.naturalWidth*sc)/2,offy=(r.height-img.naturalHeight*sc)/2;return[(e.clientX-r.left-offx)/sc,(e.clientY-r.top-offy)/sc];}
$('fixLayer').addEventListener('pointerdown',e=>{if(e.button!==0)return;const[px,py]=layerPoint(e),sc=layerScale();
  // (while Tidy all lines is showing its changes, a press only leaves a line out or puts it back; nothing is dragged)
  if(S.tidy){const c=tidyAt(px,py,12/sc);if(c){c.on=!c.on;drawFixLayer();tidyMenu();}return;}
  if(S.symPending){const ln=symLine(S.symPending);if(ln){const dx=ln.b[0]-ln.a[0],dy=ln.b[1]-ln.a[1],dd=Math.abs((px-ln.a[0])*dy-(py-ln.a[1])*dx)/(Math.hypot(dx,dy)||1);
      if(dd<14/sc||Math.hypot(ln.mid[0]-px,ln.mid[1]-py)<16/sc){closeFixPop();press={sym:true,px,py,x0:e.clientX,y0:e.clientY,off:0,dragging:false};$('fixLayer').setPointerCapture(e.pointerId);return;}}
    return;}
  if(S.areaPending){const f=S.areaPending,poly=areaSrcPoly(f,-1),g=gripAt(poly);if(inPoly(poly,px,py)||Math.hypot(g[0]-px,g[1]-py)<14/sc){closeFixPop();
      press={grip:f,pending:true,px,py,x0:e.clientX,y0:e.clientY,d:[0,0],dragging:false};$('fixLayer').setPointerCapture(e.pointerId);return;}}
  if(S.penMode){closeFixPop();S.penMarks.push({c:S.penMode,pts:[[px,py]]});press={pen:true};$('fixLayer').setPointerCapture(e.pointerId);drawPen();return;}
  if(S.drawMode){closeFixPop();S.drawLine={a:snapEnd(px,py,e.altKey),b:null};press={draw:true,x0:e.clientX,y0:e.clientY};$('fixLayer').setPointerCapture(e.pointerId);return;}
  if(S.areaMode){if(S.areaPending)cancelPending();closeFixPop();press={area:true,px,py,x0:e.clientX,y0:e.clientY,dragging:false};$('fixLayer').setPointerCapture(e.pointerId);return;}
  {const af=S.fixes.filter(f=>f.mode==='area');for(let i=0;i<af.length;i++){const g=gripAt(areaSrcPoly(af[i],i));if(Math.hypot(g[0]-px,g[1]-py)<14/sc){closeFixPop();
      press={grip:af[i],px,py,x0:e.clientX,y0:e.clientY,d:[0,0],dragging:false};$('fixLayer').setPointerCapture(e.pointerId);return;}}}
  // (a dot the person added takes the drag when it starts right on it: the line bends there, between its joints)
  {const f=dotAt(px,py,8/sc);if(f){if(!f.id)f.id='d'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
      press={px,py,x0:e.clientX,y0:e.clientY,j:-1,q:dotPage(f),dot:f,dragging:false};$('fixLayer').setPointerCapture(e.pointerId);return;}}
  // (a drag takes a joint, and all the lines meeting there, only when it starts right on its dot; otherwise the line)
  let j=-1,bd=7/sc;S.junctions.forEach((J,i)=>{const p=jPage(J);const d=Math.hypot(p[0]-px,p[1]-py);if(d<bd){bd=d;j=i;}});
  let q=j<0?nearestStroke(px,py,12/sc):null;if(j<0&&!q){bd=12/sc;S.junctions.forEach((J,i)=>{const p=jPage(J);const d=Math.hypot(p[0]-px,p[1]-py);if(d<bd){bd=d;j=i;}});}
  press={px,py,x0:e.clientX,y0:e.clientY,j,q,dragging:false};$('fixLayer').setPointerCapture(e.pointerId);});
// (in box mode the box can start anywhere on the mat, including outside the picture; it is cut to the picture)
$('mat').addEventListener('pointerdown',e=>{if(press||!S.areaMode||e.button!==0||!S.fixMode||$('fixLayer').contains(e.target)||$('fixPop').contains(e.target))return;
  const[px,py]=layerPoint(e);closeFixPop();press={area:true,px,py,x0:e.clientX,y0:e.clientY,dragging:false};try{$('fixLayer').setPointerCapture(e.pointerId);}catch(_){}e.preventDefault();});
// where the lines at a junction really meet (the program's junction point can sit a little off them)
function junctionMeet(J){const geo=pageGeom(),c=jPage(J),lw=Math.max(2,widthIn()*S.workPPI)*geo.k,pts=S.strokes,offs=S.offs,E=[];
  for(let s=0;s+1<offs.length;s++){if(offs[s+1]-offs[s]<2)continue;for(const e of[offs[s],offs[s+1]-1]){const p=geo.map(pts[2*e],pts[2*e+1]);if(Math.hypot(p[0]-c[0],p[1]-c[1])<2.5*lw)E.push(p);}}
  if(E.length)return[E.reduce((t,p)=>t+p[0],0)/E.length,E.reduce((t,p)=>t+p[1],0)/E.length];
  return nearestStroke(c[0],c[1],3*lw)||c;}
function pressDrag(e){const[px,py]=layerPoint(e),geo=pageGeom();if(press.j>=0&&!press.at)press.at=junctionMeet(S.junctions[press.j]);const at=press.j>=0?press.at:press.q;
  const[wx,wy]=pageToWorkInternal(at[0],at[1]);const[sx,sy]=workToSrc(wx,wy);
  const[ox,oy]=unrotVec((px-press.px)/geo.k,(py-press.py)/geo.k);
  const r={mode:'drag',sx,sy,dx:ox/S.sx,dy:oy/S.sy,r:reachWork()/S.sx,j:press.j>=0,whole:press.j<0&&!press.dot&&$('fixReach').value==='line'};if(press.dot)r.dot=press.dot.id;return r;}
// (the dots the person added on lines, where they are on the page now)
function dotPage(f){const q=outPos(...srcToWork(f.sx,f.sy));return pageGeom().map(q[0],q[1]);}
function dotAt(px,py,lim){let best=null,bd=lim;for(const f of S.fixes){if(f.mode!=='joint')continue;const p=dotPage(f),d=Math.hypot(p[0]-px,p[1]-py);if(d<bd){bd=d;best=f;}}return best;}
// (the box being drawn, and the matching box on the other side that it will copy from)
function areaPreview(px,py){const k=1/layerScale(),geo=pageGeom(),img=$('view'),cx=v=>Math.max(0,Math.min(img.naturalWidth,v)),cy=v=>Math.max(0,Math.min(img.naturalHeight,v)),b=[cx(Math.min(press.px,px)),cy(Math.min(press.py,py)),cx(Math.max(press.px,px)),cy(Math.max(press.py,py))];
  const mf=mirrorFn(S.areaFlip),corners=[[b[0],b[1]],[b[2],b[1]],[b[2],b[3]],[b[0],b[3]]].map(([x,y])=>{const o=outPos(...pageToWorkInternal(x,y)),q=mf(o[0],o[1]);return geo.map(q[0],q[1]);});
  return`<rect class="area" x="${b[0]}" y="${b[1]}" width="${b[2]-b[0]}" height="${b[3]-b[1]}" style="stroke-width:${2*k}px"/>`+
    `<polygon class="area src" points="${corners.map(q=>q[0]+','+q[1]).join(' ')}" style="stroke-width:${2*k}px;stroke-dasharray:${6*k} ${4*k}"/>`+seamDots(b,k);}
// (where lines cross the edge of the box: green where the copy will line up with the line outside, red where the
// two sides draw it apart or only one side has it, so the edge is better moved)
function seamDots(b,k,f,d){if(!S.strokes||!S.offs)return'';const geo=pageGeom(),lw=Math.max(2,widthIn()*S.workPPI);
  // (copy-from: the box flipped across the centre line, then moved by however far its dashed box was dragged)
  let mf=mirrorFn(f?f.flip:S.areaFlip);if(f){const o=rotVec((f.ox||0)*S.sx+unrotVec((d||[0,0])[0]/geo.k,(d||[0,0])[1]/geo.k)[0],(f.oy||0)*S.sy+unrotVec((d||[0,0])[0]/geo.k,(d||[0,0])[1]/geo.k)[1]),m0=mf;mf=(x,y)=>{const q=m0(x,y);return[q[0]+o[0],q[1]+o[1]];};}
  const c=[[b[0],b[1]],[b[2],b[3]]].map(([x,y])=>outPos(...pageToWorkInternal(x,y)));
  const T=[Math.min(c[0][0],c[1][0]),Math.min(c[0][1],c[1][1]),Math.max(c[0][0],c[1][0]),Math.max(c[0][1],c[1][1])],mc=[[T[0],T[1]],[T[2],T[3]],[T[0],T[3]],[T[2],T[1]]].map(([x,y])=>mf(x,y)),
    M=[Math.min(...mc.map(q=>q[0])),Math.min(...mc.map(q=>q[1])),Math.max(...mc.map(q=>q[0])),Math.max(...mc.map(q=>q[1]))];
  const inB=(x,y,q)=>x>q[0]&&x<q[2]&&y>q[1]&&y<q[3];
  const crossings=(q,flip)=>{const out=[],P=S.strokes,o=S.offs;for(let s=0;s+1<o.length;s++)for(let j=o[s];j+1<o[s+1];j++){const ax=P[2*j],ay=P[2*j+1],bx=P[2*j+2],by=P[2*j+3];
      if(inB(ax,ay,q)===inB(bx,by,q))continue;let lo=0,hi=1;const ia=inB(ax,ay,q);for(let t=0;t<20;t++){const mid=(lo+hi)/2;if(inB(ax+(bx-ax)*mid,ay+(by-ay)*mid,q)===ia)lo=mid;else hi=mid;}
      const x=ax+(bx-ax)*lo,y=ay+(by-ay)*lo;out.push(flip?mf(x,y):[x,y]);}return out;};
  const mine=crossings(T,false),theirs=crossings(M,true);let h='';
  const dot=(p,good)=>{const q=geo.map(p[0],p[1]);h+=`<circle class="seam ${good?'ok':'bad'}" cx="${q[0]}" cy="${q[1]}" r="${5*k}" style="stroke-width:${1.5*k}px"/>`;};
  const used=new Set();
  for(const p of mine){let bi=-1,bd=Infinity;theirs.forEach((q,i)=>{const d=Math.hypot(q[0]-p[0],q[1]-p[1]);if(d<bd){bd=d;bi=i;}});if(bd<3*lw)used.add(bi);dot(p,bd<0.8*lw);}
  theirs.forEach((q,i)=>{if(!used.has(i))dot(q,false);});
  return h;}
// (hovering shows what a click or drag will take: the dot of a joint, or the one stretch of line between its joints)
let hoverRaf=0;
function showHover(px,py,alt){const L=$('fixLayer'),old=L.querySelector('#hoverMark');if(old)old.remove();
  if(S.fixMode&&S.drawMode&&S.strokes&&!press){const q=snapEnd(px,py,alt);if(q.snap)L.insertAdjacentHTML('beforeend',`<g id="hoverMark" pointer-events="none">${snapMarkup(q,1/layerScale())}</g>`);return;}
  if(!S.fixMode||S.areaMode||S.drawMode||S.penMode||!S.strokes||press)return;
  const sc=layerScale(),k=1/sc,geo=pageGeom();let h='';
  let bj=-1,bd=7/sc;S.junctions.forEach((J,i)=>{const p=jPage(J);const d=Math.hypot(p[0]-px,p[1]-py);if(d<bd){bd=d;bj=i;}});
  const dot=dotAt(px,py,8/sc);
  if(dot){const p=dotPage(dot);h=`<circle cx="${p[0]}" cy="${p[1]}" r="${11*k}" fill="none" stroke="var(--fix)" stroke-width="${3*k}"/>`;}
  else if(bj>=0){const p=jPage(S.junctions[bj]);h=`<circle cx="${p[0]}" cy="${p[1]}" r="${11*k}" fill="none" stroke="var(--fix)" stroke-width="${3*k}"/>`;}
  else{const P=S.strokes,o=S.offs,lim=12/sc;let bs=-1,bi=-1,bb=Infinity;
    for(let s=0;s+1<o.length;s++)for(let j=o[s];j<o[s+1];j++){const q=geo.map(P[2*j],P[2*j+1]),d=Math.hypot(q[0]-px,q[1]-py);if(d<bb){bb=d;bs=s;bi=j;}}
    if(bs>=0&&bb<lim){const lw=Math.max(2,widthIn()*S.workPPI),[i0,i1]=stretchTools(P,o,lw).piece(bs,bi);let d='';
      for(let j=i0;j<=i1;j++){const q=geo.map(P[2*j],P[2*j+1]);d+=(j===i0?'M':'L')+q[0].toFixed(1)+','+q[1].toFixed(1);}
      h=`<path d="${d}" fill="none" stroke="var(--fix)" stroke-width="${7*k}" stroke-linecap="round" opacity=".45"/>`;}}
  if(h)L.insertAdjacentHTML('beforeend',`<g id="hoverMark" pointer-events="none">${h}</g>`);}
$('fixLayer').addEventListener('pointerleave',()=>{const m=$('fixLayer').querySelector('#hoverMark');if(m)m.remove();});
$('fixLayer').addEventListener('pointermove',e=>{if(!press){if(e.pointerType==='mouse'){const[px,py]=layerPoint(e);cancelAnimationFrame(hoverRaf);const alt=e.altKey;hoverRaf=requestAnimationFrame(()=>showHover(px,py,alt));}return;}
  if(press.sym){const[px,py]=layerPoint(e),geo=pageGeom(),A=symAxisOf(S.symPending);if(!A)return;const[wx,wy]=unrotVec((px-press.px)/geo.k,(py-press.py)/geo.k);
    press.off=wx*A.u[1]-wy*A.u[0];press.dragging=true;drawFixLayer();return;}
  if(press.pen){const[px,py]=layerPoint(e),m=S.penMarks[S.penMarks.length-1],l=m.pts[m.pts.length-1];if(Math.hypot(px-l[0],py-l[1])>=1.5/layerScale()){m.pts.push([px,py]);drawPen();}return;}
  if(press.draw){const[px,py]=layerPoint(e);S.drawLine.b=drawEnd(S.drawLine.a,px,py,e.shiftKey,e.altKey);drawFixLayer();return;}
  if(press.grip){const[px,py]=layerPoint(e);press.d=[px-press.px,py-press.py];if(Math.hypot(e.clientX-press.x0,e.clientY-press.y0)>=3)press.dragging=true;drawFixLayer();return;}
  if(press.area){if(Math.hypot(e.clientX-press.x0,e.clientY-press.y0)>=5)press.dragging=true;if(!press.dragging)return;const[px,py]=layerPoint(e);drawFixLayer();$('fixLayer').insertAdjacentHTML('beforeend',areaPreview(px,py));return;}
  if(!press.dragging){if(Math.hypot(e.clientX-press.x0,e.clientY-press.y0)<5||(press.j<0&&!press.q))return;press.dragging=true;closeFixPop();}
  const d=pressDrag(e),geo=pageGeom(),k=1/layerScale();
  // preview: the lines that this drag moves, drawn over the picture (the drag put on the lines as they are now:
  // working every fix out again at each move of the mouse made dragging slow)
  const Q=Float32Array.from(S.strokes),moved=applyOneDrag(Q,S.offs,d),P=Q;let h='';
  for(const s of moved){let pth='';for(let j=S.offs[s];j<S.offs[s+1];j++){const p=geo.map(P[2*j],P[2*j+1]);pth+=(j===S.offs[s]?'M':'L')+p[0].toFixed(1)+','+p[1].toFixed(1);}
    h+=`<path d="${pth}" fill="none" stroke="var(--fix)" stroke-width="${3*k}" stroke-linecap="round" opacity=".9"/>`;}
  drawFixLayer();$('fixLayer').insertAdjacentHTML('beforeend',h);});
$('fixLayer').addEventListener('pointerup',e=>{if(!press)return;const p=press;
  if(p.pen){press=null;penBar();requestPenPreview();return;}
  if(p.draw){press=null;const d=S.drawLine;S.drawLine=null;if(!d||!d.b||Math.hypot(d.b[0]-d.a[0],d.b[1]-d.a[1])<10/layerScale()){drawFixLayer();return;}
    const[ax,ay]=workToSrc(...pageToWorkInternal(d.a[0],d.a[1])),[bx,by]=workToSrc(...pageToWorkInternal(d.b[0],d.b[1]));// (on a drawing it is added as drawn; on a photo the line is added
    // to the picture before tracing)
    if($('photoIn').checked&&!$('lightLead').checked){changeFixes(()=>S.fixes.push({mode:'line',ax,ay,bx,by}));return;}
    S.undo=S.undo||[];S.undo.push(JSON.stringify(S.fixes));if(S.undo.length>50)S.undo.shift();const before=S.fixes.slice();
    S.fixes.push({mode:'move',hand:true,pts:[ax,ay,bx,by]});saveFixes();closeFixPop();afterFixChange(before);setStatus('Line drawn at '+fmtAngle(lineAngle(d.a,d.b)),false);return;}
  if(p.sym){press=null;const hv=S.symPending;if(hv&&p.dragging)hv.off=(hv.off||0)+p.off/(hv.flip==='tb'?S.sy:S.sx);drawFixLayer();symMenu();return;}
  if(p.grip&&p.pending){press=null;const f=p.grip;if(p.dragging){const geo=pageGeom(),[wx,wy]=unrotVec(p.d[0]/geo.k,p.d[1]/geo.k);f.ox+=wx/S.sx;f.oy+=wy/S.sy;}drawFixLayer();pendingMenu();return;}
  if(p.grip){press=null;if(!p.dragging){drawFixLayer();return;}const geo=pageGeom(),[wx,wy]=unrotVec(p.d[0]/geo.k,p.d[1]/geo.k),f=p.grip;
    S.undo=S.undo||[];S.undo.push(JSON.stringify(S.fixes));if(S.undo.length>50)S.undo.shift();const before=JSON.parse(JSON.stringify(S.fixes));
    f.ox=(f.ox||0)+wx/S.sx;f.oy=(f.oy||0)+wy/S.sy;saveFixes();drawFixLayer();afterFixChange(before);return;}
  if(p.area){press=null;const img=$('view'),cl=(v,m)=>Math.max(0,Math.min(m,v)),q=layerPoint(e),sc=layerScale();p.px=cl(p.px,img.naturalWidth);p.py=cl(p.py,img.naturalHeight);const px=cl(q[0],img.naturalWidth),py=cl(q[1],img.naturalHeight);if(!p.dragging||Math.abs(px-p.px)<8/sc||Math.abs(py-p.py)<8/sc){drawFixLayer();return;}
    const c=[[Math.min(p.px,px),Math.min(p.py,py)],[Math.max(p.px,px),Math.max(p.py,py)]].map(([x,y])=>workToSrc(...pageToWorkInternal(x,y)));
    const f={mode:'area',x0:Math.min(c[0][0],c[1][0]),y0:Math.min(c[0][1],c[1][1]),x1:Math.max(c[0][0],c[1][0]),y1:Math.max(c[0][1],c[1][1]),flip:S.areaFlip==='tb'?'tb':'lr'};
    f.ox=0;f.oy=0;S.areaPending=f;drawFixLayer();pendingMenu();return;}
  if(!p.dragging){press=null;fixClick(p.px,p.py);return;}
  const d=pressDrag(e);press=null;if(Math.hypot(d.dx,d.dy)<0.3){drawFixLayer();return;}
  S.undo=S.undo||[];S.undo.push(JSON.stringify(S.fixes));if(S.undo.length>50)S.undo.shift();S.fixes.push(d);if(p.dot){p.dot.sx+=d.dx;p.dot.sy+=d.dy;}saveFixes();redrawDrags();});
$('fixLayer').addEventListener('pointercancel',()=>{press=null;drawFixLayer();});
// (a box just drawn waits here: its copy-from box can be dragged into place first, then it is applied)
function pendingMenu(){const f=S.areaPending;if(!f)return;const b=areaPageBox(f);
  openFixPop(`<h3>Mirror this area</h3><p>The dashed box is the spot it will copy from. Drag the dashed box to line it up with what you want copied, then apply. Your box stays put.</p><button data-act="apply">Apply the mirror</button><button data-act="cancel">Cancel</button>`,...(()=>{const g=gripAt(areaSrcPoly(f,-1)),right=g[0]>(b[0]+b[2])/2,down=g[1]>(b[1]+b[3])/2;
    // (the box opens on the side away from the dashed box, so it never covers it)
    return Math.abs(g[0]-(b[0]+b[2])/2)>=Math.abs(g[1]-(b[1]+b[3])/2)?(right?[b[0],b[1],true]:[b[2],b[1],false]):[b[2],down?b[1]:b[3],false];})());
  const pop=$('fixPop');pop.querySelector('[data-act="apply"]').onclick=applyPending;pop.querySelector('[data-act="cancel"]').onclick=cancelPending;pop.querySelector('.close').onclick=cancelPending;}
function applyPending(){const f=S.areaPending;if(!f)return;S.areaPending=null;$('fixPop').hidden=true;
  S.undo=S.undo||[];S.undo.push(JSON.stringify(S.fixes));if(S.undo.length>50)S.undo.shift();const before=S.fixes.slice();S.fixes.push(f);saveFixes();setAreaMode(false);afterFixChange(before);}
function cancelPending(){S.areaPending=null;$('fixPop').hidden=true;S.fixSel=null;drawFixLayer();}
// ---- making the whole pattern symmetric ----
// One half is replaced by the other, flipped across the drawing's centre line (found by the program where the lines
// on both sides best fall on each other). The line can be slid sideways before applying, if it is off the middle.
function symAxisOf(hv){const A=S.axes&&(hv.flip==='tb'?S.axes.inkTb:S.axes.inkLr);return A||null;}
function symLine(hv,extra){const A=symAxisOf(hv);if(!A)return null;const geo=pageGeom(),u=A.u,nv=[u[1],-u[0]],off=(hv.off||0)*(hv.flip==='tb'?S.sy:S.sx)+(extra||0);
  const c=[A.cx+nv[0]*off,A.cy+nv[1]*off],L=3*Math.max(S.work.w,S.work.h),P=v=>{const q=outPos(v[0],v[1]);return geo.map(q[0],q[1]);};
  const a=P([c[0]-u[0]*L,c[1]-u[1]*L]),b=P([c[0]+u[0]*L,c[1]+u[1]*L]),mid=P(c),side=-(hv.keep>0?1:-1);
  const sa=P([c[0]-u[0]*L+nv[0]*L*side,c[1]-u[1]*L+nv[1]*L*side]),sb=P([c[0]+u[0]*L+nv[0]*L*side,c[1]+u[1]*L+nv[1]*L*side]);
  return{a,b,mid,shade:[a,b,sb,sa],nv,u};}
const SYMCH=[['lr',-1,'Copy the left half onto the right'],['lr',1,'Copy the right half onto the left'],['tb',1,'Copy the top half onto the bottom'],['tb',-1,'Copy the bottom half onto the top']];
function symMenu(){const hv=S.symPending;if(!hv)return;const ln=symLine(hv);const had=S.fixes.some(f=>f.mode==='half');
  let h=`<h3>Make the pattern symmetric</h3><p>The shaded half is replaced by the other half, flipped across the dashed centre line. If the line isn't on the middle of the design, drag it sideways first.</p>`;
  for(const[fl,kp,t]of SYMCH)h+=`<button data-sym="${fl},${kp}" aria-pressed="${hv.flip===fl&&hv.keep===kp}">${t}</button>`;
  h+=`<div class="row"><button data-act="apply">Apply</button><button data-act="cancel">Cancel</button></div>`;
  if(had)h+=`<button data-act="remove">Remove the symmetry (back to the drawing as it was)</button>`;
  const img=$('view');const px=ln?ln.mid[0]:img.naturalWidth/2,py=ln?Math.min(ln.mid[1],img.naturalHeight*0.25):40;
  openFixPop(h,px+0.18*img.naturalWidth,py);const pop=$('fixPop');
  pop.querySelectorAll('[data-sym]').forEach(bt=>bt.onclick=()=>{const[fl,kp]=bt.dataset.sym.split(',');if(hv.flip!==fl)hv.off=0;hv.flip=fl;hv.keep=+kp;drawFixLayer();symMenu();});
  pop.querySelector('[data-act="apply"]').onclick=()=>{const f={mode:'half',flip:hv.flip,keep:hv.keep,off:hv.off||0};S.symPending=null;$('fixPop').hidden=true;
    S.undo=S.undo||[];S.undo.push(JSON.stringify(S.fixes));if(S.undo.length>50)S.undo.shift();const before=S.fixes.slice();S.fixes=S.fixes.filter(x=>x.mode!=='half');S.fixes.push(f);saveFixes();afterFixChange(before);};
  pop.querySelector('[data-act="cancel"]').onclick=cancelSym;pop.querySelector('.close').onclick=cancelSym;
  const rm=pop.querySelector('[data-act="remove"]');if(rm)rm.onclick=()=>{S.symPending=null;$('fixPop').hidden=true;S.undo=S.undo||[];S.undo.push(JSON.stringify(S.fixes));const before=S.fixes.slice();S.fixes=S.fixes.filter(x=>x.mode!=='half');saveFixes();afterFixChange(before);};}
function cancelSym(){S.symPending=null;S.wantInk=false;$('fixPop').hidden=true;drawFixLayer();}
function openSym(){if(!S.strokes)return;if(S.penMode)setPen(null);setAreaMode(false);if(S.drawMode)setDrawMode(false);closeFixPop();const cur=S.fixes.find(f=>f.mode==='half');S.symPending=cur?{flip:cur.flip,keep:cur.keep,off:cur.off||0}:{flip:'lr',keep:-1,off:0};
  if(!symAxisOf(S.symPending)){S.wantInk=true;S.symWaiting=true;setStatus('Finding the centre line…',true);schedule(run,0);return;}
  drawFixLayer();symMenu();}
$('fixSym').addEventListener('click',openSym);

// ---- tidying every line at once ----
// Each stretch of line between its joints is looked at: one that is nearly straight (it never strays more than
// about half a lead width from the ruler line between its ends) is straightened; one that is nearly one even
// curve (smoothing would move it a little, but less than a lead width) is smoothed. Lines with real shape to them
// are left alone, as are stretches already straightened or smoothed. Every change is shown first, in color, and
// any can be left out; the rest go in together as ordinary Straighten and Smooth fixes, so one Undo takes them out.
const TIDY={straight:0.6,minLen:6,smoothMin:0.12,smoothMax:0.7};
function tidyCandidates(){const P=S.strokes,o=S.offs,n=o.length-1,lw=Math.max(2,widthIn()*S.workPPI),geo=pageGeom(),K=stretchTools(P,o,lw),out=[];
  const have=new Set(S.fixes.filter(f=>f.mode==='smooth'||f.mode==='straight').map(f=>stretchAt(f.sx,f.sy)));
  for(let s=0;s<n;s++){const a=o[s],b=o[s+1]-1;if(b-a<6)continue;let i=a+1,guard=0;
    while(i<b&&guard++<500){const[lo,hi]=K.piece(s,i);i=Math.max(i+1,hi+1);if(hi-lo<6||have.has(s+':'+lo+':'+hi))continue;
      const A=[P[2*lo],P[2*lo+1]],B=[P[2*hi],P[2*hi+1]],L=Math.hypot(B[0]-A[0],B[1]-A[1]);if(L<2*lw)continue;
      let dev=0;for(let j=lo;j<=hi;j++){const d=Math.abs((B[0]-A[0])*(A[1]-P[2*j+1])-(A[0]-P[2*j])*(B[1]-A[1]))/L;if(d>dev)dev=d;}
      const mid=(lo+hi)>>1,[sx,sy]=workToSrc(...pageToWorkInternal(...geo.map(P[2*mid],P[2*mid+1])));
      const tryMode=mode=>{const T=Float32Array.from(P);if(!applyOneSmooth(T,o,{sx,sy,mode}).size)return null;let mv=0;for(let j=lo;j<=hi;j++)mv=Math.max(mv,Math.hypot(T[2*j]-P[2*j],T[2*j+1]-P[2*j+1]));
        const pts=[];for(let j=lo;j<=hi;j++)pts.push(geo.map(T[2*j],T[2*j+1]));return{mv,pts};};
      let pick=null;
      if(L>=TIDY.minLen*lw&&dev<=TIDY.straight*lw){if(dev>TIDY.smoothMin*lw){const r=tryMode('straight');if(r&&r.mv>TIDY.smoothMin*lw)pick={mode:'straight',...r};}}
      else{const r=tryMode('smooth');if(r&&r.mv>TIDY.smoothMin*lw&&r.mv<=TIDY.smoothMax*lw)pick={mode:'smooth',...r};}
      if(pick)out.push({sx,sy,mode:pick.mode,pts:pick.pts,on:true});}}
  return out;}
function tidyMarkup(k){if(!S.tidy)return'';let h='';for(const c of S.tidy){const d=c.pts.map((p,j)=>(j?'L':'M')+p[0].toFixed(1)+','+p[1].toFixed(1)).join('');
    h+=`<path class="tidy-line ${c.on?c.mode:'off'}" d="${d}" style="stroke-width:${(c.on?5:3)*k}px"/>`;}return h;}
function tidyAt(px,py,lim){let best=null,bd=lim;for(const c of S.tidy||[])for(const p of c.pts){const d=Math.hypot(p[0]-px,p[1]-py);if(d<bd){bd=d;best=c;}}return best;}
function tidyMenu(){const T=S.tidy,ns=T.filter(c=>c.on&&c.mode==='straight').length,nm=T.filter(c=>c.on&&c.mode==='smooth').length,off=T.filter(c=>!c.on).length;
  const keep=S.tidy;openFixPop(`<h3>Tidy all lines</h3><p><span class="tidy-key straight"></span>${ns} to straighten &nbsp; <span class="tidy-key smooth"></span>${nm} to smooth${off?` &nbsp; <span class="tidy-key off"></span>${off} left out`:''}</p><p>Click a colored line to leave it out, or click it again to put it back.</p><div class="row"><button data-act="apply" class="primary"${ns+nm?'':' disabled'}>Apply ${ns+nm} change${ns+nm===1?'':'s'}</button><button data-act="cancel">Cancel</button></div>`,24,24);S.tidy=keep;
  const pop=$('fixPop');pop.querySelector('[data-act="apply"]').onclick=applyTidy;pop.querySelector('[data-act="cancel"]').onclick=cancelTidy;
  pop.querySelector('.close').onclick=cancelTidy;}
function applyTidy(){const on=(S.tidy||[]).filter(c=>c.on);if(!on.length){cancelTidy();return;}changeFixes(()=>{for(const c of on)S.fixes.push({sx:c.sx,sy:c.sy,mode:c.mode});});setStatus('Tidied '+on.length+' line'+(on.length===1?'':'s'),true);}
function cancelTidy(){S.tidy=null;closeFixPop();drawFixLayer();setStatus('Tidy cancelled: nothing changed',false);}
$('fixTidy').addEventListener('click',()=>{if(!S.strokes)return;closeFixPop();if(S.penMode)setPen(null);setAreaMode(false);if(S.drawMode)setDrawMode(false);S.symPending=null;
  setStatus('Looking over every line…',true);setTimeout(()=>{const c=tidyCandidates();
    if(!c.length){setStatus('Nothing to tidy: every line is already straight, smooth, or shaped on purpose.',false);return;}
    S.tidy=c;drawFixLayer();tidyMenu();setStatus(c.length+' line'+(c.length===1?'':'s')+' to tidy: check them, then Apply',false);},30);});

// ---- lines drawn by hand ----
// A line drawn by hand runs straight from one point to another; the program treats it like the picture's own lines.
// (on the preview: the lines drawn by hand)
function addedLines(){const geo=pageGeom(),P=(x,y)=>{const q=outPos(x,y);return geo.map(q[0],q[1]);},out=[];
  S.fixes.forEach(f=>{if(f.mode==='move'&&f.hand&&f.pts.length>=4){const n=f.pts.length;out.push({kind:'hand',a:P(...srcToWork(f.pts[0],f.pts[1])),b:P(...srcToWork(f.pts[n-2],f.pts[n-1])),fix:f});return;}
    if(f.mode!=='line')return;out.push({kind:'hand',a:P(...srcToWork(f.ax,f.ay)),b:P(...srcToWork(f.bx,f.by)),fix:f});});
  return out;}
function addedLinesMarkup(k){let h='';for(const L of addedLines())h+=`<line class="added-line ${L.kind}" x1="${L.a[0]}" y1="${L.a[1]}" x2="${L.b[0]}" y2="${L.b[1]}" style="stroke-width:${3*k}px;stroke-dasharray:${8*k} ${5*k}"/>`;
  if(S.drawLine&&S.drawLine.b){const d=S.drawLine;h+=`<line class="added-line hand drawing" x1="${d.a[0]}" y1="${d.a[1]}" x2="${d.b[0]}" y2="${d.b[1]}" style="stroke-width:${4*k}px"/>`+
    [d.a,d.b].map(q=>snapMarkup(q,k)+`<circle class="draw-end${q.snap?' snap':''}" cx="${q[0]}" cy="${q[1]}" r="${6*k}" style="stroke-width:${2*k}px"/>`).join('')+
    // (the line's angle and length, beside its far end)
    `<text class="draw-ruler" x="${d.b[0]+12*k}" y="${d.b[1]-12*k}" style="font-size:${15*k}px;stroke-width:${4*k}px">${fmtAngle(lineAngle(d.a,d.b))}  ${lineInches(d.a,d.b).toFixed(2)} in</text>`;}
  return h;}
// (a click on the middle part of an added line picks it; near its ends the click goes to the joint there)
function addedLineAt(px,py,lim){let best=null,bd=lim;for(const L of addedLines()){const dx=L.b[0]-L.a[0],dy=L.b[1]-L.a[1],l2=dx*dx+dy*dy;if(l2<1)continue;
    const t=((px-L.a[0])*dx+(py-L.a[1])*dy)/l2;if(t<0.15||t>0.85)continue;const d=Math.hypot(L.a[0]+t*dx-px,L.a[1]+t*dy-py);if(d<bd){bd=d;best=L;}}return best;}
function addedLineMenu(L,px,py){S.fixSel={pt:[px,py]};drawFixLayer();
  openFixPop(`<h3>Line you drew</h3><button data-act="rm">Remove this line</button><button data-act="other">Other fixes for this spot</button>`,px,py);
  const pop=$('fixPop');pop.querySelector('[data-act="rm"]').onclick=()=>{if(L.fix.mode==='move'){S.undo=S.undo||[];S.undo.push(JSON.stringify(S.fixes));const before=S.fixes.slice();S.fixes=S.fixes.filter(f=>f!==L.fix);saveFixes();closeFixPop();afterFixChange(before);return;}changeFixes(()=>{S.fixes=S.fixes.filter(f=>f!==L.fix);});};
  pop.querySelector('[data-act="other"]').onclick=()=>{const q=nearestStroke(px,py,30/layerScale());if(q)pointMenu(q[0],q[1]);else closeFixPop();};}
// (drawing: drag from one point to another; an end near a line snaps onto it)
function setDrawMode(on){if(on&&S.penMode)setPen(null);S.drawMode=on;S.drawLine=null;$('fixDraw').setAttribute('aria-pressed',String(on));$('drawAngleWrap').hidden=!on;$('drawSnapWrap').hidden=!on;$('fixLayer').classList.toggle('picking-area',on);
  $('fixHelp').textContent=on?'Drag from one line to another to add a straight lead line; its angle and length show as you drag (0° level, positive rising to the right). Hold Shift to keep to whole and half degrees, or type an angle to draw at exactly that angle. With Snap to lines ticked, an end close to a line lands exactly on it, and on a joint or a line\'s end when one is close (a ring shows where it will land); hold Alt to draw free for a moment (Esc to stop).':'Click a dot or a line to choose how it should look, or drag it to reshape it. To bend a line at a spot of your own, click the line and choose Add a dot here, then drag the dot.';}
// (a line's angle on the page: 0° level, counting up anticlockwise, so a line rising to the right is positive and one
// falling to the right negative; upright is 90°)
function lineAngle(a,b){let t=Math.atan2(-(b[1]-a[1]),b[0]-a[0])*180/Math.PI;if(t>90)t-=180;if(t<=-90)t+=180;return t;}
function fmtAngle(t){const r=Math.round(t*10)/10;return (Object.is(r,-0)?0:r).toFixed(1).replace(/\.0$/,'')+'°';}
function lineInches(a,b){const p=pageToWorkInternal(a[0],a[1]),q=pageToWorkInternal(b[0],b[1]);return Math.hypot(q[0]-p[0],q[1]-p[1])/S.workPPI;}
// (where the line from a heading u first meets a line already there, near the point it is pulled to)
function rayToStroke(a,u,b,lim){const pts=S.strokes,o=S.offs,geo=pageGeom();let best=null,bd=lim;
  for(let s=0;s+1<o.length;s++){let prev=null;for(let j=o[s];j<o[s+1];j++){const q=geo.map(pts[2*j],pts[2*j+1]);
      if(prev){const ex=q[0]-prev[0],ey=q[1]-prev[1],den=u[0]*ey-u[1]*ex;if(Math.abs(den)>1e-9){const wx=prev[0]-a[0],wy=prev[1]-a[1],k=(wx*ey-wy*ex)/den,m=(wx*u[1]-wy*u[0])/den;
          if(k>1e-6&&m>=0&&m<=1){const x=a[0]+k*u[0],y=a[1]+k*u[1],d=Math.hypot(x-b[0],y-b[1]);if(d<bd){bd=d;best=[x,y];}}}}prev=q;}}
  return best;}
// (the far end of a line being drawn: free, snapped to the nearest line; or held to an angle (typed in, or the
// nearest half degree with Shift) and then run on or cut back to meet the line it reaches)
function drawEnd(a,px,py,shift,free){const typed=parseFloat($('drawAngle').value);let t=isFinite(typed)?typed:shift?Math.round(lineAngle(a,[px,py])*2)/2:null;
  if(t===null)return snapEnd(px,py,free);
  let u=[Math.cos(t*Math.PI/180),-Math.sin(t*Math.PI/180)];if((px-a[0])*u[0]+(py-a[1])*u[1]<0)u=[-u[0],-u[1]];
  const k=Math.max(0,(px-a[0])*u[0]+(py-a[1])*u[1]),b=[a[0]+k*u[0],a[1]+k*u[1]];
  const h=!free&&snapOn()&&rayToStroke(a,u,b,18/layerScale());if(h){const r=[h[0],h[1]];r.snap=true;return r;}return b;}
// (snapping, when Snap to lines is ticked: a joint or a line's end close by comes first, else the nearest point on the
// middle of a line; Alt held down draws free for that moment)
function snapOn(){return $('drawSnap').checked;}
function snapEnd(px,py,free){if(free||!snapOn()||!S.strokes)return[px,py];const sc=layerScale(),R=18/sc,P=S.strokes,o=S.offs,geo=pageGeom();
  let best=null,bd=11/sc;(S.junctions||[]).forEach(J=>{const p=jPage(J),d=Math.hypot(p[0]-px,p[1]-py);if(d<bd){bd=d;best=p;}});
  for(let s=0;s+1<o.length;s++)for(const j of[o[s],o[s+1]-1]){const p=geo.map(P[2*j],P[2*j+1]),d=Math.hypot(p[0]-px,p[1]-py);if(d<bd){bd=d;best=p;}}
  if(best){const r=[best[0],best[1]];r.snap='joint';return r;}
  bd=R;for(let s=0;s+1<o.length;s++){let prev=null;for(let j=o[s];j<o[s+1];j++){const q=geo.map(P[2*j],P[2*j+1]);
      if(prev){const ex=q[0]-prev[0],ey=q[1]-prev[1],l2=ex*ex+ey*ey;let t=l2>1e-9?((px-prev[0])*ex+(py-prev[1])*ey)/l2:0;t=Math.max(0,Math.min(1,t));
        const x=prev[0]+t*ex,y=prev[1]+t*ey,d=Math.hypot(x-px,y-py);if(d<bd){bd=d;best=[x,y];}}prev=q;}}
  if(best){const r=[best[0],best[1]];r.snap='line';return r;}return[px,py];}
function snapMarkup(q,k){return q&&q.snap?`<circle class="snap-mark ${q.snap}" cx="${q[0]}" cy="${q[1]}" r="${(q.snap==='joint'?11:8)*k}" style="stroke-width:${2.5*k}px"/>`:'';}
try{const v=localStorage.getItem('lll-drawSnap');if(v!==null)$('drawSnap').checked=v==='1';}catch(e){}
$('drawSnap').addEventListener('change',()=>{try{localStorage.setItem('lll-drawSnap',$('drawSnap').checked?'1':'0');}catch(e){}});
$('fixDraw').addEventListener('click',()=>{closeFixPop();setAreaMode(false);S.symPending=null;setDrawMode(!S.drawMode);drawFixLayer();});

// ---- checking the pieces for glass cutting ----
// Every glass piece (the white space between lines) is looked at for what is hard to cut or likely to break:
// a point sharper than about 30 degrees, an inside curve deeper than it is wide, a sliver under 1/4 inch wide, or a
// piece too small to hold while grinding. Each is marked on the picture so it can be changed with the line tools.
const CHECK={pointDeg:30,pointArm:0.12,narrow:0.25,tinyArea:0.15,pocketDepth:0.3,pocketRatio:0.7,neck:0.3,neckLobe:2.2};
// (what to do about each kind of trouble, shown under its mark)
const CHECK_FIX={'tiny piece':'merge it into a neighbour, or make it bigger','sliver':'widen it, or merge it into a neighbour; solder will cover most of it',
  'sharp point':'blunt or round the tip a little; thin points snap off','deep inside curve':'add a line across the curve to make two pieces, or make it shallower',
  'thin neck':'add a line across the neck to make two pieces, or widen it; glass tends to break here'};
async function runCheck(){if(!S.resultURL)return;const id=++S.checkRun;const c=await cutLoops(true);if(id!==S.checkRun)return;const ppi=c.ppi,marks=[];
  // (how wide each piece is at its widest: the biggest circle that fits inside it)
  const{lab,GW,GH,outside}=c,D=new Float32Array(GW*GH),INF=1e9;for(let i=0;i<GW*GH;i++)D[i]=lab[i]>=0&&lab[i]!==outside?INF:0;
  for(let y=1;y<GH-1;y++)for(let x=1;x<GW-1;x++){const i=y*GW+x;if(!D[i])continue;D[i]=Math.min(D[i],D[i-1]+1,D[i-GW]+1,D[i-GW-1]+1.4142,D[i-GW+1]+1.4142);}
  for(let y=GH-2;y>0;y--)for(let x=GW-2;x>0;x--){const i=y*GW+x;if(!D[i])continue;D[i]=Math.min(D[i],D[i+1]+1,D[i+GW]+1,D[i+GW+1]+1.4142,D[i+GW-1]+1.4142);}
  const rmax=new Float32Array(c.area.length);for(let i=0;i<GW*GH;i++){const l=lab[i];if(l>=0&&D[i]>rmax[l])rmax[l]=D[i];}
  // (each piece's outline: the longest loop it owns)
  const outer=new Map();c.loops.forEach((L,i)=>{const o=c.owners[i];let len=0;for(let k=1;k<L.length;k++)len+=Math.hypot(L[k][0]-L[k-1][0],L[k][1]-L[k-1][1]);if(!outer.has(o)||outer.get(o).len<len)outer.set(o,{L,len});});
  for(const[o,{L}]of outer){const iss=[],area=c.area[o]/(ppi*ppi),width=2*rmax[o]/ppi;
    if(area<CHECK.tinyArea)iss.push({t:'tiny piece',p:centroid(L)});
    else if(width<CHECK.narrow)iss.push({t:'sliver: under 1/4 inch wide',p:centroid(L)});
    // (a thin neck: the piece pinches to under CHECK.neck across, between two parts each much wider; cut on its
    // own, glass tends to crack across the pinch. Found by keeping only the piece's inside wider than the neck:
    // if that falls into two or more wide parts, they are joined only by a neck)
    else{const t=CHECK.neck/2*ppi,lobes=[];const bb=pieceBox(lab,GW,GH,o,L,ppi);const seen=new Uint8Array((bb.x1-bb.x0+1)*(bb.y1-bb.y0+1)),bw=bb.x1-bb.x0+1;
      for(let y=bb.y0;y<=bb.y1;y++)for(let x=bb.x0;x<=bb.x1;x++){const i=y*GW+x,si=(y-bb.y0)*bw+(x-bb.x0);if(seen[si]||lab[i]!==o||D[i]<t)continue;
        let mx=0,cells=[];const st=[[x,y]];seen[si]=1;while(st.length){const[cx,cy]=st.pop();const ci=cy*GW+cx;cells.push(ci);if(D[ci]>mx)mx=D[ci];
          for(const[dx,dy]of[[1,0],[-1,0],[0,1],[0,-1]]){const nx=cx+dx,ny=cy+dy;if(nx<bb.x0||ny<bb.y0||nx>bb.x1||ny>bb.y1)continue;const ni=ny*GW+nx,nsi=(ny-bb.y0)*bw+(nx-bb.x0);if(seen[nsi]||lab[ni]!==o||D[ni]<t)continue;seen[nsi]=1;st.push([nx,ny]);}}
        if(mx>=CHECK.neckLobe*t)lobes.push({cells,mx});}
      if(lobes.length>=2){// (the neck: midway between the closest points of the two biggest wide parts)
        lobes.sort((a,b)=>b.cells.length-a.cells.length);const A=lobes[0].cells,B=lobes[1].cells,step=Math.max(1,Math.floor(B.length/400));let best=null;
        for(let a=0;a<A.length;a+=Math.max(1,Math.floor(A.length/400)))for(let b=0;b<B.length;b+=step){const ax=A[a]%GW,ay=(A[a]/GW)|0,bx=B[b]%GW,by=(B[b]/GW)|0,d=(ax-bx)**2+(ay-by)**2;if(!best||d<best.d)best={d,x:(ax+bx)/2,y:(ay+by)/2};}
        if(best)iss.push({t:'thin neck: under '+fracIn(CHECK.neck)+' across',p:[(best.x-1)/ppi,(best.y-1)/ppi]});}}
    // (evenly spaced points round the outline)
    const R=resampleLoop(L,0.02);const n=R.length;if(n<12){if(iss.length)marks.push({L,iss});continue;}
    let sa=0;for(let i=0;i<n;i++){const a=R[i],b=R[(i+1)%n];sa+=a[0]*b[1]-b[0]*a[1];}const sgn=Math.sign(sa)||1;
    const arm=Math.max(2,Math.round(CHECK.pointArm/0.02)),ang=new Float32Array(n),cvx=new Int8Array(n);
    for(let i=0;i<n;i++){const p=R[i],a=R[(i-arm+n)%n],b=R[(i+arm)%n],v1=[a[0]-p[0],a[1]-p[1]],v2=[b[0]-p[0],b[1]-p[1]];
      ang[i]=Math.acos(Math.max(-1,Math.min(1,(v1[0]*v2[0]+v1[1]*v2[1])/((Math.hypot(...v1)*Math.hypot(...v2))||1))))*180/Math.PI;
      const tx=p[0]-a[0],ty=p[1]-a[1],ux=b[0]-p[0],uy=b[1]-p[1];cvx[i]=Math.sign(tx*uy-ty*ux)===sgn?1:0;}
    for(let i=0;i<n;i++){if(!cvx[i]||ang[i]>=CHECK.pointDeg)continue;let isMin=true;for(let k=-arm;k<=arm;k++){const j=(i+k+n)%n;if(ang[j]<ang[i]||(ang[j]===ang[i]&&k<0)){isMin=false;break;}}
      if(isMin)iss.push({t:'sharp point ('+Math.round(ang[i])+'°)',p:R[i]});}
    // (inside curves: how far the outline dips in from a straight edge across the opening, against the opening's width)
    const H_=hullIdx(R);for(let q=0;q<H_.length;q++){const i0=H_[q],i1=H_[(q+1)%H_.length],A=R[i0],B=R[i1],mouth=Math.hypot(B[0]-A[0],B[1]-A[1]);if(mouth<0.05)continue;
      let best=0,bi=-1;for(let j=(i0+1)%n;j!==i1;j=(j+1)%n){const P_=R[j],d=Math.abs((B[0]-A[0])*(A[1]-P_[1])-(A[0]-P_[0])*(B[1]-A[1]))/mouth;if(d>best){best=d;bi=j;}}
      if(bi>=0&&best>=CHECK.pocketDepth&&best>=CHECK.pocketRatio*mouth)iss.push({t:'deep inside curve',p:R[bi]});}
    if(iss.length)marks.push({L,iss});}
  S.checkMarks=marks.map(m=>({poly:m.L.map(([x,y])=>[x*OUT_PPI,y*OUT_PPI]),iss:m.iss.map(q=>({t:q.t,p:[q.p[0]*OUT_PPI,q.p[1]*OUT_PPI]}))}));
  const cnt={};for(const m of marks)for(const q of m.iss){const t=q.t.replace(/ \(.*\)/,'').replace(/:.*/,'');cnt[t]=(cnt[t]||0)+1;}
  $('note').textContent=marks.length?'Pieces to look at: '+Object.entries(cnt).map(([t,n])=>n+' '+t+(n>1?'s':'')).join(', ')+'. They are marked in orange.':'No hard-to-cut pieces found.';
  drawFixLayer();}
// (the grid box round a piece, from its outline, one cell of room each side)
function pieceBox(lab,GW,GH,o,L,ppi){let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const[x,y]of L){const gx=x*ppi+1,gy=y*ppi+1;if(gx<x0)x0=gx;if(gy<y0)y0=gy;if(gx>x1)x1=gx;if(gy>y1)y1=gy;}
  return{x0:Math.max(0,Math.floor(x0)-1),y0:Math.max(0,Math.floor(y0)-1),x1:Math.min(GW-1,Math.ceil(x1)+1),y1:Math.min(GH-1,Math.ceil(y1)+1)};}
const fracIn=v=>{const n=Math.round(v*16);const g=(a,b)=>b?g(b,a%b):a,d=g(n,16);return(n/d)+'/'+(16/d)+'"';};
function centroid(L){let x=0,y=0;for(const p of L){x+=p[0];y+=p[1];}return[x/L.length,y/L.length];}
function resampleLoop(L,step){const out=[];let carry=0;for(let i=0;i<L.length;i++){const a=L[i],b=L[(i+1)%L.length],d=Math.hypot(b[0]-a[0],b[1]-a[1]);let t=carry;
    while(t<d){out.push([a[0]+(b[0]-a[0])*t/d,a[1]+(b[1]-a[1])*t/d]);t+=step;}carry=t-d;}return out;}
function hullIdx(P){const idx=P.map((_,i)=>i).sort((a,b)=>P[a][0]-P[b][0]||P[a][1]-P[b][1]);const cr=(o,a,b)=>(P[a][0]-P[o][0])*(P[b][1]-P[o][1])-(P[a][1]-P[o][1])*(P[b][0]-P[o][0]);
  const lo=[],up=[];for(const i of idx){while(lo.length>=2&&cr(lo[lo.length-2],lo[lo.length-1],i)<=0)lo.pop();lo.push(i);}
  for(let k=idx.length-1;k>=0;k--){const i=idx[k];while(up.length>=2&&cr(up[up.length-2],up[up.length-1],i)<=0)up.pop();up.push(i);}
  // (in the order the outline runs, so each hull edge spans the stretch of outline between its two ends)
  return[...new Set([...lo.slice(0,-1),...up.slice(0,-1)])].sort((a,b)=>a-b);}
function checkMarkup(k){let h='';for(const m of S.checkMarks){h+=`<polygon class="check-piece" points="${m.poly.map(q=>q[0].toFixed(1)+','+q[1].toFixed(1)).join(' ')}" style="stroke-width:${2*k}px"/>`;
    for(const q of m.iss){const fx=CHECK_FIX[q.t.replace(/ \(.*\)/,'').replace(/:.*/,'')];
      h+=`<circle class="check-dot" cx="${q.p[0]}" cy="${q.p[1]}" r="${6*k}" style="stroke-width:${2*k}px"><title>${q.t}${fx?': '+fx:''}</title></circle><text class="check-label" x="${q.p[0]+9*k}" y="${q.p[1]-7*k}" style="font-size:${12*k}px;stroke-width:${3*k}px">${q.t}</text>`+
        (fx?`<text class="check-label fix" x="${q.p[0]+9*k}" y="${q.p[1]+8*k}" style="font-size:${10.5*k}px;stroke-width:${3*k}px">${fx}</text>`:'');}}
  return h;}
S.checkRun=0;
$('fixCheck').addEventListener('click',()=>{S.checkOn=!S.checkOn;$('fixCheck').setAttribute('aria-pressed',String(S.checkOn));if(S.checkOn){$('note').textContent='Checking the pieces…';runCheck();}else{S.checkMarks=null;$('note').textContent='';drawFixLayer();}});
function setAreaMode(on){if(!on&&S.areaPending)S.areaPending=null;S.areaMode=on;$('fixArea').setAttribute('aria-pressed',String(on));$('fixAreaFlip').hidden=!on;$('fixLayer').classList.toggle('picking-area',on);$('mat').classList.toggle('picking-area',on);
  $('fixHelp').textContent=on?'Drag a box around the spot to replace; the dashed box shows the spot it copies. Dots mark lines crossing the edge: aim for green; red ones won\'t line up, so move that edge (Esc to cancel).':'Click a dot or a line to choose how it should look, or drag it to reshape it. To bend a line at a spot of your own, click the line and choose Add a dot here, then drag the dot.';}
S.areaFlip='lr';$('fixAreaFlip').addEventListener('change',e=>{S.areaFlip=e.target.value;});
$('fixArea').addEventListener('click',()=>{closeFixPop();if(S.penMode)setPen(null);S.mirrorPick=null;S.symPending=null;if(S.drawMode)setDrawMode(false);setAreaMode(!S.areaMode);});
$('fixBtn').addEventListener('click',()=>{if(!S.go&&!S.fixMode)setMode('drawn');S.fixMode=!S.fixMode;if(S.fixMode&&S.cropOn)setCrop(false);if(S.fixMode&&S.measure)setMeasure(false);S.mirrorPick=null;setAreaMode(false);setDrawMode(false);if(S.penMode)setPen(null);S.symPending=null;$('fixBtn').setAttribute('aria-pressed',String(S.fixMode));$('fixBar').hidden=!S.fixMode;
  if(S.fixMode&&S.view==='original'){S.view='result';document.querySelectorAll('[data-view]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.view==='result')));showView();}
  closeFixPop();drawFixLayer();updateFixBar();});
// (only drags changed: redraw straight away; anything else: the program runs again)
function afterFixChange(before){const key=a=>JSON.stringify(a.filter(f=>!PAGE_FIX.has(f.mode)));if(key(before)!==key(S.fixes))schedule(run,0);else redrawDrags();}
$('fixUndo').addEventListener('click',()=>{if(S.penMarks&&S.penMarks.length){S.penMarks.pop();penBar();drawPen();requestPenPreview();return;}if(!S.undo||!S.undo.length)return;const before=S.fixes;S.fixes=JSON.parse(S.undo.pop());saveFixes();closeFixPop();afterFixChange(before);});
// (clearing asks first, naming how many fixes go; Cancel is the default, and Undo can still bring them back)
$('fixClear').addEventListener('click',()=>{const n=S.fixes.length;if(!n)return;
  openFixPop(`<h3>Clear all fixes?</h3><p>All ${n} fix${n===1?'':'es'} on ${S.name.replace(/[<>&"]/g,'')} will be taken out. Undo can bring them back.</p><div class="row"><button data-act="clear" class="danger">Clear ${n} fix${n===1?'':'es'}</button><button data-act="cancel">Cancel</button></div>`,24,24);
  const pop=$('fixPop');pop.querySelector('[data-act="cancel"]').onclick=closeFixPop;pop.querySelector('[data-act="cancel"]').focus();
  pop.querySelector('[data-act="clear"]').onclick=()=>{const before=S.fixes;S.undo=S.undo||[];S.undo.push(JSON.stringify(S.fixes));S.fixes=[];saveFixes();closeFixPop();afterFixChange(before);$('fixClear').focus();};});
document.addEventListener('keydown',e=>{if(S.priceOn)return;if(e.key==='Enter'&&S.areaPending&&!/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test((e.target||{}).tagName||'')){e.preventDefault();applyPending();return;}if(e.key==='Enter'&&S.tidy&&!/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test((e.target||{}).tagName||'')){e.preventDefault();applyTidy();return;}if(e.key!=='Escape')return;if(S.tidy){cancelTidy();return;}if(S.drawMode){press=null;setDrawMode(false);drawFixLayer();return;}if(S.symPending){cancelSym();return;}if(S.areaPending){cancelPending();return;}if(S.areaMode){setAreaMode(false);press=null;drawFixLayer();}if(S.mirrorPick){S.mirrorPick=null;S.fixSel=null;drawFixLayer();setStatus('Mirror cancelled');}if(!$('fixPop').hidden)closeFixPop();});
$('view').addEventListener('load',()=>{placeFixLayer();drawFixLayer();drawRuler();priceDraw();drawLayers();});
window.addEventListener('resize',()=>{placeFixLayer();drawRuler();});
$('rulerBtn').addEventListener('click',()=>{S.ruler=!S.ruler;$('rulerBtn').setAttribute('aria-pressed',String(S.ruler));try{localStorage.setItem('lll-ruler',S.ruler?'1':'');}catch(_){}drawRuler();});
try{if(localStorage.getItem('lll-ruler')){S.ruler=true;$('rulerBtn').setAttribute('aria-pressed','true');}}catch(_){}
// (the picture changes size when the panels round it open or close: the ruler follows it)
// (and the fix marks are drawn again at their size on screen)
try{let rq=0;new ResizeObserver(()=>{drawRuler();if(rq)return;rq=requestAnimationFrame(()=>{rq=0;if(S.fixMode)drawFixLayer();});}).observe($('view'));}catch(_){}
$('mat').addEventListener('pointermove',rulerCursor);
$('measureBtn').addEventListener('click',()=>setMeasure(!S.measure));
{const L=$('measureLayer');let drag=false;
  L.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();e.stopPropagation();L.setPointerCapture(e.pointerId);drag=true;const p=measurePt(e);S.measureLine={a:p,b:p.slice()};drawMeasure();});
  L.addEventListener('pointermove',e=>{if(!drag)return;let p=measurePt(e);const a=S.measureLine.a;
    // (Shift keeps to whole and half degrees)
    if(e.shiftKey){const t=Math.round(lineAngle(a,p)*2)/2*Math.PI/180,d=Math.hypot(p[0]-a[0],p[1]-a[1]);let u=[Math.cos(t),-Math.sin(t)];if((p[0]-a[0])*u[0]+(p[1]-a[1])*u[1]<0)u=[-u[0],-u[1]];p=[a[0]+u[0]*d,a[1]+u[1]*d];}
    S.measureLine.b=p;drawMeasure();});
  L.addEventListener('pointerup',()=>{drag=false;});}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&S.measure)setMeasure(false);});
try{new ResizeObserver(()=>drawMeasure()).observe($('view'));}catch(_){}$('mat').addEventListener('pointerleave',()=>{const g=document.getElementById('rulerCursor');if(g)g.innerHTML='';$('rulerRead').hidden=true;});

// ---- controls ----
const rerender=()=>{updateLabels();schedule(S.go&&S.mode==='drawn'?run:render,S.go&&S.mode==='drawn'?300:120);};
$('widthNum').addEventListener('input',rerender);
let lastUnit='in';
$('unit').addEventListener('change',()=>{const f=UNIT[lastUnit]/UNIT[$('unit').value];lastUnit=$('unit').value;
  for(const id of ['widthNum','borderNum']){const v=+$(id).value*f;$(id).value=$('unit').value==='in'?v.toFixed(4):v.toFixed(2);}
  updateLabels();if(S.stats)showStats(pageGeom());});
$('presets').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const v=fromIn(+b.dataset.in);
  $('widthNum').value=$('unit').value==='in'?(+b.dataset.in).toFixed(4):v.toFixed(2);rerender();});
function sizeKey(){return 'lll-size:'+S.name+':'+(S.src?S.src.width+'x'+S.src.height:'');}
function rememberSize(){if(!S.src||S.sample)return;try{const z=sizeIn();localStorage.setItem(sizeKey(),JSON.stringify({w:z.w,h:z.h,lock:$('lockRatio').checked}));}catch(e){}}
['sizeW','sizeH'].forEach(id=>$(id).addEventListener('change',rememberSize));$('lockRatio').addEventListener('change',rememberSize);
$('sizeW').addEventListener('input',()=>{syncSize('w');updateLabels();schedule(prepare,600);});
$('sizeH').addEventListener('input',()=>{syncSize('h');updateLabels();schedule(prepare,600);});
$('lockRatio').addEventListener('change',()=>{if($('lockRatio').checked){syncSize('w');updateLabels();schedule(prepare,0);}});
$('borderOn').addEventListener('change',rerender);
const posHints={center:'The new border sits on the middle of the original border.',
  outer:'The border\'s outside edge stays where the original was, so the panel is exactly the width × height above.',
  inner:'The border\'s inside edge stays where the original was, so the glass inside the border keeps its size.'};
$('borderPos').addEventListener('change',()=>{$('borderPosHint').textContent=posHints[$('borderPos').value];rerender();});$('borderNum').addEventListener('input',rerender);
$('transparent').addEventListener('change',rerender);
$('thresh').addEventListener('input',()=>{$('threshAuto').checked=false;updateLabels();schedule(run,300);});
$('threshAuto').addEventListener('change',()=>{if($('threshAuto').checked)$('thresh').value=S.otsu;updateLabels();schedule(run,0);});
$('smooth').addEventListener('input',()=>{updateLabels();schedule(run,350);});
$('invert').addEventListener('change',()=>{if(S.src){findCrop();prepare();}});
$('dropText').addEventListener('change',()=>schedule(run,0));
$('ovalToRect').addEventListener('change',()=>schedule(run,0));
// (switching silver or copper lines on or off: the picture is worked out again from the photo as loaded)
$('lightLead').addEventListener('change',()=>{if(!S.srcRaw)return;rebuildSrc();const was=S.crop;findCrop();
  if($('lockRatio').checked&&was){const z=sizeIn(),r=S.crop.h/S.crop.w;$('sizeH').value=fit2(z.w*r);updateLabels();}prepare();});$('photoIn').addEventListener('change',()=>schedule(run,0));
$('keepGaps').addEventListener('change',()=>schedule(run,0));
$('joinPieces').addEventListener('change',()=>schedule(run,0));
$('dropIslands').addEventListener('change',()=>schedule(run,0));
$('keepRound').addEventListener('change',()=>schedule(run,0));
$('exactShapes').addEventListener('change',()=>{$('squareUp').disabled=!$('exactShapes').checked;schedule(run,0);});
$('squareUp').addEventListener('change',()=>schedule(run,0));
document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>{S.view=b.dataset.view;
  document.querySelectorAll('[data-view]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));showView();}));
// (zooming keeps the same spot in the middle of the view)
function setZoom(z){const mat=$('mat'),img=$('view'),r=img.getBoundingClientRect(),mr=mat.getBoundingClientRect();
  const fx=r.width?(mr.left+mr.width/2-r.left)/r.width:0.5,fy=r.height?(mr.top+mr.height/2-r.top)/r.height:0.5;
  S.zoom=z;document.querySelectorAll('[data-zoom]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.zoom===String(z))));applyZoom();
  if(z!=='fit')requestAnimationFrame(()=>requestAnimationFrame(()=>{const r2=img.getBoundingClientRect(),m2=mat.getBoundingClientRect();
    mat.scrollLeft+=r2.left+Math.max(0,Math.min(1,fx))*r2.width-(m2.left+m2.width/2);mat.scrollTop+=r2.top+Math.max(0,Math.min(1,fy))*r2.height-(m2.top+m2.height/2);}));}
document.querySelectorAll('[data-zoom]').forEach(b=>b.addEventListener('click',()=>setZoom(b.dataset.zoom)));
// (Ctrl and the mouse wheel zoom in and out a step)
$('mat').addEventListener('wheel',e=>{if(!e.ctrlKey)return;e.preventDefault();const steps=['fit','0.5','1','2','4'],i=Math.max(0,steps.indexOf(String(S.zoom)));
  const j=Math.max(0,Math.min(steps.length-1,i+(e.deltaY<0?1:-1)));if(j!==i)setZoom(steps[j]);},{passive:false});

// ---- PDF patterns: a page is drawn at a known resolution with pdf.js (loaded the first time a PDF is opened), and
// the pattern's size comes from the page itself, so it opens at the size it prints at.
const PDFJS_ROOT='https://cdn.jsdelivr.net/npm/pdfjs-dist@6.2.108/',PDFJS=PDFJS_ROOT+'build/';let pdfLib=null,pdfDoc=null,pdfName='';
async function getPdfLib(){if(pdfLib)return pdfLib;const lib=await import(PDFJS+'pdf.min.mjs');
  // (the reader's helper runs on this page, since a helper from another site can't start here)
  if(!globalThis.pdfjsWorker)globalThis.pdfjsWorker=await import(PDFJS+'pdf.worker.min.mjs');lib.GlobalWorkerOptions.workerSrc=PDFJS+'pdf.worker.min.mjs';
  return pdfLib=lib;}
async function openPdf(file){setStatus('Opening the PDF…',true);
  // (wasmUrl: a scanned page needs pdf.js's image decoders)
  try{const lib=await getPdfLib();if(pdfDoc)try{pdfDoc.destroy();}catch(e){}
    pdfDoc=await lib.getDocument({data:new Uint8Array(await file.arrayBuffer()),wasmUrl:PDFJS_ROOT+'wasm/',standardFontDataUrl:PDFJS_ROOT+'standard_fonts/',cMapUrl:PDFJS_ROOT+'cmaps/'}).promise;pdfName=file.name.replace(/\.[^.]+$/,'');
    const sel=$('pdfPage');sel.innerHTML='';for(let i=1;i<=pdfDoc.numPages;i++){const o=document.createElement('option');o.value=i;o.textContent='Page '+i+' of '+pdfDoc.numPages;sel.appendChild(o);}
    sel.hidden=pdfDoc.numPages<2;await showPdfPage(1);}
  catch(e){setStatus(/import|fetch|module/i.test(String(e&&e.message))?'Could not load the PDF reader. Check the internet connection and try again.':'Could not read that PDF. Try saving the page as PNG.',false);}}
async function showPdfPage(n){const page=await pdfDoc.getPage(n),v1=page.getViewport({scale:1});
  // (about 200 pixels an inch, less for a big page so the picture stays a workable size)
  const inch=Math.max(v1.width,v1.height)/72,dpi=Math.min(200,4200/inch),vp=page.getViewport({scale:dpi/72});
  const c=document.createElement('canvas');c.width=Math.round(vp.width);c.height=Math.round(vp.height);const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);
  await page.render({canvasContext:g,viewport:vp}).promise;S.axes=null;S.fileSize=null;S.pdfDpi=c.width/(v1.width/72);
  loadImage(c,pdfName+(pdfDoc.numPages>1?'-p'+n:''),false);}
$('pdfPage').addEventListener('change',e=>{if(pdfDoc)showPdfPage(+e.target.value).catch(()=>setStatus('Could not read that page of the PDF.',false));});
function loadFile(file){if(file&&(file.type==='application/json'||/\.json$/i.test(file.name||''))){openProject(file);return;}
  if(file&&(file.type==='application/pdf'||/\.pdf$/i.test(file.name||''))){openPdf(file);return;}
  if(pdfDoc){try{pdfDoc.destroy();}catch(e){}pdfDoc=null;}$('pdfPage').hidden=true;
  if(!file||!/^image\//.test(file.type)){setStatus('That file is not a picture or PDF. Try a PNG, JPG or PDF.',false);return;}S.axes=null;
  const url=URL.createObjectURL(file);const img=new Image();S.fileSize=null;
  // (a resolution in the name, like koi-fish-7x8in-300dpi.png, gives the true size from the pixels themselves: the
  // size in the name is often the panel's alone, while the picture may also hold a note box beside it)
  S.pdfDpi=0;{const d=/(?:^|[-_ ])(\d{2,4})\s*dpi(?:[-_. ]|$)/i.exec(file.name);if(d&&+d[1]>=50)S.pdfDpi=+d[1];
    const m=/-(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)in-/.exec(file.name);if(m&&!S.pdfDpi)S.fileSize={w:+m[1],h:+m[2],lock:false};}
  // (an SVG is drawn fresh at a fine size: at its own size a browser draws it at 96 pixels to the inch, too coarse for
  // thin lines, and the lines traced back from that came out stepped and wobbly. Its own size in inches, when it gives
  // one, is still the panel's size)
  const isSvg=file.type==='image/svg+xml'||/\.svg$/i.test(file.name||'');
  img.onload=async()=>{let txt=null;try{const buf=await file.arrayBuffer();if(isSvg)txt=new TextDecoder().decode(buf);else{const meta=readPngSize(buf);if(meta)S.fileSize=meta;}}catch(e){}
    img.__svgLines=isSvg&&txt?svgCenterLines(txt):null;
    if(isSvg&&img.naturalWidth){const k=Math.max(1,SVG_LONG/Math.max(img.naturalWidth,img.naturalHeight));img.width=Math.round(img.naturalWidth*k);img.height=Math.round(img.naturalHeight*k);
      if(!S.fileSize&&!S.pdfDpi&&txt&&/<svg[^>]*\swidth="[\d.]+(in|mm|cm|pt)"/i.test(txt))S.pdfDpi=96*k;}
    loadImage(img,file.name.replace(/\.[^.]+$/,''),false);URL.revokeObjectURL(url);};
  img.onerror=()=>setStatus('Could not read that image. Try exporting it as PNG or JPG.',false);img.src=url;}
$('fileInput').addEventListener('change',e=>{loadFile(e.target.files[0]);e.target.value='';});
// ---- Project file: the picture (exactly as it was opened), every setting, all the fixes and whether it was levelled,
// in one file. Fixes otherwise live only in this browser; a project can be kept, moved to another computer, or sent.
const PROJECT_SETTINGS=['sizeW','sizeH','lockRatio','widthNum','unit','borderOn','borderNum','borderPos','smooth','thresh','threshAuto','invert','dropText','photoIn','lightLead','ovalToRect','dropIslands','keepRound','joinPieces','keepGaps','exactShapes','squareUp','transparent','fixReach','pngPPI','exactSize'];
function projectSettings(){const o={};for(const id of PROJECT_SETTINGS){const e=$(id);if(!e)continue;o[id]=e.type==='checkbox'?e.checked:e.value;}return o;}
function setProjectSettings(o){for(const id of PROJECT_SETTINGS){const e=$(id);if(!e||!(id in o))continue;if(e.type==='checkbox')e.checked=!!o[id];else e.value=o[id];}}
$('saveProject').addEventListener('click',()=>{if(!S.src)return;const name=S.name+'-project.json',tgt=saveTarget('json',name);
  const data=JSON.stringify({app:'lead-line-leveler',kind:'project',version:1,saved:new Date().toISOString(),name:S.name,
    image:(S.srcRaw||S.src).toDataURL('image/png'),photoKept:true,svgLines:S.svgLines||null,settings:projectSettings(),fixes:S.fixes||[],mode:S.go?S.mode:null,price:priceProjectData(),layers:layersProjectData()});
  save(data,'json',tgt,name);});
function openProject(file){const r=new FileReader();r.onerror=()=>setStatus('Could not read that file.',false);
  r.onload=()=>{let P;try{P=JSON.parse(r.result);}catch(e){P=null;}
    if(!P||P.app!=='lead-line-leveler'||P.kind!=='project'||typeof P.image!=='string'){setStatus('That file is not a Lead Line Leveler project.',false);return;}
    const img=new Image();img.onerror=()=>setStatus('The picture in that project could not be read.',false);
    img.onload=()=>{if(pdfDoc){try{pdfDoc.destroy();}catch(e){}pdfDoc=null;}$('pdfPage').hidden=true;S.axes=null;S.fileSize=null;S.pdfDpi=0;
      const st=Object.assign({},P.settings||{});
      // (a project saved before the photo itself was kept holds the line drawing made from it)
      if(st.lightLead&&!P.photoKept)st.lightLead=false;
      setProjectSettings(st);
      img.__svgLines=P.svgLines&&Array.isArray(P.svgLines.paths)&&Array.isArray(P.svgLines.vb)?P.svgLines:null;
      loadImage(img,P.name||file.name.replace(/(-project)?\.json$/i,''),false);
      // (the project's own size, settings and fixes win over anything this browser remembered for the picture)
      setProjectSettings(st);updateLabels();rememberSize();prepare();
      S.fixes=Array.isArray(P.fixes)?P.fixes:[];S.undo=[];saveFixes();
      priceProjectLoad(P.price);
      layersProjectLoad(P.layers);
      if(P.mode==='level'||P.mode==='drawn')setMode(P.mode);
      $('note').textContent='Opened the project '+(P.name||'')+(P.saved?' (saved '+new Date(P.saved).toLocaleString()+')':'')+'.';};
    img.src=P.image;};
  r.readAsText(file);}

const mat=$('mat');
['dragenter','dragover'].forEach(t=>mat.addEventListener(t,e=>{e.preventDefault();mat.classList.add('dragging');}));
['dragleave','drop'].forEach(t=>mat.addEventListener(t,e=>{e.preventDefault();mat.classList.remove('dragging');}));
mat.addEventListener('drop',e=>{const f=e.dataTransfer&&e.dataTransfer.files[0];if(f)loadFile(f);});
window.addEventListener('paste',e=>{const it=[...(e.clipboardData?.items||[])].find(i=>i.type.startsWith('image/'));if(it)loadFile(it.getAsFile());});

function fname(ext){const w=widthIn(),z=sizeIn();return S.name+'-'+fit2(z.w)+'x'+fit2(z.h)+'in-'+w.toFixed(3).replace(/^0/,'')+'in-lines.'+ext;}
// (one file in a .zip, stored as it is: a zip opens on every computer without anything extra)
function zipOne(name,data){const enc=new TextEncoder(),fn=enc.encode(name),body=typeof data==='string'?enc.encode(data):new Uint8Array(data);
  let crc=-1;for(let i=0;i<body.length;i++){crc^=body[i];for(let k=0;k<8;k++)crc=(crc>>>1)^(0xEDB88320&-(crc&1));}crc=(crc^-1)>>>0;
  const d=new Date(),dt=((d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1))&0xffff,dd=(((d.getFullYear()-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate())&0xffff;
  const lh=new Uint8Array(30+fn.length),cd=new Uint8Array(46+fn.length),end=new Uint8Array(22);
  const w16=(a,o,v)=>{a[o]=v&255;a[o+1]=(v>>>8)&255;},w32=(a,o,v)=>{w16(a,o,v&0xffff);w16(a,o+2,(v>>>16)&0xffff);};
  w32(lh,0,0x04034b50);w16(lh,4,20);w16(lh,6,0x0800);w16(lh,8,0);w16(lh,10,dt);w16(lh,12,dd);w32(lh,14,crc);w32(lh,18,body.length);w32(lh,22,body.length);w16(lh,26,fn.length);w16(lh,28,0);lh.set(fn,30);
  w32(cd,0,0x02014b50);w16(cd,4,20);w16(cd,6,20);w16(cd,8,0x0800);w16(cd,10,0);w16(cd,12,dt);w16(cd,14,dd);w32(cd,16,crc);w32(cd,20,body.length);w32(cd,24,body.length);w16(cd,28,fn.length);w32(cd,42,0);cd.set(fn,46);
  w32(end,0,0x06054b50);w16(end,8,1);w16(end,10,1);w32(end,12,cd.length);w32(end,16,lh.length+body.length);
  return new Blob([lh,body,cd,end],{type:'application/zip'});}
// ---- Where saves go, when the page is opened as a file on the computer: a chosen folder (remembered from one visit
// to the next; the browser asks once a visit before writing there), or else a save box that opens where the last
// save went. Browsers without these (and Claude's viewer) save to Downloads as before.
const canPick=!window.claude&&typeof window.showSaveFilePicker==='function';
const fsDb=()=>new Promise((ok,no)=>{const r=indexedDB.open('lead-line-leveler',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
async function kvGet(k){try{const db=await fsDb();return await new Promise(ok=>{const q=db.transaction('kv').objectStore('kv').get(k);q.onsuccess=()=>ok(q.result);q.onerror=()=>ok(null);});}catch(e){return null;}}
async function kvSet(k,v){try{const db=await fsDb();await new Promise(ok=>{const t=db.transaction('kv','readwrite');t.objectStore('kv').put(v,k);t.oncomplete=ok;t.onerror=ok;});}catch(e){}}
function showFolder(){$('saveFolder').textContent='Save folder: '+(S.saveDir?S.saveDir.name:'ask each time');}
if(canPick&&typeof window.showDirectoryPicker==='function'){$('saveFolder').hidden=false;kvGet('saveDir').then(h=>{if(h){S.saveDir=h;showFolder();}});
  $('saveFolder').addEventListener('click',async()=>{try{const h=await window.showDirectoryPicker({id:'lll-save',mode:'readwrite',startIn:S.saveDir||'downloads'});
      S.saveDir=h;await kvSet('saveDir',h);showFolder();$('note').textContent='Saves now go into the '+h.name+' folder.';}
    catch(e){if(e&&e.name!=='AbortError')$('note').textContent='Could not use that folder.';}});}
const saveTypes={json:['Lead Line Leveler project','application/json'],png:['PNG picture','image/png'],svg:['SVG drawing','image/svg+xml'],dxf:['DXF cut file','application/dxf'],zip:['Zip','application/zip'],pdf:['PDF','application/pdf']};
// (the browser lets a page open a save box, or ask to write in the chosen folder, only just after a click: a file that
// takes a few seconds to make (a cut file, a large PNG) came too late, and the browser quietly sent it to Downloads.
// So the place is settled the moment Save is clicked, and the file written there once it is made)
function saveTarget(ext,name){if(!canPick)return null;name=name||fname(ext);
  return(async()=>{if(S.saveDir){try{let ok=await S.saveDir.queryPermission({mode:'readwrite'});if(ok!=='granted')ok=await S.saveDir.requestPermission({mode:'readwrite'});
        if(ok==='granted')return{dir:S.saveDir,name};S.saveWhy='the browser did not allow writing in the '+S.saveDir.name+' folder ('+ok+')';}catch(e){S.saveWhy='the '+S.saveDir.name+' folder could not be used ('+(e&&e.message||e)+')';}}
    try{const t=saveTypes[ext];const fh=await window.showSaveFilePicker({id:'lll-save',suggestedName:name,startIn:S.saveDir||'downloads',types:t?[{description:t[0],accept:{[t[1]]:['.'+ext]}}]:undefined});return{fh,name};}
    catch(e){if(e&&e.name==='AbortError')return{cancel:true};S.saveWhy='the save box could not open ('+(e&&e.message||e)+')';return null;}})();}
async function saveLocal(data,ext,tgt,name){const blob=data instanceof Blob?data:new Blob([data],{type:(saveTypes[ext]||[,'application/octet-stream'])[1]});
  const t=await(tgt||saveTarget(ext,name));if(!t)return false;if(t.cancel){$('note').textContent='Save cancelled.';return true;}
  try{if(t.dir){const fh=await t.dir.getFileHandle(t.name,{create:true}),w=await fh.createWritable();await w.write(blob);await w.close();$('note').textContent='Saved '+t.name+' in the '+t.dir.name+' folder.';return true;}
    const w=await t.fh.createWritable();await w.write(blob);await w.close();$('note').textContent='Saved '+t.fh.name+'.';return true;}
  catch(e){S.saveWhy='writing the file failed ('+(e&&e.message||e)+')';return false;}}
async function save(data,ext,tgt,name){const note=$('note');S.saveWhy='';
  if(canPick&&await saveLocal(data,ext,tgt,name))return;
  if(!S.dl&&!window.claude){const blob=data instanceof Blob?data:new Blob([data],{type:ext==='svg'?'image/svg+xml':'application/octet-stream'});
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name||fname(ext);document.body.appendChild(a);a.click();
    setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},1000);note.textContent='Saved '+(name||fname(ext))+(S.saveWhy?' to Downloads: '+S.saveWhy+'.':canPick?'.':(/firefox/i.test(navigator.userAgent)?'. Firefox saves into its Downloads folder; to pick the folder each time, turn on "Always ask you where to save files" in Firefox Settings, General, Downloads (Chrome or Edge can also save straight into a chosen folder).':' to Downloads (this browser cannot save into a chosen folder: Chrome or Edge can).'));return;}
  if(!S.dl){note.textContent='Saving is not available in this view. Switch to Result, then right-click (or long-press) the image and choose Save image.';return;}
  try{name=name||fname(ext);await S.dl.save({filename:name,data});note.textContent='Saved '+name+'.';}
  catch(err){const c=err&&err.code;
    // (Claude's viewer saves only some kinds of file, and a .dxf is not one of them: the cut file goes inside a .zip,
    // which it does save; open the .zip and the .dxf is in it)
    if(c==='rejected_extension'&&ext!=='zip'){try{name=name||fname(ext);const z=zipOne(name,data),zn=name.replace(/\.[a-z0-9]+$/i,'')+'.zip';
        await S.dl.save({filename:zn,data:z});note.textContent='Saved '+zn+'. This view cannot save a .'+ext+' file directly, so it is inside the .zip: open the .zip and use the .'+ext+' in it.';return;}
      catch(e2){const c2=e2&&e2.code;note.textContent=c2==='declined'?'Save cancelled.':c2==='rate_limited'?'A save prompt is already open. Finish it, then try again.':'Saving is not available here.';return;}}note.textContent=c==='declined'?'Save cancelled.':c==='rate_limited'?'A save prompt is already open. Finish it, then try again.':
    'Saving is not available here. Switch to Result, then right-click (or long-press) the image and choose Save image.';}}
try{const v=localStorage.getItem('pngPPI');if(v==='600'||v==='300')$('pngPPI').value=v;}catch(e){}
$('pngPPI').addEventListener('change',e=>{try{localStorage.setItem('pngPPI',e.target.value);}catch(_){}});
try{$('exactSize').checked=localStorage.getItem('exactSize')==='1';}catch(e){}
$('exactSize').addEventListener('change',e=>{try{localStorage.setItem('exactSize',e.target.checked?'1':'0');}catch(_){}if(S.strokes)showStats(pageGeom());});
// (the preview is drawn at 300 px per inch; a finer PNG is drawn afresh at the chosen resolution when it is saved)
$('savePng').addEventListener('click',async()=>{if(!S.resultBlob)return;const ppi=+$('pngPPI').value||OUT_PPI;if(ppi===OUT_PPI&&!exactOn()){save(S.resultBlob,'png');return;}
  const tgt=saveTarget('png');
  const note=$('note');note.textContent='Drawing the PNG at '+ppi+' px per inch…';await new Promise(r=>setTimeout(r,30));
  const geo=saveGeom(),f=ppi/OUT_PPI,c=drawPage(geo,f);
  if(!c){note.textContent='This browser cannot draw a picture that large. Try 300 px per inch, or Save SVG.';return;}
  const b=await new Promise(r=>c.toBlob(r,'image/png'));c.width=c.height=0;
  if(!b){note.textContent='This browser cannot make a PNG that large ('+Math.round(geo.pw*f)+' × '+Math.round(geo.ph*f)+' px). Try 300 px per inch, or Save SVG.';return;}
  save(await withPPI(b,ppi),'png',tgt);});
$('saveSvg').addEventListener('click',()=>{if(!S.svg)return;save(exactOn()?buildSVG(exactGeo()):S.svg,'svg');});
// ---- printing at full size on letter paper ----
// The pattern is drawn at its true size and cut into letter pages, each with a 1/4 inch margin left blank for the
// printer and a half inch strip along its right and bottom edges that the next page repeats. Pages are named by row
// letter and column number (A1, A2, B1…). Trim the margin off the left and top of each page that has a page before
// it, lay it over that page so the crosses and the lines in the shared strip sit on each other, and tape. A first page
// shows the layout and a 1 inch square to check the printer printed at actual size. Written as a PDF, so it prints at
// the size it says rather than shrunk to fit as a picture would be.
const PRINT={pw:8.5,ph:11,m:0.25,ov:0.5,ppi:200};
function pdfBytes(pages){// pages: [{ops:string, img?:{w,h,jpg:Uint8Array}}], letter size, Helvetica
  const enc=new TextEncoder(),parts=[],offs=[];let len=0;const push=b=>{const u=typeof b==='string'?enc.encode(b):b;parts.push(u);len+=u.length;};
  const obj=(n,body)=>{offs[n]=len;push(n+' 0 obj\n');for(const b of body)push(b);push('\nendobj\n');};
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');const np=pages.length,first=4;// 1 catalog, 2 pages, 3 font, then 3 per page
  const kids=pages.map((_,i)=>(first+3*i)+' 0 R').join(' ');
  obj(1,['<< /Type /Catalog /Pages 2 0 R >>']);obj(2,['<< /Type /Pages /Kids ['+kids+'] /Count '+np+' >>']);
  obj(3,['<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>']);
  pages.forEach((pg,i)=>{const n=first+3*i,W=PRINT.pw*72,H=PRINT.ph*72;
    obj(n,['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+W+' '+H+'] /Resources << /Font << /F1 3 0 R >>'+(pg.img?' /XObject << /Im'+i+' '+(n+2)+' 0 R >>':'')+' >> /Contents '+(n+1)+' 0 R >>']);
    const c=enc.encode(pg.ops);obj(n+1,['<< /Length '+c.length+' >>\nstream\n',c,'\nendstream']);
    if(pg.img)obj(n+2,['<< /Type /XObject /Subtype /Image /Width '+pg.img.w+' /Height '+pg.img.h+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+pg.img.jpg.length+' >>\nstream\n',pg.img.jpg,'\nendstream']);
    else obj(n+2,['null']);});
  const xref=len,N=first+3*np;let x='xref\n0 '+N+'\n0000000000 65535 f \n';for(let k=1;k<N;k++)x+=String(offs[k]).padStart(10,'0')+' 00000 n \n';
  push(x+'trailer\n<< /Size '+N+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
  const out=new Uint8Array(len);let o=0;for(const u of parts){out.set(u,o);o+=u.length;}return out;}
const pdfStr=t=>'('+String(t).replace(/[\\()]/g,m=>'\\'+m).replace(/[^\x20-\x7e]/g,'')+')';
// (opt, for something other than the pattern: {big: the picture at PRINT.ppi, Wi, Hi: its size in inches, title, what, tag})
async function printPages(opt){opt=opt||{};const geo=opt.big?null:exactGeo(),f=PRINT.ppi/OUT_PPI,big=opt.big||drawPage(geo,f);if(!big)return null;
  const Wi=opt.big?opt.Wi:geo.pw/OUT_PPI,Hi=opt.big?opt.Hi:geo.ph/OUT_PPI;   // the panel, inches
  const tryLay=(pw,ph)=>{const cw=pw-2*PRINT.m,ch=ph-2*PRINT.m,sw=cw-PRINT.ov,sh=ch-PRINT.ov;
    const nc=Math.max(1,Math.ceil((Wi-PRINT.ov)/sw-1e-9)),nr=Math.max(1,Math.ceil((Hi-PRINT.ov)/sh-1e-9));return{pw,ph,cw,ch,sw,sh,nc,nr,n:nc*nr};};
  const a=tryLay(PRINT.pw,PRINT.ph),b=tryLay(PRINT.ph,PRINT.pw),L=b.n<a.n?b:a,land=L===b;
  // (the panel centred on the pages it covers)
  const ox=(L.nc*L.sw+PRINT.ov-Wi)/2,oy=(L.nr*L.sh+PRINT.ov-Hi)/2;
  const pages=[],pt=72,PH=PRINT.ph*pt,PW=PRINT.pw*pt,name=opt.title||S.name.replace(/-\d.*$/,'')||S.name,tag=opt.tag?opt.tag+' ':'';
  // page placement: portrait page; for landscape tiles the picture is turned a quarter turn on the page
  const tile=document.createElement('canvas'),tg=tile.getContext('2d');
  // (cover page: the layout and the check square)
  {let o='0 g\nBT /F1 16 Tf 54 '+(PH-72)+' Td '+pdfStr(name+': full size print')+' Tj ET\n';
    const lines=[(opt.what||'Panel')+' '+fit2(Wi)+' x '+fit2(Hi)+' in, '+(opt.big?'':'lead lines '+widthIn().toFixed(3)+' in, ')+'on '+L.n+' letter page'+(L.n>1?'s':'')+' ('+L.nr+' row'+(L.nr>1?'s':'')+' of '+L.nc+')'+(land?', pages printed sideways.':'.'),
      'Print at Actual size / 100% (not Fit to page). Check the square below measures exactly 1 inch.',
      'Each page is named by its row letter and column number. Pages share a 1/2 inch strip with the page to their',
      'right and the page below. Cut the margin off along the dashed line at the left and top of each page that has a',
      'page before it, lay it over that page so the crosses and the lines in the shared strip sit on top of each other,',
      'and tape. Work along the top row first, then add each row below.'];
    lines.forEach((t,i)=>o+='BT /F1 10 Tf 54 '+(PH-100-14*i)+' Td '+pdfStr(t)+' Tj ET\n');
    // check square, 1 inch
    o+='0.6 w 54 '+(PH-282)+' 72 72 re S\nBT /F1 9 Tf 54 '+(PH-294)+' Td (1 inch) Tj ET\n';
    // layout map: the pages, and the panel shaded on them
    const sc=Math.min(360/(L.nc*L.sw+PRINT.ov),500/(L.nr*L.sh+PRINT.ov)),x0=180,y0=PH-210;
    o+='BT /F1 9 Tf '+x0+' '+(y0+6)+' Td (How the pages go together:) Tj ET\n';
    o+='0.5 w 0.85 g '+(x0+ox*sc)+' '+(y0-(oy+Hi)*sc)+' '+(Wi*sc)+' '+(Hi*sc)+' re f 0 g\n';
    for(let r=0;r<L.nr;r++)for(let c=0;c<L.nc;c++){const x=x0+c*L.sw*sc,y=y0-(r*L.sh+L.ch)*sc;o+=x+' '+y+' '+(L.cw*sc)+' '+(L.ch*sc)+' re S\n';
      o+='BT /F1 11 Tf '+(x+4)+' '+(y+L.ch*sc-14)+' Td '+pdfStr(String.fromCharCode(65+r)+(c+1))+' Tj ET\n';}
    pages.push({ops:o});}
  for(let r=0;r<L.nr;r++)for(let c=0;c<L.nc;c++){
    // this page's piece of the panel, inches from the panel's top left
    const px=c*L.sw-ox,py=r*L.sh-oy,tw=Math.round(L.cw*PRINT.ppi),th=Math.round(L.ch*PRINT.ppi);tile.width=tw;tile.height=th;
    tg.fillStyle='#fff';tg.fillRect(0,0,tw,th);tg.drawImage(big,-px*PRINT.ppi,-py*PRINT.ppi);
    // (crosses in the shared strips, the same panel spots on both pages)
    const cross=(x,y)=>{const X=(x-px)*PRINT.ppi,Y=(y-py)*PRINT.ppi,k=0.12*PRINT.ppi;tg.strokeStyle='#888';tg.lineWidth=2;tg.beginPath();tg.moveTo(X-k,Y);tg.lineTo(X+k,Y);tg.moveTo(X,Y-k);tg.lineTo(X,Y+k);tg.stroke();
      tg.beginPath();tg.arc(X,Y,k*0.55,0,2*Math.PI);tg.stroke();};
    const stripX=[],stripY=[];if(c>0)stripX.push(px+PRINT.ov/2);if(c<L.nc-1)stripX.push(px+L.cw-PRINT.ov/2);if(r>0)stripY.push(py+PRINT.ov/2);if(r<L.nr-1)stripY.push(py+L.ch-PRINT.ov/2);
    for(const x of stripX)for(const f2 of[0.25,0.75])cross(x,py+L.ch*f2);for(const y of stripY)for(const f2 of[0.25,0.75])cross(px+L.cw*f2,y);
    const jpg=await new Promise(res=>tile.toBlob(bl=>bl.arrayBuffer().then(ab=>res(new Uint8Array(ab))),'image/jpeg',0.9));
    // placing it: portrait pages straight, landscape tiles turned
    let o='q ';if(!land)o+=(L.cw*pt)+' 0 0 '+(L.ch*pt)+' '+(PRINT.m*pt)+' '+(PRINT.m*pt)+' cm /Im'+pages.length+' Do Q\n';
    else o+='0 '+(L.cw*pt)+' '+(-L.ch*pt)+' 0 '+((PRINT.pw-PRINT.m)*pt)+' '+(PRINT.m*pt)+' cm /Im'+pages.length+' Do Q\n';
    // (dashed cut lines where this page is trimmed, and the edge of the printed area; in page points, through the turn)
    const toPage=(x,y)=>land?[(PRINT.m+y)*pt,(PRINT.m+x)*pt]:[PRINT.m*pt+x*pt,(PRINT.ph-PRINT.m)*pt-y*pt];   // x,y inches in the tile
    const ln=(a,b)=>{const p=toPage(...a),q=toPage(...b);return p[0].toFixed(2)+' '+p[1].toFixed(2)+' m '+q[0].toFixed(2)+' '+q[1].toFixed(2)+' l S\n';};
    o+='0.5 G 0.5 w '+ln([0,0],[L.cw,0])+ln([L.cw,0],[L.cw,L.ch])+ln([L.cw,L.ch],[0,L.ch])+ln([0,L.ch],[0,0]);
    o+='[4 3] 0 d 0 G 0.8 w ';if(c>0)o+=ln([0,-PRINT.m],[0,L.ch+PRINT.m]);if(r>0)o+=ln([-PRINT.m,0],[L.cw+PRINT.m,0]);o+='[] 0 d\n';
    // label in the margin, upright on the sheet
    const lab=tag+String.fromCharCode(65+r)+(c+1),info=lab+'   row '+(r+1)+' of '+L.nr+', column '+(c+1)+' of '+L.nc+(c>0||r>0?'   cut along the dashed line'+(c>0&&r>0?'s':'')+', overlap the page '+(c>0?'to the left':'')+(c>0&&r>0?' and ':'')+(r>0?'above':''):'')+(land?'   (pattern printed sideways: turn the page a quarter turn to the right)':'');
    o+='0 g BT /F1 8 Tf '+(PRINT.m*pt+4)+' '+(PRINT.ph*pt-PRINT.m*pt+5)+' Td '+pdfStr(info)+' Tj ET\n';
    o+='BT /F1 22 Tf '+(PRINT.pw*pt-PRINT.m*pt-60)+' '+(PRINT.m*pt+8)+' Td 0.6 g '+pdfStr(lab)+' Tj ET\n';
    pages.push({ops:o,img:{w:tw,h:th,jpg}});}
  big.width=big.height=0;return{bytes:opt.big?null:pdfBytes(pages),pages,n:L.n,nr:L.nr,nc:L.nc};}
$('savePrint').addEventListener('click',async()=>{if(!S.strokes)return;const name=S.name+'-'+fit2(sizeIn().w)+'x'+fit2(sizeIn().h)+'in-print-letter.pdf',tgt=saveTarget('pdf',name);
  $('note').textContent='Laying the pattern out on letter pages…';await new Promise(r=>setTimeout(r,30));
  const r=await printPages();if(!r){$('note').textContent='This browser could not draw the pattern that large.';return;}
  await save(new Blob([r.bytes],{type:'application/pdf'}),'pdf',tgt,name);
  $('note').textContent+=' '+r.n+' page'+(r.n>1?'s':'')+' plus a first page with the layout. Print at Actual size / 100%.';});
// ---- cut file for a cutter (Silhouette and the like) ----
// Every glass piece is the white space between the new lines; its edge is a closed cut line that already sits half
// a lead width back from each line, so the cut pieces keep the chosen gap between them. The result picture is read
// back, the white pieces are told apart (the white all round the panel is not a piece), and the edges between white
// and line are followed at the half-way grey, so they are smooth rather than stepped. Written as DXF (R12), which
// every edition of Silhouette Studio opens; units are inches.
async function cutLoops(full,url){const img=new Image();img.src=url||S.resultURL;await img.decode();
  const ppi=Math.min(OUT_PPI,Math.max(100,Math.floor(Math.sqrt(16e6/(img.naturalWidth*img.naturalHeight))*OUT_PPI)));   // (as fine as about 16 million pixels allows)
  const W=Math.round(img.naturalWidth*ppi/OUT_PPI),H=Math.round(img.naturalHeight*ppi/OUT_PPI),c=document.createElement('canvas');c.width=W+2;c.height=H+2;
  const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,W+2,H+2);x.drawImage(img,1,1,W,H);const d=x.getImageData(0,0,W+2,H+2).data,GW=W+2,GH=H+2;
  const g=new Float32Array(GW*GH);for(let i=0;i<GW*GH;i++)g[i]=0.299*d[4*i]+0.587*d[4*i+1]+0.114*d[4*i+2];
  // (the white pieces, told apart; the one touching the edge is the white all round the panel)
  const lab=new Int32Array(GW*GH).fill(-1),area=[],stack=new Int32Array(GW*GH);let nl=0;
  for(let i=0;i<GW*GH;i++){if(lab[i]>=0||g[i]<128)continue;let sp=0,cnt=0;stack[sp++]=i;lab[i]=nl;
    while(sp){const k=stack[--sp];cnt++;const kx=k%GW,ky=(k/GW)|0;for(const nb of[kx>0?k-1:-1,kx<GW-1?k+1:-1,ky>0?k-GW:-1,ky<GH-1?k+GW:-1])if(nb>=0&&lab[nb]<0&&g[nb]>=128){lab[nb]=nl;stack[sp++]=nb;}}
    area.push(cnt);nl++;}
  const outside=lab[0],minArea=0.004*ppi*ppi;   // (specks under about 1/16 inch square are left out)
  // (edges between white and line, followed at the half-way grey: marching squares)
  const L=128,eid=(ax,ay,bx,by)=>ay===by?2*(ay*GW+Math.min(ax,bx)):2*(Math.min(ay,by)*GW+ax)+1;
  const ept=(ax,ay,bx,by)=>{const ga=g[ay*GW+ax],gb=g[by*GW+bx],t=(L-ga)/((gb-ga)||1e-9);return[ax+(bx-ax)*t,ay+(by-ay)*t];};
  const segs=new Map(),pos=new Map(),own=new Map();
  const add=(e1,e2)=>{(segs.get(e1)||segs.set(e1,[]).get(e1)).push(e2);(segs.get(e2)||segs.set(e2,[]).get(e2)).push(e1);};
  for(let y=0;y+1<GH;y++)for(let xx=0;xx+1<GW;xx++){const v=[g[y*GW+xx],g[y*GW+xx+1],g[(y+1)*GW+xx+1],g[(y+1)*GW+xx]],k=(v[0]>=L?1:0)|(v[1]>=L?2:0)|(v[2]>=L?4:0)|(v[3]>=L?8:0);
    if(k===0||k===15)continue;
    const E=[[xx,y,xx+1,y],[xx+1,y,xx+1,y+1],[xx,y+1,xx+1,y+1],[xx,y,xx,y+1]];   // top, right, bottom, left
    const id=j=>{const[a,b,cc,dd]=E[j],e=eid(a,b,cc,dd);if(!pos.has(e)){pos.set(e,ept(a,b,cc,dd));const wa=g[b*GW+a]>=L;own.set(e,wa?lab[b*GW+a]:lab[dd*GW+cc]);}return e;};
    const T={1:[[3,0]],2:[[0,1]],3:[[3,1]],4:[[1,2]],6:[[0,2]],7:[[3,2]],8:[[2,3]],9:[[0,2]],11:[[1,2]],12:[[1,3]],13:[[0,1]],14:[[3,0]]};
    // (white touching white only at a corner stays two pieces, as they were told apart above)
    if(k===5||k===10){const pr=k===5?[[3,0],[1,2]]:[[0,1],[3,2]];for(const[a,b]of pr)add(id(a),id(b));}
    else for(const[a,b]of T[k])add(id(a),id(b));}
  // (linked into closed loops)
  const loops=[],owners=[],seen=new Set(),outsideLoops=[];
  for(const[e0]of segs){if(seen.has(e0))continue;const loop=[];let prev=-1,cur=e0;
    for(let guard=0;guard<4*segs.size;guard++){seen.add(cur);loop.push(pos.get(cur));const nb=segs.get(cur);const nx=nb[0]!==prev||nb.length<2?nb[0]:nb[1];
      if(nx===undefined||nx===e0){break;}if(seen.has(nx)&&nx!==e0)break;prev=cur;cur=nx;}
    const o=own.get(e0);
    // (the edge of the white all round the panel: the outside of the border, kept for measuring the panel)
    if(o===outside&&loop.length>=8)outsideLoops.push(loop.map(([px,py])=>[(px-1)/ppi,(py-1)/ppi]));
    if(o==null||o<0||o===outside||area[o]<minArea||loop.length<8)continue;
    loops.push(rdp(loop.map(([px,py])=>[(px-1)/ppi,(py-1)/ppi]),0.25/ppi));owners.push(o);}
  return{loops,owners,w:W/ppi,h:H/ppi,ppi,lab,GW,GH,outside,area,outsideLoops};}
// (fewer points along the straight parts, within the given tolerance)
function rdp(P,tol){if(P.length<4)return P;const keep=new Uint8Array(P.length);keep[0]=keep[P.length-1]=1;const st=[[0,P.length-1]];
  while(st.length){const[a,b]=st.pop();const ax=P[a][0],ay=P[a][1],dx=P[b][0]-ax,dy=P[b][1]-ay,l=Math.hypot(dx,dy)||1e-9;let bi=-1,bd=tol;
    // (when the two ends are the same point, as a closed loop's can be, the distance is from that point: a line through it has no direction)
    for(let i=a+1;i<b;i++){const dd=l>1e-6?Math.abs((P[i][0]-ax)*dy-(P[i][1]-ay)*dx)/l:Math.hypot(P[i][0]-ax,P[i][1]-ay);if(dd>bd){bd=dd;bi=i;}}if(bi>=0){keep[bi]=1;st.push([a,bi],[bi,b]);}}
  return P.filter((_,i)=>keep[i]);}
function dxfFile(cut){const o=['0','SECTION','2','HEADER','9','$ACADVER','1','AC1009','9','$INSUNITS','70','1','9','$EXTMIN','10','0','20','0','9','$EXTMAX','10',cut.w.toFixed(4),'20',cut.h.toFixed(4),'0','ENDSEC',
    '0','SECTION','2','TABLES','0','TABLE','2','LAYER','70','1','0','LAYER','2','PIECES','70','0','62','7','6','CONTINUOUS','0','ENDTAB','0','ENDSEC','0','SECTION','2','ENTITIES'];
  for(const L of cut.loops){o.push('0','POLYLINE','8','PIECES','66','1','70','1','10','0','20','0','30','0');
    for(const[x,y]of L)o.push('0','VERTEX','8','PIECES','10',x.toFixed(4),'20',(cut.h-y).toFixed(4),'30','0');o.push('0','SEQEND','8','PIECES');}
  o.push('0','ENDSEC','0','EOF');return o.join('\r\n')+'\r\n';}
$('saveDxf').addEventListener('click',async()=>{if(!S.resultURL)return;const tgt=saveTarget('dxf');$('note').textContent='Making the cut file…';
  try{let url=null;if(exactOn()){const c=drawPage(exactGeo(),1);const b=await new Promise(r=>c.toBlob(r,'image/png'));url=URL.createObjectURL(b);}
    const cut=await cutLoops(false,url);if(url)URL.revokeObjectURL(url);await save(dxfFile(cut),'dxf',tgt);$('note').textContent+=' '+cut.loops.length+' cut lines.';}catch(err){$('note').textContent='Could not make the cut file: '+(err&&err.message||err);}});
(async()=>{try{S.dl=await (window.claude&&window.claude.use?window.claude.use('downloads'):null);}catch(e){S.dl=null;}})();

// example pattern with deliberately uneven lines
function sample(){const c=document.createElement('canvas');c.width=900;c.height=1200;const g=c.getContext('2d');
  g.fillStyle='#fff';g.fillRect(0,0,900,1200);g.strokeStyle='#141414';g.lineCap='round';g.lineJoin='round';
  const L=(w,f)=>{g.lineWidth=w;g.beginPath();f();g.stroke();};
  L(16,()=>g.rect(28,28,844,1144));L(3,()=>g.arc(450,440,240,0,Math.PI*2));L(9,()=>g.arc(450,440,62,0,Math.PI*2));
  const pw=[4,11,6,13,5,8];for(let i=0;i<6;i++){const a=i*Math.PI/3;L(pw[i],()=>g.ellipse(450+148*Math.cos(a),440+148*Math.sin(a),86,40,a,0,Math.PI*2));}
  L(7,()=>{g.moveTo(28,28);g.lineTo(280,270);});L(3,()=>{g.moveTo(872,28);g.lineTo(620,270);});
  L(10,()=>{g.moveTo(28,440);g.lineTo(210,440);});L(4,()=>{g.moveTo(690,440);g.lineTo(872,440);});
  L(5,()=>{g.moveTo(28,820);g.lineTo(872,820);});L(12,()=>{g.moveTo(450,680);g.lineTo(450,820);});
  L(6,()=>{g.moveTo(28,1010);g.bezierCurveTo(260,900,560,1110,872,960);});
  L(4,()=>{g.moveTo(300,820);g.lineTo(300,1172);});L(13,()=>{g.moveTo(620,820);g.lineTo(620,1172);});
  L(8,()=>{g.moveTo(300,880);g.quadraticCurveTo(170,760,28,700);});L(3,()=>{g.moveTo(620,880);g.quadraticCurveTo(760,740,872,650);});
  g.fillStyle='#141414';[[120,150],[760,330],[400,960],[700,1100],[200,1100],[540,600],[150,560],[810,760]].forEach(([x,y],i)=>{g.beginPath();g.arc(x,y,1.5+(i%3),0,Math.PI*2);g.fill();});
  return c;}
window.__leadLineLeveler=()=>({w:S.work&&S.work.w,h:S.work&&S.work.h,gray:S.lastGray,strokes:S.strokes,offs:S.offs,fill:S.fill,fcurve:S.fcurve,rot:S.rot||0,status:$('statusText').textContent});
updateLabels();
loadImage(sample(),'sample-pattern',true);

// ---- the pens: marks painted right on the page ----
// The highlighter (purple) goes over lines that should not be there; the blue pen draws where a line should be.
// Nothing changes while painting: Apply marks turns them all into fixes at once, read just as a marked picture is
// (purple takes out the stretch it covers; blue is a guide the tool follows to the lead in the picture).
S.penMode=null;S.penMarks=[];
function penLwPage(){return Math.max(2,widthIn()*S.workPPI)*pageGeom().k;}
function penMarkup(){if(!S.penMarks||!S.penMarks.length)return'';const k=1/layerScale(),lw=penLwPage();let h='';
  for(const m of S.penMarks){const d=m.pts.map((q,i)=>(i?'L':'M')+q[0].toFixed(1)+','+q[1].toFixed(1)).join('')+(m.pts.length===1?'l0.01,0':'');
    h+=m.c==='p'?`<path d="${d}" fill="none" stroke="#8a10d0" stroke-opacity=".55" stroke-width="${Math.max(1.6*lw,8*k)}" stroke-linecap="round" stroke-linejoin="round"/>`
      :`<path d="${d}" fill="none" stroke="${m.c==='e'?'#e07000':'#0a5cff'}" stroke-width="${3*k}" stroke-linecap="round" stroke-linejoin="round"/>`;}
  // (the preview on top of the marks, so it is seen even where it runs along them)
  for(const L of S.penPreview||[])if(L.length>1)h+=`<path d="${L.map((q,i)=>(i?'L':'M')+q[0].toFixed(1)+','+q[1].toFixed(1)).join('')}" fill="none" stroke="#0b9b55" stroke-width="${Math.max(2.5*k,0.45*lw)}" stroke-dasharray="${6*k} ${4*k}" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>`;
  return h;}
function drawPen(){const g=$('fixLayer').querySelector('#penG');if(g)g.innerHTML=penMarkup();else drawFixLayer();}
// (while blue marks wait to be applied, the lines they will make are shown dashed: worked out as Apply would, then
// on a photo moved onto the lead the tool will follow; redraw a mark if its line is not where you want it)
S.penPreview=[];S.penPrevId=0;let penPrevTimer=null;
function requestPenPreview(){clearTimeout(penPrevTimer);penPrevTimer=setTimeout(()=>{const id=++S.penPrevId;
    if(!S.penMarks.some(m=>m.c==='b'||m.c==='e')){S.penPreview=[];drawPen();return;}
    const r=penFixes();const G=r?r.fixes.filter(f=>f.mode==='guide'||f.mode==='add'||f.mode==='move').map(f=>{const o=f.mode!=='guide'?[-1e9]:[];for(let i=0;i<f.pts.length;i+=2)o.push(...srcToWork(f.pts[i],f.pts[i+1]));return o;}):[];
    if(!G.length){S.penPreview=[];drawPen();return;}worker.postMessage({type:'previewGuides',id,guides:G});},150);}
function penPreviewDone(m){if(m.id!==S.penPrevId||!S.penMarks.length)return;const geo=pageGeom();
  S.penPreview=m.guides.map(G=>{const o=[];for(let i=0;i+1<G.length;i+=2){const q=outPos(G[i],G[i+1]);o.push(geo.map(q[0],q[1]));}return o;});drawPen();}
function penBar(){const n=S.penMarks.length;$('penApply').disabled=!n;$('penClear').disabled=!n;
  if(n)$('fixUndo').disabled=false;else updateFixBar();}
function setPen(mode){if(mode){if(S.drawMode)setDrawMode(false);setAreaMode(false);S.symPending=null;closeFixPop();}
  S.penMode=mode;$('penPurple').setAttribute('aria-pressed',String(mode==='p'));$('penBlue').setAttribute('aria-pressed',String(mode==='b'));$('penExact').setAttribute('aria-pressed',String(mode==='e'));
  $('fixLayer').classList.toggle('picking-area',!!mode);
  $('fixHelp').textContent=mode==='p'?'Paint over the lines that should go. Switch pens any time; nothing changes until you press Apply marks (Enter). Esc stops.'
    :mode==='b'?'Draw where a line should be, from line to line. It need not be exact: the dashed green line shows where the tool will put it (on a photo, on the lead it finds). Not right? Undo and draw again. Press Apply marks (Enter) when done. Esc stops.'
    :mode==='e'?'Draw a line exactly where it should go: it is not moved onto the lead in the photo, so draw carefully (zoom in). Use it where the lead is lost in dark glass. Apply marks (Enter) when done. Esc stops.'
    :'Click a dot or a line to choose how it should look, or drag it to reshape it. To bend a line at a spot of your own, click the line and choose Add a dot here, then drag the dot.';
  drawFixLayer();penBar();}
function penFixes(){if(!S.penMarks.length||!S.strokes)return null;const geo=pageGeom(),lw=penLwPage(),f=12/lw;
  // (painted on a canvas just big enough for the marks, at a quarter of a lead's width to the cell, so a small loop
  // round an eye or a nostril keeps its shape)
  let bx0=Infinity,by0=Infinity,bx1=-Infinity,by1=-Infinity;for(const m of S.penMarks)for(const q of m.pts){bx0=Math.min(bx0,q[0]);by0=Math.min(by0,q[1]);bx1=Math.max(bx1,q[0]);by1=Math.max(by1,q[1]);}
  const mg=3*lw;bx0-=mg;by0-=mg;bx1+=mg;by1+=mg;const W_=Math.max(1,Math.ceil((bx1-bx0)*f)),H_=Math.max(1,Math.ceil((by1-by0)*f));
  const paint=(c,wid)=>{const cv=document.createElement('canvas');cv.width=W_;cv.height=H_;const g=cv.getContext('2d');g.strokeStyle='#000';g.lineCap='round';g.lineJoin='round';g.lineWidth=wid;
    const X=q=>(q[0]-bx0)*f,Y=q=>(q[1]-by0)*f;
    for(const m of S.penMarks){if(m.c!==c)continue;g.beginPath();m.pts.forEach((q,i)=>{if(i)g.lineTo(X(q),Y(q));else g.moveTo(X(q),Y(q));});if(m.pts.length===1)g.lineTo(X(m.pts[0])+0.01,Y(m.pts[0]));g.stroke();}
    const d=g.getImageData(0,0,W_,H_).data,M=new Uint8Array(W_*H_);for(let i=0;i<M.length;i++)M[i]=d[4*i+3]>100?1:0;return M;};
  const PUR=paint('p',19),BLU=paint('b',2.5),ox=PAD*S.sx,oy=PAD*S.sy;
  const toW=(X,Y)=>[(X/f+bx0-geo.m)/geo.k+ox,(Y/f+by0-geo.m)/geo.k+oy];
  let r=null;try{r=markFixes(PUR,BLU,W_,H_,toW,3);}catch(err){console.error(err);return null;}
  // (the exact pen's strokes are taken just as drawn, each one line, closed when its ends meet)
  for(const m of S.penMarks){if(m.c!=='e'||m.pts.length<2)continue;const g=[];let last=null;
    for(const q of m.pts){if(last&&Math.hypot(q[0]-last[0],q[1]-last[1])<0.15*lw)continue;last=q;g.push(...workToSrc(...pageToWorkInternal(q[0],q[1])));}
    if(g.length>=4){r.fixes.push({mode:'add',pts:g});r.nb++;}}
  return r;}
function applyPen(){if(!S.penMarks.length||!S.strokes)return;
  const r=penFixes();S.penPreview=[];
  S.penMarks=[];penBar();drawPen();
  if(!r||!r.fixes.length){setStatus('Those marks did not land on or between lines: nothing changed',false);return;}
  addMarkFixes(r);}
// (the fixes from marks added as one change, which Undo takes back; marks that only take lines out change the
// finished lines on the page, with no new tracing)
function addMarkFixes(r){S.undo=S.undo||[];S.undo.push(JSON.stringify(S.fixes));if(S.undo.length>50)S.undo.shift();const before=S.fixes.slice();
  for(const x of r.fixes)S.fixes.push(x);saveFixes();closeFixPop();const msg=r.np+' taken out, '+r.nb+' drawn';
  if(r.fixes.some(f=>!PAGE_FIX.has(f.mode))){setStatus('Applying your marks: '+msg,true);afterFixChange(before);}else{afterFixChange(before);setStatus('Marks applied: '+msg,false);}}
$('penPurple').addEventListener('click',()=>setPen(S.penMode==='p'?null:'p'));
$('penBlue').addEventListener('click',()=>setPen(S.penMode==='b'?null:'b'));
$('penExact').addEventListener('click',()=>setPen(S.penMode==='e'?null:'e'));
$('penApply').addEventListener('click',applyPen);
$('penClear').addEventListener('click',()=>{S.penMarks=[];S.penPreview=[];penBar();drawPen();});
document.addEventListener('keydown',e=>{if(S.priceOn||!S.penMode&&!S.penMarks.length)return;if(/^(INPUT|SELECT|TEXTAREA)$/.test((e.target||{}).tagName||''))return;
  if(e.key==='Enter'&&S.penMarks.length){e.preventDefault();applyPen();}
  else if(e.key==='Escape'&&S.penMode){e.stopImmediatePropagation();setPen(null);}
  else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&S.penMarks.length){e.preventDefault();e.stopImmediatePropagation();S.penMarks.pop();penBar();drawPen();requestPenPreview();}},true);
// ---- marking up a check picture ----
// The check picture is the Overlay view saved as a picture: the lines in red over the original. Marked up in any
// paint program (purple over a line to take it out, blue where a line should be) and loaded back, each mark becomes
// one of the ordinary fixes: purple takes out the stretches of line it covers (Remove), blue is drawn as a line
// (Draw a line, in short straight pieces along the mark, its ends carried to the lines they reach) and the stretch it
// replaces is taken out. All of it is one change, which Undo takes back.
$('saveCheckPic').addEventListener('click',()=>{if(!S.strokes)return;const nm=fname('png').replace(S.name,S.name+'-check'),tgt=saveTarget('png',nm);makeOverlay(async()=>{const b=await (await fetch(S.overlayURL)).blob();await save(b,'png',tgt,nm);});});
$('loadMarks').addEventListener('click',()=>{if(!S.strokes){setStatus('Make the lines first, then load the marked picture',false);return;}$('marksFile').value='';$('marksFile').click();});
$('marksFile').addEventListener('change',e=>{const f=e.target.files&&e.target.files[0];if(!f)return;const img=new Image();
  img.onload=()=>{let r=null;try{r=readMarks(img);}catch(err){console.error(err);}URL.revokeObjectURL(img.src);
    if(!r){setStatus('No red lines found in that picture: load a check picture saved from here',false);return;}
    if(r.misfit){setStatus('That picture could not be lined up with the lines here (zoomed in and cut off on every side?). Mark a whole check picture, or paint the marks right here with the pens',false);return;}
    if(!r.fixes.length){setStatus('No purple or blue marks found in that picture',false);return;}
    addMarkFixes(r);};
  img.onerror=()=>setStatus('That file could not be opened as a picture',false);img.src=URL.createObjectURL(f);});
function readMarks(img){const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;const g=c.getContext('2d');g.drawImage(img,0,0);
  const w=c.width,h=c.height,d=g.getImageData(0,0,w,h).data;
  let x0=w,y0=h,x1=-1,y1=-1;const R=[],PUR=new Uint8Array(w*h),BLU=new Uint8Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=4*(y*w+x),r=d[i],gg=d[i+1],b=d[i+2];
    if(r>150&&gg<90&&b<100&&r-gg>80){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;R.push(x,y);}
    else if(b>150&&r<90&&gg<140&&b-r>90)BLU[y*w+x]=1;
    else if(gg<60&&r>50&&r<200&&b>40&&b<235&&r-gg>40&&b-gg>40&&Math.abs(r-b)<90)PUR[y*w+x]=1;}
  // (where a blue mark crosses a red line the two blend to a purple; that is no purple mark. Such a blend lies all
  // within a pixel or two of the blue, while a real purple mark, even one drawn right beside a blue one, is mostly
  // away from it)
  {const nearB=(x,y)=>{for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++){const X=x+dx,Y=y+dy;if(X>=0&&Y>=0&&X<w&&Y<h&&BLU[Y*w+X])return true;}return false;};
    const seen=new Uint8Array(w*h);
    for(let st=0;st<w*h;st++){if(!PUR[st]||seen[st])continue;const Q=[st];seen[st]=1;let nb=0;
      for(let qi=0;qi<Q.length;qi++){const u=Q[qi],x=u%w,y=(u/w)|0;if(nearB(x,y))nb++;
        for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=w||Y>=h)continue;const v=Y*w+X;if(PUR[v]&&!seen[v]){seen[v]=1;Q.push(v);}}}
      if(nb>=0.8*Q.length)for(const u of Q)PUR[u]=0;}}
  if(x1<0||x1-x0<20||y1-y0<20)return null;
  // (the marked picture lined up on the lines here: a screenshot may be cut off at a side, so the scale comes from
  // the side that is whole, then the picture is slid and scaled a little until its red lines lie best on ours)
  const pts=S.strokes,offs=S.offs,lwW=Math.max(2,widthIn()*S.workPPI);
  let ax0=Infinity,ay0=Infinity,ax1=-Infinity,ay1=-Infinity;for(let j=0;j<pts.length;j+=2){ax0=Math.min(ax0,pts[j]);ax1=Math.max(ax1,pts[j]);ay0=Math.min(ay0,pts[j+1]);ay1=Math.max(ay1,pts[j+1]);}
  ax0-=lwW/2;ay0-=lwW/2;ax1+=lwW/2;ay1+=lwW/2;
  const q=400/(ax1-ax0),OW=Math.ceil((ax1-ax0)*q)+2,OH=Math.ceil((ay1-ay0)*q)+2;
  const oc=document.createElement('canvas');oc.width=OW;oc.height=OH;const og=oc.getContext('2d');og.strokeStyle='#000';og.lineWidth=Math.max(2,lwW*q)+2;og.lineCap='round';og.lineJoin='round';
  for(let s=0;s+1<offs.length;s++){og.beginPath();for(let i=offs[s];i<offs[s+1];i++){const X=(pts[2*i]-ax0)*q,Y=(pts[2*i+1]-ay0)*q;if(i===offs[s])og.moveTo(X,Y);else og.lineTo(X,Y);}og.stroke();}
  const od=og.getImageData(0,0,OW,OH).data,O=new Uint8Array(OW*OH);for(let i=0;i<OW*OH;i++)O[i]=od[4*i+3]>60?1:0;
  const s0=Math.max((x1-x0)/(ax1-ax0),(y1-y0)/(ay1-ay0)),stp=Math.max(1,Math.round(s0/q/1.5)),Rs=[];for(let i=0;i<R.length;i+=2*stp)Rs.push(R[i],R[i+1]);
  const score=(k,ox,oy)=>{let n=0;for(let i=0;i<Rs.length;i+=2){const X=Math.round((Rs[i]-ox)*k),Y=Math.round((Rs[i+1]-oy)*k);if(X>=0&&Y>=0&&X<OW&&Y<OH&&O[Y*OW+X])n++;}return n;};
  let best={n:-1};const k0=q/s0;
  for(const[ax,ay]of[[0,0],[1,0],[0,1],[1,1]]){const ox0=ax?x1-(ax1-ax0)*s0:x0,oy0=ay?y1-(ay1-ay0)*s0:y0;
    for(let ks=0.97;ks<=1.031;ks+=0.01){const k=k0*ks;for(let dy=-12;dy<=12;dy+=3)for(let dx=-12;dx<=12;dx+=3){const ox=ox0+dx/k,oy=oy0+dy/k,n=score(k,ox,oy);if(n>best.n)best={n,k,ox,oy};}}}
  for(let ks=0.994;ks<=1.0061;ks+=0.002){const k=best.k*ks;for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++){const ox=best.ox+dx/k,oy=best.oy+dy/k,n=score(k,ox,oy);if(n>best.n)best={n,k,ox,oy};}}
    const toW=(X,Y)=>[ax0+(X-best.ox)*best.k/q,ay0+(Y-best.oy)*best.k/q];   // marked picture -> our lines' own coordinates
  const toSrc=(x,y)=>{const geo=pageGeom(),p=geo.map(x,y);return workToSrc(...pageToWorkInternal(p[0],p[1]));};
  // (a picture that would not line up: most of its red lines fall on none of ours. A screenshot zoomed in and cut off on
  // every side has no whole side to take the scale from)
  if(best.n<0.5*Rs.length/2)return{fixes:[],np:0,nb:0,misfit:true};
  return markFixes(PUR,BLU,w,h,toW,Math.max(2.5,0.3*lwW*q/best.k));}
// (marks, as purple and blue pixel masks with a map from their pixels to our lines' coordinates, made into fixes:
// shared by a marked picture and by the pens on the page)
function markFixes(PUR,BLU,w,h,toW,cell){const pts=S.strokes,offs=S.offs,lwW=Math.max(2,widthIn()*S.workPPI);
  const toSrc=(x,y)=>{const geo=pageGeom(),p=geo.map(x,y);return workToSrc(...pageToWorkInternal(p[0],p[1]));};
  // (each mark: its pixels gathered into cells about half a lead wide, cells next to each other joined)
  const groups=M=>{const cells=new Map();for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(M[y*w+x]){const key=Math.floor(x/cell)+','+Math.floor(y/cell);const v=cells.get(key);if(v){v[0]+=x;v[1]+=y;v[2]++;}else cells.set(key,[x,y,1]);}
    const keys=[...cells.keys()],seen=new Set(),out=[];for(const k0 of keys){if(seen.has(k0))continue;const comp=[],st=[k0];seen.add(k0);
      while(st.length){const k=st.pop();const[a,b]=k.split(',').map(Number);const v=cells.get(k);comp.push({k,a,b,p:toW(v[0]/v[2],v[1]/v[2])});
        for(let da=-1;da<=1;da++)for(let db=-1;db<=1;db++){const kk=(a+da)+','+(b+db);if(cells.has(kk)&&!seen.has(kk)){seen.add(kk);st.push(kk);}}}
      if(comp.length)out.push(comp);}return out;};
  const K=stretchTools(Float32Array.from(pts),offs,lwW),n=offs.length-1;
  // (the points of our lines in a grid of cells, so finding the nearest is quick)
  const gc=3*lwW,grid=new Map(),sOf=new Int32Array(pts.length/2);for(let s=0;s<n;s++)for(let i=offs[s];i<offs[s+1];i++){sOf[i]=s;const key=Math.floor(pts[2*i]/gc)+','+Math.floor(pts[2*i+1]/gc);let a=grid.get(key);if(!a)grid.set(key,a=[]);a.push(i);}
  const gone=new Uint8Array(pts.length/2);const nearPt=(x,y,lim,live)=>{let bs=-1,bi=-1,bd=lim;const r=Math.ceil(lim/gc),cx=Math.floor(x/gc),cy=Math.floor(y/gc);
    for(let a=cx-r;a<=cx+r;a++)for(let b=cy-r;b<=cy+r;b++){const L=grid.get(a+','+b);if(!L)continue;for(const i of L){if(live&&gone[i])continue;const dd=Math.hypot(pts[2*i]-x,pts[2*i+1]-y);if(dd<bd){bd=dd;bs=sOf[i];bi=i;}}}
    return bs<0?null:{s:bs,i:bi,d:bd};};
  const fixes=[],removed=new Set();let np=0,nb=0;
  const removeStretch=(s,i,at)=>{const[lo,hi]=K.piece(s,i);const key=s+':'+lo+':'+hi;if(removed.has(key))return false;removed.add(key);for(let t=lo+1;t<hi;t++)gone[t]=1;const m=at?i:Math.round((lo+hi)/2);const[sx,sy]=toSrc(pts[2*m],pts[2*m+1]);fixes.push({sx,sy,mode:'remove'});return true;};
  // (purple: a stretch of line goes when most of it lies under the mark)
  const prm=new Map();
  for(const comp of groups(PUR)){const cand=new Map();
    for(const c of comp){const r=nearPt(c.p[0],c.p[1],2*lwW);if(!r)continue;const a=offs[r.s],b=offs[r.s+1]-1;
      // (a point right on a joint: the stretches at both sides of it, not one running across it)
      const P1=K.piece(r.s,r.i),own=[];if(r.i>a&&r.i<b){const A=K.piece(r.s,r.i-1),B=K.piece(r.s,r.i+1);if(A[0]!==B[0]||A[1]!==B[1])own.push([r.i-1,A],[r.i+1,B]);}if(!own.length)own.push([r.i,P1]);
      for(const[i,[lo,hi]]of own)cand.set(r.s+':'+lo+':'+hi,{s:r.s,i,lo,hi});}
    const cov=[];for(const v of cand.values()){let L=0,under=0;for(let i=v.lo+1;i<=v.hi;i++){const l=Math.hypot(pts[2*i]-pts[2*i-2],pts[2*i+1]-pts[2*i-1]);L+=l;
        let dmin=Infinity;for(const c of comp)dmin=Math.min(dmin,Math.hypot(c.p[0]-pts[2*i],c.p[1]-pts[2*i+1]));if(dmin<1.5*lwW)under+=l;}
      if(L>0)cov.push({v,f:under/L});}
    // (the stretch the mark is on goes; another only when the mark covers nearly all of it too, so a mark that
    // brushes the line beside it leaves that line alone)
    cov.sort((a,b)=>b.f-a.f);cov.forEach((c,j)=>{if((j===0&&c.f>=0.3)||c.f>=0.85){
      // (kept as the stretches from joint to joint, never one reaching across a joint)
      const{s:s0,lo:l0,hi:h0}=c.v;for(let t=l0+1;t<h0;){const[lo,hi]=K.piece(s0,t);const key=s0+':'+lo+':'+hi;const was=prm.get(key);if(!was||was.f<c.f)prm.set(key,{s:s0,i:Math.round((lo+hi)/2),lo,hi,f:c.f});t=Math.max(hi,t)+1;}}});}
  // (a real line can be caught under a mark only because scraps being taken out meet it there, a lead or so apart,
  // cutting it into bits between them. Such a run of bits, with the line going on smoothly at both sides and a joint
  // that was only those scraps, stays: once they are gone it is just part of the line again. A line marked from
  // joint to joint where other lines still meet it goes)
  {const keyOf=(s,j)=>{const[lo,hi]=K.piece(s,j);return s+':'+lo+':'+hi;};
    // (the stretch that starts at point j and runs on in the way side: a point right on a joint belongs to neither)
    const keyToward=(s,j,side)=>{const a=offs[s],b=offs[s+1]-1;if(j>a&&j<b&&keyOf(s,j-1)!==keyOf(s,j+1)&&j+side>=a&&j+side<=b)j+=side;return keyOf(s,j);};
    const dirFrom=(s,j,side,x,y)=>{const a=offs[s],b=offs[s+1]-1;let k=j;while(k+side>=a&&k+side<=b&&Math.hypot(pts[2*k]-x,pts[2*k+1]-y)<2*lwW)k+=side;
      const dx=pts[2*k]-x,dy=pts[2*k+1]-y,dl=Math.hypot(dx,dy);return dl<0.5*lwW?null:[dx/dl,dy/dl];};
    // (the lines leaving point e of a run of stroke s: its own line beyond the run when e is a run end, and every other
    // line that ends or passes there, each with the way it leaves)
    const branchesAt=(s0,e,lo,hi)=>{const x=pts[2*e],y=pts[2*e+1],out=[],a0=offs[s0],b0=offs[s0+1]-1;
      if(e===lo&&e>a0){const u=dirFrom(s0,e-1,-1,x,y);if(u)out.push({key:keyToward(s0,e-1,-1),u});}
      if(e===hi&&e<b0){const u=dirFrom(s0,e+1,1,x,y);if(u)out.push({key:keyToward(s0,e+1,1),u});}
      const near=new Map(),r=1.5*lwW,cx=Math.floor(x/gc),cy=Math.floor(y/gc),R=Math.ceil(r/gc);
      for(let a=cx-R;a<=cx+R;a++)for(let b=cy-R;b<=cy+R;b++){const L=grid.get(a+','+b);if(!L)continue;for(const i of L){const s=sOf[i];if(s===s0)continue;const d=Math.hypot(pts[2*i]-x,pts[2*i+1]-y);if(d<r){const w=near.get(s);if(!w||d<w.d)near.set(s,{i,d});}}}
      for(const[s,{i}]of near){const a=offs[s],b=offs[s+1]-1;
        const atA=Math.hypot(pts[2*a]-x,pts[2*a+1]-y)<r,atB=Math.hypot(pts[2*b]-x,pts[2*b+1]-y)<r;
        if(atA&&!atB){const u=dirFrom(s,a,1,x,y);if(u)out.push({key:keyToward(s,a,1),u});continue;}
        if(atB&&!atA){const u=dirFrom(s,b,-1,x,y);if(u)out.push({key:keyToward(s,b,-1),u});continue;}
        for(const side of[-1,1]){const j=i+side;if(j<a||j>b)continue;const u=dirFrom(s,j,side,x,y);if(u)out.push({key:keyToward(s,i,side),u});}}
      return out;};
    // (the way a run heads as it reaches its end e, from a point about two leads back)
    const headAt=(e,inn,lo,hi)=>{let k=e;while(k+inn>=lo&&k+inn<=hi&&Math.hypot(pts[2*k]-pts[2*e],pts[2*k+1]-pts[2*e+1])<2*lwW)k+=inn;
      const dx=pts[2*e]-pts[2*k],dy=pts[2*e+1]-pts[2*k+1],dl=Math.hypot(dx,dy)||1;return[dx/dl,dy/dl];};
    const byS=new Map();for(const v of prm.values()){let L=byS.get(v.s);if(!L)byS.set(v.s,L=[]);L.push(v);}
    // (one run at a time, the one going on most smoothly first: once a real line's bit is back, a scrap leaving that
    // line no longer looks like the line going on)
    for(;;){let best=null;
      for(const[s,L]of byS){L.sort((p,q)=>p.lo-q.lo);
        // (every run of bits next to each other along the line, each part of a longer run too: of a line that runs on
        // into a scrap, the line's own part comes back and the scrap's goes)
        for(let k=0;k<L.length;k++)for(let m=k;m<L.length;m++){if(m>k&&L[m].lo>L[m-1].hi)break;
          const lo=L[k].lo,hi=Math.max(...L.slice(k,m+1).map(v=>v.hi));
          // (such bits lie between scraps a few leads apart at most, or the mark only brushed them; a long line all
          // under a mark was meant)
          let len=0,under=0;for(let t=k;t<=m;t++){let l=0;for(let i=L[t].lo+1;i<=L[t].hi;i++)l+=Math.hypot(pts[2*i]-pts[2*i-2],pts[2*i+1]-pts[2*i-1]);len+=l;under+=l*L[t].f;}
          if(len>8*lwW&&under>0.6*len)continue;
          let ok=true,free=false,score=1;
          for(const[e,inn]of[[lo,1],[hi,-1]]){const u=headAt(e,inn,lo,hi),all=branchesAt(s,e,lo,hi),live=all.filter(q=>!prm.has(q.key));
            const dots=live.map(q=>q.u[0]*u[0]+q.u[1]*u[1]),on=dots.filter(d=>d>=0.5);
            // (a line still running on through both sides of this joint: the run only leaves it, a scrap)
            let thru=false;for(let x=0;x<live.length;x++)for(let y=x+1;y<live.length;y++)if(live[x].u[0]*live[y].u[0]+live[x].u[1]*live[y].u[1]<-0.5)thru=true;
            if(!on.length||thru){ok=false;break;}score=Math.min(score,Math.max(...on));if(live.length===on.length&&all.length>live.length)free=true;}
          // (or where the run's own bits meet, only scraps that go)
          if(ok&&!free)for(let t=k;t<m&&!free;t++){const e=L[t].hi;if(e>=hi)continue;const all=branchesAt(s,e,-1,-1);if(all.length&&all.every(q=>prm.has(q.key)))free=true;}
          if(ok&&free&&(!best||score>best.score))best={score,s,k,m};}}
      if(!best)break;const L=byS.get(best.s);for(let t=best.k;t<=best.m;t++)prm.delete(L[t].s+':'+L[t].lo+':'+L[t].hi);L.splice(best.k,best.m-best.k+1);}}
  for(const v of prm.values())if(removeStretch(v.s,v.i))np++;
  // (blue: the mark's middle as a path, end to end along it)
  // (a mark may branch or close on itself (a nostril drawn round, a line run off the outline): it is taken apart
  // into its branches, the longest first, each later one carried to the branch it leaves)
  const branches=comp0=>{const out=[],done=[];
    const take=cells=>{if(cells.length<3)return;const idx=new Map(cells.map((c,j)=>[c.k,j]));
      const adj=cells.map(c=>{const o=[];for(let da=-1;da<=1;da++)for(let db=-1;db<=1;db++){if(!da&&!db)continue;const j=idx.get((c.a+da)+','+(c.b+db));if(j!==undefined)o.push(j);}return o;});
      const seenC=new Uint8Array(cells.length);
      for(let s0=0;s0<cells.length;s0++){if(seenC[s0])continue;const mem=[s0];seenC[s0]=1;for(let h2=0;h2<mem.length;h2++)for(const v of adj[mem[h2]])if(!seenC[v]){seenC[v]=1;mem.push(v);}
        if(mem.length<3)continue;
        const bfs=s=>{const dist=new Map([[s,0]]),prev=new Map([[s,-1]]),Q=[s];for(let h2=0;h2<Q.length;h2++){const u=Q[h2];for(const v of adj[u])if(!dist.has(v)){dist.set(v,dist.get(u)+1);prev.set(v,u);Q.push(v);}}let far=s;for(const[j,d]of dist)if(d>dist.get(far))far=j;return{far,prev};};
        const A=bfs(mem[0]).far,{far:B,prev}=bfs(A);const pc=[];for(let v=B;v>=0;v=prev.get(v))pc.push(cells[v]);
        if(done.length&&pc.length<4)continue;
        const path=pc.map(c=>c.p);
        // (a later branch's ends reach to the branch it comes off)
        if(done.length)for(const e of[0,1]){const c=e?pc[pc.length-1]:pc[0];let bd=2.6,bp=null;for(const d of done){const dd=Math.max(Math.abs(d.a-c.a),Math.abs(d.b-c.b));if(dd<bd){bd=dd;bp=d.p;}}if(bp){if(e)path.push(bp);else path.unshift(bp);}}
        out.push(path);
        const pk=new Set();for(const c of pc)for(let da=-1;da<=1;da++)for(let db=-1;db<=1;db++)pk.add((c.a+da)+','+(c.b+db));
        for(const c of pc)done.push(c);
        take(mem.map(j=>cells[j]).filter(c=>!pk.has(c.k)));}};
    take(comp0);return out;};
  for(const comp0 of groups(BLU)){if(comp0.length<3)continue;for(const path of branches(comp0)){
    // (smoothed a little, then cut to short straight pieces)
    const sm=path.map((p,j)=>{let sx=0,sy=0,c=0;for(let t=Math.max(0,j-2);t<=Math.min(path.length-1,j+2);t++){sx+=path[t][0];sy+=path[t][1];c++;}return[sx/c,sy/c];});sm[0]=path[0];sm[sm.length-1]=path[path.length-1];
    const rdp=(P,e)=>{if(P.length<3)return P;const a=P[0],b=P[P.length-1],L=Math.hypot(b[0]-a[0],b[1]-a[1])||1;let mi=0,md=0;for(let j=1;j<P.length-1;j++){const dd=Math.abs((b[0]-a[0])*(a[1]-P[j][1])-(a[0]-P[j][0])*(b[1]-a[1]))/L;if(dd>md){md=dd;mi=j;}}return md>e?rdp(P.slice(0,mi+1),e).slice(0,-1).concat(rdp(P.slice(mi),e)):[a,b];};
    // (a mark that only traces over a line already there changes nothing; one that leaves the lines anywhere is taken
    // whole: a hand mark is seldom right on the lead, so where it runs beside a line it is showing where that line
    // should be, and the guide finds the lead along all of it)
    const off=sm.map(p=>!nearPt(p[0],p[1],0.9*lwW));let offL=0;for(let j=1;j<sm.length;j++)if(off[j]||off[j-1])offL+=Math.hypot(sm[j][0]-sm[j-1][0],sm[j][1]-sm[j-1][1]);
    const runs=offL>=1.2*lwW?[[0,sm.length-1]]:[];
    for(const[ra,rb]of runs){if(rb-ra<2)continue;
    let poly=rdp(sm.slice(ra,rb+1),0.25*lwW);const path2=path.slice(ra,rb+1);
    // (a blue mark only adds a line: it takes nothing out, even a line it runs beside. Lines to go are marked in purple,
    // so nothing disappears that was not marked to)
    // (each end carried to the line it reaches, when one is close)
    // (on a drawing this is left to the line put in, which joins it to where the line it replaces carries on)
    if($('photoIn').checked&&!$('lightLead').checked)for(const end of[0,poly.length-1]){const p=poly[end],r=nearPt(p[0],p[1],3*lwW,true);if(r)poly[end]=[pts[2*r.i],pts[2*r.i+1]];}
    // (a mark is drawn by hand and seldom lies right on the lead: it is kept as a guide, and the tool looks for the
    // lead in the photo along it, drawing the mark itself only where none shows)
    {const g=[];for(const p of poly)g.push(...toSrc(p[0],p[1]));fixes.push({mode:$('photoIn').checked&&!$('lightLead').checked?'guide':'move',pts:g});}nb++;}}}
  return{fixes,np,nb};}

/*@@price.js@@*/
/*@@layout.js@@*/
/*@@layers.js@@*/
/*@@crop.js@@*/
})();
