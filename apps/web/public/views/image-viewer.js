import {fetchAuthorizedImageBlobUrl,openDialog} from '../api.js';

const MIN_ZOOM=.25, MAX_ZOOM=8, STEP=1.25;
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));

export function openAuthImageViewer(attachmentId,label,opener=null){
  const imageName=label||`Ảnh #${attachmentId}`;
  let cleanup=()=>{};
  openDialog({
    title:imageName,size:'image',opener,initialFocus:'[data-dlg-close]',
    onClose:()=>cleanup(),
    bodyHtml:`<div class="clinical-viewer-tools" role="group" aria-label="Điều khiển ảnh">
      <button class="btn" type="button" id="iv-out" aria-label="Thu nhỏ" title="Thu nhỏ (−)" disabled>−</button>
      <input id="iv-zoom" type="range" min="25" max="800" step="1" value="100" aria-label="Mức phóng ảnh" aria-valuetext="100% so với vừa khung" disabled>
      <button class="btn" type="button" id="iv-in" aria-label="Phóng to" title="Phóng to (+)" disabled>+</button>
      <output for="iv-zoom" id="iv-value" aria-hidden="true">100%</output>
      <button class="btn" type="button" id="iv-fit" disabled>Vừa khung</button></div>
      <p id="iv-keyboard" class="sr-only">Dùng phím cộng hoặc trừ để đổi mức phóng, phím mũi tên để dịch ảnh đang phóng, phím 0 để vừa khung.</p>
      <div id="img-viewer-box" class="clinical-viewer-stage" aria-label="Ảnh lâm sàng" aria-describedby="iv-keyboard" aria-busy="true">
        <p role="status" class="clinical-viewer-message">Đang tải ảnh…</p>
      </div>`,
    async onMount(dlg,{registerBlobUrl}){
      const stage=dlg.querySelector('#img-viewer-box');
      try{
        const url=await fetchAuthorizedImageBlobUrl(attachmentId);
        registerBlobUrl(url);
        if(!stage.isConnected)return;
        const img=new Image();img.alt=imageName;img.draggable=false;img.src=url;
        await img.decode();
        if(!stage.isConnected)return;
        if(!img.naturalWidth||!img.naturalHeight)throw new Error('Không đọc được kích thước ảnh.');
        stage.replaceChildren(img);stage.removeAttribute('aria-busy');stage.tabIndex=0;
        cleanup=enableView(stage,img,dlg);
      }catch(error){
        if(!stage.isConnected)return;
        stage.removeAttribute('aria-busy');
        const p=document.createElement('p');p.className='clinical-viewer-message';p.role='alert';
        p.textContent=error?.message||'Không tải được ảnh.';stage.replaceChildren(p);
      }
    },
  });
}

function enableView(stage,img,dlg){
  const controls=new AbortController();
  const listen=(target,name,fn,options={})=>target.addEventListener(name,fn,{...options,signal:controls.signal});
  const out=dlg.querySelector('#iv-out'), plus=dlg.querySelector('#iv-in'), slider=dlg.querySelector('#iv-zoom');
  const reset=dlg.querySelector('#iv-fit'), value=dlg.querySelector('#iv-value');
  const pointers=new Map();
  let zoom=1,x=0,y=0,w=0,h=0,fitW=0,fitH=0;
  const local=(cx,cy)=>{const r=stage.getBoundingClientRect();return [cx-r.left-r.width/2,cy-r.top-r.height/2];};
  const pair=()=>[...pointers.values()].slice(0,2);
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const midpoint=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
  function paint(){
    const maxX=Math.max(0,(fitW*zoom-w)/2),maxY=Math.max(0,(fitH*zoom-h)/2);
    x=clamp(x,-maxX,maxX);y=clamp(y,-maxY,maxY);
    img.style.transform=`translate3d(${x}px,${y}px,0) scale(${zoom})`;
    stage.dataset.pan=String(maxX>0.5||maxY>0.5);
    const pct=Math.round(100*zoom);
    value.textContent=pct+'%';slider.value=String(pct);
    slider.setAttribute('aria-valuetext',pct+'% so với vừa khung');
    out.setAttribute('aria-disabled',String(zoom===MIN_ZOOM));
    plus.setAttribute('aria-disabled',String(zoom===MAX_ZOOM));
  }
  function measure(){
    w=stage.clientWidth;h=stage.clientHeight;
    if(!w||!h)return;
    const fit=Math.min(w/img.naturalWidth,h/img.naturalHeight);
    fitW=img.naturalWidth*fit;fitH=img.naturalHeight*fit;
    img.style.width=fitW+'px';img.style.height=fitH+'px';
    img.style.left=(w-fitW)/2+'px';img.style.top=(h-fitH)/2+'px';
    paint();
  }
  function zoomTo(next,anchor=[0,0],move=[0,0]){
    const target=clamp(next,MIN_ZOOM,MAX_ZOOM);
    const scale=target/zoom;
    x=anchor[0]-(anchor[0]-x)*scale+move[0];
    y=anchor[1]-(anchor[1]-y)*scale+move[1];
    zoom=target;paint();
  }
  const fit=()=>{zoom=1;x=y=0;paint();};
  for(const button of [out,plus,slider,reset])button.disabled=false;
  listen(out,'click',()=>zoomTo(zoom/STEP));
  listen(plus,'click',()=>zoomTo(zoom*STEP));
  listen(reset,'click',fit);
  listen(slider,'input',()=>zoomTo(Number(slider.value)/100));
  listen(stage,'wheel',e=>{
    e.preventDefault();
    const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?(h||600):1);
    zoomTo(zoom*Math.exp(-clamp(pixels,-1200,1200)*0.0025),local(e.clientX,e.clientY));
  },{passive:false});
  listen(stage,'keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    if(e.key==='+'||e.key==='=')zoomTo(zoom*STEP);
    else if(e.key==='-')zoomTo(zoom/STEP);
    else if(e.key==='0'||e.key==='Home')fit();
    else {
      const move={ArrowLeft:[36,0],ArrowRight:[-36,0],ArrowUp:[0,36],ArrowDown:[0,-36]}[e.key];
      if(!move)return;
      x+=move[0];y+=move[1];paint();
    }
    e.preventDefault();
  });
  listen(stage,'pointerdown',e=>{
    if(e.pointerType==='mouse'&&e.button!==0)return;
    if(pointers.size>=2)return;
    pointers.set(e.pointerId,[e.clientX,e.clientY]);
    stage.setPointerCapture(e.pointerId);
    stage.dataset.dragging='true';
    if(e.pointerType==='mouse')stage.focus({preventScroll:true});
  });
  listen(stage,'pointermove',e=>{
    const prior=pointers.get(e.pointerId);
    if(!prior)return;
    const old=pair();
    pointers.set(e.pointerId,[e.clientX,e.clientY]);
    if(old.length===2){
      const now=pair(),before=distance(...old);
      const a=midpoint(...old),b=midpoint(...now);
      zoomTo(before>=2?zoom*distance(...now)/before:zoom,local(...a),[b[0]-a[0],b[1]-a[1]]);
    }else{
      x+=e.clientX-prior[0];y+=e.clientY-prior[1];paint();
    }
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture'])listen(stage,name,e=>{
    pointers.delete(e.pointerId);
    if(!pointers.size)delete stage.dataset.dragging;
  });
  const observer=new ResizeObserver(measure);
  measure();observer.observe(stage);
  return()=>{observer.disconnect();controls.abort();pointers.clear();};
}
