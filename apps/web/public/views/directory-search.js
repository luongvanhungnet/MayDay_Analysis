import {bindSearchInput,createLiveSearch,matchesSearch,searchSpinner} from '../live-search.js';
import {escapeHtml} from '../api.js';
import {bindSearchFold,searchFoldPanel} from '../search-fold.js';
import {adminSortField,sortDirectoryRows} from './admin-controls.js';
import {listPage,listPageControls,attachListPagination} from './patient.js';

// Only read authorized directory data. Searching never alters a selected record or a form draft.
export function directoryFilter(root,{foldId,label,children,read,pick,state,onOrderChange}) {
  const wrap=document.createElement('div');
  wrap.className='admin-directory-search';
  const fieldMarkup=`<label class="field">Tìm trong danh mục <input type="search" autocomplete="off" maxlength="100" aria-label="${escapeHtml(label)}" placeholder="${escapeHtml(label)}" value="${escapeHtml(state.keyword||'')}"></label>
    <div class="admin-filter-actions">${adminSortField(foldId+'-sort',state.sort||'')}
      <button type="button" class="btn btn-outline btn-sm" id="${foldId}-reset">Xóa bộ lọc</button>
    </div>`;
  wrap.innerHTML=`${searchFoldPanel(foldId,fieldMarkup,!!state.open)}<div class="card" data-search-results hidden></div>`;
  children[0].before(wrap);
  bindSearchFold(root,foldId,{onToggle:open=>{state.open=open;}});
  const field=wrap.querySelector('input'), order=wrap.querySelector('select'),out=wrap.querySelector('[data-search-results]');
  let page=1,rows=null,hits=[];
  function show(){
    const part=listPage(hits,page,8);page=part.current;
    out.innerHTML=`<p role="status">${hits.length ? hits.length+' kết quả' : 'Không tìm thấy kết quả.'}</p>
      <div class="card-list">${part.items.map((r,i)=>`<div class="list-card"><button class="btn btn-outline btn-sm" type="button" data-result="${i}">${escapeHtml(r.title)}</button><div class="muted">${escapeHtml(r.subtitle)}</div></div>`).join('')}</div>
      ${listPageControls(part,'dir-results','Phân trang tìm kiếm')}`;
    attachListPagination(out,'dir-results',d=>page+=d,show);
    out.querySelectorAll('[data-result]').forEach(b=>b.addEventListener('click',()=>{
      state.keyword='';state.open=false;
      pick(part.items[Number(b.dataset.result)]);
    }));
  }
  const live=createLiveSearch({
    pending(q){children.forEach(el=>{el.hidden=!!q; if(q)el.style.display='none';else el.style.removeProperty('display');});out.hidden=!q;out.innerHTML=q?searchSpinner():'';},
    async run(q,{signal,isCurrent}){
      if(!q||!field.isConnected)return;
      try {
        const incoming=rows||await read(signal);
        if(!isCurrent()||!field.isConnected)return;
        rows=incoming;
        hits=sortDirectoryRows(rows.filter(r=>matchesSearch(q,r.title,r.subtitle,...(r.keys||[]))),state.sort,r=>r.title,r=>r.id??r.keys?.[0]??r.subtitle);
        page=1;show();
      }catch{
        if(!isCurrent()||!field.isConnected)return;
        out.innerHTML='<p role="alert">Chưa tải được danh mục.</p><button class="btn btn-outline btn-sm" type="button">Thử lại</button>';
        out.querySelector('button').onclick=()=>live.schedule(field.value.trim(),{immediate:true});
      }
    }
  });
  const changed=()=>{state.keyword=field.value;live.schedule(field.value.trim());};
  bindSearchInput(field,changed);
  order.addEventListener('change',()=>{state.sort=order.value;onOrderChange('#'+foldId+'-sort');});
  wrap.querySelector('#'+foldId+'-reset').onclick=()=>{
    state.keyword='';state.sort='';live.cancel();onOrderChange('#'+foldId+'-reset');
  };
  if(state.keyword?.trim())live.schedule(state.keyword.trim());
}
