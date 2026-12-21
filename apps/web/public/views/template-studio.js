import {bindSearchInput,createLiveSearch,matchesSearch,searchSpinner} from '../live-search.js';
import {listPage, listPageControls, attachListPagination} from './patient.js';
import {sortDirectoryRows} from './admin-controls.js';
import {bindTemplateTabs, statusPill, templateCatalogCard, templateTabs, tplIcon} from './admin-templates.js';
import {apiRequest, openDialog,confirmDialog, escapeHtml, renderSkeleton, showToast} from '../api.js';
import {CODE_HINT, setupStudioValidation, validateOptions} from './studio-validation.js';
import {previewField, previewVisible, savePreviewInput} from './template-preview.js';
import {bindQuizOptionRows, quizAnswer} from './quiz-builder.js';
import {clearDirtyGuard, focusHeadingOrMain, setDirtyGuard} from '../router.js';

const endpoint = '/api/templates/studio';
const statuses = {NHAP:'Bản nháp',DANG_DUNG:'Đang dùng',NGUNG_DUNG:'Ngừng dùng'};
const types = {CHU:'Văn bản',SO:'Số',NGAY:'Ngày',CO_KHONG:'Có / Không',CHON_MOT:'Chọn một',CHON_NHIEU:'Chọn nhiều'};
const questionTypeLabels = {text:types.CHU,number:types.SO,date:types.NGAY,boolean:types.CO_KHONG,radio:types.CHON_MOT,checkbox:types.CHON_NHIEU};
const SECTIONS_PER_PAGE = 4;
const QUESTIONS_PER_PAGE = 8;
const templateConfirmations = {
  archive: {title: 'Ngừng dùng mẫu khám?', message: 'Mẫu sẽ chuyển sang trạng thái Ngừng dùng.', confirmLabel: 'Ngừng dùng mẫu', danger: true},
  publish: {title: 'Phát hành mẫu khám?', message: 'Bản nháp sẽ được chuyển sang trạng thái Đang dùng.', confirmLabel: 'Phát hành mẫu'},
  delete: {title: 'Xóa bản nháp?', message: 'Bản nháp và các thay đổi trong bản này sẽ bị xóa.', confirmLabel: 'Xóa bản nháp', danger: true},
};

  function templateFields(template) {
    return `<label class="tws-name">Tên mẫu <input name="name" maxlength="200" required placeholder="Khám da liễu" value="${escapeHtml(template?.name || '')}" /></label>
      ${template ? '' : `<div class="tws-code"><label>Mã mẫu <input name="code" maxlength="50" autocapitalize="characters" spellcheck="false" required placeholder="KHAM_DA_LIEU" aria-describedby="studio-code-hint" /></label>
        <small id="studio-code-hint" class="muted">${CODE_HINT} Ví dụ: KHAM_DA_LIEU.</small>
        <button type="button" data-suggest-code class="btn btn-outline btn-sm">Gợi ý mã từ tên</button></div>`}
      <label class="tws-description">Mô tả <textarea name="description" maxlength="1000">${escapeHtml(template?.description || '')}</textarea></label>
      <label class="tws-sharing"><input name="shared" type="checkbox" ${template?.shared?'checked':''} /> Chia sẻ mẫu cho cơ sở y tế</label>`;
  }

export function openStudioCreate(opener,created,stash={}) {
  openDialog({title:'Tạo mẫu khám',opener,size:'lg',initialFocus:'[name=name]',
    bodyHtml:`<form id="studio-new" class="tws-template-form form-stack"><div id="studio-create-error" role="alert" class="inline-notice notice-danger" hidden></div>${templateFields(null)}
      <button type="submit" class="btn btn-primary">Tạo mẫu</button></form>`,
    onMount:(dlg,{close})=>{
      const form=dlg.querySelector('#studio-new'), validation=setupStudioValidation(form), alert=form.querySelector('[role=alert]');
      for(const el of form.elements)if(el.name && Object.hasOwn(stash,el.name)){
        if(el.type==='checkbox')el.checked=stash[el.name];else el.value=stash[el.name];
      }
      form.oninput=()=>{for (const el of form.elements)if(el.name)stash[el.name]=el.type==='checkbox'?el.checked:el.value;};
      form.onsubmit=async e=>{
        e.preventDefault();if(!validation.check())return;
        const btn=form.querySelector('[type=submit]');if(btn.disabled)return;btn.disabled=true;alert.hidden=true;
        const f=new FormData(form), res=await apiRequest(endpoint,{method:'POST',body:{name:f.get('name').trim(),code:f.get('code').trim(),description:f.get('description').trim(),shared:f.has('shared')}});
        if(!form.isConnected)return;
        if(!res.ok){
          btn.disabled=false;
          const note=res.code===9996?'Mã mẫu đã được sử dụng. Hãy chọn mã khác.':res.message;
          if(res.code===9996){validation.showError(form.elements.code,note);form.elements.code.focus();}
          if(res.code!==9996){alert.textContent=note;alert.hidden=false;}return;
        }
        Object.keys(stash).forEach(key=>delete stash[key]);close();await created(res.data);
      };
    }
  });
}

export async function renderTemplateStudio(root,{startId=null,back=null}={}) {
  clearDirtyGuard();
  let selected = startId;
  const draftStash={};
  let keyword='', catalogSort='', catalogStatus='', catalogOwner='';
  let dirty = false;
  let catalogPage=1;
  const detailPositions = new Map();
  const newEditor = () => ({tab:'structure', sectionId:null, previewIndex:null, addingSection:false, forms:new Map(), unsaved:new Set(), answers:new Map()});
  let editor = newEditor();
  const catalogPageSize=10;
  setDirtyGuard(() => dirty);

  async function request(path, method, body, onError) {
    const marker=root.firstElementChild;
    const response = await apiRequest(path, {method,body});
    if(!marker?.isConnected||root.firstElementChild!==marker)return null;
    if (!response.ok) {
      const alert = root.querySelector('#studio-error');
      const message = onError?.(response) || response.message;
      alert.textContent = message;
      alert.hidden = false;
      return null;
    }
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
        const data=await request(path,method,payload(new FormData(form),form),response=>{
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

  function questionFields(question) {
    const type=question?.type_question;
    return `<div class="quiz-fields">
      <label>Nội dung câu hỏi <textarea name="text" rows="2" maxlength="1000" placeholder="VD: Bạn có bị ngứa không?" required>${escapeHtml(question?.question_text || '')}</textarea></label>
      ${question ? `<div class="quiz-fixed-type"><span>Kiểu trả lời</span><span class="tw-type">${tplIcon(type,16)} ${escapeHtml(questionTypeLabels[type] || type)}</span></div>` :
        `<label>Kiểu trả lời <select name="type">${Object.entries(types).map(([value,label])=>`<option value="${value}" ${value==='CHON_MOT'?'selected':''}>${label}</option>`).join('')}</select></label>`}</div>
      <div data-quiz-answer-hint></div>
      ${question && !['radio','checkbox'].includes(type) ? '' : `<fieldset class="qe-block" data-quiz-options><legend>Các đáp án cho sẵn</legend>
        <ol class="qe-opt-list"></ol>
        <textarea name="options" hidden aria-hidden="true" tabindex="-1">${escapeHtml((question?.options||[]).map(o=>`${o.option_value}: ${o.option_text}`).join('\n'))}</textarea>
        <div class="quiz-option-footer"><button type="button" class="btn btn-outline btn-sm" data-quiz-add-option>${tplIcon('plus',15)} Thêm đáp án</button>
          <label class="tws-sharing"><input type="checkbox" data-quiz-codes> Hiện mã đáp án</label></div></fieldset>`}`;
  }

  const templatePayload = (data) => ({code:data.get('code')?.trim(),name:data.get('name').trim(),description:data.get('description')?.trim(),shared:data.has('shared')});
  function questionPayload(data, form, section) {
    const changedOptions=data.has('type') || form.elements.namedItem('options')?.defaultValue!==data.get('options');
    const options = data.has('options') && changedOptions ? validateOptions(data.get('options')).options : undefined;
    return {section,type:data.get('type'),text:data.get('text').trim(),required:data.has('required'),
      ...(options?.length ? {options} : {})};
  }

  async function load() {
    root.innerHTML = renderSkeleton('Đang tải mẫu khám...');
    const marker=root.firstElementChild;
    const response = await apiRequest(selected ? `${endpoint}/${selected}` : endpoint);
    if(!marker?.isConnected||root.firstElementChild!==marker)return;
    if (!response.ok) {
      root.innerHTML = `<div role="alert" class="inline-notice notice-danger">${escapeHtml(response.message)}</div>`;
      return;
    }
    const alert = '<div id="studio-error" class="inline-notice notice-danger" role="alert" hidden></div>';
    if (!selected) {
      const rows=Array.isArray(response.data)?response.data:[];
      root.innerHTML=`<div class="page-header admin-workspace-title">
        <div class="page-header-left"><h1 class="page-title">Mẫu khám</h1>
          <p class="page-subtitle">Soạn mẫu của bạn và tra cứu mẫu được chia sẻ cho cơ sở y tế.</p></div>
        <div class="page-actions"><button type="button" class="btn btn-primary btn-sm" id="studio-open-create" aria-haspopup="dialog">${tplIcon('plus',16)} Tạo mẫu khám</button></div></div>${alert}
        <section class="card tpc-card" aria-label="Danh sách mẫu khám">
          <div class="tpc-toolbar">
            <form id="studio-search-form" class="acc-search tpc-search" role="search" aria-label="Tìm mẫu khám">
              <div class="acc-search-box"><span class="acc-search-glyph">${tplIcon('search',17)}</span>
                <input id="studio-search" type="search" maxlength="100" autocomplete="off" aria-label="Tìm theo tên, mã hoặc mô tả mẫu" placeholder="Tìm theo tên, mã hoặc mô tả mẫu" value="${escapeHtml(keyword)}">
                <button id="studio-search-clear" class="tpc-clear" type="button" aria-label="Xóa từ khóa" ${keyword?'':'hidden'}>${tplIcon('close',14)}</button>
              </div></form>
            <label class="tpc-sort">Sắp xếp <select id="studio-sort">
              ${[['','Mẫu tạo mới nhất'],['name_asc','Tên A → Z'],['name_desc','Tên Z → A']].map(([value,label])=>`<option value="${value}" ${catalogSort===value?'selected':''}>${label}</option>`).join('')}
            </select></label>
          </div>
          <div class="tpc-filters">
            <div class="ar-seg" id="studio-status" role="group" aria-label="Lọc theo trạng thái"></div>
            <div class="ar-seg" id="studio-owner" role="group" aria-label="Phạm vi mẫu">
              ${[['','Tất cả nguồn'],['own','Mẫu của tôi'],['shared','Mẫu chia sẻ']].map(([value,label])=>`<button type="button" data-owner="${value}" aria-pressed="${catalogOwner===value}">${label}</button>`).join('')}
            </div>
          </div><div id="studio-list" aria-live="polite"></div>
        </section>`;
      const out=root.querySelector('#studio-list'), status=root.querySelector('#studio-status');
      const input=root.querySelector('#studio-search'), clear=root.querySelector('#studio-search-clear');
      const draw=()=>{
        const scoped=rows.filter(t=>(!catalogOwner || (t.can_edit===true)===(catalogOwner==='own')) &&
          matchesSearch(keyword,t.name,t.code,t.description,t.version,t.status,statuses[t.status]));
        status.querySelectorAll('[data-status]').forEach(button=>{
          const key=button.dataset.status;
          button.setAttribute('aria-pressed',String(key===catalogStatus));
          button.querySelector('span').textContent=scoped.filter(t=>!key||t.status===key).length;
        });
        const filtered=sortDirectoryRows(scoped.filter(t=>!catalogStatus||t.status===catalogStatus),catalogSort,t=>t.name);
        const page=listPage(filtered,catalogPage,catalogPageSize);catalogPage=page.current;
        out.innerHTML=page.items.length
          ? `<ul class="tpc-grid" role="list">${page.items.map(t=>templateCatalogCard({...t,code_template:t.code},{studio:true})).join('')}</ul>
            ${listPageControls(page,'studio','Phân trang mẫu khám')}`
          : `<div class="tpc-empty"><strong>${keyword||catalogStatus||catalogOwner?'Không tìm thấy mẫu phù hợp.':'Chưa có mẫu khám.'}</strong></div>`;
        attachListPagination(out,'studio',d=>catalogPage+=d,draw);
        out.querySelectorAll('[data-studio-open]').forEach(b=>b.addEventListener('click',async()=>{
          if(dirty&&!await confirmDialog({title:'Bỏ thay đổi chưa lưu?',confirmLabel:'Bỏ thay đổi'}))return;
          selected=Number(b.dataset.studioOpen);await load();
        }));
      };
      status.innerHTML=[['','Tất cả'],['DANG_DUNG',statuses.DANG_DUNG],['NHAP',statuses.NHAP],['NGUNG_DUNG',statuses.NGUNG_DUNG]]
        .map(([value,label])=>`<button type="button" data-status="${value}">${label} <span></span></button>`).join('');
      const live=createLiveSearch({pending(){out.innerHTML=searchSpinner();},run(_,{isCurrent}){if(isCurrent()&&out.isConnected)draw();}});
      const search=(immediate=false)=>{
        keyword=input.value.trim();clear.hidden=!keyword;catalogPage=1;
        void live.schedule(null,{immediate});
      };
      bindSearchInput(input,()=>search());
      root.querySelector('#studio-search-form').onsubmit=e=>{e.preventDefault();search(true);};
      clear.onclick=()=>{input.value='';input.dispatchEvent(new Event('live-search-reset'));search(true);input.focus();};
      input.onkeydown=e=>{if(e.key==='Escape'&&input.value){e.preventDefault();clear.click();}};
      root.querySelector('#studio-sort').onchange=e=>{catalogSort=e.target.value;search(true);};
      status.querySelectorAll('button').forEach(button=>button.onclick=()=>{catalogStatus=button.dataset.status;search(true);});
      root.querySelectorAll('[data-owner]').forEach(button=>button.onclick=()=>{
        catalogOwner=button.dataset.owner;
        root.querySelectorAll('[data-owner]').forEach(item=>item.setAttribute('aria-pressed',String(item===button)));
        search(true);
      });
      draw();
      const create=root.querySelector('#studio-open-create');
      create.onclick=()=>openStudioCreate(create,async data=>{selected=data.id;await load();},draftStash);
    } else {
      const template = response.data;
      const base = `${endpoint}/${selected}`;
      const editable=template.can_edit===true;
      const draft = editable && template.status === 'NHAP';
      if(!detailPositions.has(selected)) detailPositions.set(selected,new Map());
      const positions=detailPositions.get(selected);
      const drafts=editor.forms;
      const previewAnswers=editor.answers;
      const allQuestions=template.sections.flatMap(section=>section.questions);
      if(!template.sections.some(section=>String(section.section_id)===String(editor.sectionId))){
        editor.sectionId=template.sections[0]?.section_id ?? null;
      }
      const currentIndex=template.sections.findIndex(section=>String(section.section_id)===String(editor.sectionId));
      positions.set('studio-sections',Math.floor(Math.max(0,currentIndex)/SECTIONS_PER_PAGE)+1);
      const empty = (icon, title, content='') => `<div class="tw-blank tw-builder-empty"><span class="tw-empty-icon">${tplIcon(icon,24)}</span>
        <strong>${title}</strong>${content}</div>`;
      function previewMarkup() {
        const previewIndex=Math.min(editor.previewIndex ?? 0,Math.max(0,template.sections.length-1));
        const section=template.sections[previewIndex] ?? template.sections[0];
        if(!section)return `<div class="card tw-main">${empty('eye','Mẫu chưa có nội dung để xem trước.')}</div>`;
        const shown=previewVisible(allQuestions,previewAnswers,true);
        return `<div class="tw-split">
          <aside class="card tw-sections" aria-label="Các phần của mẫu">
            <div class="tw-pane-head"><h2>Các phần</h2><span class="tw-count">${template.sections.length}</span></div>
            <ol class="tw-sec-list">${template.sections.map((part,i)=>`<li><button type="button" class="tw-sec-item" data-preview-section="${i}"
              ${i===previewIndex?'aria-current="true"':''}><span class="tw-sec-no">${i+1}</span><span class="tw-sec-name">${escapeHtml(part.title)}</span></button></li>`).join('')}</ol>
          </aside>
          <section class="card tw-main tw-preview" aria-labelledby="studio-preview-title">
            <div class="tw-main-head"><div><p class="tw-kicker">Phần ${previewIndex+1}/${template.sections.length}</p><h2 id="studio-preview-title">${escapeHtml(section.title)}</h2></div>
              <button type="button" class="btn btn-outline btn-sm" id="studio-preview-reset" ${previewAnswers.size?'':'disabled'}>Xóa câu trả lời thử</button></div>
            <form class="form-stack tw-pv-form">${section.questions.map(q=>`<div class="tw-pv-row" data-preview-question="${escapeHtml(q.question_id)}"
              ${shown.has(q.question_id)?'':'hidden'}>${previewField(q,previewAnswers)}</div>`).join('')}
              <p id="studio-preview-empty" ${section.questions.some(q=>shown.has(q.question_id))?'hidden':''}>Chưa có câu hỏi hiển thị trong phần này.</p>
            </form>
            ${template.sections.length>1 ? `<div class="tw-pv-nav">
              ${previewIndex>0 ? `<button type="button" class="btn btn-outline btn-sm" data-preview-nav="${previewIndex-1}">${tplIcon('back',15)} Phần trước</button>` : '<span></span>'}
              ${previewIndex<template.sections.length-1 ? `<button type="button" class="btn btn-primary btn-sm" data-preview-nav="${previewIndex+1}">Phần sau ${tplIcon('arrow',15)}</button>` : ''}
            </div>` : ''}
          </section>
        </div>`;
      }
      function rememberForms() {
        for (const form of root.querySelectorAll('form[id]')) {
          const fields=editor.unsaved.has(form.id) ? Array.from(form.elements).filter(e=>e.name).map(e=>[e.name,e.type==='checkbox'?e.checked:e.value]) : [];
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
      const settingsMarkup = () => `<section class="card tw-main tw-builder-settings">
        <div class="tw-main-head"><h2>Thông tin mẫu</h2></div>
        ${draft ? `<form id="studio-metadata" class="tws-card tws-template-form form-stack">${templateFields(template)}
          <button type="submit" class="btn btn-primary">Lưu thông tin</button></form>
          <div class="tw-builder-danger"><div><strong>Xóa bản nháp</strong><p>Xóa toàn bộ phần và câu hỏi trong bản nháp này.</p></div>
            <button type="button" class="btn btn-danger-soft btn-sm" data-studio-action="delete">Xóa bản nháp</button></div>` :
          `<dl class="tw-builder-meta"><dt>Tên mẫu</dt><dd>${escapeHtml(template.name)}</dd>
            <dt>Mô tả</dt><dd>${escapeHtml(template.description || 'Chưa có mô tả')}</dd>
            <dt>Phạm vi</dt><dd>${template.shared?'Chia sẻ cho cơ sở y tế':'Mẫu riêng'}</dd></dl>`}
      </section>`;

      const questionFooter = question => `<div class="quiz-editor-footer">
        <label class="tws-sharing"><input name="required" type="checkbox" role="switch" ${question?.is_required==='1'?'checked':''}> Bắt buộc trả lời</label>
        <div class="tw-builder-controls">
          ${question ? `<button type="button" class="btn btn-danger-soft btn-sm" data-studio-remove="questions/${escapeHtml(question.id)}">Xóa câu hỏi</button>` : ''}
          <button type="button" class="btn btn-outline btn-sm" data-studio-cancel-question>Hủy</button>
          <button type="submit" class="btn btn-primary btn-sm">${question ? 'Lưu câu hỏi' : 'Thêm câu hỏi'}</button>
        </div></div>`;

      function structureMarkup(section, page, sectionPage) {
        const newSection = `<form id="studio-new-section" class="tws-card form-stack tw-builder-form">
          <label>Tên phần <input name="title" maxlength="200" placeholder="VD: Triệu chứng" required /></label>
          <div class="tw-builder-controls"><button type="submit" class="btn btn-primary">Thêm phần</button>
            ${section ? '<button type="button" class="btn btn-outline" data-studio-cancel-section>Hủy</button>' : ''}</div></form>`;
        const addQuestion = section && draft ? `<details class="tw-builder-compose quiz-compose"><summary>
          <span class="quiz-compose-add">${tplIcon('plus',17)} Thêm câu hỏi</span>
          <span class="quiz-compose-close">${tplIcon('up',15)} Thu gọn</span></summary>
          <form id="studio-new-question-${section.section_id}" class="tws-card qe-form quiz-editor" data-quiz-form>
            <div class="quiz-editor-title">${tplIcon('edit',16)} <h3>Câu hỏi mới</h3></div>
            ${questionFields(null)}${questionFooter(null)}</form></details>` : '';
        return `<div class="tw-split">
          <aside class="card tw-sections" aria-label="Các phần của mẫu">
            <div class="tw-pane-head"><h2>Các phần</h2><span class="tw-count">${template.sections.length}</span></div>
            ${section ? `<ol class="tw-sec-list">${sectionPage.items.map(part=>`<li><button type="button" class="tw-sec-item"
              data-studio-section="${escapeHtml(part.section_id)}" ${part===section?'aria-current="true"':''}>
              <span class="tw-sec-no">${template.sections.indexOf(part)+1}</span>
              <span class="tw-sec-name">${escapeHtml(part.title)}</span><span class="tw-sec-count">${part.questions.length} câu</span></button></li>`).join('')}</ol>${sectionPage.nav}` : '<p class="tw-empty-line">Chưa có phần nào.</p>'}
            ${draft && section ? '<button type="button" class="btn btn-outline tw-builder-add-section" data-studio-add-section>' + tplIcon('plus',17) + ' Thêm phần</button>' : ''}
          </aside>
          <section class="${section?'quiz-workspace':'card tw-main'}" aria-labelledby="studio-section-title">
            ${!section ? `<div id="studio-section-title">${empty('layers','Mẫu chưa có phần nào',draft ? '<p>Thêm một phần để nhóm các câu hỏi cùng chủ đề.</p>' : '')}</div>
              ${draft ? newSection : ''}` : `<div class="card tw-main tw-main-head quiz-section-head"><div><p class="tw-kicker">Phần ${template.sections.indexOf(section)+1}/${template.sections.length}</p>
              <h2 id="studio-section-title">${escapeHtml(section.title)}</h2></div>
              ${draft ? `<div class="tw-sec-actions"><details class="tw-builder-section-menu"><summary>Thao tác phần ${tplIcon('down',15)}</summary>
                <div class="tw-builder-menu-body"><form id="studio-section-${section.section_id}" class="tws-card form-stack">
                  <label>Tên phần <input required maxlength="200" name="title" value="${escapeHtml(section.title)}" /></label>
                  <button type="submit" class="btn btn-outline btn-sm">Lưu tên phần</button></form>
                  <button type="button" class="btn btn-danger-soft btn-sm" data-studio-remove="sections/${section.section_id}">Xóa phần</button>
                </div></details></div>` : ''}</div>
              ${editor.addingSection ? `<div class="tw-builder-inline">${newSection}</div>` : ''}
              ${section.questions.length ? `<ol class="tw-q-list quiz-card-list tw-studio-questions">${page.items.map((q,i)=>questionRow(q,(page.current-1)*QUESTIONS_PER_PAGE+i+1)).join('')}</ol>${page.nav}` :
                !draft ? `<div class="card">${empty('text','Phần này chưa có câu hỏi')}</div>` : ''}
              ${addQuestion}`}
          </section>
        </div>`;
      }

      function questionRow(question, number) {
        const id=escapeHtml(question.id), type=question.type_question;
        const text=`<span class="tw-q-text">${escapeHtml(question.question_text)}</span>
          <span class="tw-q-tags"><span class="tw-type">${tplIcon(type,14)} ${escapeHtml(questionTypeLabels[type] || type)}</span>
            ${question.is_required==='1' ? '<span class="tw-req">Bắt buộc</span>' : ''}
            ${question.parent_question_id ? '<span class="tw-branch">' + tplIcon('branch',14) + ' Có điều kiện hiển thị</span>' : ''}</span>`;
        const answer=`<div class="quiz-card-answer">${quizAnswer(question)}</div>`;
        return `<li class="tw-q quiz-card"><span class="tw-q-no" aria-label="Câu ${number}">${number}</span><div class="tw-q-body">${draft ?
          `<details class="tw-studio-question"><summary>${text}<span class="tw-q-edit">${tplIcon('edit',15)} Sửa</span></summary>
            <form id="studio-question-${id}" class="tws-card qe-form quiz-editor" data-quiz-form data-question-type="${escapeHtml(type)}">
              ${questionFields(question)}${questionFooter(question)}</form>
          </details>${answer}` : text+answer}</div></li>`;
      }
      function renderDetail() {
        const tab=editor.tab;
        const section=template.sections.find(part=>String(part.section_id)===String(editor.sectionId));
        const pagers=[];
        const pageOf=(key,rows,size,label,stateKey=key)=>{
          const page=listPage(rows,positions.get(stateKey),size);
          positions.set(stateKey,page.current);
          if(page.totalPages>1)pagers.push([key,stateKey]);
          return {...page,nav:page.totalPages>1 ? listPageControls(page,key,label) : ''};
        };
        const sections=pageOf('studio-sections',template.sections,SECTIONS_PER_PAGE,'Phân trang các phần của mẫu');
        const questions=section ? pageOf('studio-qs-'+template.sections.indexOf(section),section.questions,QUESTIONS_PER_PAGE,'Phân trang câu hỏi của phần '+section.title,'questions:'+section.section_id) : null;
        root.innerHTML = `<div class="tw-builder">
          <div class="back-bar tws-back"><button type="button" class="btn btn-outline btn-sm" id="studio-back">${tplIcon('back',16)} Danh sách mẫu</button></div>
          <header class="card tw-head">
            <span class="tpc-icon" data-kind="exam">${tplIcon('exam',26)}</span>
            <div class="tw-id">
              <p class="tw-kicker">Phiếu khám bệnh án</p>
              <div class="tw-title"><h1 class="page-title">${escapeHtml(template.name)}</h1>${statusPill(template.status)}</div>
              <p class="tw-meta"><span class="ar-code">${escapeHtml(template.code)}</span><span>Phiên bản ${escapeHtml(template.version)}</span>
                <span>${template.sections.length} phần · ${allQuestions.length} câu hỏi</span><span>${template.shared?'Chia sẻ cho cơ sở':'Mẫu riêng'}</span></p>
            </div>
            <div class="tw-actions">
              ${!editable ? '<span class="badge badge-neutral">Chỉ xem</span>' : draft ? `<button type="button" class="btn btn-primary btn-sm" data-studio-action="publish" ${allQuestions.length ? '' : 'disabled aria-describedby="studio-publish-help"'}>Phát hành</button>
                ${allQuestions.length ? '' : '<small id="studio-publish-help">Cần ít nhất 1 câu hỏi để phát hành.</small>'}` :
                `<button type="button" class="btn btn-primary btn-sm" data-studio-action="version">Tạo phiên bản mới</button>${template.status==='DANG_DUNG'?'<button type="button" class="btn btn-outline btn-sm" data-studio-action="archive">Ngừng dùng</button>':''}`}
            </div>
          </header>${alert}
          ${templateTabs('studio',tab)}
          <div id="studio-panel" role="tabpanel" aria-labelledby="studio-tab-${tab}">${tab==='preview' ?
            '<p class="tw-callout tw-pv-note">' + tplIcon('eye',18) + ' Câu trả lời thử chỉ dùng để xem cách hiển thị của phiếu.</p>' + previewMarkup() :
            tab==='settings' ? settingsMarkup() : structureMarkup(section,questions,sections)}</div></div>`;
        restoreForms();
        const previewTypes={CHU:'text',SO:'number',NGAY:'date',CO_KHONG:'boolean',CHON_MOT:'radio',CHON_NHIEU:'checkbox'};
        root.querySelectorAll('[data-quiz-form]').forEach(form=>{
          bindQuizOptionRows(form);
          const select=form.elements.namedItem('type');
          const showAnswer=()=>{
            const type=previewTypes[select?.value] || form.dataset.questionType;
            form.dataset.quizType=type;
            form.querySelector('[data-quiz-answer-hint]').innerHTML=['radio','checkbox'].includes(type) ? '' : quizAnswer({type_question:type});
          };
          select?.addEventListener('change',showAnswer);
          showAnswer();
        });
        bindTemplateTabs(root,target=>{
          if(editor.tab===target)return;
          rememberForms();
          if(target==='preview' && editor.previewIndex==null)editor.previewIndex=section ? template.sections.indexOf(section) : 0;
          editor.tab=target;
          renderDetail();
        });
        const previewForm=root.querySelector('.tw-pv-form');
        if(previewForm){
          previewForm.onsubmit=e=>e.preventDefault();
          previewForm.oninput=e=>{
            if(!e.target.matches('[data-pv-q]'))return;
            savePreviewInput(e.target,previewAnswers);
            const shown=previewVisible(allQuestions,previewAnswers,true);
            const rows=[...previewForm.querySelectorAll('[data-preview-question]')];
            for(const row of rows)row.hidden=!shown.has(row.dataset.previewQuestion);
            root.querySelector('#studio-preview-empty').hidden=rows.some(row=>!row.hidden);
            root.querySelector('#studio-preview-reset').disabled=false;
          };
          root.querySelector('#studio-preview-reset').onclick=()=>{
            previewAnswers.clear();renderDetail();root.querySelector('#studio-tab-preview').focus();
          };
          root.querySelectorAll('[data-preview-section], [data-preview-nav]').forEach(button=>button.onclick=()=>{
            editor.previewIndex=Number(button.dataset.previewSection ?? button.dataset.previewNav);
            renderDetail();root.querySelector('[data-preview-section][aria-current="true"]').focus();
          });
        }
        for(const [key,stateKey] of pagers) attachListPagination(root,key,delta=>{
          rememberForms();
          const nextPage=positions.get(stateKey)+delta;
          positions.set(stateKey,nextPage);
          if(key==='studio-sections')editor.sectionId=template.sections[(nextPage-1)*SECTIONS_PER_PAGE].section_id;
        },renderDetail);
        root.querySelectorAll('[data-studio-section]').forEach(button=>button.onclick=()=>{
          rememberForms();
          editor.sectionId=button.dataset.studioSection;
          renderDetail();
          root.querySelector('[data-studio-section][aria-current="true"]')?.focus();
        });
        root.querySelectorAll('.tw-studio-question summary, .tw-builder-compose summary').forEach(summary=>{
          summary.addEventListener('click',()=>requestAnimationFrame(()=>{
            if(summary.parentElement?.open)summary.parentElement.querySelector('[name=text]')?.focus();
          }));
        });
        root.querySelector('[data-studio-add-section]')?.addEventListener('click',()=>{
          rememberForms();editor.addingSection=true;renderDetail();
          root.querySelector('#studio-new-section input')?.focus();
        });
        const clearForm=id=>{drafts.delete(id);editor.unsaved.delete(id);dirty=editor.unsaved.size>0;};
        root.querySelectorAll('[data-studio-cancel-question]').forEach(button=>button.onclick=async()=>{
          const form=button.form;
          if(editor.unsaved.has(form.id) && !await confirmDialog({title:'Bỏ thay đổi của câu hỏi?',confirmLabel:'Bỏ thay đổi',opener:button}))return;
          const id=form.id;
          rememberForms();clearForm(id);renderDetail();
          root.querySelector('#'+CSS.escape(id))?.closest('details')?.querySelector('summary')?.focus();
        });
        root.querySelector('[data-studio-cancel-section]')?.addEventListener('click',()=>{
          rememberForms();clearForm('studio-new-section');editor.addingSection=false;renderDetail();
          root.querySelector('[data-studio-add-section]')?.focus();
        });
        root.querySelectorAll('form[id]').forEach(form=>form.addEventListener('input',()=>{
          const edited=Array.from(form.elements).some(field=>{
            if(!field.name)return false;
            if(field.type==='checkbox')return field.checked!==field.defaultChecked;
            if(field.tagName==='SELECT')return field.value!==([...field.options].find(option=>option.defaultSelected) || field.options[0])?.value;
            return field.value!==field.defaultValue;
          });
          if(edited)editor.unsaved.add(form.id);else editor.unsaved.delete(form.id);
          dirty=editor.unsaved.size>0;
        }));
        root.querySelector('#studio-back').addEventListener('click',async()=>{
          if(dirty && !await confirmDialog({title:'Bỏ thay đổi chưa lưu?',confirmLabel:'Bỏ thay đổi'}))return;
          dirty=false;editor=newEditor();
          if(back)return back();
          selected=null;await load();
        });
        const save=(formId,path,method,payload,success,after)=>submit(formId,path,method,payload,async data=>{
          rememberForms();clearForm(formId);
          if(after)after(data);
          showToast(success,'success');
          await load();
          if(formId==='studio-new-section'){
            const add=root.querySelector('.tw-builder-compose summary');
            if(add){add.parentElement.open=true;add.parentElement.querySelector('[name=text]')?.focus();}
          }
        });
        const sectionPayload=data=>({title:data.get('title').trim()});
        save('studio-metadata',base,'PUT',templatePayload,'Đã lưu thông tin mẫu');
        save('studio-new-section',`${base}/sections`,'POST',sectionPayload,'Đã thêm phần',data=>{
          editor.addingSection=false;editor.sectionId=data.id;
        });
        if(section){
          const sid=section.section_id;
          save(`studio-section-${sid}`,`${base}/sections/${sid}`,'PUT',sectionPayload,'Đã đổi tên phần');
          save(`studio-new-question-${sid}`,`${base}/questions`,'POST',(data,form)=>questionPayload(data,form,sid),'Đã thêm câu hỏi',()=>{
            positions.set('questions:'+sid,Math.ceil((section.questions.length+1)/QUESTIONS_PER_PAGE));
          });
          for(const q of questions.items)save(`studio-question-${q.id}`,`${base}/questions/${q.id}`,'PUT',questionPayload,'Đã lưu câu hỏi');
        }
        for (const button of root.querySelectorAll('[data-studio-remove], [data-studio-action]'))button.addEventListener('click',async()=>{
          const action = button.dataset.studioAction;
          const remove = button.dataset.studioRemove;
          const confirmation = remove
            ? {title: `${button.textContent.trim()}?`, confirmLabel: button.textContent.trim(), danger: true,
              message:remove.startsWith('sections/') && section.questions.length ? `Phần này có ${section.questions.length} câu hỏi.` : ''}
            : templateConfirmations[action];
          if(action==='publish' && dirty){
            showToast('Hãy lưu các thay đổi đang soạn trước khi phát hành.','error');
            return;
          }
          if (confirmation && !await confirmDialog({...confirmation, description: template.name, opener: button})) return;
          button.disabled = true;
          const data = await request(remove ? `${base}/${remove}` : action === 'delete' ? base : `${base}/${action}`, remove || action === 'delete' ? 'DELETE' : 'POST', null);
          button.disabled = false;
          if (data) {
            rememberForms();
            if(remove?.startsWith('sections/')){
              clearForm(`studio-section-${section.section_id}`);
              clearForm(`studio-new-question-${section.section_id}`);
              for(const q of section.questions)clearForm(`studio-question-${q.id}`);
              editor.sectionId=sections.items.find(part=>part!==section)?.section_id ?? null;
            }else if(remove)clearForm('studio-question-'+remove.split('/')[1]);
            if(action==='delete' || action==='version'){dirty=false;editor=newEditor();}
            if(action==='delete' && back)return back();
            selected = action === 'version' ? data.id : action === 'delete' ? null : selected;
            await load();
          }
        });
      }
      renderDetail();
    }
    focusHeadingOrMain();
  }

  await load();
}
