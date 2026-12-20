import {bindSearchInput,createLiveSearch,matchesSearch,searchSpinner} from '../live-search.js';
import {listPage, listPageControls, attachListPagination} from './patient.js';
import {apiRequest, confirmDialog, escapeHtml, renderSkeleton} from '../api.js';
import {CODE_HINT, setupStudioValidation, validateOptions} from './studio-validation.js';
import {templateBanner} from './template-preview.js';
import {clearDirtyGuard, focusHeadingOrMain, setDirtyGuard} from '../router.js';

const endpoint = '/api/templates/studio';
const statuses = {NHAP:'Bản nháp',DANG_DUNG:'Đang dùng',NGUNG_DUNG:'Ngừng dùng'};
const types = {CHU:'Văn bản',SO:'Số',NGAY:'Ngày',CO_KHONG:'Có / Không',CHON_MOT:'Chọn một',CHON_NHIEU:'Chọn nhiều'};
const templateConfirmations = {
  archive: {title: 'Ngừng dùng mẫu khám?', message: 'Mẫu sẽ chuyển sang trạng thái Ngừng dùng.', confirmLabel: 'Ngừng dùng mẫu', danger: true},
  publish: {title: 'Phát hành mẫu khám?', message: 'Bản nháp sẽ được chuyển sang trạng thái Đang dùng.', confirmLabel: 'Phát hành mẫu'},
  delete: {title: 'Xóa bản nháp?', message: 'Bản nháp và các thay đổi trong bản này sẽ bị xóa.', confirmLabel: 'Xóa bản nháp', danger: true},
};

export async function renderTemplateStudio(root) {
  clearDirtyGuard();
  let selected = null;
  let dirty = false;
  let catalogPage=1;
  // Separate positions per template; discard local form drafts upon a real reload/save.
  const detailPositions = new Map();
  const catalogPageSize=10;
  setDirtyGuard(() => dirty);

  async function request(path, method, body, onError) {
    const response = await apiRequest(path, {method,body});
    if (!response.ok) {
      const alert = root.querySelector('#studio-error');
      const message = onError?.(response) || response.message;
      alert.textContent = message;
      alert.hidden = false;
      return null;
    }
    dirty = false;
    return response.data;
  }

  function submit(formId, path, method, payload, next = load) {
    const form = root.querySelector(`#${formId}`);
    if (!form) return;
    const validation=setupStudioValidation(form);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const alert=root.querySelector('#studio-error');
      alert.hidden=true;
      const button=form.querySelector('button[type="submit"]');
      if (button.disabled || !validation.check()) return;
      button.disabled=true;
      try {
        const data=await request(path,method,payload(new FormData(form)),response=>{
          const code=form.elements.namedItem('code');
          if (response.code===9996 && code) {
            const msg=formId==='studio-new'?'Mã mẫu đã được sử dụng. Hãy chọn mã khác hoặc tạo phiên bản mới từ mẫu cũ.':'Mã đã tồn tại trong mẫu. Hãy chọn mã khác.';
            validation.showError(code,msg);code.focus();return msg;
          }
          return null;
        });
        if (data) await next(data);
      } finally {button.disabled=false;}
    });
  }

  function templateFields(template) {
    return `<label class="tws-name">Tên mẫu <input name="name" maxlength="200" required placeholder="Khám da liễu" value="${escapeHtml(template?.name || '')}" /></label>
      ${template ? '' : `<div class="tws-code"><label>Mã mẫu <input name="code" maxlength="50" autocapitalize="characters" spellcheck="false" required placeholder="KHAM_DA_LIEU" aria-describedby="studio-code-hint" /></label>
        <small id="studio-code-hint" class="muted">${CODE_HINT} Ví dụ: KHAM_DA_LIEU.</small>
        <button type="button" data-suggest-code class="btn btn-outline btn-sm">Gợi ý mã từ tên</button></div>`}
      <label class="tws-description">Mô tả <textarea name="description" maxlength="1000">${escapeHtml(template?.description || '')}</textarea></label>
      <label class="tws-sharing"><input name="shared" type="checkbox" ${template?.shared?'checked':''} /> Chia sẻ mẫu cho cơ sở y tế</label>`;
  }

  function questionFields(question,sectionId) {
    return `${question ? '' : `<label>Mã câu hỏi <input name="code" maxlength="50" autocapitalize="characters" spellcheck="false" placeholder="MUC_DO_NGUA" aria-describedby="studio-qhint-${sectionId}" required /></label>
      <small id="studio-qhint-${sectionId}" class="muted">${CODE_HINT} Ví dụ: MUC_DO_NGUA.</small>
      <label>Loại câu hỏi <select name="type">${Object.entries(types).map(([value,label])=>`<option value="${value}">${label}</option>`).join('')}</select></label>`}
      <label>Nội dung <input name="text" maxlength="1000" required value="${escapeHtml(question?.question_text || '')}" /></label>
      <label><input name="required" type="checkbox" ${question?.is_required==='1'?'checked':''} /> Bắt buộc trả lời</label>
      ${question && !['radio','checkbox'].includes(question.type_question) ? '' : `<label>Lựa chọn, mỗi dòng theo dạng MÃ: Nội dung (1–50 dòng, mã không trùng nhau)
        <textarea name="options" placeholder="LUA_CHON_1: Có">${escapeHtml((question?.options||[]).map(o=>`${o.option_value}: ${o.option_text}`).join('\n'))}</textarea></label>`}`;
  }

  const templatePayload = (data) => ({code:data.get('code')?.trim(),name:data.get('name').trim(),description:data.get('description')?.trim(),shared:data.has('shared')});
  function questionPayload(data, section) {
    const options = data.has('options') ? validateOptions(data.get('options')).options : undefined;
    return {section,code:data.get('code')?.trim(),type:data.get('type'),text:data.get('text').trim(),required:data.has('required'),
      ...(options?.length ? {options} : {})};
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
      root.innerHTML=`<header class="tws-catalog-heading"><span class="tws-kicker">Công cụ bác sĩ</span><h1 class="page-title">Mẫu khám của tôi</h1>
        <p>Tổ chức câu hỏi và xem trước phiếu dùng trong buổi khám.</p></header>${alert}
        <section class="card tws-card tws-catalog"><div class="tws-list-head"><h2 class="card-title">Danh sách mẫu khám</h2>
        <label class="field">Tìm mẫu khám <input id="studio-search" type="search" maxlength="100" autocomplete="off" placeholder="Tên, mã, mô tả, phiên bản hoặc trạng thái"></label></div>
        <div id="studio-list"></div></section><form id="studio-new" class="card tws-card tws-template-form form-stack"><h2 class="card-title">Tạo bản nháp</h2>${templateFields(null)}
        <button type="submit" class="btn btn-primary">Tạo mẫu</button></form>`;
      const out=root.querySelector('#studio-list'),field=root.querySelector('#studio-search');
      const draw=(q)=>{
        const filtered=rows.filter(t=>matchesSearch(q,t.name,t.code,t.description,t.version,t.status,statuses[t.status]));
        const page=listPage(filtered,catalogPage,catalogPageSize);catalogPage=page.current;
        out.innerHTML=`<div class="tws-catalog-items">${page.items.length?page.items.map(t=>`<button type="button" class="tws-catalog-row" data-studio-open="${escapeHtml(t.id)}">
          <strong>${escapeHtml(t.name)}</strong><span>${escapeHtml(t.code)} · v${escapeHtml(t.version)} · ${escapeHtml(statuses[t.status] || t.status)}</span><img class="tws-next" src="/figma-ui/template-next.svg" alt="" width="18" height="18"></button>`).join(''):`<p>${q?'Không tìm thấy mẫu phù hợp.':'Chưa có mẫu khám.'}</p>`}</div>
          ${listPageControls(page,'studio','Phân trang mẫu khám')}`;
        attachListPagination(out,'studio',d=>catalogPage+=d,()=>draw(q));
        out.querySelectorAll('[data-studio-open]').forEach(b=>b.addEventListener('click',async()=>{
          if(dirty&&!await confirmDialog({title:'Bỏ thay đổi chưa lưu?',confirmLabel:'Bỏ thay đổi'}))return;
          selected=Number(b.dataset.studioOpen);await load();
        }));
      };
      const live=createLiveSearch({pending(){out.innerHTML=searchSpinner();},run(q,{isCurrent}){if(isCurrent()&&out.isConnected)draw(q);}});
      bindSearchInput(field,()=>{catalogPage=1;live.schedule(field.value.trim());});
      draw('');
      submit('studio-new',endpoint,'POST',templatePayload,async data=>{selected=data.id;await load();});
    } else {
      const template = response.data;
      const base = `${endpoint}/${selected}`;
      const draft = template.status === 'NHAP';
      if(!detailPositions.has(selected)) detailPositions.set(selected,new Map());
      const positions=detailPositions.get(selected);
      const drafts=new Map();
      function rememberForms() {
        for (const form of root.querySelectorAll('form[id]')) {
          const fields=Array.from(form.elements).filter(e=>e.name).map(e=>[e.name,e.type==='checkbox'?e.checked:e.value]);
          drafts.set(form.id,{fields,open:form.closest('details')?.open});
        }
      }
      function restoreForms() {
        for (const form of root.querySelectorAll('form[id]')) {
          const value=drafts.get(form.id);
          if(!value)continue;
          for(const [name,data] of value.fields){
            const field=form.elements.namedItem(name);
            if(field?.type==='checkbox')field.checked=data;
            else if(field)field.value=data;
          }
          const details=form.closest('details');
          if(details)details.open=value.open;
        }
      }
      function renderDetail() {
        const pagers=[];
        const pageOf=(key,rows,size,label,stateKey=key)=>{
          const page=listPage(rows,positions.get(stateKey),size);
          positions.set(stateKey,page.current);pagers.push([key,stateKey]);
          return {...page,nav:listPageControls(page,key,label)};
        };
        const sections=pageOf('studio-sections',template.sections,4,'Phân trang các phần của mẫu');
        const questions=new Map(sections.items.map(s=>[s,pageOf('studio-qs-'+template.sections.indexOf(s),s.questions,8,'Phân trang câu hỏi: '+s.title,'questions:'+s.section_id)]));
        root.innerHTML = `<div class="back-bar tws-back"><button type="button" class="btn btn-outline" id="studio-back">← Danh sách mẫu</button></div>
          ${templateBanner('Mẫu khám của tôi',template.name,`${template.code} · v${template.version}`,statuses[template.status] || template.status,template.status)}${alert}
          <div class="page-actions tws-actions">
            ${draft ? '<button type="button" class="btn btn-primary" data-studio-action="publish">Phát hành</button><button type="button" class="btn btn-danger-soft" data-studio-action="delete">Xóa bản nháp</button>' :
              `<button type="button" class="btn btn-primary" data-studio-action="version">Tạo phiên bản mới</button>${template.status==='DANG_DUNG'?'<button type="button" class="btn btn-outline" data-studio-action="archive">Ngừng dùng</button>':''}`}
          </div>
          <div class="${draft ? 'tws-draft' : 'tws-sections'}">
          ${draft ? `<form id="studio-metadata" class="card tws-card tws-template-form form-stack"><h2 class="card-title">Thông tin mẫu</h2>${templateFields(template)}<button type="submit" class="btn btn-outline">Lưu thông tin</button></form><div class="tws-draft-sections"><h2 class="tws-draft-title">Phần và câu hỏi</h2>` : ''}
          ${sections.items.map(s=>`<section class="card tws-card tws-section"><h2 class="card-title">${escapeHtml(s.title)}</h2>
            ${draft ? `<form id="studio-section-${s.section_id}" class="form-stack"><label>Tên phần <input required maxlength="200" name="title" value="${escapeHtml(s.title)}" /></label>
              <button type="submit" class="btn btn-outline">Lưu phần</button></form>` : ''}
            <div class="card-list">${questions.get(s).items.map(q=>draft ? `<details class="list-card"><summary>${escapeHtml(q.question_text)}</summary>
              <form id="studio-question-${q.id}" class="form-stack" data-question-type="${escapeHtml(q.type_question)}">${questionFields(q)}<button type="submit" class="btn btn-outline">Lưu câu hỏi</button></form>
              <button type="button" class="btn btn-danger-soft" data-studio-remove="questions/${q.id}">Xóa câu hỏi</button></details>` :
              `<div class="list-card"><strong>${escapeHtml(q.question_text)}</strong>${q.options?.length?`<ul>${q.options.map(o=>`<li>${escapeHtml(o.option_text)}</li>`).join('')}</ul>`:''}</div>`).join('')}</div>
            ${questions.get(s).nav}
            ${draft ? `<details><summary>Thêm câu hỏi</summary><form id="studio-new-question-${s.section_id}" class="form-stack">${questionFields(null,s.section_id)}
              <button type="submit" class="btn btn-outline">Thêm câu hỏi</button></form></details>
              <button type="button" class="btn btn-danger-soft" data-studio-remove="sections/${s.section_id}">Xóa phần</button>` : ''}</section>`).join('')}
          ${!sections.items.length && !draft ? '<p class="tws-empty">Mẫu chưa có phần câu hỏi.</p>' : ''}
          ${!draft ? '</div>' : ''}
          ${sections.nav}
          ${draft ? '<form id="studio-new-section" class="card tws-card form-stack"><label>Tên phần mới <input name="title" maxlength="200" placeholder="Nhập tên phần" required /></label><button type="submit" class="btn btn-primary">Thêm phần</button></form></div></div>' : ''}`;
        restoreForms(); // before validators initialize type-dependent controls
        for(const [key,stateKey] of pagers) attachListPagination(root,key,delta=>{
          rememberForms();
          positions.set(stateKey,positions.get(stateKey)+delta);
        },renderDetail);
        root.querySelectorAll('form').forEach(form=>form.addEventListener('input',()=>{dirty=true;}));
        root.querySelector('#studio-back').addEventListener('click',async()=>{if(!dirty||await confirmDialog({title:'Bỏ thay đổi chưa lưu?',confirmLabel:'Bỏ thay đổi'})){selected=null;await load();}});
        submit('studio-metadata',base,'PUT',templatePayload);
        submit('studio-new-section',`${base}/sections`,'POST',data=>({title:data.get('title').trim()}));
        for (const s of sections.items) {
          submit(`studio-section-${s.section_id}`,`${base}/sections/${s.section_id}`,'PUT',data=>({title:data.get('title').trim()}));
          submit(`studio-new-question-${s.section_id}`,`${base}/questions`,'POST',data=>questionPayload(data,s.section_id));
          for (const q of questions.get(s).items)submit(`studio-question-${q.id}`,`${base}/questions/${q.id}`,'PUT',questionPayload);
        }
        for (const button of root.querySelectorAll('[data-studio-remove], [data-studio-action]'))button.addEventListener('click',async()=>{
          const action = button.dataset.studioAction;
          const remove = button.dataset.studioRemove;
          const confirmation = remove
            ? {title: `${button.textContent.trim()}?`, confirmLabel: button.textContent.trim(), danger: true}
            : templateConfirmations[action];
          if (confirmation && !await confirmDialog({...confirmation, description: template.name, opener: button})) return;
          button.disabled = true;
          const data = await request(remove ? `${base}/${remove}` : action === 'delete' ? base : `${base}/${action}`, remove || action === 'delete' ? 'DELETE' : 'POST', null);
          button.disabled = false;
          if (data) {
            selected = action === 'version' ? data.id : action === 'delete' ? null : selected;
            await load();
          }
        });
      }
      renderDetail();
    }
    if (!selected) root.querySelectorAll('form').forEach(form=>form.addEventListener('input',()=>{dirty=true;}));
    focusHeadingOrMain();
  }

  await load();
}
