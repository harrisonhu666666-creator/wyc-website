/* Investor Portal: still logo (no animation), Day/Night switch, and the sign-in form.
   The site is static, so there is no account system yet: the form sends nothing anywhere and keeps nothing. */
(function(){
'use strict';
const root=document.documentElement, LOGO=window.WYC_LOGO, cv=document.getElementById('logo');
const COL={ light:{mark:[82,0,255], word:[14,10,26]}, dark:{mark:[124,86,255], word:[242,239,255]} };
let img=null;

function drawLogo(){
  if(!img) return;
  const dpr=Math.min(window.devicePixelRatio||1,2), w=Math.round(cv.clientWidth*dpr), h=Math.round(cv.clientHeight*dpr);
  if(!w||!h) return;
  cv.width=w; cv.height=h;
  const g=cv.getContext('2d'); g.imageSmoothingQuality='high'; g.drawImage(img,0,0,w,h);
  const id=g.getImageData(0,0,w,h), D=id.data, C=COL[root.getAttribute('data-theme')]||COL.light;
  for(let i=0;i<D.length;i+=4){ const m=D[i]/255, t=D[i+1]/255, a=Math.max(m,t); if(a<.01){ D[i+3]=0; continue; }
    const c=m>=t? C.mark : C.word; D[i]=c[0]; D[i+1]=c[1]; D[i+2]=c[2]; D[i+3]=Math.round(a*255); }
  g.putImageData(id,0,0);
}
if(LOGO){ img=new Image(); img.onload=drawLogo; img.src=LOGO.src; }
window.addEventListener('resize',drawLogo);

// Day / Night: same rule and memory as the home page (this visit only)
const btns=[...document.querySelectorAll('.session button')];
const mark=()=>btns.forEach(b=>b.setAttribute('aria-pressed', String(b.dataset.set===root.getAttribute('data-theme'))));
btns.forEach(b=>b.addEventListener('click',()=>{ const v=b.dataset.set; try{ sessionStorage.setItem('wyc-theme',v); }catch(e){}
  root.setAttribute('data-theme',v); mark(); drawLogo(); }));
mark();

// sign-in: placeholder until investor accounts exist
const form=document.getElementById('signin'), msg=document.getElementById('msg');
if(form) form.addEventListener('submit',e=>{
  e.preventDefault();
  const u=form.username.value.trim(), p=form.password.value;
  if(!u||!p){ msg.textContent='Enter your username and password.'; return; }
  form.password.value='';
  msg.textContent='Online access is not open yet. Please contact us for your statements.';
});

document.getElementById('year').textContent=new Date().getFullYear();
})();
