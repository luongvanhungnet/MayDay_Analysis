import { publicContact } from './site-contact.js';
import { escapeHtml } from './api.js';
import {bindSearchInput,createLiveSearch,matchesSearch,searchSpinner} from './live-search.js';
import { icon } from './ui-kit.js';

const el = id => document.getElementById(id);
let current = null, navItems = [], gotoPath, owner = '', photo = '', generation = 0;
let compact = false, reduceMotion = false, toolSearch;
function initials(name) { return String(name || '').trim().split(/\s+/u).filter(Boolean).slice(-2).map(w=>[...w][0]).join('').toLocaleUpperCase('vi') || '•'; }
export function avatar(user) {
  return photo && owner === user?.role + ':' + user?.id ?
    '<span class="md-avatar"><img src="'+escapeHtml(photo)+'" alt=""></span>' :
    '<span class="md-avatar" aria-hidden="true">'+escapeHtml(initials(user?.name))+'</span>';
}
function dropPhoto() { if (photo) URL.revokeObjectURL(photo); photo=''; generation++; }
function clearSearch(){ toolSearch?.cancel();el('md-results').removeAttribute('aria-busy'); el('md-results').hidden=true; el('md-results').replaceChildren(); el('md-query').value='';el('md-query').dispatchEvent(new Event('live-search-reset')); }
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
  function resultsList() {
    if(!current) return;
    const q=field.value.trim();
    const hits=navItems.filter(it=>matchesSearch(q,it.label));
    results.removeAttribute('aria-busy');
    results.replaceChildren();
    const title=document.createElement('strong'); title.textContent=q?'Kết quả tìm công cụ':'Công cụ trong không gian này'; results.append(title);
    for(const hit of hits){const b=document.createElement('button');b.type='button';b.textContent=hit.label;b.addEventListener('click',()=>{ clearSearch();gotoPath(hit.path); });results.append(b);}
    if(!hits.length){const p=document.createElement('p');p.textContent='Không tìm thấy công cụ phù hợp.';results.append(p);}
    results.hidden=false;
  }
  toolSearch=createLiveSearch({
    delay:100,
    pending(){if(current){results.innerHTML=searchSpinner();results.hidden=false;results.setAttribute('aria-busy','true');}},
    run(_,{isCurrent}){if(isCurrent() && document.activeElement===field)resultsList();},
  });
  field.addEventListener('focus',resultsList);
  bindSearchInput(field,value=>void toolSearch.schedule(value));
  field.addEventListener('keydown',e=>{ if(e.isComposing||e.keyCode===229)return; if(e.key==='ArrowDown'){e.preventDefault();results.querySelector('button')?.focus();} if(e.key==='Enter'){e.preventDefault();results.querySelector('button')?.click();} });
  document.addEventListener('keydown',e=>{
    if(e.defaultPrevented || !current || dialog.open || document.querySelector('#dialog-root:not([hidden])') || el('app-header').inert) return;
    if(e.key==='/' && !e.ctrlKey&&!e.metaKey&&!e.altKey && !e.target.closest('input,textarea,select,[contenteditable]')){e.preventDefault();field.focus();}
    if(e.key==='Escape'&&!results.hidden){field.focus();clearSearch();}
  });
  const tools=field.closest('.md-tools'); tools.addEventListener('focusout',e=>{if(!tools.contains(e.relatedTarget))clearSearch();});
  document.addEventListener('pointerdown',e=>{if(!tools.contains(e.target)) clearSearch();});
  el('md-dialog-close').onclick=()=>dialog.close();
  el('md-support').onclick=()=>{
    el('md-dialog-title').textContent='Trung tâm trợ giúp';
    el('md-dialog-body').innerHTML='<p>Hướng dẫn sử dụng cổng DrMayDay.</p><details open><summary>Làm sao tìm đúng công cụ?</summary><p>Sau khi đăng nhập, nhập tên chức năng vào thanh tìm kiếm đầu trang. Chỉ công cụ dành cho vai trò của bạn được hiển thị.</p></details><details><summary>Khi nào cần đồng bộ?</summary><p>Lưu nội dung đang nhập trước. Chọn Đồng bộ khi cần kiểm tra thay đổi mới từ cơ sở.</p></details><details><summary>Ai hỗ trợ tài khoản của tôi?</summary><p>Liên hệ bộ phận tiếp nhận tại cơ sở đăng ký khám. Không cung cấp mật khẩu hoặc mã xác thực.</p></details>';
    dialog.showModal();
  };
  el('md-settings').onclick=()=>{
    if(!current)return;
    el('md-dialog-title').textContent='Cài đặt giao diện';
    el('md-dialog-body').innerHTML='<p>Tùy chọn chỉ áp dụng trong phiên này.</p><label><input type="checkbox" id="md-compact"> Thu gọn khoảng cách trên danh sách</label><label><input type="checkbox" id="md-motion"> Giảm chuyển động giao diện</label>';
    el('md-compact').checked=compact;el('md-motion').checked=reduceMotion;
    el('md-compact').onchange=e=>{compact=e.target.checked;document.body.classList.toggle('md-compact',compact);};
    el('md-motion').onchange=e=>{reduceMotion=e.target.checked;document.body.classList.toggle('md-no-motion',reduceMotion);};
    dialog.showModal();
  };
}
export function syncShell(user,items=[]) {
  const key=user?user.role+':'+user.id:'';
  if(owner!==key){ dropPhoto();compact=false;reduceMotion=false; document.body.classList.remove('md-compact','md-no-motion');if(el('md-dialog').open)el('md-dialog').close(); }
  owner=key;current=user;navItems=items;clearSearch();
  const btn=el('btn-header-profile'), identity=el('md-account-identity');
  if(!user){btn.replaceChildren();identity.replaceChildren();return;}
  btn.innerHTML=avatar(user)+'<span class="md-avatar-caret" aria-hidden="true">⌄</span>'+
    '<span class="admin-sidebar-profile"><strong>'+escapeHtml(user.name)+'</strong><small>'+escapeHtml(({patient:'Cổng bệnh nhân',doctor:'Không gian bác sĩ',nurse:'Không gian điều dưỡng',admin:'Không gian quản trị'})[user.role] || user.roleLabel)+'</small></span><img class="admin-sidebar-chevron" src="/figma-ui/admin-profile-chevron.svg" width="14" height="14" alt="">';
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
