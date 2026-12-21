// Admin "Mẫu phiếu": catalog with an inline search bar, and one workspace per
// template workspace. Structure edits go through the
// spec endpoints (tmpl, sec, ques); the database keeps published versions
// read-only and clinical templates editable by their doctor author only.
import {apiRequest, confirmDialog, escapeHtml as esc, openDialog, renderSkeleton, showToast} from '../api.js';
import {appState, clearDirtyGuard, focusHeadingOrMain, navigate, setDirtyGuard} from '../router.js';
import {bindPageJump, paginationControls} from '../page-jump.js';
import {bindSearchInput, createLiveSearch, searchSpinner} from '../live-search.js';
import {listPage, listPageControls, attachListPagination} from './patient.js';
import {CODE_HINT, suggestCode} from './studio-validation.js';
import {previewField, previewVisible, savePreviewInput} from './template-preview.js';
import {quizAnswer} from './quiz-builder.js';
import {intakeVisitPreset, intakeVisitQuestionCode} from './visit-type.js';

const STATUS = {DANG_DUNG:'Đang dùng', NHAP:'Bản nháp', NGUNG_DUNG:'Ngừng dùng'};
const KIND = {PHAN_LOAI:'Phiếu sàng lọc', BENH_AN:'Phiếu khám bệnh án', CAP:'Cấp tính', MAN:'Mạn tính'};
const TYPES = [
  ['text', 'Văn bản', 'Người điền gõ câu trả lời'],
  ['number', 'Số', 'Nhập số, có thể giới hạn khoảng'],
  ['date', 'Ngày', 'Chọn một ngày trên lịch'],
  ['boolean', 'Có / Không', 'Hai lựa chọn Có hoặc Không'],
  ['radio', 'Chọn một', 'Chọn đúng 1 đáp án cho sẵn'],
  ['checkbox', 'Chọn nhiều', 'Chọn 1 hoặc nhiều đáp án'],
];
const typeLabel = Object.fromEntries(TYPES.map(([k, l]) => [k, l]));
const isChoice = t => t === 'radio' || t === 'checkbox';
const canBranchOn = t => isChoice(t) || t === 'boolean';
const QUESTIONS_PER_PAGE = 10;
const CATALOG_LIMIT = 8;

const strokes = {
  text:'<path d="M4 6h16M4 12h16M4 18h10"/>',
  number:'<path d="M9 4 7 20M17 4l-2 16M4 9h16M3 15h16"/>',
  date:'<path d="M4 6h16v14H4zM4 10h16M8 3v5m8-5v5"/>',
  boolean:'<rect x="2.5" y="7" width="19" height="10" rx="5"/><circle cx="16.5" cy="12" r="2.5"/>',
  radio:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3" fill="currentColor"/>',
  checkbox:'<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/>',
  screen:'<path d="M9 4h6v3H9zM6 5H4v16h16V5h-2M8 12h8m-8 4h5"/>',
  exam:'<path d="M6 3h9l4 4v14H6zM14 3v5h5M9.5 14.5h5M12 12v5"/>',
  branch:'<path d="M6 4v8a4 4 0 0 0 4 4h8m-3-3 3 3-3 3"/>',
  up:'<path d="m6 15 6-6 6 6"/>', down:'<path d="m6 9 6 6 6-6"/>',
  edit:'<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>',
  trash:'<path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  plus:'<path d="M12 5v14M5 12h14"/>', close:'<path d="m6 6 12 12M18 6 6 18"/>',
  arrow:'<path d="m9 5 7 7-7 7"/>', back:'<path d="m15 5-7 7 7 7"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
  lock:'<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  layers:'<path d="m12 3 9 5-9 5-9-5zM3 13l9 5 9-5"/>',
};
export function tplIcon(key, size = 18) {
  return `<svg class="tw-ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${strokes[key] || strokes.text}</svg>`;
}

export function templateTabs(prefix, active) {
  return '<div class="tw-tabs tw-builder-tabs" role="tablist" aria-label="Mục thiết kế mẫu">' +
    [['structure', 'Cấu trúc', 'layers'], ['preview', 'Xem trước', 'eye'], ['settings', 'Thông tin mẫu', 'exam']]
      .map(([key, label, icon]) => '<button type="button" id="' + prefix + '-tab-' + key + '" role="tab" aria-selected="' +
        (active === key) + '" aria-controls="' + prefix + '-panel" tabindex="' + (active === key ? 0 : -1) +
        '" data-builder-tab="' + key + '">' + tplIcon(icon, 17) + ' ' + label + '</button>').join('') + '</div>';
}

export function bindTemplateTabs(root, select) {
  const tabs = [...root.querySelectorAll('[data-builder-tab]')];
  tabs.forEach((button, index) => {
    const activate = target => { select(target.dataset.builderTab); root.querySelector('#' + target.id)?.focus(); };
    button.onclick = () => activate(button);
    button.onkeydown = event => {
      const last = tabs.length - 1;
      const next = {ArrowLeft:index === 0 ? last : index - 1, ArrowRight:index === last ? 0 : index + 1, Home:0, End:last}[event.key];
      if (next == null) return;
      event.preventDefault();
      activate(tabs[next]);
    };
  });
}
export const statusPill = s => `<span class="tw-status" data-status="${esc(s)}">${esc(STATUS[s] || s)}</span>`;
const dateText = v => { const d = v ? new Date(v) : null; return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('vi-VN') : ''; };
const statusOf = t => t.status || (String(t.is_active) === '1' ? 'DANG_DUNG' : 'NGUNG_DUNG');

/** Messages for the reasons the template API attaches to 1009 / 1010 / 1004. */
function explain(res, fallback) {
  const reason = res.data?.reason;
  const known = {
    doctor_authored:'Mẫu phiếu khám bệnh án chỉ bác sĩ tác giả được sửa.',
    published:'Phiên bản này đã phát hành nên không sửa được. Hãy tạo phiên bản mới.',
    draft_exists:'Mẫu đã có một bản nháp. Mở bản nháp đó để chỉnh sửa.',
    has_children:'Câu này đang là điều kiện hiển thị của câu khác nên không đổi kiểu trả lời được.',
    empty_template:'Cần ít nhất một câu hỏi trước khi phát hành.',
    in_use:'Mẫu đã có phiếu trả lời nên không xóa được.',
    draft:'Bản nháp chưa phát hành nên không cần ngừng dùng.',
    section_audience_fixed:'Trong mẫu phân loại, bệnh nhân là đối tượng điền tất cả các phần.',
  };
  if (reason && known[reason]) return known[reason];
  if (res.code === 9996) return 'Mã này đã được dùng. Hãy chọn mã khác.';
  return fallback || res.message;
}

export function templateCatalogCard(t, {studio = false} = {}) {
  const status = statusOf(t);
  const kind = t.record_type === 'PHAN_LOAI' ? 'screen' : 'exam';
  const dual = status === 'NHAP' && t.active_version ? `<span class="tpc-dual">${tplIcon('layers', 14)} v${esc(t.active_version)} đang dùng</span>` : '';
  const stats = [t.section_count != null ? `${t.section_count} phần` : '', t.question_count != null ? `${t.question_count} câu hỏi` : '',
    dateText(t.updated_at || t.created_at) ? 'Cập nhật ' + dateText(t.updated_at || t.created_at) : ''].filter(Boolean);
  return `<li><button type="button" class="tpc-item" ${studio ? `data-studio-open="${esc(t.id)}"` : `data-open-tpl="${esc(t.code_template)}"`}>
    <span class="tpc-icon" data-kind="${kind}">${tplIcon(kind, 22)}</span>
    <span class="tpc-body">
      <span class="tpc-top"><strong class="tpc-name">${esc(t.name)}</strong>${statusPill(status)}</span>
      <span class="tpc-meta"><span class="ar-code">${esc(t.code_template)}</span><span>Phiên bản ${esc(t.version || '1')}</span>${t.record_type ? `<span>${esc(KIND[t.record_type] || t.record_type)}</span>` : ''}${dual}${studio ? `<span>${t.can_edit === true ? 'Mẫu của tôi' : 'Mẫu chia sẻ · Chỉ xem'}</span>` : ''}</span>
      ${t.description ? `<span class="tpc-desc">${esc(t.description)}</span>` : ''}
      ${stats.length ? `<span class="tpc-stats">${stats.map(s => `<span>${esc(s)}</span>`).join('')}</span>` : ''}
    </span>
    <span class="tpc-go" aria-hidden="true">${tplIcon('arrow', 18)}</span>
  </button></li>`;
}


/* ------------------------------------------------------------------ catalog */

export async function renderTemplateCatalog(root, {legacyCreate = null} = {}) {
  clearDirtyGuard();
  const cache = appState.viewCache.adminTemplates;
  cache.page ||= 1;
  cache.keyword ??= '';
  cache.sort ??= '';
  cache.status ??= '';
  cache.kind ??= '';
  let items = [], total = 0, counts = {}, revision = 0;
  const native = appState.nativeSchema;

  root.innerHTML = `
    <div class="page-header admin-workspace-title">
      <div class="page-header-left">
        <p class="admin-section-label">Quản trị hệ thống</p>
        <h1 class="page-title">Mẫu phiếu</h1>
        <p class="page-subtitle">Soạn câu hỏi, đáp án cho sẵn và phát hành mẫu phiếu dùng khi tiếp nhận và khám.</p>
      </div>
      <div class="page-actions"><button type="button" id="btn-create-tpl" class="btn btn-primary btn-sm" aria-haspopup="dialog">${tplIcon('plus', 16)} Tạo mẫu</button></div>
    </div>
    <section class="card tpc-card" aria-labelledby="tpc-title">
      <h2 id="tpc-title" class="sr-only">Danh mục mẫu phiếu</h2>
      <div class="tpc-toolbar">
        <form id="tpl-search" class="acc-search tpc-search" role="search" aria-label="Tìm mẫu phiếu">
          <div class="acc-search-box">
            <span class="acc-search-glyph">${tplIcon('search', 17)}</span>
            <input id="tpl-q" type="search" maxlength="100" autocomplete="off" placeholder="Tìm theo tên, mã hoặc mô tả mẫu" aria-label="Tìm theo tên, mã hoặc mô tả mẫu" value="${esc(cache.keyword)}">
            <button type="button" id="tpl-q-clear" class="tpc-clear" aria-label="Xóa từ khóa" ${cache.keyword ? '' : 'hidden'}>${tplIcon('close', 14)}</button>
          </div>
        </form>
        <label class="tpc-sort">Sắp xếp
          <select id="tpl-sort">
            ${[['', 'Mẫu tạo mới nhất'], ['name_asc', 'Tên A → Z'], ['name_desc', 'Tên Z → A'], ['newest', 'Cập nhật mới nhất'], ['oldest', 'Cập nhật cũ nhất']]
              .map(([v, l]) => `<option value="${v}" ${cache.sort === v ? 'selected' : ''}>${l}</option>`).join('')}
          </select></label>
      </div>
      <div class="tpc-filters">
        <div class="ar-seg" role="group" aria-label="Lọc theo trạng thái" id="tpl-status"></div>
        ${native ? `<div class="ar-seg tpc-kind" role="group" aria-label="Lọc theo loại mẫu" id="tpl-kind">
          ${[['', 'Mọi loại'], ['BENH_AN', 'Phiếu khám'], ['PHAN_LOAI', 'Sàng lọc']].map(([v, l]) => `<button type="button" data-kind="${v}" aria-pressed="${cache.kind === v}">${l}</button>`).join('')}
        </div>` : ''}
      </div>
      <div id="tpl-list-results" aria-live="polite" aria-label="Kết quả tìm mẫu phiếu">${searchSpinner('Đang tải mẫu phiếu…')}</div>
    </section>`;
  focusHeadingOrMain();

  const results = root.querySelector('#tpl-list-results');
  const drawStatus = () => {
    const all = Object.values(counts).reduce((a, b) => a + Number(b || 0), 0);
    const opts = native ? [['', 'Tất cả', all], ['DANG_DUNG', 'Đang dùng'], ['NHAP', 'Bản nháp'], ['NGUNG_DUNG', 'Ngừng dùng']]
      : [['', 'Tất cả', all], ['DANG_DUNG', 'Hoạt động'], ['NGUNG_DUNG', 'Tạm ẩn']];
    root.querySelector('#tpl-status').innerHTML = opts.map(([v, l, n]) =>
      `<button type="button" data-status="${v}" aria-pressed="${cache.status === v}">${l} <span>${n ?? counts[v] ?? 0}</span></button>`).join('');
  };

  const draw = () => {
    const pages = Math.max(1, Math.ceil(total / CATALOG_LIMIT));
    const filtered = cache.keyword.trim() || cache.status || cache.kind;
    results.innerHTML = items.length ? `<ul class="tpc-grid" role="list">${items.map(t => templateCatalogCard(t)).join('')}</ul>` :
      `<div class="tpc-empty">${tplIcon(filtered ? 'search' : 'exam', 28)}<strong>${filtered ? 'Không có mẫu phù hợp' : 'Chưa có mẫu phiếu nào'}</strong>
        <span>${filtered ? 'Thử từ khóa khác hoặc bỏ bớt bộ lọc.' : 'Bấm “Tạo mẫu” để soạn mẫu phiếu đầu tiên.'}</span>
        ${filtered ? '<button type="button" class="btn btn-outline btn-sm" id="tpl-reset">Xóa bộ lọc</button>' : ''}</div>`;
    if (total > 0) results.insertAdjacentHTML('beforeend', `<nav class="pagination" aria-label="Phân trang mẫu phiếu">
      <span>Trang ${cache.page}/${pages} · ${total} mẫu</span>${paginationControls('tpl', cache.page, pages)}</nav>`);
    results.querySelectorAll('[data-open-tpl]').forEach(b => b.addEventListener('click', () =>
      navigate(`/admin/templates/${encodeURIComponent(b.dataset.openTpl)}`, {origin:{type:'admin-templates', label:'Về danh sách mẫu', path:'/admin/templates'}})));
    results.querySelector('#tpl-reset')?.addEventListener('click', () => {
      cache.keyword = ''; cache.status = ''; cache.kind = ''; cache.page = 1;
      const q = root.querySelector('#tpl-q'); q.value = ''; q.dispatchEvent(new Event('live-search-reset'));
      root.querySelector('#tpl-q-clear').hidden = true;
      root.querySelectorAll('#tpl-kind [data-kind]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.kind === '')));
      live.schedule(null, {immediate:true});
    });
    root.querySelector('#tpl-prev')?.addEventListener('click', () => { cache.page = Math.max(1, cache.page - 1); live.schedule(null, {immediate:true}); });
    root.querySelector('#tpl-next')?.addEventListener('click', () => { cache.page = Math.min(pages, cache.page + 1); live.schedule(null, {immediate:true}); });
    bindPageJump(root, 'tpl', page => { cache.page = page; return live.schedule(null, {immediate:true}); });
  };

  async function load(_, ticket) {
    const mine = ++revision;
    const query = new URLSearchParams({page:String(cache.page), limit:String(CATALOG_LIMIT)});
    if (cache.keyword.trim()) query.set('keyword', cache.keyword.trim());
    if (cache.sort) query.set('sort', cache.sort);
    if (cache.status) query.set(native ? 'status' : 'is_active', native ? cache.status : (cache.status === 'DANG_DUNG' ? '1' : '0'));
    if (cache.kind) query.set('type', cache.kind);
    const res = await apiRequest(`/api/templates/all?${query}`, {signal:ticket?.signal});
    if (mine !== revision || !results.isConnected || (ticket && !ticket.isCurrent())) return false;
    if (!res.ok) {
      results.innerHTML = `<div class="inline-notice notice-danger" role="alert">${esc(res.message)}</div><button type="button" class="btn btn-outline btn-sm" id="tpl-retry">Thử lại</button>`;
      results.querySelector('#tpl-retry').onclick = () => live.schedule(null, {immediate:true});
      return false;
    }
    items = Array.isArray(res.data) ? res.data : [];
    total = Number(res.total ?? items.length);
    counts = res.statusCounts || Object.fromEntries(Object.entries(items.reduce((a, t) => { const s = statusOf(t); a[s] = (a[s] || 0) + 1; return a; }, {})));
    const pages = Math.max(1, Math.ceil(total / CATALOG_LIMIT));
    if (cache.page > pages && total > 0) { cache.page = pages; return load(_, ticket); }
    drawStatus();
    draw();
    return true;
  }
  const live = createLiveSearch({pending() { results.innerHTML = searchSpinner(); }, run:load});

  const input = root.querySelector('#tpl-q');
  const clear = root.querySelector('#tpl-q-clear');
  bindSearchInput(input, value => { cache.keyword = value; cache.page = 1; clear.hidden = !value; live.schedule(value); });
  root.querySelector('#tpl-search').addEventListener('submit', e => { e.preventDefault(); live.schedule(input.value, {immediate:true}); });
  input.addEventListener('keydown', e => { if (e.key === 'Escape' && input.value) { e.preventDefault(); clear.click(); } });
  clear.addEventListener('click', () => {
    input.value = ''; input.dispatchEvent(new Event('live-search-reset'));
    cache.keyword = ''; cache.page = 1; clear.hidden = true; input.focus(); live.schedule('', {immediate:true});
  });
  root.querySelector('#tpl-sort').addEventListener('change', e => { cache.sort = e.target.value; cache.page = 1; live.schedule(null, {immediate:true}); });
  root.querySelector('#tpl-status').addEventListener('click', e => {
    const b = e.target.closest('[data-status]'); if (!b) return;
    cache.status = b.dataset.status; cache.page = 1;
    root.querySelectorAll('#tpl-status [data-status]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    live.schedule(null, {immediate:true});
  });
  root.querySelector('#tpl-kind')?.addEventListener('click', e => {
    const b = e.target.closest('[data-kind]'); if (!b) return;
    cache.kind = b.dataset.kind; cache.page = 1;
    root.querySelectorAll('#tpl-kind [data-kind]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    live.schedule(null, {immediate:true});
  });
  root.querySelector('#btn-create-tpl').addEventListener('click', e => (native || !legacyCreate) ? openTemplateCreate(e.currentTarget) : legacyCreate(e.currentTarget));
  drawStatus();
  await live.schedule(null, {immediate:true});
}

export function openTemplateCreate(opener) {
  openDialog({
    title:'Tạo mẫu phiếu', opener, size:'lg', initialFocus:'#tc-name',
    description:'Mẫu mới là một bản nháp. Bạn thêm phần, câu hỏi và đáp án, xem trước, rồi phát hành khi đã sẵn sàng.',
    bodyHtml:`<div class="tw-callout">${tplIcon('screen', 18)}<p><strong>Loại mẫu: Phiếu sàng lọc.</strong> Phiếu khám bệnh án do bác sĩ tác giả tạo trong mục “Mẫu khám” của bác sĩ; quản trị viên xem và xem trước các mẫu đó tại đây.</p></div>
      <div id="tc-err" class="inline-notice notice-danger" role="alert" hidden></div>
      <div class="form-stack">
        <div class="field"><label for="tc-name">Tên mẫu <span class="req-mark">*</span></label><input id="tc-name" maxlength="200" placeholder="VD: Sàng lọc mề đay ban đầu"></div>
        <div class="field"><label for="tc-code">Mã mẫu <span class="req-mark">*</span></label>
          <input id="tc-code" class="tw-mono" maxlength="50" spellcheck="false" autocapitalize="characters" placeholder="SANG_LOC_MAY_DAY" aria-describedby="tc-code-hint">
          <small id="tc-code-hint" class="field-help">Tự gợi ý từ tên. ${esc(CODE_HINT)} Không đổi được sau khi tạo.</small></div>
        <div class="field"><label for="tc-desc">Mô tả</label><textarea id="tc-desc" rows="3" maxlength="1000" placeholder="Mẫu dùng khi nào, cho ai"></textarea></div>
      </div>`,
    onMount(dlg) {
      const name = dlg.querySelector('#tc-name'), code = dlg.querySelector('#tc-code');
      name.addEventListener('input', () => { if (!code.dataset.touched) code.value = suggestCode(name.value); });
      code.addEventListener('input', () => { code.dataset.touched = code.value ? '1' : ''; code.value = code.value.toUpperCase(); });
    },
    footerButtons:[{label:'Hủy'}, {label:'Tạo bản nháp', variant:'btn-primary', async onClick(dlg) {
      const err = dlg.querySelector('#tc-err');
      const name = dlg.querySelector('#tc-name').value.trim(), code = dlg.querySelector('#tc-code').value.trim();
      const problem = !name ? ['#tc-name', 'Chưa nhập tên mẫu.'] : !/^[A-Z][A-Z0-9_]{2,49}$/.test(code) ? ['#tc-code', 'Mã mẫu chưa đúng định dạng. ' + CODE_HINT] : null;
      if (problem) { err.textContent = problem[1]; err.hidden = false; dlg.querySelector(problem[0]).focus(); return true; }
      const res = await apiRequest('/api/templates', {method:'POST', body:{code_template:code, name, description:dlg.querySelector('#tc-desc').value.trim() || null}});
      if (!res.ok) { err.textContent = explain(res); err.hidden = false; if (res.code === 9996) dlg.querySelector('#tc-code').focus(); return true; }
      showToast('Đã tạo bản nháp ' + code, 'success');
      setTimeout(() => navigate(`/admin/templates/${encodeURIComponent(code)}`, {origin:{type:'admin-templates', label:'Về danh sách mẫu', path:'/admin/templates'}}));
    }}],
  });
}

/* ---------------------------------------------------------------- workspace */

export async function renderTemplateWorkspace(root, code) {
  clearDirtyGuard();
  const cache = appState.viewCache.adminTemplates;
  cache.workspace ??= {};
  const view = cache.workspace[code] ??= {tab:'structure', section:null, pages:{}, version:null};
  const answers = new Map();
  let tpl = null;
  let quizEditor = null;
  setDirtyGuard(()=>Boolean(quizEditor?.dirty));

  async function load() {
    const first = !tpl;
    if (first) root.innerHTML = renderSkeleton('Đang tải mẫu ' + code + '…');
    const marker = root.firstElementChild;
    const q = view.version ? '?version=' + encodeURIComponent(view.version) : '';
    const res = await apiRequest(`/api/templates/${encodeURIComponent(code)}${q}`);
    if(root.firstElementChild!==marker && (first || root.firstElementChild?.dataset.templateCode!==code))return;
    if (!res.ok) {
      if (view.version && res.code === 9992) { view.version = null; return load(); }
      root.innerHTML = `<div class="back-bar"><button type="button" id="tw-back" class="btn btn-outline btn-sm">← Mẫu phiếu</button></div>
        <div class="inline-notice notice-danger" role="alert">${esc(res.message)}</div>`;
      root.querySelector('#tw-back').onclick = () => navigate('/admin/templates');
      return;
    }
    tpl = res.data;
    tpl.sections = Array.isArray(tpl.sections) ? tpl.sections : [];
    tpl.status = statusOf(tpl);
    if(quizEditor && (!tpl.can_edit || !tpl.sections.some(section=>String(section.section_id)===quizEditor.section &&
      (!quizEditor.question || section.questions.some(question=>String(question.id)===quizEditor.question)))))quizEditor=null;
    if (!tpl.sections.some(s => String(s.section_id) === String(view.section))) view.section = tpl.sections[0]?.section_id ?? null;
    render();
  }

  const allQuestions = () => tpl.sections.flatMap(s => s.questions.map(q => ({...q, section_id:s.section_id, section_title:s.title})));
  const byCode = () => new Map(allQuestions().map(q => [q.question_id, q]));
  const descendants = q => {
    const out = new Set([q.question_id]); let grew = true;
    const list = allQuestions();
    while (grew) { grew = false; for (const x of list) if (x.parent_question_id && out.has(x.parent_question_id) && !out.has(x.question_id)) { out.add(x.question_id); grew = true; } }
    out.delete(q.question_id); return out;
  };
  const conditionText = q => {
    const index = byCode();
    const rules = Array.isArray(q.visibility?.conditions) && q.visibility.conditions.length ? q.visibility.conditions
      : q.parent_question_id ? [[q.parent_question_id, q.visibility?.gia_tri || []]] : [];
    const part = ([key, values = []]) => {
      const parent = index.get(key);
      const label = v => parent?.type_question === 'boolean' ? (v === 'true' ? 'Có' : v === 'false' ? 'Không' : v)
        : parent?.options?.find(o => o.option_value === v)?.option_text || v;
      const name = parent ? `“${parent.question_text}”` : key;
      return values?.length ? `${name} = ${values.map(label).join(' / ')}` : `${name} đã được trả lời`;
    };
    return rules.length ? 'Hiện khi ' + rules.map(part).join(' và ') : '';
  };

  async function act(promise, success) {
    const res = await promise;
    if (!res.ok) { showToast(explain(res), 'error'); return null; }
    if (success) showToast(success, 'success');
    await load();
    return res;
  }

  function header() {
    const editable = tpl.can_edit === true;
    const screening = tpl.record_type === 'PHAN_LOAI';
    const qCount = allQuestions().length;
    const versions = Array.isArray(tpl.versions) ? tpl.versions : [];
    const draftOther = !editable && tpl.has_draft && tpl.status !== 'NHAP' ? versions.find(v => v.status === 'NHAP') : null;
    const buttons = [];
    if (editable) {
      buttons.push(`<button type="button" class="btn btn-primary btn-sm" data-tw-act="publish" ${qCount ? '' : 'disabled aria-describedby="tw-publish-help"'}>Phát hành</button>`);
      if(!qCount)buttons.push('<small id="tw-publish-help">Cần ít nhất 1 câu hỏi để phát hành.</small>');
    } else if (screening) {
      if (draftOther) buttons.push(`<button type="button" class="btn btn-primary btn-sm" data-tw-version="${esc(draftOther.version)}">${tplIcon('edit', 16)} Mở bản nháp v${esc(draftOther.version)}</button>`);
      else buttons.push(`<button type="button" class="btn btn-primary btn-sm" data-tw-act="version">${tplIcon('layers', 16)} Tạo phiên bản mới để sửa</button>`);
      if (tpl.status === 'DANG_DUNG') buttons.push('<button type="button" class="btn btn-outline btn-sm" data-tw-act="archive">Ngừng dùng</button>');
      if (tpl.status === 'NGUNG_DUNG') buttons.push('<button type="button" class="btn btn-outline btn-sm" data-tw-act="reactivate">Dùng lại phiên bản này</button>');
    }
    const note = tpl.edit_block === 'doctor_authored'
      ? `${tplIcon('lock', 16)}<span>Phiếu khám bệnh án do <strong>bác sĩ tác giả</strong> soạn và phát hành. Quản trị viên xem cấu trúc và xem trước.</span>`
      : tpl.edit_block === 'published'
        ? `${tplIcon('lock', 16)}<span>Phiên bản ${esc(STATUS[tpl.status]?.toLowerCase() || '')} không sửa trực tiếp. ${draftOther ? 'Mở bản nháp để tiếp tục chỉnh sửa.' : 'Tạo phiên bản mới: bản hiện tại vẫn dùng cho tới khi bạn phát hành bản mới.'}</span>`
        : '';
    return `<div class="back-bar"><button type="button" id="tw-back" class="btn btn-outline btn-sm">${tplIcon('back', 16)} Mẫu phiếu</button></div>
      <header class="card tw-head">
        <span class="tpc-icon" data-kind="${screening ? 'screen' : 'exam'}">${tplIcon(screening ? 'screen' : 'exam', 26)}</span>
        <div class="tw-id">
          <p class="tw-kicker">${esc(KIND[tpl.record_type] || 'Mẫu phiếu')}</p>
          <div class="tw-title"><h1 class="page-title">${esc(tpl.name)}</h1>${statusPill(tpl.status)}</div>
          <p class="tw-meta"><span class="ar-code">${esc(tpl.code_template)}</span>
            ${versions.length > 1 ? `<label class="tw-version">Phiên bản <select id="tw-version">${versions.map(v => `<option value="${esc(v.version)}" ${String(v.version) === String(tpl.version) ? 'selected' : ''}>v${esc(v.version)} · ${esc(STATUS[v.status] || v.status)}</option>`).join('')}</select></label>` : `<span>Phiên bản ${esc(tpl.version)}</span>`}
            <span>${tpl.sections.length} phần · ${qCount} câu hỏi</span>${dateText(tpl.updated_at) ? `<span>Cập nhật ${dateText(tpl.updated_at)}</span>` : ''}</p>
        </div>
        <div class="tw-actions">${buttons.join('')}</div>
      </header>
      ${editable ? '' : `<p class="tw-note" data-mode="lock">${note}</p>`}`;
  }

  function sectionList(mode) {
    const editable = tpl.can_edit === true && mode === 'structure';
    const visible = mode === 'preview' ? previewVisible(allQuestions(), answers, true) : null;
    return `<aside class="card tw-sections" aria-label="Các phần của mẫu">
      <div class="tw-pane-head"><h2>Các phần</h2><span class="tw-count">${tpl.sections.length}</span></div>
      ${tpl.sections.length ? `<ol class="tw-sec-list">${tpl.sections.map((s, i) => {
        const shown = visible ? s.questions.filter(q => visible.has(q.question_id)) : s.questions;
        const done = visible ? shown.filter(q => (answers.get(q.question_id) || []).length).length : 0;
        return `<li><button type="button" class="tw-sec-item" data-sec="${esc(s.section_id)}" ${String(s.section_id) === String(view.section) ? 'aria-current="true"' : ''}>
          <span class="tw-sec-no">${i + 1}</span><span class="tw-sec-name">${esc(s.title)}</span>
          <span class="tw-sec-count">${visible ? `${done}/${shown.length}` : `${s.questions.length} câu`}</span></button></li>`;
      }).join('')}</ol>` : '<p class="tw-empty-line">Chưa có phần nào.</p>'}
      ${editable && tpl.sections.length ? `<button type="button" class="btn btn-outline tw-builder-add-section" data-sec-add>${tplIcon('plus',17)} Thêm phần</button>` : ''}
    </aside>`;
  }

  function structurePane() {
    const section = tpl.sections.find(s => String(s.section_id) === String(view.section));
    if (!section) return `<section class="card tw-main"><div class="tw-blank tw-builder-empty"><span class="tw-empty-icon">${tplIcon('layers',24)}</span><strong>Mẫu chưa có phần nào</strong>
      ${tpl.can_edit ? `<p>Thêm một phần để nhóm các câu hỏi cùng chủ đề.</p>
        <button type="button" class="btn btn-primary" data-sec-add>${tplIcon('plus',17)} Thêm phần</button>` : ''}</div></section>`;
    const editable = tpl.can_edit === true;
    const index = tpl.sections.indexOf(section);
    const audience = {patient:'Bệnh nhân', doctor:'Bác sĩ', patdoc:'Bệnh nhân và bác sĩ'}[section.filled_by];
    const key = 'twq-' + section.section_id;
    const page = listPage(section.questions, view.pages[key], QUESTIONS_PER_PAGE);
    view.pages[key] = page.current;
    const offset = (page.current - 1) * QUESTIONS_PER_PAGE;
    const row = (q, i) => {
      const n = offset + i + 1;
      const range = q.type_question === 'number' && (q.min != null || q.max != null || q.unit)
        ? `<span class="tw-tag">${[q.min != null || q.max != null ? `${q.min ?? '…'} – ${q.max ?? '…'}` : '', q.unit || ''].filter(Boolean).map(esc).join(' ')}</span>` : '';
      const cond = conditionText(q);
      return `<li class="tw-q quiz-card" data-q="${esc(q.id)}">
        <span class="tw-q-no" aria-label="Câu ${n}">${n}</span>
        <div class="tw-q-body">
          <p class="tw-q-text">${esc(q.question_text)}${q.is_required === '1' ? ' <span class="tw-req">Bắt buộc</span>' : ''}</p>
          <p class="tw-q-tags"><span class="tw-type" data-type="${esc(q.type_question)}">${tplIcon(q.type_question, 14)} ${esc(typeLabel[q.type_question] || q.type_question)}</span>${range}
            ${cond ? `<span class="tw-branch">${tplIcon('branch', 14)} ${esc(cond)}</span>` : ''}</p>
          ${quizAnswer(q)}
        </div>
        ${editable ? `<div class="tw-q-actions">
          <button type="button" class="tw-icon-btn" data-q-move="-1" aria-label="Chuyển câu ${n} lên" ${n === 1 ? 'disabled' : ''}>${tplIcon('up', 16)}</button>
          <button type="button" class="tw-icon-btn" data-q-move="1" aria-label="Chuyển câu ${n} xuống" ${n === section.questions.length ? 'disabled' : ''}>${tplIcon('down', 16)}</button>
          <button type="button" class="tw-icon-btn" data-q-edit aria-label="Sửa câu ${n}">${tplIcon('edit', 16)}</button>
          <button type="button" class="tw-icon-btn is-danger" data-q-del aria-label="Xóa câu ${n}">${tplIcon('trash', 16)}</button></div>` : ''}
      </li>`;
    };
    const composing=quizEditor?.section===String(section.section_id) && !quizEditor.question;
    const canAddVisitType = appState.nativeSchema && editable && tpl.record_type === 'PHAN_LOAI'
      && !allQuestions().some(question=>question.question_id === intakeVisitQuestionCode);
    return `<section class="quiz-workspace" aria-labelledby="tw-sec-title">
      <div class="card tw-main tw-main-head quiz-section-head">
        <div><p class="tw-kicker">Phần ${index + 1}/${tpl.sections.length}</p><h2 id="tw-sec-title">${esc(section.title)}</h2>
          ${audience ? `<small class="muted">Đối tượng điền · ${audience}</small>` : ''}</div>
        ${editable ? `<div class="tw-sec-actions">
          <button type="button" class="btn btn-primary btn-sm" data-q-add>${tplIcon('plus',17)} Thêm câu hỏi</button>
          ${canAddVisitType ? '<button type="button" class="btn btn-outline btn-sm" data-q-add-visit>Thêm loại lượt khám</button>' : ''}
          <details class="tw-builder-section-menu"><summary>Thao tác phần ${tplIcon('down',15)}</summary>
            <div class="tw-builder-menu-body tw-builder-menu-actions">
              <button type="button" class="btn btn-outline btn-sm" data-sec-rename>${tplIcon('edit', 15)} Đổi tên</button>
              <button type="button" class="btn btn-outline btn-sm" data-sec-move="-1" ${index === 0 ? 'disabled' : ''}>${tplIcon('up', 16)} Chuyển phần lên</button>
              <button type="button" class="btn btn-outline btn-sm" data-sec-move="1" ${index === tpl.sections.length - 1 ? 'disabled' : ''}>${tplIcon('down', 16)} Chuyển phần xuống</button>
              <button type="button" class="btn btn-danger-soft btn-sm" data-sec-del>${tplIcon('trash', 15)} Xóa phần</button></div>
          </details></div>` : ''}
      </div>
      ${section.questions.length ? `<ol class="tw-q-list quiz-card-list">${page.items.map(row).join('')}</ol>` : composing ? '' :
        `<div class="card tw-blank tw-builder-empty"><span class="tw-empty-icon">${tplIcon('text',24)}</span><strong>Phần này chưa có câu hỏi</strong></div>`}
      ${page.totalPages > 1 ? listPageControls(page, key, 'Phân trang câu hỏi của phần ' + section.title) : ''}
      <div data-quiz-new-slot></div>
    </section>`;
  }

  function previewPane() {
    const section = tpl.sections.find(s => String(s.section_id) === String(view.section));
    if (!section) return '<section class="card tw-main tw-blank"><strong>Mẫu chưa có nội dung để xem trước.</strong></section>';
    const index = tpl.sections.indexOf(section);
    const visible = previewVisible(allQuestions(), answers, true);
    const rows = section.questions.map(q => `<div class="tw-pv-row" data-pv-row="${esc(q.question_id)}" ${visible.has(q.question_id) ? '' : 'hidden'}>
      ${q.parent_question_id ? `<span class="tw-pv-branch">${tplIcon('branch', 13)} Câu phụ</span>` : ''}${previewField(q, answers)}</div>`).join('');
    const prev = tpl.sections[index - 1], next = tpl.sections[index + 1];
    return `<section class="card tw-main tw-preview" aria-labelledby="tw-sec-title">
      <div class="tw-main-head"><div><p class="tw-kicker">Phần ${index + 1}/${tpl.sections.length}</p><h2 id="tw-sec-title">${esc(section.title)}</h2></div>
        <button type="button" class="btn btn-outline btn-sm" id="tw-pv-reset" ${answers.size ? '' : 'disabled'}>Xóa câu trả lời thử</button></div>
      <form class="tw-pv-form form-stack" id="tw-pv-form" novalidate>${rows || '<p class="tw-empty-line">Phần này chưa có câu hỏi.</p>'}</form>
      <p class="tw-empty-line" id="tw-pv-none" ${rows && section.questions.some(q => visible.has(q.question_id)) ? 'hidden' : ''}>${section.questions.length ? 'Các câu trong phần này chỉ hiện khi trả lời câu điều kiện ở phần khác.' : ''}</p>
      ${prev || next ? `<div class="tw-pv-nav">
        ${prev ? `<button type="button" class="btn btn-outline btn-sm" data-sec="${esc(prev.section_id)}">${tplIcon('back', 15)} ${esc(prev.title)}</button>` : '<span></span>'}
        ${next ? `<button type="button" class="btn btn-primary btn-sm" data-sec="${esc(next.section_id)}">${esc(next.title)} ${tplIcon('arrow', 15)}</button>` : ''}
      </div>` : ''}
    </section>`;
  }

  function settingsPane() {
    return `<section class="card tw-main tw-builder-settings">
      <div class="tw-main-head"><h2>Thông tin mẫu</h2>
        ${tpl.can_edit ? `<button type="button" class="btn btn-outline btn-sm" data-tw-act="meta">${tplIcon('edit',16)} Sửa thông tin</button>` : ''}</div>
      <dl class="tw-builder-meta"><dt>Tên mẫu</dt><dd>${esc(tpl.name)}</dd><dt>Mô tả</dt><dd>${esc(tpl.description || 'Chưa có mô tả')}</dd></dl>
      ${tpl.can_edit ? '<div class="tw-builder-danger"><div><strong>Xóa bản nháp</strong><p>Xóa toàn bộ phần và câu hỏi trong bản nháp này.</p></div><button type="button" class="btn btn-danger-soft btn-sm" data-tw-act="delete">Xóa bản nháp</button></div>' : ''}
    </section>`;
  }

  function render() {
    const tab = view.tab;
    root.innerHTML = `<div class="tw-builder" data-template-code="${esc(code)}">${header()}
      ${templateTabs('tw',tab)}
      <div id="tw-panel" role="tabpanel" aria-labelledby="tw-tab-${tab}">${tab === 'settings' ? settingsPane() : `
        ${tab === 'preview' ? `<p class="tw-callout tw-pv-note">${tplIcon('eye',18)} Câu trả lời thử chỉ dùng để xem cách hiển thị của phiếu.</p>` : ''}
        <div class="tw-split">${sectionList(tab)}${tab === 'preview' ? previewPane() : structurePane()}</div>`}
      </div></div>`;
    if(tab==='structure' && quizEditor?.section===String(view.section)){
      const slot=quizEditor.question ? root.querySelector(`[data-q="${CSS.escape(quizEditor.question)}"]`) : root.querySelector('[data-quiz-new-slot]');
      slot?.append(quizEditor.node);
    }
    bind(tab);
  }

  async function discardQuiz(opener) {
    if(quizEditor?.saving)return false;
    if(quizEditor?.dirty && !await confirmDialog({title:'Bỏ thay đổi của câu hỏi?',confirmLabel:'Bỏ thay đổi',opener}))return false;
    quizEditor=null;
    return true;
  }

  function bind(tab) {
    root.querySelector('#tw-back').onclick = () => navigate('/admin/templates');
    root.querySelector('#tw-version')?.addEventListener('change', async e => {
      const version=e.target.value;
      if(!await discardQuiz(e.target)){e.target.value=tpl.version;return;}
      view.version=version;answers.clear();tpl=null;load();
    });
    root.querySelectorAll('[data-tw-version]').forEach(b=>b.addEventListener('click',async()=>{
      if(!await discardQuiz(b))return;
      view.version=b.dataset.twVersion;answers.clear();tpl=null;load();
    }));
    bindTemplateTabs(root, target => { if(target !== view.tab){ view.tab = target; render(); } });
    root.querySelectorAll('[data-sec]').forEach(b => b.addEventListener('click', () => {
      view.section = b.dataset.sec; render();
      root.querySelector(`.tw-sec-item[data-sec="${CSS.escape(String(view.section))}"]`)?.focus();
    }));
    root.querySelectorAll('[data-tw-act]').forEach(b => b.addEventListener('click', () => templateAction(b.dataset.twAct, b)));
    if(tab === 'settings')return;
    const section = tpl.sections.find(s => String(s.section_id) === String(view.section));

    if (tab === 'preview') {
      const form = root.querySelector('#tw-pv-form');
      form?.addEventListener('input', e => {
        const el = e.target.closest('[data-pv-q]'); if (!el) return;
        savePreviewInput(el, answers);
        const visible = previewVisible(allQuestions(), answers, true);
        form.querySelectorAll('[data-pv-row]').forEach(r => { r.hidden = !visible.has(r.dataset.pvRow); });
        root.querySelector('#tw-pv-none').hidden = [...form.querySelectorAll('[data-pv-row]')].some(r => !r.hidden);
        root.querySelector('#tw-pv-reset').disabled = false;
        root.querySelectorAll('.tw-sec-item').forEach(item => {
          const s = tpl.sections.find(x => String(x.section_id) === item.dataset.sec);
          const shown = s.questions.filter(q => visible.has(q.question_id));
          item.querySelector('.tw-sec-count').textContent = `${shown.filter(q => (answers.get(q.question_id) || []).length).length}/${shown.length}`;
        });
      });
      form?.addEventListener('submit', e => e.preventDefault());
      root.querySelector('#tw-pv-reset')?.addEventListener('click', () => { answers.clear(); render(); });
      return;
    }
    if (section) attachListPagination(root, 'twq-' + section.section_id, d => { view.pages['twq-' + section.section_id] += d; }, render);
    if (tpl.can_edit !== true) return;

    root.querySelector('[data-sec-add]')?.addEventListener('click', e => addSection(e.currentTarget));
    if (!section) return;
    root.querySelector('[data-q-add-visit]')?.addEventListener('click', async event=>{
      const button=event.currentTarget;
      if(quizEditor){
        showToast('Lưu hoặc hủy câu hỏi đang soạn trước khi thêm loại lượt khám.','warn');
        return;
      }
      button.disabled=true;
      const result=await act(apiRequest(`/api/templates/sections/${encodeURIComponent(section.section_id)}/questions`,{
        method:'POST',body:intakeVisitPreset(),
      }), 'Đã thêm loại lượt khám vào bản nháp. Phát hành khi đã kiểm tra.');
      if(!result && button.isConnected)button.disabled=false;
    });
    root.querySelectorAll('[data-sec-move]').forEach(b => b.addEventListener('click', async () => {
      const order = tpl.sections.indexOf(section) + 1 + Number(b.dataset.secMove);
      b.disabled = true;
      if(!await act(apiRequest(`/api/templates/sections/${section.section_id}`, {method:'PUT', body:{order:String(order)}})))b.disabled=false;
    }));
    root.querySelector('[data-sec-rename]')?.addEventListener('click', e => renameSection(section, e.currentTarget));
    root.querySelector('[data-sec-del]')?.addEventListener('click', async e => {
      const ok = await confirmDialog({title:'Xóa phần “' + section.title + '”?', danger:true, confirmLabel:'Xóa phần', opener:e.currentTarget,
        message:section.questions.length ? `${section.questions.length} câu hỏi trong phần này cũng bị xóa khỏi bản nháp.` : 'Phần này chưa có câu hỏi.'});
      if (ok) await act(apiRequest(`/api/templates/sections/${section.section_id}`, {method:'DELETE'}), 'Đã xóa phần');
    });
    root.querySelector('[data-q-add]')?.addEventListener('click', e => openQuestionEditor(section, null, e.currentTarget));
    root.querySelectorAll('.tw-q').forEach(li => {
      const q = section.questions.find(x => String(x.id) === li.dataset.q);
      li.querySelector('[data-q-edit]')?.addEventListener('click', e => openQuestionEditor(section, q, e.currentTarget));
      li.querySelectorAll('[data-q-move]').forEach(b => b.addEventListener('click', async () => {
        b.disabled = true;
        const order = section.questions.indexOf(q) + 1 + Number(b.dataset.qMove);
        if(!await act(apiRequest(`/api/templates/questions/${q.id}`, {method:'PUT', body:{order:String(order)}})))b.disabled=false;
      }));
      li.querySelector('[data-q-del]')?.addEventListener('click', async e => {
        const kids = descendants(q).size;
        const ok = await confirmDialog({title:'Xóa câu hỏi?', description:q.question_text, danger:true, confirmLabel:'Xóa câu hỏi', opener:e.currentTarget,
          message:kids ? `${kids} câu phụ phụ thuộc vào câu này cũng bị xóa.` : 'Câu hỏi và các đáp án của nó bị xóa khỏi bản nháp.'});
        if (ok) await act(apiRequest(`/api/templates/questions/${q.id}`, {method:'DELETE'}), 'Đã xóa câu hỏi');
      });
    });
  }

  function addSection(opener) {
    openDialog({title:'Thêm phần', opener, size:'compact', initialFocus:'#tw-new-sec',
      bodyHtml:`<form id="tw-add-sec" class="form-stack">
        <div id="tw-new-sec-error" class="inline-notice notice-danger" role="alert" hidden></div>
        <div class="field"><label for="tw-new-sec">Tên phần</label>
          <input id="tw-new-sec" maxlength="200" placeholder="VD: Triệu chứng" required></div>
        <button type="submit" class="btn btn-primary">Thêm phần</button>
      </form>`,
      onMount(dlg,{close}) {
        const form=dlg.querySelector('#tw-add-sec'), field=dlg.querySelector('#tw-new-sec');
        form.onsubmit=async event=>{
          event.preventDefault();
          const title=field.value.trim(), button=form.querySelector('button'), error=dlg.querySelector('#tw-new-sec-error');
          if(!title){field.value='';field.reportValidity();return;}
          if(button.disabled)return;
          button.disabled=true;error.hidden=true;
          const res=await apiRequest(`/api/templates/${encodeURIComponent(tpl.code_template)}/sections`,{method:'POST',body:{title}});
          if(!res.ok){button.disabled=false;error.textContent=explain(res);error.hidden=false;return;}
          view.section=res.data.section_id;
          showToast('Đã thêm phần “'+title+'”','success');
          if(dlg.isConnected)close();
          if(!opener.isConnected)return;
          await load();
          root.querySelector('[data-q-add]')?.focus();
        };
      }
    });
  }

  function renameSection(section, opener) {
    openDialog({title:'Đổi tên phần', opener, size:'compact', bodyHtml:`<div id="rs-err" class="inline-notice notice-danger" role="alert" hidden></div>
      <div class="field"><label for="rs-title">Tên phần</label><input id="rs-title" maxlength="200" value="${esc(section.title)}"></div>`,
    footerButtons:[{label:'Hủy'}, {label:'Lưu', variant:'btn-primary', async onClick(dlg) {
      const title = dlg.querySelector('#rs-title').value.trim();
      const err = dlg.querySelector('#rs-err');
      if (!title) { err.textContent = 'Chưa nhập tên phần.'; err.hidden = false; return true; }
      if (title === section.title) return;
      const res = await apiRequest(`/api/templates/sections/${section.section_id}`, {method:'PUT', body:{title}});
      if (!res.ok) { err.textContent = explain(res); err.hidden = false; return true; }
      showToast('Đã đổi tên phần', 'success'); setTimeout(load);
    }}]});
  }

  async function templateAction(action, button) {
    const base = `/api/templates/${encodeURIComponent(tpl.code_template)}`;
    const atVersion = base + '?version=' + encodeURIComponent(tpl.version);
    if (action === 'meta') return editMeta(button);
    if(action==='publish' && quizEditor?.dirty){
      showToast('Hãy lưu câu hỏi đang soạn trước khi phát hành.','error');
      return;
    }
    const confirmations = {
      publish:{title:`Phát hành phiên bản ${tpl.version}?`, confirmLabel:'Phát hành',
        message:tpl.record_type === 'PHAN_LOAI' ? 'Mỗi lúc chỉ một bộ câu hỏi sàng lọc được dùng: phiên bản hoặc mẫu sàng lọc đang dùng sẽ chuyển sang Ngừng dùng. Sau khi phát hành, phiên bản này không sửa được nữa.' : 'Sau khi phát hành, phiên bản này không sửa được nữa.'},
      delete:{title:'Xóa bản nháp?', danger:true, confirmLabel:'Xóa bản nháp', message:'Bản nháp v' + tpl.version + ' và toàn bộ phần, câu hỏi trong đó sẽ bị xóa.'},
      archive:{title:'Ngừng dùng phiên bản ' + tpl.version + '?', danger:true, confirmLabel:'Ngừng dùng', message:'Mẫu sẽ không được dùng để tạo phiếu mới. Phiếu đã điền vẫn giữ nguyên.'},
      reactivate:{title:'Dùng lại phiên bản ' + tpl.version + '?', confirmLabel:'Dùng lại', message:'Phiên bản hoặc bộ sàng lọc đang dùng khác sẽ chuyển sang Ngừng dùng.'},
      version:{title:'Tạo phiên bản mới?', confirmLabel:'Tạo bản nháp', message:`Hệ thống sao chép toàn bộ phần, câu hỏi, đáp án của v${tpl.version} thành một bản nháp để bạn sửa. Bản đang dùng không thay đổi cho tới khi bạn phát hành bản mới.`},
    };
    if (!await confirmDialog({...confirmations[action], description:tpl.name, opener:button})) return;
    button.disabled = true;
    let res;
    if (action === 'publish') res = await apiRequest(atVersion, {method:'PUT', body:{is_active:'1'}});
    if (action === 'reactivate') res = await apiRequest(atVersion, {method:'PUT', body:{is_active:'1'}});
    if (action === 'archive') res = await apiRequest(atVersion, {method:'PUT', body:{is_active:'0'}});
    if (action === 'delete') res = await apiRequest(atVersion, {method:'DELETE'});
    if (action === 'version') res = await apiRequest(`${base}/versions?version=${encodeURIComponent(tpl.version)}`, {method:'POST', body:{}});
    if (!res.ok) { button.disabled = false; showToast(explain(res), 'error'); return; }
    const done = {publish:'Đã phát hành phiên bản ' + tpl.version, reactivate:'Đã dùng lại phiên bản ' + tpl.version, archive:'Đã ngừng dùng phiên bản ' + tpl.version,
      delete:'Đã xóa bản nháp', version:'Đã tạo bản nháp v' + (res.data?.version || '')};
    showToast(done[action], 'success');
    if (action === 'delete' && tpl.versions?.length <= 1) return navigate('/admin/templates');
    view.version = action === 'version' ? res.data?.version : action === 'delete' ? null : tpl.version;
    if (action === 'version') view.tab = 'structure';
    tpl = null; answers.clear();
    await load();
  }

  function editMeta(opener) {
    openDialog({title:'Sửa thông tin mẫu', opener, size:'lg', bodyHtml:`<div id="tm-err" class="inline-notice notice-danger" role="alert" hidden></div>
      <div class="form-stack"><div class="field"><label for="tm-name">Tên mẫu <span class="req-mark">*</span></label><input id="tm-name" maxlength="200" value="${esc(tpl.name)}"></div>
      <div class="field"><label>Mã mẫu</label><p class="ar-code">${esc(tpl.code_template)}</p></div>
      <div class="field"><label for="tm-desc">Mô tả</label><textarea id="tm-desc" rows="3" maxlength="1000">${esc(tpl.description || '')}</textarea></div></div>`,
    footerButtons:[{label:'Hủy'}, {label:'Lưu thông tin', variant:'btn-primary', async onClick(dlg) {
      const err = dlg.querySelector('#tm-err');
      const name = dlg.querySelector('#tm-name').value.trim(), description = dlg.querySelector('#tm-desc').value.trim();
      if (!name) { err.textContent = 'Chưa nhập tên mẫu.'; err.hidden = false; return true; }
      const res = await apiRequest(`/api/templates/${encodeURIComponent(tpl.code_template)}?version=${encodeURIComponent(tpl.version)}`, {method:'PUT', body:{name, description}});
      if (!res.ok) { err.textContent = explain(res); err.hidden = false; return true; }
      showToast('Đã lưu thông tin mẫu', 'success'); setTimeout(load);
    }}]});
  }

  async function openQuestionEditor(section, question, opener) {
    const questionId=question ? String(question.id) : null;
    if(quizEditor?.section===String(section.section_id) && quizEditor.question===questionId){
      quizEditor.node.querySelector('#qe-text').focus();
      return;
    }
    if(!await discardQuiz(opener) || !opener.isConnected)return;
    const editing = Boolean(question);
    const kids = editing ? descendants(question) : new Set();
    const lockedType = editing && kids.size > 0;
    const parents = allQuestions().filter(q => canBranchOn(q.type_question) && (!editing || (q.question_id !== question.question_id && !kids.has(q.question_id))));
    const multiRule = editing && Array.isArray(question.visibility?.conditions) && question.visibility.conditions.length > 1;
    const state = {type:question?.type_question || 'radio', parent:question?.parent_question_id || '', values:new Set(question?.visibility?.gia_tri || [])};
    const initialOptions = editing && isChoice(question.type_question) ? question.options.map(o => ({id:o.id, text:o.option_text, code:o.option_value, touched:true}))
      : [{text:'', code:'', touched:false}, {text:'', code:'', touched:false}];
    const optionSuggest = text => suggestCode(text).replace(/^MAU_/, '') || '';
    const typeOptions = TYPES.map(([value,label])=>`<option value="${value}" ${state.type===value?'selected':''}>${label}</option>`).join('');
    const groups = tpl.sections.map(s => {
      const list = parents.filter(q => String(q.section_id) === String(s.section_id));
      return list.length ? `<optgroup label="${esc(s.title)}">${list.map(q => `<option value="${esc(q.question_id)}" ${q.question_id === state.parent ? 'selected' : ''}>${esc(q.question_text)}</option>`).join('')}</optgroup>` : '';
    }).join('');

    const dlg=document.createElement('article');
    dlg.className='quiz-editor';
    const entry={node:dlg,section:String(section.section_id),question:questionId,dirty:false,saving:false};
    quizEditor=entry;
    dlg.innerHTML=`<form id="qe-form" class="qe-form" novalidate>
        <div class="quiz-editor-title">${tplIcon('edit',16)} <h3>${editing ? 'Câu '+(section.questions.indexOf(question)+1) : 'Câu hỏi mới'}</h3></div>
        <div id="qe-err" class="inline-notice notice-danger" role="alert" tabindex="-1" hidden></div>
        <div class="quiz-fields">
          <div class="field"><label for="qe-text">Nội dung câu hỏi</label>
            <textarea id="qe-text" rows="2" maxlength="1000" placeholder="VD: Bạn có bị ngứa không?" required>${esc(question?.question_text || '')}</textarea></div>
          <div class="field"><label for="qe-type">Kiểu trả lời</label><select id="qe-type" name="qe-type" ${lockedType?'disabled':''}>${typeOptions}</select>
            ${lockedType ? '<small class="field-help">Câu khác đang dựa vào kiểu trả lời này.</small>' : ''}</div>
        </div>
        <div data-quiz-answer-hint></div>
        <fieldset class="qe-block" id="qe-options"><legend>Các đáp án cho sẵn</legend>
          <ol class="qe-opt-list" id="qe-opt-list"></ol>
          <div class="quiz-option-footer"><button type="button" class="btn btn-outline btn-sm" id="qe-opt-add">${tplIcon('plus', 15)} Thêm đáp án</button>
            <label class="qe-switch"><input type="checkbox" data-quiz-codes> Hiện mã đáp án</label></div>
        </fieldset>
        <details class="qe-adv quiz-advanced" ${state.parent?'open':''}><summary>Cài đặt câu hỏi ${tplIcon('down',15)}</summary>
        <fieldset class="qe-block qe-number" id="qe-number"><legend>Giới hạn giá trị (không bắt buộc)</legend>
          <div class="qe-grid3">
            <div class="field"><label for="qe-min">Nhỏ nhất</label><input id="qe-min" type="number" step="any" value="${esc(question?.min ?? '')}"></div>
            <div class="field"><label for="qe-max">Lớn nhất</label><input id="qe-max" type="number" step="any" value="${esc(question?.max ?? '')}"></div>
            <div class="field"><label for="qe-unit">Đơn vị</label><input id="qe-unit" maxlength="50" placeholder="VD: điểm, kg" value="${esc(question?.unit || '')}"></div>
          </div></fieldset>
        <fieldset class="qe-block qe-branch"><legend>Điều kiện hiển thị</legend>
          ${multiRule ? `<p class="field-help">${tplIcon('branch', 14)} Câu này đang dùng ${question.visibility.conditions.length} điều kiện kết hợp. Điều kiện được giữ nguyên trừ khi bạn chọn lại bên dưới.</p>` : ''}
          <label class="qe-switch"><input type="checkbox" id="qe-branch-on" ${state.parent ? 'checked' : ''} ${parents.length ? '' : 'disabled'}><span>Chỉ hiện câu này khi một câu khác được trả lời</span></label>
          ${parents.length ? '' : '<p class="field-help">Cần có câu kiểu Chọn một, Chọn nhiều hoặc Có / Không để làm điều kiện.</p>'}
          <div id="qe-branch-body" class="qe-branch-body">
            <div class="field"><label for="qe-parent">Câu hỏi điều kiện</label><select id="qe-parent"><option value="">Chọn câu hỏi…</option>${groups}</select></div>
            <div id="qe-values"></div>
          </div></fieldset>
          <div class="field"><label for="qe-code">Mã câu hỏi</label><input id="qe-code" class="tw-mono" maxlength="50" spellcheck="false" ${editing ? 'disabled' : ''} value="${esc(question?.question_id || '')}" placeholder="Để trống để hệ thống tự tạo">
          <small class="field-help">${editing ? 'Mã không đổi được sau khi tạo.' : 'Mã dùng để tham chiếu câu hỏi trong dữ liệu và điều kiện. ' + esc(CODE_HINT)}</small></div></details>
        <div class="quiz-editor-footer">
          <label class="qe-switch"><input type="checkbox" role="switch" id="qe-required" ${question?.is_required === '1' ? 'checked' : ''}><span>Bắt buộc trả lời</span></label>
          <div class="tw-builder-controls"><button type="button" class="btn btn-outline btn-sm" data-quiz-cancel>Hủy</button>
            <button type="submit" class="btn btn-primary btn-sm">${editing?'Lưu câu hỏi':'Thêm câu hỏi'}</button></div>
        </div>
      </form>`;
    const form = dlg.querySelector('#qe-form');
    const list = dlg.querySelector('#qe-opt-list');
    const opts = initialOptions.map(o => ({...o}));
    const drawOptions = () => {
      list.innerHTML = opts.map((o, i) => `<li class="qe-opt">
        <span class="qe-opt-mark" data-type="${esc(state.type)}" aria-hidden="true"></span>
        <label class="sr-only" for="qe-opt-${i}">Đáp án ${i + 1}</label>
        <input id="qe-opt-${i}" data-opt-text="${i}" maxlength="200" placeholder="Đáp án ${i + 1}" value="${esc(o.text)}">
        <label class="sr-only" for="qe-optc-${i}">Mã đáp án ${i + 1}</label>
        <input id="qe-optc-${i}" class="tw-mono qe-opt-code" data-opt-code="${i}" maxlength="50" spellcheck="false" placeholder="MA_DAP_AN" value="${esc(o.code)}">
        <button type="button" class="tw-icon-btn" data-opt-move="${i}:-1" aria-label="Chuyển đáp án ${i + 1} lên" ${i === 0 ? 'disabled' : ''}>${tplIcon('up', 15)}</button>
        <button type="button" class="tw-icon-btn" data-opt-move="${i}:1" aria-label="Chuyển đáp án ${i + 1} xuống" ${i === opts.length - 1 ? 'disabled' : ''}>${tplIcon('down', 15)}</button>
        <button type="button" class="tw-icon-btn is-danger" data-opt-del="${i}" aria-label="Xóa đáp án ${i + 1}" ${opts.length <= 1 ? 'disabled' : ''}>${tplIcon('close', 15)}</button></li>`).join('');
    };
    const uniqueCode = (base, index) => {
      let codeValue = base || 'LUA_CHON_' + (index + 1), n = 2;
      while(opts.some((o,i)=>i!==index && o.code===codeValue)){
        const suffix='_'+n++;
        codeValue=(base || 'LUA_CHON').slice(0,50-suffix.length)+suffix;
      }
      return codeValue;
    };
    list.addEventListener('input', e => {
      const t = e.target;
      if (t.dataset.optText != null) {
        const i = Number(t.dataset.optText); opts[i].text = t.value;
        if (!opts[i].touched) { opts[i].code = uniqueCode(optionSuggest(t.value), i); list.querySelector(`[data-opt-code="${i}"]`).value = opts[i].code; }
      }
      if (t.dataset.optCode != null) { const i = Number(t.dataset.optCode); t.value = t.value.toUpperCase(); opts[i].code = t.value; opts[i].touched = Boolean(t.value); }
    });
    list.addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.target.dataset.optText != null) {
        e.preventDefault();
        const i = Number(e.target.dataset.optText);
        if (i === opts.length - 1) dlg.querySelector('#qe-opt-add').click(); else list.querySelector(`[data-opt-text="${i + 1}"]`)?.focus();
      }
    });
    list.addEventListener('click', e => {
      const mv = e.target.closest('[data-opt-move]'), del = e.target.closest('[data-opt-del]');
      if(mv || del)entry.dirty=true;
      if (mv) { const [i, d] = mv.dataset.optMove.split(':').map(Number); [opts[i], opts[i + d]] = [opts[i + d], opts[i]]; drawOptions(); list.querySelector(`[data-opt-text="${i + d}"]`)?.focus(); }
      if (del) { opts.splice(Number(del.dataset.optDel), 1); drawOptions(); list.querySelector('[data-opt-text]')?.focus(); }
    });
    dlg.querySelector('#qe-opt-add').addEventListener('click', () => {
      if (opts.length >= 50) return;
      opts.push({text:'', code:'', touched:false}); drawOptions(); list.querySelector(`[data-opt-text="${opts.length - 1}"]`).focus();
    });
    const drawValues = () => {
      const host = dlg.querySelector('#qe-values');
      const parent = parents.find(q => q.question_id === state.parent);
      if (!parent) { host.innerHTML = ''; return; }
      const choices = parent.type_question === 'boolean' ? [{option_value:'true', option_text:'Có'}, {option_value:'false', option_text:'Không'}] : parent.options || [];
      host.innerHTML = `<fieldset class="qe-values"><legend>Hiện khi trả lời một trong các đáp án</legend>
        <div class="qe-value-list">${choices.map((o, i) => `<label class="qe-chip"><input type="checkbox" value="${esc(o.option_value)}" id="qe-v-${i}" ${state.values.has(String(o.option_value)) ? 'checked' : ''}><span>${esc(o.option_text)}</span></label>`).join('')}</div>
        <p class="field-help">Không chọn đáp án nào: câu này hiện khi câu điều kiện có câu trả lời bất kỳ.</p></fieldset>`;
      host.querySelectorAll('input').forEach(c => c.addEventListener('change', () => { if (c.checked) state.values.add(c.value); else state.values.delete(c.value); form.dataset.branchTouched = '1'; }));
    };
    const sync = () => {
      state.type = form.elements['qe-type'].value;
      dlg.querySelector('#qe-options').hidden = !isChoice(state.type);
      dlg.querySelector('#qe-number').hidden = state.type !== 'number';
      dlg.querySelector('[data-quiz-answer-hint]').innerHTML=isChoice(state.type)?'':quizAnswer({type_question:state.type});
      list.querySelectorAll('.qe-opt-mark').forEach(m => { m.dataset.type = state.type; });
      const on = dlg.querySelector('#qe-branch-on').checked;
      dlg.querySelector('#qe-branch-body').hidden = !on;
    };
    form.elements['qe-type'].addEventListener('change',sync);
    dlg.querySelector('#qe-branch-on').addEventListener('change', e => {
      form.dataset.branchTouched = '1'; sync();
      if (e.target.checked) dlg.querySelector('#qe-parent').focus();
    });
    dlg.querySelector('#qe-parent').addEventListener('change', e => { state.parent = e.target.value; state.values.clear(); form.dataset.branchTouched = '1'; drawValues(); });
    drawOptions(); drawValues(); sync();
    form.addEventListener('input',event=>{if(!event.target.matches('[data-quiz-codes]'))entry.dirty=true;});
    dlg.querySelector('[data-quiz-cancel]').onclick=async event=>{
      if(!await discardQuiz(event.currentTarget))return;
      render();
      const target=editing ? root.querySelector(`[data-q="${CSS.escape(questionId)}"] [data-q-edit]`) : root.querySelector('[data-q-add]');
      target?.focus();
    };
    form.onsubmit=async event=>{
      event.preventDefault();
      if(entry.saving)return;
      const err = dlg.querySelector('#qe-err');
      const show = (msg, focus) => {
        err.textContent=msg;err.hidden=false;
        const target=focus ? dlg.querySelector(focus) : err;
        const advanced=target.closest('details');
        if(advanced)advanced.open=true;
        target.focus();
      };
      err.hidden = true;
      const text = dlg.querySelector('#qe-text').value.trim();
      const type = form.elements['qe-type'].value;
      if (!text) return show('Chưa nhập nội dung câu hỏi.', '#qe-text');
      if (/[<>]/.test(text)) return show('Nội dung không dùng ký tự < hoặc >.', '#qe-text');
      const body = {question_text:text, type_question:type, is_required:dlg.querySelector('#qe-required').checked ? '1' : '0'};
      if (isChoice(type)) {
        const options = opts.map(o => ({...o, text:o.text.trim(), code:o.code.trim()})).filter(o => o.text || o.code);
        if (!options.length) return show('Cần ít nhất một đáp án.', '[data-opt-text]');
        const seen = new Set();
        for (const [i, o] of options.entries()) {
          if (!o.text) return show(`Đáp án ${i + 1} chưa có nội dung.`);
          if (/[<>]/.test(o.text)) return show(`Đáp án ${i + 1} không dùng ký tự < hoặc >.`);
          o.code ||= 'LUA_CHON_' + (i + 1);
          if (!/^[A-Z0-9][A-Z0-9_]{0,49}$/.test(o.code)) return show(`Mã của đáp án “${o.text}” chỉ gồm chữ A–Z không dấu, số và dấu gạch dưới.`);
          if (seen.has(o.code)) return show(`Mã ${o.code} bị trùng. Mỗi đáp án cần một mã riêng.`);
          seen.add(o.code);
        }
        body.options = options.map((o, i) => ({...(o.id ? {id:String(o.id)} : {}), option_text:o.text, option_value:o.code, order:String(i + 1)}));
      } else if (editing && isChoice(question.type_question)) body.options = [];
      if (type === 'number') {
        const min = dlg.querySelector('#qe-min').value, max = dlg.querySelector('#qe-max').value;
        if (min !== '' && max !== '' && Number(min) > Number(max)) return show('Giá trị nhỏ nhất phải nhỏ hơn hoặc bằng giá trị lớn nhất.', '#qe-min');
        body.min = min === '' ? null : min; body.max = max === '' ? null : max;
        body.unit = dlg.querySelector('#qe-unit').value.trim() || null;
      }
      const branchOn = dlg.querySelector('#qe-branch-on').checked;
      if (!editing || form.dataset.branchTouched) {
        if (branchOn) {
          const parent = dlg.querySelector('#qe-parent').value;
          if (!parent) return show('Chọn câu hỏi điều kiện hoặc tắt “Chỉ hiện câu này khi…”.', '#qe-parent');
          body.parent_question_id = parent;
          body.show_if_answer = state.values.size ? JSON.stringify([...state.values]) : null;
        } else if (editing) { body.parent_question_id = null; body.show_if_answer = null; }
      }
      if (!editing) {
        const codeValue = dlg.querySelector('#qe-code').value.trim().toUpperCase();
        if (codeValue && !/^[A-Z][A-Z0-9_]{2,49}$/.test(codeValue)) return show('Mã câu hỏi chưa đúng định dạng. ' + CODE_HINT, '#qe-code');
        if (codeValue) body.question_id = codeValue;
      }
      const submit=form.querySelector('[type=submit]');
      entry.saving=true;submit.disabled=true;
      const res = editing
        ? await apiRequest(`/api/templates/questions/${question.id}`, {method:'PUT', body})
        : await apiRequest(`/api/templates/sections/${section.section_id}/questions`, {method:'POST', body});
      entry.saving=false;submit.disabled=false;
      if (!res.ok) return show(explain(res, res.code === 1004 ? 'Dữ liệu câu hỏi chưa hợp lệ. Kiểm tra lại đáp án, giới hạn số và điều kiện hiển thị.' : res.message));
      if(quizEditor!==entry || root.firstElementChild?.dataset.templateCode!==code)return;
      quizEditor=null;
      showToast(editing ? 'Đã lưu câu hỏi' : 'Đã thêm câu hỏi', 'success');
      if (!editing) { const key = 'twq-' + section.section_id; view.pages[key] = Math.ceil((section.questions.length + 1) / QUESTIONS_PER_PAGE); }
      await load();
      root.querySelector('[data-q-add]')?.focus({preventScroll:true});
    };
    render();
    dlg.querySelector('#qe-text').focus();
  }

  await load();
}
