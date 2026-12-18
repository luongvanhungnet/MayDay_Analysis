import {apiRequest, confirmDialog, escapeHtml, renderSkeleton} from '../api.js';
import {clearDirtyGuard, focusHeadingOrMain, setDirtyGuard} from '../router.js';

const endpoint = '/api/templates/studio';
const statuses = {NHAP:'Bản nháp',DANG_DUNG:'Đang dùng',NGUNG_DUNG:'Ngừng dùng'};
const types = {CHU:'Văn bản',SO:'Số',NGAY:'Ngày',CO_KHONG:'Có / Không',CHON_MOT:'Chọn một',CHON_NHIEU:'Chọn nhiều'};

export async function renderTemplateStudio(root) {
  clearDirtyGuard();
  let selected = null;
  let dirty = false;
  let catalogPage=1;
  const catalogPageSize=10;
  setDirtyGuard(() => dirty);

  async function request(path, method, body) {
    const response = await apiRequest(path, {method,body});
    if (!response.ok) {
      const alert = root.querySelector('#studio-error');
      alert.textContent = response.message;
      alert.hidden = false;
      return null;
    }
    dirty = false;
    return response.data;
  }

  function submit(formId, path, method, payload, next = load) {
    const form = root.querySelector(`#${formId}`);
    form?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      const data = await request(path, method, payload(new FormData(form)));
      button.disabled = false;
      if (data) await next(data);
    });
  }

  function templateFields(template) {
    return `${template ? '' : '<label>Mã mẫu <input name="code" maxlength="50" pattern="[A-Z][A-Z0-9_]{2,49}" required /></label>'}
      <label>Tên mẫu <input name="name" maxlength="200" required value="${escapeHtml(template?.name || '')}" /></label>
      <label>Mô tả <textarea name="description" maxlength="1000">${escapeHtml(template?.description || '')}</textarea></label>
      <label><input name="shared" type="checkbox" ${template?.shared?'checked':''} /> Chia sẻ mẫu cho cơ sở y tế</label>`;
  }

  function questionFields(question) {
    return `${question ? '' : `<label>Mã câu hỏi <input name="code" maxlength="50" pattern="[A-Z][A-Z0-9_]{2,49}" required /></label>
      <label>Loại câu hỏi <select name="type">${Object.entries(types).map(([value,label])=>`<option value="${value}">${label}</option>`).join('')}</select></label>`}
      <label>Nội dung <input name="text" maxlength="1000" required value="${escapeHtml(question?.question_text || '')}" /></label>
      <label><input name="required" type="checkbox" ${question?.is_required==='1'?'checked':''} /> Bắt buộc trả lời</label>
      ${question && !['radio','checkbox'].includes(question.type_question) ? '' : `<label>Lựa chọn, mỗi dòng theo dạng MÃ: Nội dung
        <textarea name="options" placeholder="CO: Có">${escapeHtml((question?.options||[]).map(o=>`${o.option_value}: ${o.option_text}`).join('\n'))}</textarea></label>`}`;
  }

  const templatePayload = (data) => ({code:data.get('code'),name:data.get('name'),description:data.get('description'),shared:data.has('shared')});
  function questionPayload(data, section) {
    const options = String(data.get('options') || '').split(/\r?\n/).filter(line=>line.trim()).map(line=>{
      const at=line.indexOf(':');
      return {code:at<0?'':line.slice(0,at).trim(),text:at<0?line.trim():line.slice(at+1).trim()};
    });
    return {section,code:data.get('code'),type:data.get('type'),text:data.get('text'),required:data.has('required'),
      ...(options.length ? {options} : {})};
  }

  async function load() {
    root.innerHTML = renderSkeleton('Đang tải mẫu khám...');
    const response = await apiRequest(selected ? `${endpoint}/${selected}` : endpoint);
    if (!response.ok) {
      root.innerHTML = `<div role="alert" class="inline-notice notice-danger">${escapeHtml(response.message)}</div>`;
      return;
    }
    dirty = false;
    const alert = '<div id="studio-error" class="inline-notice notice-danger" role="alert" hidden></div>';
    if (!selected) {
      const rows=Array.isArray(response.data)?response.data:[];
      const totalPages=Math.max(1,Math.ceil(rows.length/catalogPageSize));
      catalogPage=Math.min(catalogPage,totalPages);
      const currentRows=rows.slice((catalogPage-1)*catalogPageSize,catalogPage*catalogPageSize);
      root.innerHTML = `<div class="page-header"><h1 class="page-title">Mẫu khám của tôi</h1></div>${alert}
        <div class="card card-list">${currentRows.length ? currentRows.map(t=>`<div class="list-card">
          <button type="button" class="btn btn-outline" data-studio-open="${escapeHtml(t.id)}">${escapeHtml(t.name)}</button>
          <span>${escapeHtml(t.code)} · v${escapeHtml(t.version)} · ${escapeHtml(statuses[t.status])}</span></div>`).join('') : '<p>Chưa có mẫu khám.</p>'}</div>
        ${totalPages>1?`<nav class="pagination-bar" aria-label="Phân trang mẫu khám">
          <span>Trang ${catalogPage}/${totalPages} · ${rows.length} mẫu</span>
          <button id="studio-prev" type="button" class="btn btn-outline btn-sm" ${catalogPage<=1?'disabled':''}>Trang trước</button>
          <button id="studio-next" type="button" class="btn btn-outline btn-sm" ${catalogPage>=totalPages?'disabled':''}>Trang sau</button>
        </nav>`:''}
        <form id="studio-new" class="card form-stack"><h2 class="card-title">Tạo bản nháp</h2>${templateFields(null)}
          <button type="submit" class="btn btn-primary">Tạo mẫu</button></form>`;
      submit('studio-new',endpoint,'POST',templatePayload,async data=>{selected=data.id;await load();});
      const changePage=async delta=>{
        if(dirty&&!await confirmDialog({title:'Bỏ thay đổi chưa lưu?',confirmLabel:'Bỏ thay đổi'}))return;
        catalogPage+=delta;
        await load();
      };
      root.querySelector('#studio-prev')?.addEventListener('click',()=>changePage(-1));
      root.querySelector('#studio-next')?.addEventListener('click',()=>changePage(1));
      root.querySelectorAll('[data-studio-open]').forEach(button=>button.addEventListener('click',()=>{selected=Number(button.dataset.studioOpen);void load();}));
    } else {
      const template = response.data;
      const base = `${endpoint}/${selected}`;
      const draft = template.status === 'NHAP';
      root.innerHTML = `<div class="back-bar"><button type="button" class="btn btn-outline" id="studio-back">← Danh sách mẫu</button></div>
        <div class="page-header"><h1 class="page-title">${escapeHtml(template.name)}</h1><p>${escapeHtml(template.code)} · v${escapeHtml(template.version)} · ${escapeHtml(statuses[template.status])}</p></div>${alert}
        <div class="page-actions">
          ${draft ? '<button type="button" class="btn btn-primary" data-studio-action="publish">Phát hành</button><button type="button" class="btn btn-danger-soft" data-studio-action="delete">Xóa bản nháp</button>' :
            `<button type="button" class="btn btn-primary" data-studio-action="version">Tạo phiên bản mới</button>${template.status==='DANG_DUNG'?'<button type="button" class="btn btn-outline" data-studio-action="archive">Ngừng dùng</button>':''}`}
        </div>
        ${draft ? `<form id="studio-metadata" class="card form-stack">${templateFields(template)}<button type="submit" class="btn btn-outline">Lưu thông tin</button></form>` : ''}
        ${template.sections.map(s=>`<section class="card"><h2 class="card-title">${escapeHtml(s.title)}</h2>
          ${draft ? `<form id="studio-section-${s.section_id}" class="form-stack"><label>Tên phần <input required name="title" value="${escapeHtml(s.title)}" /></label>
            <button type="submit" class="btn btn-outline">Lưu phần</button></form>` : ''}
          <div class="card-list">${s.questions.map(q=>draft ? `<details class="list-card"><summary>${escapeHtml(q.question_text)}</summary>
            <form id="studio-question-${q.id}" class="form-stack">${questionFields(q)}<button type="submit" class="btn btn-outline">Lưu câu hỏi</button></form>
            <button type="button" class="btn btn-danger-soft" data-studio-remove="questions/${q.id}">Xóa câu hỏi</button></details>` :
            `<div class="list-card"><strong>${escapeHtml(q.question_text)}</strong>${q.options.length?`<ul>${q.options.map(o=>`<li>${escapeHtml(o.option_text)}</li>`).join('')}</ul>`:''}</div>`).join('')}</div>
          ${draft ? `<details><summary>Thêm câu hỏi</summary><form id="studio-new-question-${s.section_id}" class="form-stack">${questionFields(null)}
            <button type="submit" class="btn btn-outline">Thêm câu hỏi</button></form></details>
            <button type="button" class="btn btn-danger-soft" data-studio-remove="sections/${s.section_id}">Xóa phần</button>` : ''}</section>`).join('')}
        ${draft ? '<form id="studio-new-section" class="card form-stack"><label>Tên phần mới <input name="title" required /></label><button type="submit" class="btn btn-outline">Thêm phần</button></form>' : ''}`;
      root.querySelector('#studio-back').addEventListener('click',async()=>{if(!dirty||await confirmDialog({title:'Bỏ thay đổi chưa lưu?',confirmLabel:'Bỏ thay đổi'})){selected=null;await load();}});
      submit('studio-metadata',base,'PUT',templatePayload);
      submit('studio-new-section',`${base}/sections`,'POST',data=>({title:data.get('title')}));
      for (const s of template.sections) {
        submit(`studio-section-${s.section_id}`,`${base}/sections/${s.section_id}`,'PUT',data=>({title:data.get('title')}));
        submit(`studio-new-question-${s.section_id}`,`${base}/questions`,'POST',data=>questionPayload(data,s.section_id));
        for (const q of s.questions)submit(`studio-question-${q.id}`,`${base}/questions/${q.id}`,'PUT',questionPayload);
      }
      for (const button of root.querySelectorAll('[data-studio-remove], [data-studio-action]'))button.addEventListener('click',async()=>{
        const action = button.dataset.studioAction;
        const remove = button.dataset.studioRemove;
        if ((remove || action === 'delete' || action === 'archive' || action === 'publish') &&
            !await confirmDialog({title:`Xác nhận ${button.textContent.trim().toLowerCase()}`,confirmLabel:'Xác nhận'}))return;
        button.disabled = true;
        const data = await request(remove ? `${base}/${remove}` : action === 'delete' ? base : `${base}/${action}`, remove || action === 'delete' ? 'DELETE' : 'POST', null);
        button.disabled = false;
        if (data) {
          selected = action === 'version' ? data.id : action === 'delete' ? null : selected;
          await load();
        }
      });
    }
    root.querySelectorAll('form').forEach(form=>form.addEventListener('input',()=>{dirty=true;}));
    focusHeadingOrMain();
  }

  await load();
}
