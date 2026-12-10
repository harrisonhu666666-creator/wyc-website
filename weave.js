/* WYC Capital: the woven-thread texture, with a glitch.
   The whole screen is a fabric of thin text glyphs ( · - ~ = ≈ ≡ ) laid in rows tilted up-right, the same
   technique as the Duijie globe. The logo has its own finer, compact grid (like the globe): dense threads coloured from a gradient,
   a slow iridescent sheen drifting across, a light band sweeping it, tiny glints. Outside the logo the
   threads are faint and slowly undulate like a volatility surface.
   Glitch: on every page load the logo decodes from random characters (sliced, colour-split, flickering)
   into the woven logo; after that a short glitch burst now and then, and one when switching Day/Night.
   A tiny soft spot follows the mouse (threads lift and brighten slightly). No glow layer. Plain canvas, no libraries. Reduced motion draws one still frame. */
(function(){
'use strict';
const root=document.documentElement, host=document.getElementById('weave'), slot=document.getElementById('logoSlot');
const LOGO=window.WYC_LOGO;
if(!host || !slot || !LOGO) return;

/* ---------- helpers ---------- */
const c01=v=>v<0?0:v>1?1:v;
const sstep=x=>{ x=c01(x); return x*x*(3-2*x); };
const ease=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t];
function hsh(i){ i|=0; i=(i^61)^(i>>>16); i=i+(i<<3)|0; i^=i>>>4; i=Math.imul(i,0x27d4eb2d); i^=i>>>15; return (i>>>0)/4294967296; }

/* ---------- look ---------- */
const NL=12, TG=['·','-','~','=','≈','≡'], SUB=4;              // brightness levels, thread glyphs (faint -> heavy), sub-positions per cell
const GC='01#$%&@*+=<>/\\|_ABCDEFHKMNXZ'.split('');           // glitch characters
const ANG=27*Math.PI/180, cA=Math.cos(ANG), sA=Math.sin(ANG);    // thread tilt
const THEMES={
  light:{
    bg:[[0,'#F8F5FF'],[.5,'#EEE7FD'],[1,'#E4D9FA']],
    nebula:[[.14,.16,'rgba(255,255,255,.75)'],[.86,.2,'rgba(170,140,255,.30)'],[.7,.95,'rgba(255,175,225,.22)'],[.08,.86,'rgba(160,195,255,.26)']],
    grid:'rgba(52,20,140,.07)',
    field:[[176,160,236],[128,98,232]],
    mark:{a:[124,86,255], b:[156,126,255], hi:[220,210,255]},     // logo threads: gradient left -> right, and the bright tone
    word:{a:[64,50,112], b:[100,84,166], hi:[168,154,226]},
    under:{markL:[44,0,170], markR:[62,8,208], word:[12,8,24]}, under_a:.96,   // the groove colour under the threads
    iris:{pink:[255,150,215], lav:[190,168,255], ice:[150,215,255]}, sheen:.6,
    cyan:'rgba(0,196,255,1)', magenta:'rgba(255,30,170,1)', line:'rgba(82,0,255,',
  },
  dark:{
    bg:[[0,'#0C0820'],[.55,'#07040F'],[1,'#030208']],
    nebula:[[.2,.16,'rgba(82,0,255,.22)'],[.86,.24,'rgba(140,96,255,.15)'],[.6,.96,'rgba(196,80,220,.10)'],[.08,.84,'rgba(50,60,200,.13)']],
    grid:'rgba(170,150,255,.07)',
    field:[[58,36,150],[116,86,250]],
    mark:{a:[122,82,255], b:[168,142,255], hi:[232,222,255]},
    word:{a:[190,186,228], b:[236,233,255], hi:[255,255,255]},
    under:{markL:[30,6,112], markR:[44,14,150], word:[50,46,86]}, under_a:.9,
    iris:{pink:[255,150,215], lav:[186,164,255], ice:[150,215,255]}, sheen:.55,
    cyan:'rgba(0,210,255,1)', magenta:'rgba(255,40,180,1)', line:'rgba(200,185,255,',
  },
};
const iris=(x,P)=>{ const f=((x%1)+1)%1*3, i=f|0, u=f-i, cs=[P.iris.pink,P.iris.lav,P.iris.ice]; return mix(cs[i],cs[(i+1)%3],u*u*(3-2*u)); };

function pickTheme(){
  let q=null; try{ q=new URLSearchParams(location.search).get('theme'); }catch(e){}
  if(q==='light'||q==='dark') return q;
  let s=null; try{ s=sessionStorage.getItem('wyc-theme'); }catch(e){}   // the visitor's own pick, kept for this visit only
  if(s==='light'||s==='dark') return s;
  const h=new Date().getHours(); return h>=7&&h<19? 'light' : 'dark';
}

/* ---------- canvases ---------- */
const cBg=document.createElement('canvas'), cFg=document.createElement('canvas'), grain=document.createElement('div');
cBg.className='w-bg'; cFg.className='w-fg'; grain.className='w-grain';
host.append(cBg,cFg,grain);
try{ const n=document.createElement('canvas'); n.width=n.height=140; const nx=n.getContext('2d'), id=nx.createImageData(140,140);
  for(let i=0;i<id.data.length;i+=4){ const v=Math.random()*255|0; id.data[i]=id.data[i+1]=id.data[i+2]=v; id.data[i+3]=255; }
  nx.putImageData(id,0,0); grain.style.backgroundImage=`url(${n.toDataURL()})`; }catch(e){}
const bg=cBg.getContext('2d'), fg=cFg.getContext('2d');
const cLogo=document.createElement('canvas'), lg=cLogo.getContext('2d');   // the logo is drawn here, then laid over the field
const snap=document.createElement('canvas'), sx_=snap.getContext('2d'), tint=document.createElement('canvas'), tx_=tint.getContext('2d');

const reduced=()=> !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const stacked=()=> !!(window.matchMedia && matchMedia('(max-width:640px)').matches);

let TH=THEMES.light, W=0,H=0,dpr=1,w=0,h=0,cx=0,cy=0;
let under=null, L={x:0,y:0,w:1,h:1}, FIELD=null, LOGOL=null;
let imgReady=false, raf=0, t0=performance.now(), lastNow=0;
let burst={s:-9,e:-9,a:0}, nextBurst=7+5*Math.random();

const img=new Image();
img.onload=()=>{ imgReady=true; t0=performance.now(); layout(); start(); };  // the intro starts once the logo is ready
img.src=LOGO.src;

/* ---------- layout ---------- */
// Two thread grids with the same tilt: a coarse one for the field, a fine, compact one for the logo (like the globe).
function layout(){
  const r=host.getBoundingClientRect(); W=Math.max(1,r.width); H=Math.max(1,r.height);
  dpr=Math.min(2,window.devicePixelRatio||1); w=Math.round(W*dpr); h=Math.round(H*dpr);
  cBg.width=cFg.width=cLogo.width=w; cBg.height=cFg.height=cLogo.height=h;
  TH=THEMES[root.getAttribute('data-theme')==='dark'?'dark':'light'];
  cx=w/2; cy=h/2;
  const s=slot.getBoundingClientRect(); L={x:Math.round((s.left-r.left)*dpr), y:Math.round((s.top-r.top)*dpr), w:Math.max(1,Math.round(s.width*dpr)), h:Math.max(1,Math.round(s.height*dpr))};
  const mask=buildMask();
  FIELD=makeLayer(W<640?5:6, [0,0,w,h], mask, false);
  LOGOL=makeLayer(W<640?3:3.6, [L.x-8*dpr,L.y-8*dpr,L.x+L.w+8*dpr,L.y+L.h+8*dpr], mask, true);
  paintBg();
}

function makeLayer(ch, box, md, isLogo){
  const th=Math.max(3,Math.round(ch*dpr)), tw=Math.max(2,Math.round(ch*.62*dpr));
  // the box's corners in the tilted frame -> grid extent
  let a0=1e9,a1=-1e9,b0=1e9,b1=-1e9;
  for(const [x,y] of [[box[0],box[1]],[box[2],box[1]],[box[0],box[3]],[box[2],box[3]]]){ const X=x-cx, Y=y-cy, A=cA*X-sA*Y, B=sA*X+cA*Y; a0=Math.min(a0,A); a1=Math.max(a1,A); b0=Math.min(b0,B); b1=Math.max(b1,B); }
  const gx0=Math.floor(cx+a0)-tw, gy0=Math.floor(cy+b0)-th, cols=Math.ceil((a1-a0)/tw)+3, rows=Math.ceil((b1-b0)/th)+3;
  const Ly={th,tw,gx0,gy0,cols,rows,isLogo};
  Ly.colCv=document.createElement('canvas'); Ly.colCv.width=cols; Ly.colCv.height=rows; Ly.colX=Ly.colCv.getContext('2d'); Ly.colImg=Ly.colX.createImageData(cols,rows);
  buildAtlas(Ly);
  const max=cols*rows, C_=new Int16Array(max), R_=new Int16Array(max), A_=new Float32Array(max), B_=new Float32Array(max), X_=new Float32Array(max), Y_=new Float32Array(max), M_=new Float32Array(max), Wd_=new Float32Array(max);
  let n=0;
  for(let r=0;r<rows;r++) for(let c=0;c<cols;c++){
    const a=gx0+c*tw+tw/2-cx, b=gy0+r*th+th/2-cy, sx=cx+a*cA+b*sA, sy=cy-a*sA+b*cA;
    if(sx<-tw||sx>w+tw||sy<-th||sy>h+th) continue;
    let mk=0, wd=0; const mx=(sx-L.x)|0, my=(sy-L.y)|0;
    if(mx>=0&&my>=0&&mx<L.w&&my<L.h){ const o=(my*L.w+mx)*4; mk=md[o]/255; wd=md[o+1]/255; }
    const m=mk>wd?mk:wd; if(isLogo? m<=.3 : m>.3) continue;
    C_[n]=c; R_[n]=r; A_[n]=a; B_[n]=b; X_[n]=sx; Y_[n]=sy; M_[n]=mk; Wd_[n]=wd; n++;
  }
  Ly.N=n; Ly.CC=C_.slice(0,n); Ly.CR=R_.slice(0,n); Ly.AV=A_.slice(0,n); Ly.BV=B_.slice(0,n); Ly.SX=X_.slice(0,n); Ly.SY=Y_.slice(0,n); Ly.MK=M_.slice(0,n); Ly.WD=Wd_.slice(0,n);
  Ly.LX=new Float32Array(n); Ly.LY=new Float32Array(n); Ly.VG=new Float32Array(n); Ly.HH=new Float32Array(n); Ly.RV=new Float32Array(n); Ly.E=new Float32Array(n);
  for(let i=0;i<n;i++){
    const sx=Ly.SX[i], sy=Ly.SY[i];
    Ly.LX[i]=(sx-L.x)/L.w; Ly.LY[i]=(sy-L.y)/L.h;
    const dx=(sx-cx)/(w*.5), dy=(sy-cy)/(h*.5); Ly.VG[i]=1-.6*sstep((Math.hypot(dx*.85,dy)-.35)/.9);
    Ly.HH[i]=hsh(Ly.CR[i]*4099+Ly.CC[i]);
    Ly.RV[i]=.2+.95*c01(Ly.LX[i]*.55+Ly.HH[i]*.45);   // intro: when this cell finishes decoding (left to right, ragged)
  }
  return Ly;
}

function buildAtlas(Ly){
  const {tw,th}=Ly;
  // threads: every glyph pre-rendered at SUB vertical offsets and NL brightness levels, in white
  const at=document.createElement('canvas'); at.width=TG.length*SUB*tw; at.height=NL*th;
  const a=at.getContext('2d'); a.textAlign='center'; a.textBaseline='middle';
  a.font=`700 ${th}px ui-monospace,"SF Mono",Menlo,Consolas,monospace`;
  for(let k=0;k<NL;k++){ a.fillStyle=`rgba(255,255,255,${(.16+.84*k/(NL-1)).toFixed(3)})`;
    for(let g=0;g<TG.length;g++) for(let s=0;s<SUB;s++){ const x0=(g*SUB+s)*tw, y0=k*th;
      a.save(); a.beginPath(); a.rect(x0,y0,tw,th); a.clip(); a.fillText(TG[g], x0+tw/2, y0+th/2+((s+.5)/SUB-.5)*th); a.restore(); } }
  // glitch characters, same levels
  const ga=document.createElement('canvas'); ga.width=GC.length*tw; ga.height=NL*th;
  const b=ga.getContext('2d'); b.textAlign='center'; b.textBaseline='middle';
  b.font=`700 ${Math.max(4,Math.round(th*.95))}px ui-monospace,"SF Mono",Menlo,Consolas,monospace`;
  for(let k=0;k<NL;k++){ b.fillStyle=`rgba(255,255,255,${(.3+.7*k/(NL-1)).toFixed(3)})`;
    for(let g=0;g<GC.length;g++){ const x0=g*tw, y0=k*th; b.save(); b.beginPath(); b.rect(x0,y0,tw,th); b.clip(); b.fillText(GC[g], x0+tw/2, y0+th/2+th*.04); b.restore(); } }
  Ly.atlas=at; Ly.gatlas=ga;
}

function buildMask(){
  // the logo drawn into the slot's box: red = mark coverage, green = words coverage
  const mw=L.w, mh=L.h, m=document.createElement('canvas'); m.width=mw; m.height=mh; const x=m.getContext('2d');
  if(imgReady){
    if(!stacked()) x.drawImage(img,0,0,mw,mh);
    else { // phones: mark above the words
      const mk={sx:0,sw:376}, wd={sx:427,sw:LOGO.w-427};
      const mdh=mw*LOGO.h/mk.sw, ww=mw*.78, wdh=ww*LOGO.h/wd.sw;
      x.drawImage(img,mk.sx,0,mk.sw,LOGO.h,0,0,mw,mdh);
      x.drawImage(img,wd.sx,0,wd.sw,LOGO.h,(mw-ww)/2,mdh+mw*.12,ww,wdh);
    }
  }
  const md=x.getImageData(0,0,mw,mh).data;
  // a crisp copy of the logo in the groove colour, laid under the threads so the shape reads cleanly
  under=document.createElement('canvas'); under.width=mw; under.height=mh;
  const u=under.getContext('2d'), id=u.createImageData(mw,mh), U=id.data, P=TH.under;
  for(let yy=0;yy<mh;yy++) for(let xx=0;xx<mw;xx++){
    const i=(yy*mw+xx)*4, a=md[i]/255, b=md[i+1]/255, t=a+b; if(t<.004) continue;
    const cm=mix(P.markL,P.markR,xx/mw), cw=P.word;
    U[i]=(cm[0]*a+cw[0]*b)/t; U[i+1]=(cm[1]*a+cw[1]*b)/t; U[i+2]=(cm[2]*a+cw[2]*b)/t; U[i+3]=255*Math.min(1,t);
  }
  u.putImageData(id,0,0);
  return md;
}

function paintBg(){
  bg.setTransform(1,0,0,1,0,0);
  const g=bg.createLinearGradient(0,0,0,h); TH.bg.forEach(([s,c])=>g.addColorStop(s,c)); bg.fillStyle=g; bg.fillRect(0,0,w,h);
  for(const [x,y,c] of TH.nebula){ const rg=bg.createRadialGradient(x*w,y*h,0,x*w,y*h,Math.max(w,h)*.55);
    rg.addColorStop(0,c); rg.addColorStop(1,c.replace(/[\d.]+\)$/,'0)')); /* fade to the same colour, not to black (which goes grey) */
    bg.fillStyle=rg; bg.fillRect(0,0,w,h); }
  const gxs=Math.round(14*dpr), gys=Math.round(16*dpr); bg.fillStyle=TH.grid;
  for(let y=gys/2;y<h;y+=gys) for(let x=gxs/2;x<w;x+=gxs) bg.fillRect(x-dpr/2,y-dpr/2,dpr,dpr);
}

/* ---------- pointer: a tiny soft spot that follows it ---------- */
const ptr={tx:-9999,ty:-9999,x:-9999,y:-9999,on:0,pres:0};
function local(e){ const r=host.getBoundingClientRect(); return [e.clientX-r.left, e.clientY-r.top]; }
window.addEventListener('pointermove',e=>{ const [x,y]=local(e); if(ptr.on<1||ptr.x<-999){ ptr.x=x; ptr.y=y; } ptr.tx=x; ptr.ty=y; ptr.on=1; },{passive:true});
const ptrOff=()=>{ ptr.on=0; };
window.addEventListener('pointerup',e=>{ if(e.pointerType!=='mouse') ptrOff(); },{passive:true});
window.addEventListener('pointercancel',ptrOff,{passive:true});
document.addEventListener('mouseleave',ptrOff); window.addEventListener('blur',ptrOff);
document.documentElement.addEventListener('mouseout',e=>{ if(!e.relatedTarget) ptrOff(); });

/* ---------- glitch level: the intro, then a short burst now and then ---------- */
function glitchAt(t){
  if(reduced()) return 0;
  let g=0;
  if(t<1.7) g=(1-sstep((t-.3)/1.3))*(.55+.45*hsh(Math.floor(t*24)+7));
  if(t>burst.e && t>nextBurst){ burst={s:t,e:t+.14+.18*Math.random(),a:.4+.3*Math.random()}; nextBurst=t+8+8*Math.random(); }
  if(t>=burst.s && t<burst.e) g=Math.max(g,burst.a*(.45+.55*hsh(Math.floor(t*30)+3)));
  return g;
}

/* ---------- frame ---------- */
function drawLayer(ctx, Ly, F){
  const P=TH, D=Ly.colImg.data, {tw,th,gx0,gy0,cols,atlas,gatlas,isLogo}=Ly, NLm=NL-1, {t,G,gs,intro,fieldA,scanU,shX,tg,wv,wv2,inv,pX,pY,pb,pres,s2,reach,kUp,kDn}=F;
  D.fill(0);
  ctx.setTransform(1,0,0,1,0,0); ctx.clearRect(0,0,w,h);
  ctx.setTransform(cA,-sA,sA,cA,cx-(cA*cx+sA*cy),cy+sA*cx-cA*cy);
  const {CC,CR,AV,BV,SX,SY,MK,WD,LX,LY,VG,HH,RV,E}=Ly;
  for(let i=0;i<Ly.N;i++){
    const a=AV[i], b=BV[i], dx=SX[i]-pX, dy=SY[i]-pY;
    let tg_=0; if(pres>.003 && dx<reach && dx>-reach && dy<reach && dy>-reach) tg_=pres*Math.exp(-(dx*dx+dy*dy)/s2);
    let e=E[i]; e+=(tg_-e)*(tg_>e?kUp:kDn); E[i]=e;
    // where the thread runs through this cell: a slow undulation, and a slight lift under the pointer
    const wave=Math.sin(a*.0045*inv+wv+1.6*Math.sin(b*.003*inv-wv2));
    let off=th*.8*wave; if(e>.004) off+=(b-pb)*.2*e;
    const q=(b-off)/th, k=Math.round(q), s=Math.min(SUB-1,Math.max(0,Math.floor((k-q+.5)*SUB)));
    const c=CC[i], r=CR[i], seg=hsh(k*7919+(((c+k*5)/7)|0)), lx=LX[i], ly=LY[i];
    let I, col, glyph=-1, glint=false;   // glyph >= 0 means a glitch character instead of a thread
    if(isLogo){ // the logo, made of a compact fabric
      if(intro){ const rv=RV[i]; if(t<rv-.24) continue; if(t<rv) glyph=(hsh(i*13+gs)*GC.length)|0; }
      if(glyph<0 && G>.02 && hsh(i*7+gs*131)<G*.1) glyph=(hsh(i*29+gs)*GC.length)|0;
      const mk=MK[i], wd=WD[i], isMark=mk>=wd, T=isMark?P.mark:P.word;
      I=c01(.5+.42*seg+.08*wave+.15*e);
      col=mix(mix(T.a,T.b,c01(lx*.85+(seg-.5)*.3)),T.hi,c01((seg-.55)*1.4+.3*e));
      // iridescent sheen drifting slowly across, like light on the globe
      const sx=lx-shX, sy=ly-.5, sh=Math.exp(-(sx*sx)/.08-(sy*sy)/.9);
      const ir=P.sheen*sh*(isMark?1:.8);
      if(scanU<5){ const dd=lx+ly*.22-scanU; if(dd>-.25&&dd<.25){ const core=Math.exp(-(dd/.05)*(dd/.05)); I=c01(I+.3*core); if(core>.2) col=mix(col,[255,255,255],.5*core); } }
      if(ir>.02) col=mix(col,iris(c*.02+k*.05+t*.04,P),c01(ir));
      if(hsh(k*977+c*31+((tg+HH[i]*9)|0)*17)>.995){ glint=true; col=mix(col,[255,255,255],.85); }
      if(glyph>=0){ I=.55+.45*hsh(i+gs); const z=hsh(i*3+gs); if(z>.9) col=[0,200,255]; else if(z>.8) col=[255,40,180]; }
    } else {  // the faint field around it
      if(G>.05 && lx>-.25 && lx<1.25 && ly>-.8 && ly<1.8 && hsh(i*11+gs*77)<G*.03){ glyph=(hsh(i*5+gs)*GC.length)|0; I=.4+.4*hsh(i+gs); col=P.mark.b; }
      else {
        if(seg<.5 && e<.2) continue;
        I=c01((.1+.2*seg+.07*wave)*VG[i]*fieldA+.2*e);
        if(I<.05) continue;
        col=mix(P.field[0],P.field[1],c01(.5+.5*wave+.3*e));
      }
    }
    const o=(r*cols+c)*4, br=glyph>=0? 1 : .74+.5*I;
    D[o]=Math.min(255,col[0]*br); D[o+1]=Math.min(255,col[1]*br); D[o+2]=Math.min(255,col[2]*br); D[o+3]=255;
    const lv=glint? NLm : Math.round(I*NLm);
    if(glyph>=0) ctx.drawImage(gatlas,glyph*tw,lv*th,tw,th,gx0+c*tw,gy0+r*th,tw,th);
    else { const g=glint? 1 : Math.min(TG.length-1,(I*TG.length)|0); ctx.drawImage(atlas,(g*SUB+s)*tw,lv*th,tw,th,gx0+c*tw,gy0+r*th,tw,th); }
  }
  // colour: each white glyph takes its cell's colour
  Ly.colX.putImageData(Ly.colImg,0,0);
  ctx.save(); ctx.globalCompositeOperation='source-atop'; ctx.imageSmoothingEnabled=false; ctx.drawImage(Ly.colCv,gx0,gy0,cols*tw,Ly.rows*th); ctx.restore();
  ctx.setTransform(1,0,0,1,0,0);
}

function draw(t,dt){
  if(!FIELD||!LOGOL) return;
  const P=TH;
  const kp=1-Math.exp(-dt*12); ptr.x+=(ptr.tx-ptr.x)*kp; ptr.y+=(ptr.ty-ptr.y)*kp;
  ptr.pres+=(ptr.on-ptr.pres)*(1-Math.exp(-dt*(ptr.on?5:2)));
  const pX=ptr.x*dpr, pY=ptr.y*dpr, sig=(W<640?14:20)*dpr;   // tiny: about a fingertip
  const sp=(t%9)/9;
  const F={t, G:glitchAt(t), gs:Math.floor(t*20), intro:t<1.4 && !reduced(), fieldA:reduced()?1:sstep(t/1.1),
    scanU: sp<.45? -.3+1.6*ease(sp/.45) : 9, shX:.5+.6*Math.sin(t*.11), tg:Math.floor(t*2.4), wv:t*.45, wv2:t*.21, inv:1/dpr,
    pX, pY, pb:(pX-cx)*sA+(pY-cy)*cA, pres:ptr.pres, s2:2*sig*sig, reach:sig*3, kUp:1-Math.exp(-dt*8), kDn:1-Math.exp(-dt*3)};
  drawLayer(fg, FIELD, F);
  drawLayer(lg, LOGOL, F);
  // the crisp logo in the groove colour, under the logo threads (fades in at the end of the intro)
  const ua=P.under_a*(reduced()? 1 : sstep((t-.75)/.6));
  if(ua>.01){ lg.globalCompositeOperation='destination-over'; lg.globalAlpha=ua; lg.drawImage(under,L.x,L.y); lg.globalAlpha=1; lg.globalCompositeOperation='source-over'; }
  fg.drawImage(cLogo,0,0);
  if(F.G>.02) glitchPost(F.G,F.gs);
}

// glitch on the logo area: colour split (cyan / magenta copies), sliced bands shifted sideways, thin scan lines
function glitchPost(G,gs){
  const pad=70*dpr, x0=Math.max(0,L.x-pad), y0=Math.max(0,L.y-pad*.6), x1=Math.min(w,L.x+L.w+pad), y1=Math.min(h,L.y+L.h+pad*.6), rw=x1-x0, rh=y1-y0;
  if(rw<2||rh<2) return;
  if(snap.width!==rw||snap.height!==rh){ snap.width=tint.width=rw; snap.height=tint.height=rh; }
  sx_.clearRect(0,0,rw,rh); sx_.drawImage(cLogo,x0,y0,rw,rh,0,0,rw,rh);
  const off=(3+11*G)*dpr*(hsh(gs*5)>.5?1:-1);
  fg.globalAlpha=.25+.55*G;
  for(const [c,dx] of [[TH.cyan,-off],[TH.magenta,off]]){
    tx_.globalCompositeOperation='source-over'; tx_.clearRect(0,0,rw,rh); tx_.drawImage(snap,0,0);
    tx_.globalCompositeOperation='source-in'; tx_.fillStyle=c; tx_.fillRect(0,0,rw,rh);
    fg.drawImage(tint,x0+dx,y0+(hsh(gs*9)-.5)*2*dpr);
  }
  fg.globalAlpha=1;
  fg.drawImage(cLogo,x0,y0,rw,rh,x0,y0,rw,rh);   // the logo again on top of its coloured ghosts
  sx_.clearRect(0,0,rw,rh); sx_.drawImage(cFg,x0,y0,rw,rh,0,0,rw,rh);
  const nb=2+Math.floor(hsh(gs*3)*6*G);
  for(let j=0;j<nb;j++){
    const by=Math.floor(hsh(gs*31+j)*rh), bh=Math.max(1,Math.floor((2+hsh(gs*17+j)*18)*dpr)), dx=Math.round((hsh(gs*53+j)-.5)*2*(8+60*G)*dpr);
    fg.clearRect(x0,y0+by,rw,bh); fg.drawImage(snap,0,by,rw,bh,x0+dx,y0+by,rw,bh);
  }
  const nl=hsh(gs*71)<G? 1+Math.floor(hsh(gs*73)*2) : 0;
  for(let j=0;j<nl;j++){ fg.fillStyle=TH.line+(.25+.35*G).toFixed(2)+')'; fg.fillRect(x0,y0+Math.floor(hsh(gs*79+j)*rh),rw,Math.max(1,Math.round(dpr))); }
}

function loop(now){
  raf=0; if(document.hidden) return;
  const dt=Math.min(.05,Math.max(.001,(now-(lastNow||now))/1000)); lastNow=now;
  draw((now-t0)/1000,dt); raf=requestAnimationFrame(loop);
}
function start(){
  cancelAnimationFrame(raf); raf=0; lastNow=0;
  if(reduced()) draw(5,.016); else raf=requestAnimationFrame(loop);
}

/* ---------- theme: by time of day, or the Day / Night switch (with a glitch) ---------- */
const pad2=n=>String(n).padStart(2,'0');
const btns=[...document.querySelectorAll('.session [data-set]')];
function showPressed(theme){ btns.forEach(b=>b.setAttribute('aria-pressed', String(b.dataset.set===theme))); }
let switching=false;
function applyTheme(theme, animate){
  showPressed(theme);
  if(root.getAttribute('data-theme')===theme) return;
  if(!animate || reduced()){ root.setAttribute('data-theme',theme); layout(); start(); return; }
  const t=(performance.now()-t0)/1000; burst={s:t,e:t+.38,a:.9}; switching=true;
  setTimeout(()=>{ root.setAttribute('data-theme',theme); layout(); switching=false; }, 150);
}
btns.forEach(b=>b.addEventListener('click',()=>{
  if(switching) return;
  try{ sessionStorage.setItem('wyc-theme',b.dataset.set); }catch(e){}
  applyTheme(b.dataset.set,true);
}));
function tick(){
  const d=new Date();
  applyTheme(pickTheme(),true);
  const clk=document.getElementById('hudClock'), ref=document.getElementById('hudRef'), yr=document.getElementById('year');
  if(clk) clk.textContent=`Local ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  if(ref) ref.textContent='Ref '+d.getFullYear()+'-'+pad2(d.getMonth()+1)+'-'+pad2(d.getDate());
  if(yr) yr.textContent=d.getFullYear();
}
tick(); setInterval(tick,30000);

const ro=new ResizeObserver(()=>{ layout(); if(reduced()) draw(5,.016); });
ro.observe(host);
document.addEventListener('visibilitychange',()=>{ if(!document.hidden) start(); });
layout(); start();
})();
