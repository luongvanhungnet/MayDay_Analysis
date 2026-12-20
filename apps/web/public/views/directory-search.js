import {bindSearchInput,createLiveSearch,matchesSearch,searchSpinner} from '../live-search.js';
import {escapeHtml} from '../api.js';
import {listPage,listPageControls,attachListPagination} from './patient.js';

// Only read authorized directory data. Searching never alters a selected record or a form draft.
export function directoryFilter(root,{label,children,read,pick}) {
  const wrap=document.createElement('div');
  wrap.className='card';
  wrap.innerHTML=`<label class="field">Tìm trong danh mục <input type="search" autocomplete="off" maxlength="100" aria-label="${escapeHtml(label)}" placeholder="${escapeHtml(label)}"></label><div data-search-results></div>`;
  children[0].before(wrap);
  const field=wrap.querySelector('input'),out=wrap.querySelector('[data-search-results]');
  let page=1,rows=null,hits=[];
  function show(){
    const part=listPage(hits,page,8);page=part.current;
    out.innerHTML=`<p role="status">${hits.length ? hits.length+' kết quả' : 'Không tìm thấy kết quả.'}</p>
      <div class="card-list">${part.items.map((r,i)=>`<div class="list-card"><button class="btn btn-outline btn-sm" type="button" data-result="${i}">${escapeHtml(r.title)}</button><div class="muted">${escapeHtml(r.subtitle)}</div></div>`).join('')}</div>
      ${listPageControls(part,'dir-results','Phân trang tìm kiếm')}`;
    attachListPagination(out,'dir-results',d=>page+=d,show);
    out.querySelectorAll('[data-result]').forEach(b=>b.addEventListener('click',()=>pick(part.items[Number(b.dataset.result)])));
  }
  const live=createLiveSearch({
    pending(q){children.forEach(el=>{el.hidden=!!q; if(q)el.style.display='none';else el.style.removeProperty('display');});out.innerHTML=q?searchSpinner():'';},
    async run(q,{signal,isCurrent}){
      if(!q||!field.isConnected)return;
      try {
        const incoming=rows||await read(signal);
        if(!isCurrent()||!field.isConnected)return;
        rows=incoming;hits=rows.filter(r=>matchesSearch(q,r.title,r.subtitle,...(r.keys||[])));page=1;show();
      }catch{
        if(!isCurrent()||!field.isConnected)return;
        out.innerHTML='<p role="alert">Chưa tải được danh mục.</p><button class="btn btn-outline btn-sm" type="button">Thử lại</button>';
        out.querySelector('button').onclick=()=>live.schedule(field.value.trim(),{immediate:true});
      }
    }
  });
  const changed=()=>live.schedule(field.value.trim());
  bindSearchInput(field,changed);
}
