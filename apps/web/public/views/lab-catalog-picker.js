import {bindSearchInput,createLiveSearch,searchSpinner} from '../live-search.js';
import { escapeHtml } from '../api.js';

// Search terms never become test identities. The code must come from one explicit
// choice, checked against the current record-scoped catalog again before sending.
const plain = text => String(text ?? '').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/đ/g,'d').trim();
export const usableCatalog = rows => (Array.isArray(rows) ? rows : []).filter(x => typeof x?.code === 'string' && x.code.trim() && typeof x.name === 'string' && x.name.trim());
const matches = (item,query) => plain(query).split(/\s+/).every(word => plain(item.code+' '+item.name).includes(word));
const label = item => item.name + ' · ' + item.code;
const options = (items, code) => '<option value="">Chọn một xét nghiệm…</option>' + items.map(x =>
  `<option value="${escapeHtml(x.code)}"${x.code === code ? ' selected' : ''}>${escapeHtml(label(x))}</option>`).join('');

export function labPickerMarkup(catalog, item, i) {
  const available = catalog.filter(x => matches(x,item.query));
  return `<div class="lab-catalog-fields"><div class="field"><label for="lab-name-${i}">Tìm xét nghiệm</label>
    <input type="search" id="lab-name-${i}" placeholder="Tìm theo tên hoặc mã" value="${escapeHtml(item.query || '')}" aria-controls="lab-choice-${i}" aria-describedby="lab-help-${i}" />
    <small class="muted" id="lab-help-${i}">Gõ để lọc, rồi chọn một mục ở ô Chọn xét nghiệm.</small></div>
    <div class="field"><label for="lab-choice-${i}">Chọn xét nghiệm từ danh mục <span class="req-mark">*</span></label>
    <select id="lab-choice-${i}" aria-describedby="lab-status-${i}" required ${available.length ? '' : 'disabled'}>${options(available,item.test_code)}</select>
    <small class="muted" id="lab-status-${i}" role="status">${available.length ? available.length + ' xét nghiệm phù hợp.' : 'Không có kết quả. Hãy đổi từ khóa.'}</small></div></div>`;
}

export function bindLabPicker(root, catalog, item, i, changed) {
  const search = root.querySelector('#lab-name-'+i);
  const select = root.querySelector('#lab-choice-'+i);
  const status = root.querySelector('#lab-status-'+i);
  const live=createLiveSearch({
    delay:120,
    pending(){
      item.test_code='';
      select.innerHTML=options([],'');
      select.disabled=true;
      select.setAttribute('aria-busy','true');
      status.innerHTML=searchSpinner();
      changed();
    },
    run(query,{isCurrent}){
      if(!isCurrent() || !select.isConnected) return;
      const available=catalog.filter(x=>matches(x,query));
      select.innerHTML=options(available,'');
      select.disabled=!available.length;
      select.removeAttribute('aria-busy');
      status.textContent=available.length ? available.length+' xét nghiệm phù hợp.' : 'Không có kết quả. Hãy đổi từ khóa.';
    },
  });
  bindSearchInput(search,query=>{item.query=query;void live.schedule(query);});
  select.addEventListener('change', () => {
    const selected = catalog.find(x => x.code === select.value);
    item.test_code = selected?.code || '';
    status.textContent = selected ? 'Đã chọn: '+label(selected) : 'Chưa chọn xét nghiệm.';
    select.removeAttribute('aria-invalid');
    changed();
  });
}

export function catalogIssue(items, catalog) {
  const seen = new Set();
  for (const [i,item] of items.entries()) {
    if (!catalog.some(x => x.code === item.test_code)) return {i, message:`Dòng #${i+1}: hãy chọn xét nghiệm từ danh mục. Nội dung tìm kiếm không phải là chỉ định.`};
    if (seen.has(item.test_code)) return {i, message:`Dòng #${i+1}: xét nghiệm này đã được chọn ở dòng trước. Hãy chọn xét nghiệm khác hoặc xóa dòng trùng.`};
    seen.add(item.test_code);
  }
  return null;
}
