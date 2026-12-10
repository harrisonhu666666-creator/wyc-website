/* WYC Capital: the woven-thread texture.
   The whole screen is a fabric of thin text glyphs ( · - ~ = ≈ ≡ ) laid in rows tilted up-right, the same
   technique as the Duijie globe. Inside the logo the threads are bright (purple mark, ink words); outside
   they are faint and slowly undulate like a volatility surface. Moving the pointer lifts and bends the
   threads under it like scales (a soft lens), leaves a fading glow and sends out ripples; a click sends a
   bigger one. A light band sweeps across the logo every few seconds.
   Plain canvas, no libraries. A pre-rendered glyph atlas keeps it fast. Reduced motion draws one still frame. */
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
const NL=12, TG=['·','-','~','=','≈','≡'], SUB=4;           // brightness levels, thread glyphs (faint -> heavy), sub-positions per cell
const ANG=27*Math.PI/180, cA=Math.cos(ANG), sA=Math.sin(ANG); // thread tilt
const THEMES={
  light:{
    bg:[[0,'#F8F5FF'],[.5,'#EEE7FD'],[1,'#E4D9FA']],
    nebula:[[.14,.16,'rgba(255,255,255,.75)'],[.86,.2,'rgba(170,140,255,.30)'],[.7,.95,'rgba(255,175,225,.22)'],[.08,.86,'rgba(160,195,255,.26)']],
    grid:'rgba(52,20,140,.07)',
    field:[[176,160,236],[128,98,232]],                       // faint background threads
    mark:{d:[78,18,250], l:[150,112,255]},                    // logo mark threads
    word:{d:[22,14,44], l:[70,52,120]},                       // logo words threads
    under:{markL:[62,0,214], markR:[86,10,255], word:[12,8,26]}, under_a:.92,
    iris:{pink:[255,160,220], lav:[196,176,255], ice:[170,222,255]}, hoverInk:.45, // on light, the hover glow leans purple so it shows
  },
  dark:{
    bg:[[0,'#0C0820'],[.55,'#07040F'],[1,'#030208']],
    nebula:[[.2,.16,'rgba(82,0,255,.22)'],[.86,.24,'rgba(140,96,255,.15)'],[.6,.96,'rgba(196,80,220,.10)'],[.08,.84,'rgba(50,60,200,.13)']],
    grid:'rgba(170,150,255,.07)',
    field:[[58,36,150],[116,86,250]],
    mark:{d:[104,56,255], l:[196,176,255]},
    word:{d:[196,190,228], l:[255,255,255]},
    under:{markL:[52,10,176], markR:[70,20,220], word:[150,144,188]}, under_a:.85,
    iris:{pink:[255,150,215], lav:[186,164,255], ice:[150,215,255]}, hoverInk:0,
  },
};
const iris=(x,P)=>{ const f=((x%1)+1)%1*3, i=f|0, u=f-i, cs=[P.iris.pink,P.iris.lav,P.iris.ice]; return mix(cs[i],cs[(i+1)%3],u*u*(3-2*u)); };

function pickTheme(){
  let q=null; try{ q=new URLSearchParams(location.search).get('theme'); }catch(e){}
  if(q==='light'||q==='dark') return q;
  const h=new Date().getHours(); return h>=7&&h<19? 'light' : 'dark';
}

/* ---------- canvases ---------- */
const cBg=document.createElement('canvas'), cFg=document.createElement('canvas'), cBloom=document.createElement('canvas'), grain=document.createElement('div');
cBg.className='w-bg'; cFg.className='w-fg'; cBloom.className='w-bloom'; grain.className='w-grain';
host.append(cBg,cFg,cBloom,grain);
try{ const n=document.createElement('canvas'); n.width=n.height=140; const nx=n.getContext('2d'), id=nx.createImageData(140,140);
  for(let i=0;i<id.data.length;i+=4){ const v=Math.random()*255|0; id.data[i]=id.data[i+1]=id.data[i+2]=v; id.data[i+3]=255; }
  nx.putImageData(id,0,0); grain.style.backgroundImage=`url(${n.toDataURL()})`; }catch(e){}
const bg=cBg.getContext('2d'), fg=cFg.getContext('2d'), bl=cBloom.getContext('2d');

const reduced=()=> !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const stacked=()=> !!(window.matchMedia && matchMedia('(max-width:640px)').matches);

let TH=THEMES.light, W=0,H=0,dpr=1,w=0,h=0,tw=0,th=0,cols=0,rows=0,gx0=0,gy0=0,cx=0,cy=0,ex=0,ey=0;
let atlas=null, colCv=null, colX=null, colImg=null, under=null, L={x:0,y:0,w:1,h:1};
let N=0, CC,CR,AV,BV,SX,SY,MK,WD,LX,LY,VG,HH,E;
let imgReady=false, raf=0, alive=true, t0=performance.now(), lastNow=0, lastAuto=0;

const img=new Image();
img.onload=()=>{ imgReady=true; layout(); start(); };
img.src=LOGO.src;

/* ---------- layout ---------- */
function layout(){
  const r=host.getBoundingClientRect(); W=Math.max(1,r.width); H=Math.max(1,r.height);
  dpr=Math.min(2,window.devicePixelRatio||1); w=Math.round(W*dpr); h=Math.round(H*dpr);
  cBg.width=cFg.width=w; cBg.height=cFg.height=h; cBloom.width=Math.max(1,w>>1); cBloom.height=Math.max(1,h>>1);
  TH=THEMES[root.getAttribute('data-theme')==='dark'?'dark':'light'];
  const ch=W<640?5:6; th=Math.max(4,Math.round(ch*dpr)); tw=Math.max(2,Math.round(ch*.62*dpr));
  cx=w/2; cy=h/2; const D=Math.hypot(w,h)/2+th*2;
  cols=Math.ceil(2*D/tw); rows=Math.ceil(2*D/th); gx0=Math.round(cx-cols*tw/2); gy0=Math.round(cy-rows*th/2);
  ex=cx-(cA*cx+sA*cy); ey=cy+sA*cx-cA*cy;  // rotate the thread grid about the screen centre
  colCv=document.createElement('canvas'); colCv.width=cols; colCv.height=rows; colX=colCv.getContext('2d'); colImg=colX.createImageData(cols,rows);
  const s=slot.getBoundingClientRect(); L={x:Math.round((s.left-r.left)*dpr), y:Math.round((s.top-r.top)*dpr), w:Math.max(1,Math.round(s.width*dpr)), h:Math.max(1,Math.round(s.height*dpr))};
  buildAtlas(); const mask=buildMask(); buildCells(mask); paintBg();
}

function buildAtlas(){
  // every glyph pre-rendered at SUB vertical offsets (so a thread can sit anywhere inside its cell) and NL brightness levels, in white
  atlas=document.createElement('canvas'); atlas.width=TG.length*SUB*tw; atlas.height=NL*th;
  const a=atlas.getContext('2d'); a.textAlign='center'; a.textBaseline='middle';
  a.font=`700 ${th}px ui-monospace,"SF Mono",Menlo,Consolas,monospace`;
  for(let k=0;k<NL;k++){ a.fillStyle=`rgba(255,255,255,${(.16+.84*k/(NL-1)).toFixed(3)})`;
    for(let g=0;g<TG.length;g++) for(let s=0;s<SUB;s++){ const x0=(g*SUB+s)*tw, y0=k*th;
      a.save(); a.beginPath(); a.rect(x0,y0,tw,th); a.clip(); a.fillText(TG[g], x0+tw/2, y0+th/2+((s+.5)/SUB-.5)*th); a.restore(); } }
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
  // a crisp copy of the logo, tinted, laid under the threads so the shape always reads cleanly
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

function buildCells(md){
  // one cell per thread glyph, kept only if it lands on screen
  const max=cols*rows, tmp={c:new Int16Array(max),r:new Int16Array(max)}; let n=0;
  const A_=new Float32Array(max), B_=new Float32Array(max), X_=new Float32Array(max), Y_=new Float32Array(max);
  for(let r=0;r<rows;r++) for(let c=0;c<cols;c++){
    const a=gx0+c*tw+tw/2-cx, b=gy0+r*th+th/2-cy, sx=cx+a*cA+b*sA, sy=cy-a*sA+b*cA;
    if(sx<-tw||sx>w+tw||sy<-th||sy>h+th) continue;
    tmp.c[n]=c; tmp.r[n]=r; A_[n]=a; B_[n]=b; X_[n]=sx; Y_[n]=sy; n++;
  }
  N=n; CC=tmp.c.slice(0,n); CR=tmp.r.slice(0,n); AV=A_.slice(0,n); BV=B_.slice(0,n); SX=X_.slice(0,n); SY=Y_.slice(0,n);
  MK=new Float32Array(n); WD=new Float32Array(n); LX=new Float32Array(n); LY=new Float32Array(n); VG=new Float32Array(n); HH=new Float32Array(n); E=new Float32Array(n);
  for(let i=0;i<n;i++){
    const sx=SX[i], sy=SY[i], mx=(sx-L.x)|0, my=(sy-L.y)|0;
    if(mx>=0&&my>=0&&mx<L.w&&my<L.h){ const o=(my*L.w+mx)*4; MK[i]=md[o]/255; WD[i]=md[o+1]/255; }
    LX[i]=(sx-L.x)/L.w; LY[i]=(sy-L.y)/L.h;
    const dx=(sx-cx)/(w*.5), dy=(sy-cy)/(h*.5); VG[i]=1-.6*sstep((Math.hypot(dx*.85,dy)-.35)/.9);
    HH[i]=hsh(CR[i]*4099+CC[i]);
  }
}

function paintBg(){
  bg.setTransform(1,0,0,1,0,0);
  const g=bg.createLinearGradient(0,0,0,h); TH.bg.forEach(([s,c])=>g.addColorStop(s,c)); bg.fillStyle=g; bg.fillRect(0,0,w,h);
  for(const [x,y,c] of TH.nebula){ const rg=bg.createRadialGradient(x*w,y*h,0,x*w,y*h,Math.max(w,h)*.55); rg.addColorStop(0,c); rg.addColorStop(1,c.replace(/[\d.]+\)$/,'0)')); /* fade to the same colour, not to black (which goes grey) */ bg.fillStyle=rg; bg.fillRect(0,0,w,h); }
  const gxs=Math.round(14*dpr), gys=Math.round(16*dpr); bg.fillStyle=TH.grid;
  for(let y=gys/2;y<h;y+=gys) for(let x=gxs/2;x<w;x+=gxs) bg.fillRect(x-dpr/2,y-dpr/2,dpr,dpr);
}

/* ---------- pointer: smoothed position, presence, ripples ---------- */
const ptr={tx:-9999,ty:-9999,x:-9999,y:-9999,on:0,pres:0,lx:null,ly:null,acc:0};
const ripples=[];
function local(e){ const r=host.getBoundingClientRect(); return [e.clientX-r.left, e.clientY-r.top]; }
function addRipple(x,y,str){ ripples.push({x:x*dpr,y:y*dpr,t:(performance.now()-t0)/1000,str}); if(ripples.length>10) ripples.shift(); }
window.addEventListener('pointermove',e=>{
  const [x,y]=local(e);
  if(ptr.on<1 || ptr.x<-999){ ptr.x=x; ptr.y=y; }
  ptr.tx=x; ptr.ty=y; ptr.on=1;
  if(ptr.lx!=null){ ptr.acc+=Math.hypot(x-ptr.lx,y-ptr.ly); if(ptr.acc>120){ ptr.acc=0; addRipple(ptr.x,ptr.y,.5); } }
  ptr.lx=x; ptr.ly=y;
},{passive:true});
window.addEventListener('pointerdown',e=>{ const [x,y]=local(e); ptr.tx=ptr.x=x; ptr.ty=ptr.y=y; ptr.on=1; addRipple(x,y,1); },{passive:true});
const off=()=>{ ptr.on=0; ptr.lx=null; };
window.addEventListener('pointerup',e=>{ if(e.pointerType!=='mouse') off(); },{passive:true});
window.addEventListener('pointercancel',off,{passive:true});
document.addEventListener('mouseleave',off); window.addEventListener('blur',off);
document.documentElement.addEventListener('mouseout',e=>{ if(!e.relatedTarget) off(); });

/* ---------- frame ---------- */
function draw(t,dt){
  const P=TH, D=colImg.data; D.fill(0);
  fg.setTransform(1,0,0,1,0,0); fg.clearRect(0,0,w,h);
  fg.setTransform(cA,-sA,sA,cA,ex,ey);

  // pointer: glide towards the real position; presence fades in fast, out slowly
  const kp=1-Math.exp(-dt*9); ptr.x+=(ptr.tx-ptr.x)*kp; ptr.y+=(ptr.ty-ptr.y)*kp;
  ptr.pres+=(ptr.on-ptr.pres)*(1-Math.exp(-dt*(ptr.on?5:1.6)));
  const pX=ptr.x*dpr, pY=ptr.y*dpr, pb=(pX-cx)*sA+(pY-cy)*cA, pres=ptr.pres;
  const sig=(W<640?70:96)*dpr, s2=2*sig*sig, reach=sig*3;

  // when nobody is touching it, a small ripple now and then from somewhere on the logo
  if(pres<.05 && t-lastAuto>5.5){ lastAuto=t; addRipple((L.x+L.w*(.15+.7*Math.random()))/dpr,(L.y+L.h*(.3+.4*Math.random()))/dpr,.45); }
  const rp=[];
  for(let j=ripples.length-1;j>=0;j--){ const R=ripples[j], age=t-R.t, life=1.7;
    if(age<0||age>life){ if(age>life) ripples.splice(j,1); continue; }
    const f=1-age/life; rp.push({x:R.x,y:R.y,r:age*400*dpr,w:(18+24*age)*dpr,a:R.str*f*f}); }
  const nR=rp.length;

  // the light band that sweeps across the logo every 8 s
  const sp=(t%8)/8, scanU=sp<.5? -.3+1.6*ease(sp/.5) : 9;

  const kUp=1-Math.exp(-dt*7), kDn=1-Math.exp(-dt*1.8), tg=Math.floor(t*2.4), wv=t*.45, wv2=t*.21, inv=1/dpr, NLm=NL-1;
  for(let i=0;i<N;i++){
    const sx=SX[i], sy=SY[i], a=AV[i], b=BV[i], dx=sx-pX, dy=sy-pY;
    // hover energy: rises quickly under the pointer, fades slowly once it leaves (a soft trail)
    let tgt=0; if(pres>.003 && dx<reach && dx>-reach && dy<reach && dy>-reach) tgt=pres*Math.exp(-(dx*dx+dy*dy)/s2);
    let e=E[i]; e+=(tgt-e)*(tgt>e?kUp:kDn); E[i]=e;
    let ring=0, rOff=0;
    for(let j=0;j<nR;j++){ const R=rp[j], rx=sx-R.x, ry=sy-R.y, lim=R.r+R.w*3; if(rx>lim||rx<-lim||ry>lim||ry<-lim) continue;
      const z=(Math.sqrt(rx*rx+ry*ry)-R.r)/R.w; if(z>-3&&z<3){ const g=Math.exp(-z*z)*R.a; ring+=g; rOff+=g*Math.sin(z*1.7); } }

    // where the thread runs through this cell: a slow undulation, a lens that lifts the threads under the pointer, ripples
    const wave=Math.sin(a*.0045*inv+wv+1.6*Math.sin(b*.003*inv-wv2));
    let off=th*.8*wave+rOff*th*1.3;
    if(e>.004){ off+=(b-pb)*.42*e + Math.sin(Math.sqrt(dx*dx+dy*dy)*.05*inv-t*4.5)*th*.55*e; }
    const q=(b-off)/th, k=Math.round(q), s=Math.min(SUB-1,Math.max(0,Math.floor((k-q+.5)*SUB)));
    const c=CC[i], r=CR[i], seg=hsh(k*7919+(((c+k*5)/7)|0));
    const mk=MK[i], wd=WD[i], m=mk>wd?mk:wd;
    let I, col, glint=false;
    const gl=hsh(k*977+c*31+((tg+HH[i]*9)|0)*17);
    if(m>.3){ // the logo
      const lx=LX[i], ly=LY[i], isMark=mk>=wd;
      I=c01(.4+.32*seg+.06*wave+.45*e+.4*ring);
      col= isMark? mix(P.mark.d,P.mark.l,c01(lx*.55+seg*.35)) : mix(P.word.d,P.word.l,c01(seg*.55+.15*wave));
      let ir=(isMark?.1:.03)+.7*e+.35*ring;
      if(scanU<5){ const dd=lx+ly*.22-scanU; if(dd>-.25&&dd<.25){ const core=Math.exp(-(dd/.05)*(dd/.05)); I=c01(I+.35*core); ir+=.45*core; if(core>.25) col=mix(col,[255,255,255],.45*core); } }
      if(ir>.02) col=mix(col,iris(c*.03+k*.07+t*.05,P),c01(ir));
      if(gl>.993-.03*e){ glint=true; col=mix(col,[255,255,255],.85); }
    } else {  // the faint field around it
      if(seg<.5 && e<.12 && ring<.12) continue;
      I=c01((.1+.2*seg+.07*wave)*VG[i]+.55*e+.42*ring);
      if(I<.06) continue;
      col=mix(P.field[0],P.field[1],c01(.5+.5*wave));
      const ir=.75*e+.45*ring; if(ir>.02) col=mix(col,mix(iris(c*.03+k*.07+t*.05,P),P.mark.d,P.hoverInk),c01(ir));
      if(e>.15 && gl>.985){ glint=true; col=mix(col,[255,255,255],.85); }
    }
    const o=(r*cols+c)*4, br=.74+.5*I;
    D[o]=Math.min(255,col[0]*br); D[o+1]=Math.min(255,col[1]*br); D[o+2]=Math.min(255,col[2]*br); D[o+3]=255;
    const g=glint? 1 : Math.min(TG.length-1,(I*TG.length)|0), lv=glint? NLm : Math.round(I*NLm);
    fg.drawImage(atlas,(g*SUB+s)*tw,lv*th,tw,th,gx0+c*tw,gy0+r*th,tw,th);
  }
  // colour: each white glyph takes its cell's colour
  colX.putImageData(colImg,0,0);
  fg.save(); fg.globalCompositeOperation='source-atop'; fg.imageSmoothingEnabled=false; fg.drawImage(colCv,gx0,gy0,cols*tw,rows*th); fg.restore();
  // the crisp logo underneath the threads
  fg.setTransform(1,0,0,1,0,0);
  fg.globalCompositeOperation='destination-over'; fg.globalAlpha=P.under_a; fg.drawImage(under,L.x,L.y); fg.globalAlpha=1; fg.globalCompositeOperation='source-over';
  // glow copy
  bl.setTransform(1,0,0,1,0,0); bl.clearRect(0,0,cBloom.width,cBloom.height); bl.drawImage(cFg,0,0,cBloom.width,cBloom.height);
}

function loop(now){
  if(!alive) return; raf=0; if(document.hidden) return;
  const t=(now-t0)/1000, dt=Math.min(.05,Math.max(.001,(now-(lastNow||now))/1000)); lastNow=now;
  draw(t,dt); raf=requestAnimationFrame(loop);
}
function start(){
  cancelAnimationFrame(raf); raf=0; lastNow=0;
  if(reduced()) draw(2.6,.016); else raf=requestAnimationFrame(loop);
}

/* ---------- theme by time of day, corner notes ---------- */
const pad=n=>String(n).padStart(2,'0');
function tick(){
  const d=new Date(), want=pickTheme();
  if(root.getAttribute('data-theme')!==want){ root.setAttribute('data-theme',want); layout(); start(); }
  const clk=document.getElementById('hudClock'), md=document.getElementById('hudMode'), ref=document.getElementById('hudRef'), yr=document.getElementById('year');
  if(clk) clk.textContent=`Local ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if(md) md.textContent= want==='dark'? 'Night session' : 'Day session';
  if(ref) ref.textContent='Ref '+d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
  if(yr) yr.textContent=d.getFullYear();
}
tick(); setInterval(tick,30000);

const ro=new ResizeObserver(()=>{ layout(); if(reduced()) draw(2.6,.016); });
ro.observe(host);
document.addEventListener('visibilitychange',()=>{ if(!document.hidden) start(); });
layout(); start();
})();
