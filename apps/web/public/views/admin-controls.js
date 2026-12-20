import {escapeHtml,openDialog} from '../api.js';
import {bindSearchInput} from '../live-search.js';

// Local strokes render in HTML without a remote icon font, SVG file or image fetch.
export function adminIcon(key,size=20) {
  const strokes={
    search:'<circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/>',
    arrow:'<path d="m9 5 7 7-7 7"/>',
    check:'<path d="m4 12 5 5 11-11"/>',
    accounts:'<circle cx="9" cy="8" r="3.2"/><path d="M2.5 21v-3a6.5 6.5 0 0 1 13 0v3m1-16a3.5 3.5 0 0 1 0 7m1 2a5.5 5.5 0 0 1 4 5.3V21"/>',
    facilities:'<path d="M4 21V7h6V3h10v18zM8 11h1m-1 4h1m6-8h2m-2 4h2m-2 4h2"/>',
    departments:'<path d="M9 3h6v5H9zM3 16h6v5H3zm12 0h6v5h-6zM12 8v4m-6 4v-4h12v4"/>',
    contact:'<path d="M4 5h16v14H4zM4 6l8 6 8-6"/>',
    templates:'<path d="M5 3h10l4 5v13H5zM14 3v6h5M8 13h8m-8 4h6"/>'
  };
  return '<svg class="admin-vector" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+(strokes[key]||strokes.templates)+'</svg>';
}
const names = new Intl.Collator('vi', {numeric:true, sensitivity:'base'});
export function sortDirectoryRows(rows, sort, label, key=row=>row.id) {
  if(sort!=='name_asc' && sort!=='name_desc') return rows;
  return [...rows].sort((a,b)=>(sort==='name_desc'?-1:1)*names.compare(label(a)??'',label(b)??'') ||
    names.compare(String(key(a)??''),String(key(b)??'')));
}

export function adminSortField(id, value, {defaultLabel='Mặc định', dates=[]}={}) {
  const options=[['',defaultLabel],['name_asc','Tên A–Z'],['name_desc','Tên Z–A'],...dates];
  return `<label class="field" for="${escapeHtml(id)}">Sắp xếp
    <select id="${escapeHtml(id)}">${options.map(([key,label])=>`<option value="${escapeHtml(key)}"${value===key?' selected':''}>${escapeHtml(label)}</option>`).join('')}</select></label>`;
}

export const catalogSearchButton=(id,label)=>'<button type="button" id="'+id+'" class="icon-btn admin-catalog-search" aria-haspopup="dialog" title="'+escapeHtml(label)+'" aria-label="'+escapeHtml(label)+'">'+adminIcon('search')+'</button>';
export function openCatalogSearch(opener,{id,label,value='',sort='',sortOptions,change,count}) {
  openDialog({title:label,opener,size:'compact',initialFocus:'#'+id,dismissOnBackdrop:true,
    bodyHtml:`<label class="field">Tên, mã, mô tả hoặc trạng thái<input type="search" id="${escapeHtml(id)}" maxlength="100" autocomplete="off" value="${escapeHtml(value)}"></label>
      <div class="admin-filter-actions">${adminSortField(id+'-sort',sort,sortOptions)}
        <button type="button" class="btn btn-outline btn-sm" id="${escapeHtml(id)}-reset">Xóa bộ lọc</button>
      </div><p id="catalog-match-count" role="status" aria-live="polite"></p>`,
    footerButtons:[{label:'Xem kết quả',variant:'btn-primary'}],onMount:dlg=>{
      const field=dlg.querySelector('input'),order=dlg.querySelector('select'),status=dlg.querySelector('#catalog-match-count');
      const update=(immediate=false)=>{status.textContent='Đang tìm…';change(field.value,order.value,{immediate});};
      status.textContent=count();
      bindSearchInput(field,()=>update());
      order.addEventListener('change',()=>update(true));
      dlg.querySelector('#'+CSS.escape(id)+'-reset').onclick=()=>{
        field.value='';order.value='';
        field.dispatchEvent(new Event('live-search-reset'));
        update(true);field.focus();
      };
      field.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();dlg.querySelector('[data-dlg-close]').click();}});
    }});
}
