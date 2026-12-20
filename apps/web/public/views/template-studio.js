import {bindSearchInput,createLiveSearch,matchesSearch,searchSpinner} from '../live-search.js';
import {listPage, listPageControls, attachListPagination} from './patient.js';
import {sortDirectoryRows} from './admin-controls.js';
import {statusPill, templateCatalogCard, tplIcon} from './admin-templates.js';
import {apiRequest, openDialog,confirmDialog, escapeHtml, renderSkeleton} from '../api.js';
import {CODE_HINT, setupStudioValidation, validateOptions} from './studio-validation.js';
import {previewField, previewVisible, savePreviewInput} from './template-preview.js';
import {clearDirtyGuard, focusHeadingOrMain, setDirtyGuard} from '../router.js';

const endpoint = '/api/templates/studio';
const statuses = {NHAP:'Bản nháp',DANG_DUNG:'Đang dùng',NGUNG_DUNG:'Ngừng dùng'};
const types = {CHU:'Văn bản',SO:'Số',NGAY:'Ngày',CO_KHONG:'Có / Không',CHON_MOT:'Chọn một',CHON_NHIEU:'Chọn nhiều'};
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
  // Separate positions per template; discard local form drafts upon a real reload/save.
  const detailPositions = new Map();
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

  function questionFields(question) {
    return `${question ? '' : `<label>Loại câu hỏi <select name="type">${Object.entries(types).map(([value,label])=>`<option value="${value}">${label}</option>`).join('')}</select></label>`}
      <label>Nội dung <input name="text" maxlength="1000" required value="${escapeHtml(question?.question_text || '')}" /></label>
      <label><input name="required" type="checkbox" ${question?.is_required==='1'?'checked':''} /> Bắt buộc trả lời</label>
      ${question && !['radio','checkbox'].includes(question.type_question) ? '' : `<label>Lựa chọn, mỗi dòng theo dạng MÃ: Nội dung (1–50 dòng, mã không trùng nhau)
        <textarea name="options" placeholder="LUA_CHON_1: Có">${escapeHtml((question?.options||[]).map(o=>`${o.option_value}: ${o.option_text}`).join('\n'))}</textarea></label>`}`;
  }

  const templatePayload = (data) => ({code:data.get('code')?.trim(),name:data.get('name').trim(),description:data.get('description')?.trim(),shared:data.has('shared')});
  function questionPayload(data, section) {
    const options = data.has('options') ? validateOptions(data.get('options')).options : undefined;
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
    dirty = false;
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
      const drafts=new Map();
      const previewAnswers=new Map();
      const allQuestions=template.sections.flatMap(section=>section.questions);
      let tab='structure', previewIndex=0;
      function previewMarkup() {
        const section=template.sections[previewIndex];
        if(!section)return '<div class="card tws-card">Mẫu chưa có phần câu hỏi để xem trước.</div>';
        const shown=previewVisible(allQuestions,previewAnswers,true);
        return `<div class="tw-split">
          <aside class="card tw-sections" aria-label="Các phần của mẫu">
            <div class="tw-pane-head"><h2>Các phần</h2><span class="tw-count">${template.sections.length}</span></div>
            <ol class="tw-sec-list">${template.sections.map((part,i)=>`<li><button type="button" class="tw-sec-item" data-preview-section="${i}"
              ${i===previewIndex?'aria-current="true"':''}><span class="tw-sec-no">${i+1}</span><span class="tw-sec-name">${escapeHtml(part.title)}</span></button></li>`).join('')}</ol>
          </aside>
          <section class="card tw-main tw-preview" aria-labelledby="studio-preview-title">
            <div class="tw-main-head"><h2 id="studio-preview-title">${escapeHtml(section.title)}</h2>
              <button type="button" class="btn btn-outline btn-sm" id="studio-preview-reset" ${previewAnswers.size?'':'disabled'}>Xóa câu trả lời thử</button></div>
            <form class="form-stack tw-pv-form">${section.questions.map(q=>`<div class="tw-pv-row" data-preview-question="${escapeHtml(q.question_id)}"
              ${shown.has(q.question_id)?'':'hidden'}>${previewField(q,previewAnswers)}</div>`).join('')}
              <p id="studio-preview-empty" ${section.questions.some(q=>shown.has(q.question_id))?'hidden':''}>Chưa có câu hỏi hiển thị trong phần này.</p>
            </form>
          </section>
        </div>`;
      }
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
        root.innerHTML = `<div class="back-bar tws-back"><button type="button" class="btn btn-outline btn-sm" id="studio-back">${tplIcon('back',16)} Danh sách mẫu</button></div>
          <header class="card tw-head">
            <span class="tpc-icon" data-kind="exam">${tplIcon('exam',26)}</span>
            <div class="tw-id">
              <div class="tw-title"><h1 class="page-title">${escapeHtml(template.name)}</h1>${statusPill(template.status)}</div>
              <p class="tw-meta"><span class="ar-code">${escapeHtml(template.code)}</span><span>Phiên bản ${escapeHtml(template.version)}</span>
                <span>${template.sections.length} phần · ${allQuestions.length} câu hỏi</span><span>${template.shared?'Chia sẻ cho cơ sở':'Mẫu riêng'}</span></p>
              ${template.description ? `<p class="tw-desc">${escapeHtml(template.description)}</p>` : ''}
            </div>
            <div class="tw-actions">
              ${!editable ? '<span class="badge badge-neutral">Chỉ xem</span>' : draft ? '<button type="button" class="btn btn-danger-soft btn-sm" data-studio-action="delete">Xóa bản nháp</button><button type="button" class="btn btn-primary btn-sm" data-studio-action="publish">Phát hành</button>' :
                `<button type="button" class="btn btn-primary btn-sm" data-studio-action="version">Tạo phiên bản mới</button>${template.status==='DANG_DUNG'?'<button type="button" class="btn btn-outline btn-sm" data-studio-action="archive">Ngừng dùng</button>':''}`}
            </div>
          </header>${alert}
          <div class="tw-tabs" role="tablist" aria-label="Mục mẫu khám">
            ${[['structure','Cấu trúc','layers'],['preview','Xem trước','eye']].map(([key,label,icon])=>`<button type="button"
              id="studio-tab-${key}" role="tab" aria-selected="${tab===key}" aria-controls="studio-panel" tabindex="${tab===key?0:-1}"
              data-studio-tab="${key}">${tplIcon(icon,17)} ${label}</button>`).join('')}
          </div>
          <div id="studio-panel" role="tabpanel" aria-labelledby="studio-tab-${tab}">${tab==='preview' ? previewMarkup() : `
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
            ${draft ? `<details><summary>Thêm câu hỏi</summary><form id="studio-new-question-${s.section_id}" class="form-stack">${questionFields(null)}
              <button type="submit" class="btn btn-outline">Thêm câu hỏi</button></form></details>
              <button type="button" class="btn btn-danger-soft" data-studio-remove="sections/${s.section_id}">Xóa phần</button>` : ''}</section>`).join('')}
          ${!sections.items.length && !draft ? '<p class="tws-empty">Mẫu chưa có phần câu hỏi.</p>' : ''}
          ${!draft ? '</div>' : ''}
          ${sections.nav}
          ${draft ? '<form id="studio-new-section" class="card tws-card form-stack"><label>Tên phần mới <input name="title" maxlength="200" placeholder="Nhập tên phần" required /></label><button type="submit" class="btn btn-primary">Thêm phần</button></form></div></div>' : ''}`}</div>`;
        restoreForms(); // before validators initialize type-dependent controls
        const tabs=[...root.querySelectorAll('[data-studio-tab]')];
        const selectTab=target=>{
          if(tab===target)return;
          if(tab==='structure')rememberForms();
          tab=target;
          renderDetail();
          root.querySelector('#studio-tab-'+target).focus();
        };
        tabs.forEach((button,index)=>{
          button.onclick=()=>selectTab(button.dataset.studioTab);
          button.onkeydown=e=>{
            const next={ArrowLeft:1-index,ArrowRight:1-index,Home:0,End:1}[e.key];
            if(next==null)return;
            e.preventDefault();selectTab(tabs[next].dataset.studioTab);
          };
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
          root.querySelectorAll('[data-preview-section]').forEach(button=>button.onclick=()=>{
            previewIndex=Number(button.dataset.previewSection);
            renderDetail();root.querySelector('[data-preview-section][aria-current="true"]').focus();
          });
        }
        for(const [key,stateKey] of pagers) attachListPagination(root,key,delta=>{
          rememberForms();
          positions.set(stateKey,positions.get(stateKey)+delta);
        },renderDetail);
        root.querySelectorAll('form[id]').forEach(form=>form.addEventListener('input',()=>{dirty=true;}));
        root.querySelector('#studio-back').addEventListener('click',async()=>{if(!dirty||await confirmDialog({title:'Bỏ thay đổi chưa lưu?',confirmLabel:'Bỏ thay đổi'})){dirty=false;if(back)return back();selected=null;await load();}});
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
