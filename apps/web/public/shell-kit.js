import { publicContact } from './site-contact.js';
import { escapeHtml } from './api.js';
import {bindSearchInput,createLiveSearch,matchesSearch} from './live-search.js';

const el = id => document.getElementById(id);
let current = null, navItems = [], gotoPath, owner = '', photo = '', generation = 0;
let toolSearch, activeTool = -1;
function initials(name) { return String(name || '').trim().split(/\s+/u).filter(Boolean).slice(-2).map(w=>[...w][0]).join('').toLocaleUpperCase('vi') || '•'; }
export function avatar(user) {
  return photo && owner === user?.role + ':' + user?.id ?
    '<span class="md-avatar"><img src="'+escapeHtml(photo)+'" alt=""></span>' :
    '<span class="md-avatar" aria-hidden="true">'+escapeHtml(initials(user?.name))+'</span>';
}
function dropPhoto() { if (photo) URL.revokeObjectURL(photo); photo=''; generation++; }
function clearSearch(resetValue = true) {
  toolSearch?.cancel();
  activeTool=-1;
  const popup=el('md-results'), field=el('md-query');
  popup.removeAttribute('aria-busy');
  popup.hidden=true;
  el('md-tool-options').replaceChildren();
  el('md-tool-feedback').hidden=true;
  el('md-tool-status').textContent='';
  field.setAttribute('aria-expanded','false');
  field.removeAttribute('aria-activedescendant');
  if(resetValue){field.value='';field.dispatchEvent(new Event('live-search-reset'));}
}
function closeToolSearch(restoreFocus = false) {
  const panel=el('md-search-popup'), trigger=el('md-search-toggle');
  const wasOpen=!panel.hidden;
  panel.hidden=true;
  trigger.setAttribute('aria-expanded','false');
  clearSearch();
  if(wasOpen&&restoreFocus)trigger.focus({preventScroll:true});
}
function displayContact() {
  el('md-org').textContent = publicContact.organization;
  const box=el('md-contact-line'); box.replaceChildren();
  const phone=publicContact.phone, email=publicContact.email;
  if (phone) { const a=document.createElement('a'); a.textContent=phone; if (/^\+?[\d(). -]{3,25}$/.test(phone)) a.href='tel:'+phone.replace(/[^+\d]/g,''); box.append(a); }
  if (email) { if(phone) box.append(' · '); const a=document.createElement('a');a.textContent=email; if(/^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(email)) a.href='mailto:'+email; box.append(a); }
  if (!phone && !email) box.textContent='Chưa công bố kênh liên hệ.';
  el('md-address').textContent='Địa chỉ: '+publicContact.address;
}
export function setupShell(navigate) {
  gotoPath=navigate;
  displayContact();
  const field=el('md-query'), results=el('md-results'), dialog=el('md-dialog');
  const options=el('md-tool-options'), feedback=el('md-tool-feedback'), status=el('md-tool-status');
  const panel=el('md-search-popup'), trigger=el('md-search-toggle');
  const close=el('md-search-close');
  function openToolSearch() {
    if(!current)return;
    panel.hidden=false;
    trigger.setAttribute('aria-expanded','true');
    field.focus({preventScroll:true});
    if(results.hidden)resultsList();
  }
  trigger.addEventListener('click',()=>panel.hidden?openToolSearch():closeToolSearch(true));
  close.addEventListener('click',()=>closeToolSearch(true));
  panel.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!e.isComposing){
      e.preventDefault();e.stopPropagation();closeToolSearch(true);
    }
  });
  function showResults() {
    results.hidden=false;
    field.setAttribute('aria-expanded','true');
  }
  function setActiveTool(index, scroll=false) {
    const entries=[...options.children];
    activeTool=index>=0&&index<entries.length?index:-1;
    entries.forEach((entry,i)=>entry.setAttribute('aria-selected',String(i===activeTool)));
    const choice=entries[activeTool];
    if (!choice) {field.removeAttribute('aria-activedescendant');return;}
    field.setAttribute('aria-activedescendant',choice.id);
    if(scroll)choice.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  function resultsList() {
    if(!current||panel.hidden)return;
    const q=field.value.trim();
    const hits=navItems.filter(it=>matchesSearch(q,it.label));
    results.removeAttribute('aria-busy');
    options.replaceChildren();
    setActiveTool(-1);
    el('md-tool-title').textContent=q?'Kết quả tìm công cụ':'Công cụ trong không gian này';
    hits.forEach((hit,i)=>{
      const b=document.createElement('button');
      b.type='button';b.id='md-tool-choice-'+i;b.tabIndex=-1;b.textContent=hit.label;
      b.setAttribute('role','option');b.setAttribute('aria-selected','false');
      b.addEventListener('mousedown',e=>e.preventDefault());
      b.addEventListener('click',()=>{closeToolSearch(true);void gotoPath(hit.path);});
      options.append(b);
    });
    feedback.textContent='Không tìm thấy công cụ phù hợp.';
    feedback.hidden=hits.length>0;
    status.textContent=hits.length?`${hits.length} công cụ phù hợp.`:feedback.textContent;
    showResults();
  }
  toolSearch=createLiveSearch({
    delay:100,
    pending(){
      if(!current||panel.hidden)return;
      options.replaceChildren();
      setActiveTool(-1);
      feedback.textContent='Đang tìm kiếm…';feedback.hidden=false;
      status.textContent=feedback.textContent;
      showResults();results.setAttribute('aria-busy','true');
    },
    run(_,{isCurrent}){if(isCurrent()&&document.activeElement===field)resultsList();},
  });
  field.addEventListener('focus',resultsList);
  bindSearchInput(field,value=>void toolSearch.schedule(value));
  field.addEventListener('keydown',e=>{
    if(e.isComposing||e.keyCode===229)return;
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();
      if(results.hidden)resultsList();
      const count=options.children.length;if(!count)return;
      const next=e.key==='ArrowDown'?Math.min(count-1,activeTool+1):(activeTool<0?count-1:Math.max(0,activeTool-1));
      setActiveTool(next,true);
    }
    if(e.key==='Enter'&&!results.hidden){e.preventDefault();options.children[Math.max(0,activeTool)]?.click();}
  });
  document.addEventListener('keydown',e=>{
    if(e.defaultPrevented || !current || document.querySelector('dialog[open]') || document.querySelector('#dialog-root:not([hidden])') || el('app-header').inert) return;
    if(e.key==='/' && !e.ctrlKey&&!e.metaKey&&!e.altKey && !e.target.closest('input,textarea,select,[contenteditable]')){e.preventDefault();openToolSearch();}
  });
  panel.addEventListener('focusout',e=>{if(e.relatedTarget&&e.relatedTarget!==trigger&&!panel.contains(e.relatedTarget))closeToolSearch();});
  document.addEventListener('pointerdown',e=>{if(!panel.hidden&&!panel.contains(e.target)&&!trigger.contains(e.target))closeToolSearch();});
  el('md-dialog-close').onclick=()=>dialog.close();
  el('md-support').onclick=()=>{
    el('md-dialog-title').textContent='Trung tâm trợ giúp';
    el('md-dialog-body').innerHTML='<p>Hướng dẫn sử dụng cổng DrMayDay.</p><details open><summary>Làm sao tìm đúng công cụ?</summary><p>Sau khi đăng nhập, mở kính lúp ở đầu trang và nhập tên chức năng. Chỉ công cụ dành cho vai trò của bạn được hiển thị.</p></details><details><summary>Ai hỗ trợ tài khoản của tôi?</summary><p>Liên hệ bộ phận tiếp nhận tại cơ sở đăng ký khám. Không cung cấp mật khẩu hoặc mã xác thực.</p></details>';
    dialog.showModal();
  };

}
export function syncShell(user,items=[]) {
  const key=user?user.role+':'+user.id:'';
  if(owner!==key){ dropPhoto();if(el('md-dialog').open)el('md-dialog').close(); }
  owner=key;current=user;navItems=items;closeToolSearch();
  const btn=el('btn-header-profile'), identity=el('md-account-identity');
  if(!user){btn.replaceChildren();identity.replaceChildren();return;}
  btn.innerHTML=avatar(user)+'<span class="md-avatar-caret" aria-hidden="true">⌄</span>';
  btn.setAttribute('aria-label','Tài khoản: '+user.name);
  identity.innerHTML=avatar(user)+'<div><strong id="md-account-name">'+escapeHtml(user.name)+'</strong><small>'+escapeHtml(user.roleLabel)+'</small></div>';
}
export function attachProfilePhoto(container,user,onChanged) {
  if(!container)return;
  container.innerHTML='<div class="md-face">'+avatar(user)+'</div><div><strong>'+escapeHtml(user.name || 'Tài khoản')+'</strong><small>'+escapeHtml(user.roleLabel || '')+'</small><small>Ảnh chỉ hiển thị trong phiên này, không tải lên máy chủ.</small><label class="md-pick"><input type="file" accept="image/png,image/webp,image/jpeg">Chọn ảnh</label><button class="md-drop" type="button">Gỡ ảnh</button><span class="md-photo-note" role="status"></span></div>';
  const pick=container.querySelector('input'),remove=container.querySelector('.md-drop'),status=container.querySelector('[role=status]');
  const refresh=()=>{container.querySelector('.md-face').innerHTML=avatar(user);remove.hidden=!photo;onChanged();};
  remove.hidden=!photo;
  remove.onclick=()=>{dropPhoto();refresh();status.textContent='Đã gỡ ảnh.';};
  pick.onchange=async()=>{
    const f=pick.files?.[0];pick.value='';if(!f)return;
    if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>2*1024*1024){status.textContent='Chọn ảnh JPG, PNG hoặc WebP tối đa 2 MB.';return;}
    const check=++generation, url=URL.createObjectURL(f), img=new Image();img.src=url;
    try{await img.decode();if(check!==generation||!container.isConnected||owner!==user.role+':'+user.id){URL.revokeObjectURL(url);return;} if(photo)URL.revokeObjectURL(photo);photo=url;refresh();status.textContent='Đã đổi ảnh trong phiên này.';}
    catch {URL.revokeObjectURL(url);status.textContent='Không thể đọc ảnh. Hãy chọn ảnh khác.';}
  };
}
