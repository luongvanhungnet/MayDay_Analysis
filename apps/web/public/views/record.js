import {newestCreatedRows} from '../list-order.js';
import {publicTemplateLabel} from './intake-template-label.js';
import {bindPageJump} from '../page-jump.js';
import {icon} from '../ui-kit.js';
import {renderAdministrativeProfile} from './record-profile.js';
import {openLabResultEntry} from './lab-result-entry.js';
import {doctorDisplay, doctorName} from './doctor-label.js';
import { recordKindEditButton, recordKindLabel, openRecordKindEditor, recordTrackingNotice } from './record-kind.js';
import { bindLabPicker, catalogIssue, labPickerMarkup, usableCatalog } from './lab-catalog-picker.js';
import { formatMilestone } from './record-timeline.js';
import {bindSearchInput,createLiveSearch,searchSpinner} from '../live-search.js';
import {bindDateRange,dateInRange,dateRangeMarkup} from '../date-range.js';
import {searchFoldButton,searchFoldPanel,bindSearchFold} from '../search-fold.js';
import {mountQuickInputs} from '../quick-inputs.js';
import {
  apiRequest,
  hydrateAuthImages,
  escapeHtml,
  formatTime,
  formatRecordCode,
  formatDateOffset,
  statusLabel,
  milestoneLabel,
  showToast,
  openDialog,
  closeDialog,
  confirmDialog,
  renderSkeleton,
} from '../api.js';
import {
  appState,
  goBackToOrigin,
  getCurrentOrigin,
  getDefaultFallbackOrigin,
  patchCurrentHistoryState,
  replaceCurrentRouteQuery,
  setDirtyGuard,
  clearDirtyGuard,
  focusHeadingOrMain,
  navigate,
} from '../router.js';
import { buildUas7WeekModel, openAuthImageViewer, listPage, listPageControls, sortPatientRows } from './patient.js';
import { explicitVisitTypeLabel } from './visit-type.js';
import { bindEncounterForm, renderEncounterSections } from './encounter-form.js';
import { bindRecordQuestions, recordQuestionProgress, renderRecordQuestions } from './record-progress.js';
import { uploadRecordImages, addRecordScore, editRecordLesion, addRecordLesionPhoto } from './record-actions.js';

// Native chitietdonthuoc stores dosage, frequency and instruction in one 100-char column.
const RX_DOSE_MAX = 100;
const rxDoseText = (it) => [it?.dosage, it?.frequency, it?.instruction].map((v) => String(v ?? '').trim()).filter(Boolean).join(' · ');
const rxSummary = (it) => [['Liều', it.dosage], ['Tần suất', it.frequency], ['Thời gian', it.duration]]
  .filter(([, v]) => v != null && String(v).trim() !== '').map(([k, v]) => `${k}: ${escapeHtml(v)}`).join(' · ') || '—';


const notBlank = value => value !== null && value !== undefined && String(value).trim() !== '';
const calendarDate = value => { if (!notBlank(value)) return ''; const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value)); return m ? m[3]+'/'+m[2]+'/'+m[1] : String(value); };
const sexLabel = value => ({Nam:'Nam',Nu:'Nữ',male:'Nam',female:'Nữ',khac:'Khác'})[value] || value;
const mustFill = q => [true,1,'1','true'].includes(q?.is_required);
const staffPulseIcon = new URL('../figma-ui/staff-pulse.svg', import.meta.url).href;
const staffPhotoIcon = new URL('../figma-ui/staff-photo.svg', import.meta.url).href;
const staffFileIcon = new URL('../figma-ui/staff-file.svg', import.meta.url).href;
const staffAsset = src=>`<span class="md-staff-list-icon" aria-hidden="true"><img src="${src}" alt=""></span>`;
const readResult = lab => lab.result_value != null && String(lab.result_value).trim() !== '';
const progress = ([done, total]) => total > 0 ? `<span class="rec-progress" data-progress="${done === total ? 'complete' : done ? 'partial' : 'empty'}"
  title="Đã ghi nhận ${done} trên ${total}"><span class="sr-only">Đã ghi nhận </span>${done}/${total}</span>` : '';

function newIdempotencyKey(prefix) {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}:${rand}`;
}

export async function renderClinicalRecordView(root, recordId, isCurrent = () => true) {
  clearDirtyGuard();
  const origin = getCurrentOrigin() || getDefaultFallbackOrigin(appState.user.role);
  const recKey = String(recordId);
  const staffRecord = appState.user.role === 'doctor';
  const showOriginBack = origin?.type !== 'patient-records' && origin?.label !== 'Quay lại hồ sơ của tôi';
  const editEncounterOnOpen=appState.nativeSchema && appState.user.role==='doctor' && window.history.state?.editEncounterOnOpen===recKey;
  if(editEncounterOnOpen)patchCurrentHistoryState({editEncounterOnOpen:null});
  const related = origin?.related?.recordId === recKey ? origin.related : null;
  let relatedFocused = false;
  let noticeWeekStart = related?.tab==='uas7'?related.weekStart:null;
  const recordPath = '/records/'+encodeURIComponent(recKey);
  const requestedTab = new URLSearchParams(window.location.search).get('tab');
  let activeTab = requestedTab ?? appState.viewCache.recordTabs[recKey] ?? 'overview';
  const linkForTab = tab => new URL(recordPath+'?tab='+encodeURIComponent(tab),window.location.origin).href;
  if (!requestedTab && activeTab === 'orders') activeTab = 'prescriptions';

  let record = null;
  let summary = null;
  let template = null;
  let answers = [];
  let answerImagesMap = new Map(); // answer_id -> array of links
  let recordImages = [];
  let answerImageError = '';
  let answerError = '';
  let templateError = '';
  let imageError = '';
  let labResults = [];
  let labCatalog = [];
  let rxError = '', labError = '', linkedRxError = '';
  let relatedPrescription = null;
  let prescriptionFixture = null;
  let prescriptionSubmittedLocal = null; // In-memory confirmation right after POST /api/prescriptions
  let uas7WeekApi = null;
  let uas7History = [];
  let uas7Error = '';
  let lesionRange={}, lesionSearchOpen=false, lesionSort='newest';
  let lesionEpisodes = [];
  let lesionError = '';
  let recordTabDataLoaded = false;
  let conflictBanner = '';
  let completionGuidance = '';
  // Local to this record: two different charts must never share list positions.
  const pageNumbers = new Map();
  let subMode = null; // null | 'edit_answers' | 'rx_form' | 'rx_review' | 'lab_form' | 'lab_review'
  let dirty = false;
  let profileExpanded = true;
  const mayLeave = async () => !dirty || await confirmDialog({
    title:'Rời phiếu chưa lưu?', message:'Các thay đổi chưa lưu trên trang sẽ bị bỏ.', confirmLabel:'Bỏ thay đổi', cancelLabel:'Tiếp tục điền', danger:true,
  });

  const isOpenRecord = (r) => r && !['completed', 'cancelled'].includes(r.status);
  const isAssignedDoctor = (r) =>
    r && appState.user.role === 'doctor' && Number(r.assigned_doctor_id) === Number(appState.user.id);

  const computePermissions = (r) => {
    const role = appState.user.role;
    const open = isOpenRecord(r);
    const assigned = isAssignedDoctor(r);
    const owner = role === 'patient' && Number(r.patient_id) === Number(appState.user.id);
    const staff = ['doctor', 'nurse'].includes(role);
    return {
      isAdmin: role === 'admin',
      canAccept: role === 'doctor' && r.status === 'pending' &&
        (!appState.nativeSchema || (!r.has_assigned_doctor && r.assigned_doctor_id == null) || assigned),
      canComplete: assigned && r.status === 'in_progress',
      canEditRecordKind: appState.nativeSchema && assigned && r.status === 'in_progress',
      canOrder: assigned && r.status === 'in_progress',
      canEnterLabResult: assigned && ['in_progress', 'completed'].includes(r.status),
      canCancel:
        (role === 'patient' && r.status === 'pending') ||
        (assigned && r.status === 'in_progress') ||
        (role === 'admin' && open),
      canAdminDelete: role === 'admin' && !appState.nativeSchema,
      canEditAnswers: appState.nativeSchema ? assigned && r.status === 'in_progress' && Boolean(r.template_id) :
        open &&
        ((role === 'patient' && Number(r.patient_id) === Number(appState.user.id)) ||
          (role === 'doctor' && (r.assigned_doctor_id == null || assigned))),
      canUploadImage: open && (owner || staff || role === 'admin'),
      canLinkAnswerImage: open && (owner || staff),
      canScore: r.status === 'in_progress' && (appState.nativeSchema ? r.record_type === 'MAN' && (owner || assigned) : owner),
      canEditLesions: open && (owner || staff) && (!appState.nativeSchema || r.record_type === 'MAN'),
    };
  };

  const loadRecordCore = async () => {
    if(!isCurrent())return false;
    root.innerHTML = renderSkeleton(`Đang tải hồ sơ ${formatRecordCode(recordId)}...`);
    const [recRes, sumRes] = await Promise.all([
      apiRequest(`/api/medical_records/${encodeURIComponent(recordId)}`),
      // Native detail already contains the full summary, including the same timeline.
      appState.nativeSchema ? Promise.resolve(null) : apiRequest(`/api/medical_records/${encodeURIComponent(recordId)}/summary`),
    ]);

    if(!isCurrent())return false;
    if (!recRes.ok) {
      root.innerHTML = `
        ${showOriginBack ? `<div class="back-bar"><button type="button" id="btn-rec-back-err" class="btn btn-outline btn-sm">← ${escapeHtml(origin.label)}</button></div>` : ''}
        <div class="card">
          <h1 class="page-title">Không thể mở hồ sơ ${escapeHtml(formatRecordCode(recordId))}</h1>
          <div class="inline-notice notice-danger" role="alert" style="margin-top:12px;">
            ${escapeHtml(recRes.message)}
          </div>
          <p class="muted" style="margin-top:10px;">Chi tiết tài nguyên bị ẩn theo quy tắc phân quyền và trạng thái từ máy chủ.</p>
        </div>
      `;
      focusHeadingOrMain();
      root.querySelector('#btn-rec-back-err')?.addEventListener('click', () => goBackToOrigin(origin));
      return false;
    }

    record = recRes.data;
    if(appState.nativeSchema && record.record_type!=='MAN'){
      // A doctor may have just changed the type. Do not retain a previous chronic week's data.
      uas7WeekApi=null;uas7History=[];uas7Error='';lesionEpisodes=[];lesionError='';
    }
    recordTabDataLoaded = false;
    summary = sumRes?.ok ? sumRes.data : record;

    // These scoped reads are also granted to administrators by the API.
    const [ansRes, tplRes] = await Promise.all([
      apiRequest(`/api/medical_records/${encodeURIComponent(recordId)}/answers`),
      appState.nativeSchema ? apiRequest(`/api/medical_records/${encodeURIComponent(recordId)}/template`) :
        record.template_id ? apiRequest(`/api/templates/${encodeURIComponent(record.template_id)}`) : Promise.resolve({ ok: false }),
    ]);
    if(!isCurrent())return false;
    answerError = ansRes.ok ? '' : ansRes.message;
    answers = ansRes.ok && Array.isArray(ansRes.data) ? ansRes.data : [];
    template = tplRes.ok ? tplRes.data : null;
    templateError = !tplRes.ok && record.template_id ? tplRes.message || 'Không tải được mẫu phiếu.' : '';

    // Load linked answer images via real GET /api/answer-images/:answer_id
    answerImagesMap = new Map();
    answerImageError = '';
    if (!appState.nativeSchema) await Promise.all(
      answers.map(async (a) => {
        const aid = a.answer_id || a.id;
        const imgRes = await apiRequest(`/api/answer-images/${encodeURIComponent(aid)}`);
        if (!imgRes.ok) answerImageError = 'Không tải được một số ảnh gắn với câu trả lời.';
        answerImagesMap.set(String(aid), imgRes.ok && Array.isArray(imgRes.data) ? imgRes.data : []);
      })
    );
    return isCurrent();
  };

  const loadTabData = async (onlyTab) => {
    if (!record || !isCurrent()) return;
    const requested = onlyTab || (recordTabDataLoaded ? activeTab : 'all');
    const key = encodeURIComponent(record.medical_record_id);
    const loadImages = async () => {
      const res = await apiRequest(`/api/image-attachments/record/${encodeURIComponent(record.medical_record_id)}`);
      recordImages = res.ok && Array.isArray(res.data) ? res.data : [];
      imageError = res.ok ? '' : res.message || 'Không tải được ảnh hồ sơ.';
    };
    const loadScores = async () => {
      const startDate = noticeWeekStart || appState.viewCache.uas7.startDate || formatDateOffset(-6);
      noticeWeekStart = null;
      appState.viewCache.uas7.startDate = startDate;
      const pid = encodeURIComponent(record.patient_id);
      const [res, histRes] = await Promise.all([
        apiRequest(`/api/uas7-scores/week/${pid}?start_date=${encodeURIComponent(startDate)}&medical_record_id=${key}`),
        apiRequest(`/api/uas7-scores/patient/${pid}?medical_record_id=${key}`),
      ]);
      uas7WeekApi = res.ok ? res.data : null;
      uas7Error = res.ok ? '' : res.message || 'Không tải được dữ liệu UAS7.';
      uas7History = histRes.ok && Array.isArray(histRes.data) ? histRes.data : [];
    };
    const loadLesions = async () => {
      const epPath =
        appState.user.role === 'patient'
          ? `/api/lesion-episodes/my?medical_record_id=${encodeURIComponent(record.medical_record_id)}`
          : `/api/lesion-episodes/record/${encodeURIComponent(record.medical_record_id)}`;
      const res = await apiRequest(epPath);
      lesionError = res.ok ? '' : res.message;
      const list = res.ok && Array.isArray(res.data) ? res.data : [];
      lesionEpisodes = await Promise.all(
        list.map(async (ep) => {
          const det = await apiRequest(`/api/lesion-episodes/${encodeURIComponent(ep.episode_id)}`);
          return det.ok ? det.data : { ...ep, locations: [] };
        })
      );
    };
    const loadOrders = async () => {
      const rxPath = '/api/prescriptions/'+key;
      const includeTarget = related?.tab === 'prescriptions' && related.itemId && (requested === 'prescriptions' || requested === 'all');
      const [labRes, rxRes, targetRx] = await Promise.all([
        requested!=='prescriptions' ? apiRequest(`/api/lab-results/${key}`) : null,
        requested!=='labs' ? apiRequest(appState.fixtureConfig.prescriptionReadbackFixture ? `/api/web-fixtures/prescriptions/${key}` : rxPath) : null,
        includeTarget ? apiRequest(rxPath+'?prescription_id='+encodeURIComponent(related.itemId)) : null,
      ]);
      if (includeTarget) relatedPrescription = targetRx?.ok && String(targetRx.data?.prescription_id) === related.itemId ? targetRx.data : null;
      if (labRes) {
        labError = labRes.ok ? '' : labRes.message || 'Không tải được chỉ định xét nghiệm.';
        labResults = labRes.ok && Array.isArray(labRes.data) ? labRes.data : [];
      }
      if (rxRes) {
        rxError = rxRes.ok ? '' : rxRes.message || 'Không tải được toa thuốc.';
        prescriptionFixture = rxRes.ok && rxRes.data?.prescription_id ? rxRes.data : null;
      }
      if(includeTarget) linkedRxError = targetRx?.ok ? '' : targetRx?.message || 'Không tải được toa thuốc liên kết.';
    };
    await Promise.all([
      (requested === 'all' || requested === 'images') && loadImages(),
      (requested === 'all' || requested === 'uas7') && (!appState.nativeSchema || record.record_type === 'MAN') && loadScores(),
      (requested === 'all' || requested === 'lesions') && (!appState.nativeSchema || record.record_type === 'MAN') && loadLesions(),
      ['all', 'prescriptions', 'labs'].includes(requested) && loadOrders(),
    ]);
    if (requested === 'all') recordTabDataLoaded = true;
  };

  const allTemplateQuestions = () => (template?.sections || []).flatMap((s) => s.questions || []);
  const questionMeta = (qid) => {
    for (const s of template?.sections || []) {
      const q = (s.questions || []).find((x) => x.question_id === qid);
      if (q) return { sectionTitle: s.title, question: q };
    }
    return { sectionTitle: 'Câu trả lời', question: null };
  };

  const paintRecordWeek = w => `
            <div class="inline-notice ${w.isCompleteWeek ? 'notice-success' : 'notice-warn'}" style="margin-bottom:12px;">
              <strong>${escapeHtml(w.summaryBanner)}</strong>
              ${
                !w.isCompleteWeek
                  ? `<div class="muted" style="margin-top:4px; color:inherit;">Khoảng ${escapeHtml(w.startDate)} → ${escapeHtml(w.endDate)} thiếu ${w.missingDays} ngày (đánh dấu <strong>Chưa ghi</strong>).</div>`
                  : ''
              }
            </div>
            <div class="week-grid">
              ${w.days
                .map(
                  (d) => `
                <div class="day-card ${d.recorded ? '' : 'missing'}">
                  <strong class="mono">${escapeHtml(d.date)}</strong>
                  ${
                    d.recorded
                      ? `<div>Tổng: <strong>${d.total}</strong></div><div class="muted">Ngứa: ${d.iss} · Sẩn phù: ${d.hss}</div>`
                      : `<span class="badge badge-warn">Chưa ghi</span>`
                  }
                </div>
              `
                )
                .join('')}
            </div>  `;
  const recordWeekSearch=createLiveSearch({
    pending({box}){box.setAttribute('aria-busy','true');box.innerHTML=searchSpinner();},
    async run({start,box},{isCurrent,signal}){
      if(!box.isConnected)return;
      const path=`/api/uas7-scores/week/${encodeURIComponent(record.patient_id)}?start_date=${encodeURIComponent(start)}&medical_record_id=${encodeURIComponent(record.medical_record_id)}`;
      const res=await apiRequest(path,{signal:AbortSignal.any([signal,AbortSignal.timeout(10000)])});
      if(!box.isConnected||!isCurrent())return;
      box.removeAttribute('aria-busy');
      if(!res.ok){
        box.innerHTML=`<div class="inline-notice notice-danger" role="alert">${escapeHtml(res.message)}</div><button type="button" id="rec-uas-retry" class="btn btn-outline btn-sm">Thử lại</button>`;
        box.querySelector('#rec-uas-retry').onclick=()=>recordWeekSearch.schedule({start,box},{immediate:true});
        return;
      }
      appState.viewCache.uas7.startDate=start;uas7WeekApi=res.data;
      const week=buildUas7WeekModel(start,uas7WeekApi);
      box.innerHTML=paintRecordWeek(week);
      const badge=progress([week.days.filter(day=>day.recorded).length,7]);
      root.querySelector('#rec-tab-uas7 .rec-progress')?.remove();
      root.querySelector('#rec-tab-uas7')?.insertAdjacentHTML('beforeend',badge);
      const mobile=root.querySelector('#mob-rec-tab');
      const option=mobile?.querySelector('option[value="uas7"]');
      if(option)option.textContent='UAS7 · '+week.days.filter(day=>day.recorded).length+'/7';
      if(mobile){mobile.parentElement.querySelector('.rec-progress')?.remove();mobile.insertAdjacentHTML('afterend',badge);}
    },
  });
  const recordLesionSearch=createLiveSearch({
    delay:140,
    pending({box}){box.setAttribute('aria-busy','true');box.innerHTML=searchSpinner();},
    run({box},{isCurrent}){if(box.isConnected&&isCurrent())void render(undefined,{filterId:document.activeElement?.id});},
  });

  const render = async (focusQuestionId, sectionControl) => {
    if(!isCurrent())return;
    const perms = computePermissions(record);
    setDirtyGuard(() => Boolean(subMode && dirty));


    // ---- SUBMODE: PRESCRIPTION FORM / REVIEW (POST /api/prescriptions) ----
    if (subMode === 'rx_form' || subMode === 'rx_review') {
      if (!appState.drafts.prescription[recKey]) {
        appState.drafts.prescription[recKey] = {
          note: '',
          submitIdempotencyKey: null,
          items: [
            {
              medicine_name: '',
              dosage: '',
              frequency: '',
              duration: '',
              instruction: '',
            },
          ],
        };
      }
      const rxDraft = appState.drafts.prescription[recKey];

      if (subMode === 'rx_form') {
        root.innerHTML = `
          <div class="back-bar">
            <button type="button" id="btn-rx-cancel-top" class="btn btn-outline btn-sm">← Quay lại Toa thuốc &amp; xét nghiệm</button>
            <span class="badge badge-info">Tạo toa · ${escapeHtml(formatRecordCode(record.medical_record_id))}</span>
          </div>
          <div class="page-header">
            <div class="page-header-left">
              <h1 class="page-title">Tạo toa thuốc (${rxDraft.items.length}/30 dòng)</h1>
              <p class="page-subtitle">Mỗi hồ sơ có một toa thuốc. Kiểm tra các dòng trước khi gửi.</p>
            </div>
            <button type="button" id="btn-rx-add-row" class="btn btn-outline btn-sm" ${rxDraft.items.length >= 30 ? 'disabled' : ''}>+ Thêm dòng thuốc</button>
          </div>
          <div class="card">
            <div id="rx-err" class="inline-notice notice-danger" role="alert" style="margin-bottom:10px;" hidden></div>
            <form id="rx-form" class="form-stack" novalidate>
              ${rxDraft.items
                .map(
                  (it, idx) => `
                <div class="dynamic-row" data-rx-row="${idx}">
                  <div class="list-card-row">
                    <strong>Dòng thuốc #${idx + 1}</strong>
                    <button type="button" class="btn btn-danger-soft btn-sm" data-rx-del="${idx}" ${rxDraft.items.length <= 1 ? 'disabled' : ''}>Xóa dòng</button>
                  </div>
                  <div class="two-col-grid">
                    <div class="field"><label for="rx-name-${idx}">Tên thuốc <span class="req-mark">*</span></label><input id="rx-name-${idx}" type="text" data-rx-f="medicine_name" data-idx="${idx}" value="${escapeHtml(it.medicine_name)}" placeholder="VD: Sản phẩm mẫu A (fixture)" required /></div>
                    <div class="field"><label for="rx-dose-${idx}">Liều dùng</label><input id="rx-dose-${idx}" type="text" data-rx-f="dosage" data-idx="${idx}" value="${escapeHtml(it.dosage)}" placeholder="VD: 1 đơn vị mẫu" /></div>
                    <div class="field"><label for="rx-freq-${idx}">Tần suất</label><input id="rx-freq-${idx}" type="text" data-rx-f="frequency" data-idx="${idx}" value="${escapeHtml(it.frequency)}" placeholder="VD: 2 lần/ngày" /></div>
                    <div class="field"><label for="rx-dur-${idx}">Thời gian dùng</label><input id="rx-dur-${idx}" type="text" data-rx-f="duration" data-idx="${idx}" value="${escapeHtml(it.duration)}" placeholder="VD: 7 ngày" /></div>
                  </div>
                  <div class="field"><label for="rx-inst-${idx}">Hướng dẫn sử dụng</label><input id="rx-inst-${idx}" type="text" data-rx-f="instruction" data-idx="${idx}" value="${escapeHtml(it.instruction)}" data-empty-note placeholder="VD: Uống sau ăn" /></div>
                  ${appState.nativeSchema ? `<p class="muted rx-dose-hint" id="rx-dose-hint-${idx}">Liều dùng, tần suất và hướng dẫn được lưu chung, tối đa ${RX_DOSE_MAX} ký tự (đang dùng <span data-rx-len="${idx}">${rxDoseText(it).length}</span>).</p>` : ''}
                </div>
              `
                )
                .join('')}
              <div class="field">
                <label for="rx-note">Ghi chú toa thuốc</label>
                <textarea id="rx-note" data-empty-note placeholder="Không có">${escapeHtml(rxDraft.note)}</textarea>
              </div>
              <div class="form-actions">
                <button type="button" id="btn-rx-cancel" class="btn btn-outline">Hủy</button>
                <button type="submit" id="btn-rx-review" class="btn btn-primary">Xem lại</button>
              </div>
            </form>
          </div>
        `;
        focusHeadingOrMain();

        const syncDraft = () => {
          root.querySelectorAll('[data-rx-f]').forEach((el) => {
            rxDraft.items[Number(el.dataset.idx)][el.dataset.rxF] = el.value;
          });
          rxDraft.note = root.querySelector('#rx-note').value;
        };

        root.querySelector('#rx-form').addEventListener('input', () => {
          dirty = true;
          rxDraft.submitIdempotencyKey = null;
          syncDraft();
          root.querySelectorAll('[data-rx-len]').forEach((el) => { el.textContent = String(rxDoseText(rxDraft.items[Number(el.dataset.rxLen)]).length); });
        });

        root.querySelector('#btn-rx-add-row').addEventListener('click', () => {
          syncDraft();
          if (rxDraft.items.length >= 30) return;
          rxDraft.items.push({ medicine_name: '', dosage: '', frequency: '', duration: '', instruction: '' });
          rxDraft.submitIdempotencyKey = null;
          dirty = true;
          render();
          root.querySelector(`#rx-name-${rxDraft.items.length - 1}`)?.focus();
        });

        root.querySelectorAll('[data-rx-del]').forEach((btn) => {
          btn.addEventListener('click', () => {
            syncDraft();
            if (rxDraft.items.length <= 1) return;
            rxDraft.items.splice(Number(btn.dataset.rxDel), 1);
            rxDraft.submitIdempotencyKey = null;
            dirty = true;
            render();
          });
        });

        const cancelRx = async () => {
          if (dirty) {
            const ok = await confirmDialog({
              title: 'Hủy tạo toa?',
              message: 'Các dòng thuốc đang nhập sẽ không được gửi.',
              confirmLabel: 'Bỏ thay đổi',
              cancelLabel: 'Tiếp tục chỉnh sửa',
              danger: true,
            });
            if (!ok) return;
          }
          delete appState.drafts.prescription[recKey];
          subMode = null;
          dirty = false;
          render();
        };
        root.querySelector('#btn-rx-cancel-top').addEventListener('click', cancelRx);
        root.querySelector('#btn-rx-cancel').addEventListener('click', cancelRx);

        root.querySelector('#rx-form').addEventListener('submit', (e) => {
          e.preventDefault();
          syncDraft();
          const err = root.querySelector('#rx-err');
          err.hidden = true;
          const emptyIdx = rxDraft.items.findIndex((i) => !i.medicine_name.trim());
          if (emptyIdx >= 0) {
            err.textContent = `Vui lòng nhập Tên thuốc ở dòng #${emptyIdx + 1}.`;
            err.hidden = false;
            root.querySelector(`#rx-name-${emptyIdx}`)?.focus();
            return;
          }
          if (appState.nativeSchema && rxDraft.items.some((item) => !item.dosage.trim() || !item.duration.trim())) {
            err.textContent = 'Vui lòng nhập liều dùng và thời gian dùng cho từng thuốc.';
            err.hidden = false;
            return;
          }
          const longIdx = appState.nativeSchema ? rxDraft.items.findIndex((item) => rxDoseText(item).length > RX_DOSE_MAX) : -1;
          if (longIdx >= 0) {
            err.textContent = `Dòng #${longIdx + 1}: liều dùng, tần suất và hướng dẫn cộng lại tối đa ${RX_DOSE_MAX} ký tự. Hãy rút gọn hoặc ghi phần còn lại vào ghi chú toa.`;
            err.hidden = false;
            root.querySelector(`#rx-inst-${longIdx}`)?.focus();
            return;
          }
          subMode = 'rx_review';
          render();
        });
        return;
      }

      // rx_review
      root.innerHTML = `
        <div class="back-bar">
          <button type="button" id="btn-rx-back-edit" class="btn btn-outline btn-sm">← Quay lại chỉnh sửa</button>
          <span class="badge badge-info">Xem lại toa · ${escapeHtml(formatRecordCode(record.medical_record_id))}</span>
        </div>
        <div class="page-header">
          <div class="page-header-left">
            <h1 class="page-title">Xem lại toa thuốc trước khi gửi</h1>
          </div>
        </div>
        <div class="card">
          <div id="rx-rev-err" class="inline-notice notice-danger" role="alert" style="margin-bottom:10px;" hidden></div>
          <div class="card-list">
            ${rxDraft.items
              .map(
                (it, idx) => `
              <div class="list-card">
                <strong>${idx + 1}. ${escapeHtml(it.medicine_name)}</strong>
                <div class="muted">${rxSummary(it)}</div>
                ${it.instruction ? `<div class="muted">Hướng dẫn: ${escapeHtml(it.instruction)}</div>` : ''}
              </div>
            `
              )
              .join('')}
          </div>
          ${rxDraft.note ? `<p style="margin-top:10px;"><strong>Ghi chú:</strong> ${escapeHtml(rxDraft.note)}</p>` : ''}
          <div class="form-actions" style="margin-top:12px;">
            <button type="button" id="btn-rx-back-edit-2" class="btn btn-outline">Quay lại chỉnh sửa</button>
            <button type="button" id="btn-rx-submit" class="btn btn-primary">Gửi toa</button>
          </div>
        </div>
      `;
      focusHeadingOrMain();

      const backEdit = () => {
        subMode = 'rx_form';
        render();
      };
      root.querySelector('#btn-rx-back-edit').addEventListener('click', backEdit);
      root.querySelector('#btn-rx-back-edit-2').addEventListener('click', backEdit);

      root.querySelector('#btn-rx-submit').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        if (btn.disabled) return;
        btn.disabled = true;
        btn.textContent = 'Đang gửi...';
        const err = root.querySelector('#rx-rev-err');
        err.hidden = true;

        const cleanItems = rxDraft.items.map((it) => ({
          medicine_name: it.medicine_name.trim(),
          dosage: it.dosage.trim() || undefined,
          frequency: it.frequency.trim() || undefined,
          duration: it.duration.trim() || undefined,
          instruction: it.instruction.trim() || undefined,
        }));

        if (!rxDraft.submitIdempotencyKey) {
          rxDraft.submitIdempotencyKey = newIdempotencyKey('rx');
        }
        const res = await apiRequest('/api/prescriptions', {
          method: 'POST',
          headers: { 'Idempotency-Key': rxDraft.submitIdempotencyKey },
          body: {
            medical_record_id: Number(record.medical_record_id),
            note: rxDraft.note.trim() || undefined,
            items: cleanItems,
          },
        });
        if (!res.ok) {
          btn.disabled = false;
          btn.textContent = 'Gửi toa';
          err.textContent = res.code === 1010 ? 'Hồ sơ này đã được kê toa trước đó (Mã 1010).' : res.message;
          err.hidden = false;
          return;
        }

        prescriptionSubmittedLocal = {
          prescription_id: res.data.prescription_id,
          medical_record_id: record.medical_record_id,
          doctor_name: appState.user.name,
          note: rxDraft.note.trim(),
          items: cleanItems,
          created_at: new Date().toISOString(),
        };

        // Record in isolated fixture readback store ONLY after real POST /api/prescriptions succeeded
        if (appState.fixtureConfig.prescriptionReadbackFixture) {
          await apiRequest('/api/web-fixtures/prescriptions/record', {
            method: 'POST',
            body: {
              medical_record_id: Number(record.medical_record_id),
              prescription_id: res.data.prescription_id,
              note: rxDraft.note.trim(),
              items: cleanItems,
            },
          });
        }

        delete appState.drafts.prescription[recKey];
        subMode = null;
        dirty = false;
        showToast(`Đã gửi toa thuốc #${res.data.prescription_id}`, 'success');
        await loadTabData();
        await render();
      });
      return;
    }

    // ---- SUBMODE: LAB ORDER FORM / REVIEW (POST /api/lab-requests) ----
    if (subMode === 'lab_form' || subMode === 'lab_review') {
      if (!appState.drafts.labOrder[recKey]) {
        appState.drafts.labOrder[recKey] = {
          note: '',
          submitIdempotencyKey: null,
          items: [{ test_name: '', description: '' }],
        };
      }
      const labDraft = appState.drafts.labOrder[recKey];

      if (subMode === 'lab_form') {
        root.innerHTML = `
          <div class="back-bar">
            <button type="button" id="btn-lab-cancel-top" class="btn btn-outline btn-sm">← Quay lại Toa thuốc &amp; xét nghiệm</button>
            <span class="badge badge-info">Chỉ định xét nghiệm · ${escapeHtml(formatRecordCode(record.medical_record_id))}</span>
          </div>
          <div class="page-header">
            <div class="page-header-left">
              <h1 class="page-title">Chỉ định xét nghiệm (${labDraft.items.length}/20 dòng)</h1>
              <p class="page-subtitle">Các chỉ định mới sẽ có trạng thái <strong>Chờ kết quả</strong>.</p>
            </div>
            <button type="button" id="btn-lab-add-row" class="btn btn-outline btn-sm" ${labDraft.items.length >= 20 ? 'disabled' : ''}>+ Thêm xét nghiệm</button>
          </div>
          <div class="card">
            <div id="lab-err" class="inline-notice notice-danger" role="alert" style="margin-bottom:10px;" hidden></div>
            <form id="lab-form" class="form-stack" novalidate>
              ${labDraft.items
                .map(
                  (it, idx) => `
                <div class="dynamic-row" data-lab-row="${idx}">
                  <div class="list-card-row">
                    <strong>Chỉ định #${idx + 1}</strong>
                    <button type="button" class="btn btn-danger-soft btn-sm" data-lab-del="${idx}" ${labDraft.items.length <= 1 ? 'disabled' : ''}>Xóa dòng</button>
                  </div>
                  ${appState.nativeSchema ? labPickerMarkup(labCatalog,it,idx) : `<div class="field"><label for="lab-name-${idx}">Tên xét nghiệm <span class="req-mark">*</span></label><input id="lab-name-${idx}" type="text" data-lab-f="test_name" data-idx="${idx}" value="${escapeHtml(it.test_name)}" required /></div>`}
                  <div class="field"><label for="lab-desc-${idx}">Mô tả / Ghi chú mục</label><input id="lab-desc-${idx}" type="text" data-lab-f="description" data-idx="${idx}" value="${escapeHtml(it.description)}" data-empty-note placeholder="Không có" /></div>
                </div>
              `
                )
                .join('')}
              <div class="field">
                <label for="lab-note">Ghi chú chỉ định chung</label>
                <textarea id="lab-note" data-empty-note placeholder="Không có">${escapeHtml(labDraft.note)}</textarea>
              </div>
              <div class="form-actions">
                <button type="button" id="btn-lab-cancel" class="btn btn-outline">Hủy</button>
                <button type="submit" id="btn-lab-review" class="btn btn-primary">Xem lại</button>
              </div>
            </form>
          </div>
        `;
        focusHeadingOrMain();

        const syncLab = () => {
          root.querySelectorAll('[data-lab-f]').forEach((el) => {
            labDraft.items[Number(el.dataset.idx)][el.dataset.labF] = el.value;
          });
          labDraft.note = root.querySelector('#lab-note').value;
        };

        if (appState.nativeSchema) labDraft.items.forEach((it,idx) => bindLabPicker(root,labCatalog,it,idx,() => {
          dirty = true;
          labDraft.submitIdempotencyKey = null;
          root.querySelector('#lab-err').hidden = true;
        }));
        root.querySelector('#lab-form').addEventListener('input', () => {
          dirty = true;
          labDraft.submitIdempotencyKey = null;
          syncLab();
        });
        root.querySelector('#btn-lab-add-row').addEventListener('click', () => {
          syncLab();
          if (labDraft.items.length >= 20) return;
          labDraft.items.push({ test_name: '', description: '' });
          labDraft.submitIdempotencyKey = null;
          dirty = true;
          render();
          root.querySelector(`#lab-name-${labDraft.items.length - 1}`)?.focus();
        });
        root.querySelectorAll('[data-lab-del]').forEach((btn) => {
          btn.addEventListener('click', () => {
            syncLab();
            if (labDraft.items.length <= 1) return;
            labDraft.items.splice(Number(btn.dataset.labDel), 1);
            labDraft.submitIdempotencyKey = null;
            dirty = true;
            render();
          });
        });

        const cancelLab = async () => {
          if (dirty) {
            const ok = await confirmDialog({
              title: 'Hủy chỉ định xét nghiệm?',
              message: 'Các dòng chỉ định đang nhập sẽ bị bỏ.',
              confirmLabel: 'Bỏ thay đổi',
              cancelLabel: 'Tiếp tục chỉnh sửa',
              danger: true,
            });
            if (!ok) return;
          }
          delete appState.drafts.labOrder[recKey];
          subMode = null;
          dirty = false;
          render();
        };
        root.querySelector('#btn-lab-cancel-top').addEventListener('click', cancelLab);
        root.querySelector('#btn-lab-cancel').addEventListener('click', cancelLab);

        root.querySelector('#lab-form').addEventListener('submit', (e) => {
          e.preventDefault();
          syncLab();
          const err = root.querySelector('#lab-err');
          err.hidden = true;
          const issue = appState.nativeSchema ? catalogIssue(labDraft.items,labCatalog) : null;
          if (issue) {
            err.textContent = issue.message;
            err.hidden = false;
            const select = root.querySelector('#lab-choice-'+issue.i);
            select.setAttribute('aria-invalid','true');
            (select.disabled ? root.querySelector('#lab-name-'+issue.i) : select).focus();
            return;
          }
          const emptyIdx = appState.nativeSchema ? -1 : labDraft.items.findIndex((i) => !i.test_name.trim());
          if (emptyIdx >= 0) {
            err.textContent = `Vui lòng nhập Tên xét nghiệm ở dòng #${emptyIdx + 1}.`;
            err.hidden = false;
            root.querySelector(`#lab-name-${emptyIdx}`)?.focus();
            return;
          }
          subMode = 'lab_review';
          render();
        });
        return;
      }

      // lab_review
      root.innerHTML = `
        <div class="back-bar">
          <button type="button" id="btn-lab-back-edit" class="btn btn-outline btn-sm">← Quay lại chỉnh sửa</button>
          <span class="badge badge-info">Xem lại chỉ định · ${escapeHtml(formatRecordCode(record.medical_record_id))}</span>
        </div>
        <div class="page-header">
          <div class="page-header-left">
            <h1 class="page-title">Xem lại chỉ định xét nghiệm</h1>
          </div>
        </div>
        <div class="card">
          <div id="lab-rev-err" class="inline-notice notice-danger" role="alert" style="margin-bottom:10px;" hidden></div>
          <div class="card-list">
            ${labDraft.items
              .map(
                (it, idx) => `
              <div class="list-card">
                <strong>${idx + 1}. ${escapeHtml(appState.nativeSchema ? (labCatalog.find(x => x.code === it.test_code)?.name || 'Xét nghiệm không còn trong danh mục') : it.test_name)}</strong>
                <div class="muted">${escapeHtml(it.description || '—')}</div>
              </div>
            `
              )
              .join('')}
          </div>
          ${labDraft.note ? `<p style="margin-top:10px;"><strong>Ghi chú:</strong> ${escapeHtml(labDraft.note)}</p>` : ''}
          <div class="form-actions" style="margin-top:12px;">
            <button type="button" id="btn-lab-back-edit-2" class="btn btn-outline">Quay lại chỉnh sửa</button>
            <button type="button" id="btn-lab-submit" class="btn btn-primary">Gửi chỉ định</button>
          </div>
        </div>
      `;
      focusHeadingOrMain();

      const backLabEdit = () => {
        subMode = 'lab_form';
        render();
      };
      root.querySelector('#btn-lab-back-edit').addEventListener('click', backLabEdit);
      root.querySelector('#btn-lab-back-edit-2').addEventListener('click', backLabEdit);

      root.querySelector('#btn-lab-submit').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        if (btn.disabled) return;
        btn.disabled = true;
        btn.textContent = 'Đang gửi...';
        const err = root.querySelector('#lab-rev-err');
        err.hidden = true;

        const issue = appState.nativeSchema ? catalogIssue(labDraft.items,labCatalog) : null;
        if (issue) {
          err.textContent = issue.message;
          err.hidden = false;
          btn.textContent = 'Gửi chỉ định';
          return;
        }
        if (!labDraft.submitIdempotencyKey) {
          labDraft.submitIdempotencyKey = newIdempotencyKey('lab');
        }
        const res = await apiRequest('/api/lab-requests', {
          method: 'POST',
          headers: { 'Idempotency-Key': labDraft.submitIdempotencyKey },
          body: {
            medical_record_id: Number(record.medical_record_id),
            note: labDraft.note.trim() || undefined,
            items: labDraft.items.map((it) => ({
              // Existing API accepts the catalog code in test_name; never submit the search query.
              test_name: appState.nativeSchema ? it.test_code : it.test_name.trim(),
              description: it.description.trim() || undefined,
            })),
          },
        });
        if (!res.ok) {
          btn.disabled = false;
          btn.textContent = 'Gửi chỉ định';
          err.textContent = res.message;
          err.hidden = false;
          return;
        }
        delete appState.drafts.labOrder[recKey];
        subMode = null;
        dirty = false;
        showToast('Đã gửi chỉ định xét nghiệm (Chờ kết quả)', 'success');
        await loadTabData();
        await render();
      });
      return;
    }

    // ---- MAIN CLINICAL RECORD WORKSPACE ----
    const pagers = [];
    function pageRows(key, rows, size, label) {
      const page = listPage(rows || [], pageNumbers.get(key), size);
      pageNumbers.set(key, page.current);
      const prefix = 'rec-list-' + encodeURIComponent(key);
      if (page.totalPages > 1) pagers.push({ key, prefix, page });
      return {rows:page.items, controls:listPageControls(page, prefix, label)};
    }
    const allLinkedImages = [];
    for (const ans of answers) {
      const aid = String(ans.answer_id || ans.id);
      const meta = questionMeta(ans.question_id);
      for (const lnk of answerImagesMap.get(aid) || []) {
        allLinkedImages.push({
          ...lnk,
          answerId: aid,
          questionLabel: meta.question?.question_text || ans.question_id,
        });
      }
    }
    const linkedIds = new Set(allLinkedImages.map(file=>String(file.attachment_id)));
    allLinkedImages.push(...recordImages.filter(file=>!linkedIds.has(String(file.attachment_id)))
      .map(file=>({...file,questionLabel:file.file_name})));

    const tabs = [
      { id:'overview', label:'Tổng quan', glyph:'layers' },
      { id:'answers', label:'Phiếu bệnh án', glyph:'record' },
      { id:'images', label:'Ảnh', glyph:'photos' },
      { id:'uas7', label:'UAS7', glyph:'chart' },
      { id:'lesions', label:'Tổn thương', glyph:'shield' },
      { id:'prescriptions', label:'Toa thuốc', glyph:'pill' },
      { id:'labs', label:'Xét nghiệm', glyph:'lab' },
    ];

    if (!tabs.some((t) => t.id === activeTab)) activeTab = 'overview';
    // Never copy patient labels, filters or notification item IDs to a shared URL.
    // replaceState keeps the list/notification origin and does not add steps to Back.
    if (window.location.pathname === recordPath) {
      appState.viewCache.recordTabs[recKey] = activeTab;
      const clean = activeTab==='overview' ? new URL(recordPath,window.location.origin).href : linkForTab(activeTab);
      if (window.location.href !== clean) replaceCurrentRouteQuery(activeTab==='overview'?{}:{tab:activeTab});
    }

    const sections = !answerError ? (template?.sections || []).filter(s=>s.questions?.length) : [];
    const checklist = recordQuestionProgress(sections, answers, appState.nativeSchema);
    const {saved:savedClinical,hasSaved} = checklist;
    const editorAllowed = perms.canEditAnswers && !answerError && (appState.nativeSchema ? sections.length>0 : answers.length>0);
    const eligibleTracking = !appState.nativeSchema || record.record_type === 'MAN';
    const trackingNotice = (feature) => {
      const {heading,detail} = recordTrackingNotice(feature, record.record_type);
      return `<div class="inline-notice notice-info rec-tracking-notice"><strong>${escapeHtml(heading)}</strong>
        <p>${escapeHtml(detail)}</p>${perms.canEditRecordKind ? '<p>Bác sĩ phụ trách có thể dùng nút bút bên cạnh “Loại bệnh án” để xem các lựa chọn hợp lệ.</p>' : ''}
        <button class="btn btn-outline btn-sm" type="button" data-rec-overview>Về tổng quan hồ sơ</button></div>`;
    };
    const trackingDays = uas7WeekApi ? buildUas7WeekModel(appState.viewCache.uas7.startDate, uas7WeekApi).days : [];
    const progressByTab = {
      overview: [0,0],
      answers: [0,0],
      images: [0,0],
      uas7: [trackingDays.filter(day=>day.recorded).length, eligibleTracking && uas7WeekApi ? 7 : 0],
      lesions: [0,0],
      prescriptions: [0,0],
      labs: [labResults.filter(readResult).length, labError ? 0 : labResults.length],
    };
    const notApplicable = tab => !eligibleTracking && (tab === 'uas7' || tab === 'lesions');
    const tabHint = tab => notApplicable(tab) ? 'Không áp dụng' : '';
    const sectionChecklist = !answerError && templateError
      ? `<section class="care-panel" aria-label="Câu hỏi bệnh án"><p role="alert">Chưa tải được câu hỏi: ${escapeHtml(templateError)}</p></section>`
      : renderRecordQuestions(checklist, id=>editorAllowed && (appState.nativeSchema || savedClinical.has(id)));
    let tabBodyHtml = '';
    const profile=record.patient_profile ?? summary.patient_profile;
    const canSeeProfile=Boolean(profile);
    const p=profile??{};
    const birth=record.patient_year_of_birth??(p.date_of_birth && String(p.date_of_birth).slice(0,4));
    const birthAge=[birth,notBlank(record.patient_age)?record.patient_age+' tuổi':''].filter(notBlank).join(' · ');
    const followUpDate=calendarDate(record.follow_up_date);
    const visitNumber=Number(record.visit_number);
    const visitLabel=explicitVisitTypeLabel(record.visit_type) || (Number.isInteger(visitNumber)&&visitNumber>0?(visitNumber>1?'Tái khám':'Khám lần đầu'):'');
    const detailProfile = canSeeProfile ? renderAdministrativeProfile({
      record, profile:p, recordKey:recKey, birthAge, visitLabel, expanded:profileExpanded,
      birthDate:calendarDate(p.date_of_birth), gender:sexLabel(record.patient_gender),
      insuranceUntil:calendarDate(p.health_insurance_valid_until), examDate:calendarDate(record.exam_date),
      firstVisitAt:record.exam_started_at ? formatTime(record.exam_started_at) : '',
      followUp:followUpDate,
    }) : '';
    if (activeTab === 'overview') {
      const aftercare=record.instructions?.trim();
      const aftercareCard=aftercare || followUpDate || (!perms.isAdmin && record.status === 'completed') ? `
        <section class="card rec-aftercare" aria-labelledby="rec-aftercare-title">
          <div class="card-header rec-overview-heading"><span class="rec-overview-icon">${icon('record')}</span>
            <h2 class="card-title" id="rec-aftercare-title">Hướng dẫn sau khám</h2></div>
          <p class="rec-instructions${aftercare ? '' : ' muted'}">${escapeHtml(aftercare || 'Chưa ghi nhận hướng dẫn sau khám.')}</p>
          ${followUpDate ? `<dl class="rec-follow-up"><div><dt>Ngày hẹn tái khám</dt><dd>${escapeHtml(followUpDate)}</dd></div></dl>` : ''}
        </section>` : '';
      const timeline=`<section class="card rec-timeline" aria-labelledby="rec-timeline-title">
        <div class="card-header rec-overview-heading"><span class="rec-overview-icon">${icon('clock')}</span>
          <h2 class="card-title" id="rec-timeline-title">Dòng thời gian</h2><small class="muted rec-time-zone">UTC+7</small></div>
        <dl class="rec-milestones">
          <div><dt>Tạo hồ sơ</dt><dd>${escapeHtml(formatMilestone(record.created_at))}</dd></div>
          <div><dt>Cập nhật gần nhất</dt><dd>${escapeHtml(formatMilestone(record.updated_at))}</dd></div>
          ${record.completed_at ? `<div><dt>Hoàn tất hồ sơ</dt><dd>${escapeHtml(formatMilestone(record.completed_at))}</dd></div>` : ''}
        </dl>
      </section>`;
      const uasSummary=staffRecord && eligibleTracking && uas7WeekApi ? `<section class="card md-staff-uas-summary">
            <div class="card-header"><h2 class="card-title">Theo dõi UAS7</h2></div>
            ${(() => {
              const week=buildUas7WeekModel(appState.viewCache.uas7.startDate,uas7WeekApi);
              return `<p class="muted">${week.days.filter(d=>d.recorded).length}/7 ngày đã ghi trong tuần đang xem</p>
                <strong class="md-staff-uas-total">${week.isCompleteWeek && Number.isFinite(week.weekScore) ? escapeHtml(String(week.weekScore))+' / 42' : 'Chưa đủ dữ liệu tuần'}</strong>
                <ul class="md-staff-uas-bars" aria-label="Điểm theo ngày">
                  ${week.days.map((d,i)=>`<li><span class="sr-only">${escapeHtml(calendarDate(d.date))}: ${d.recorded?escapeHtml(String(d.total))+' điểm':'chưa ghi'}</span>
                    <div class="md-staff-uas-column" aria-hidden="true"><i style="--md-uas-height:${Math.min(100,Math.max(0,(Number(d.total)||0)*100/6))}%"></i></div>
                    <small aria-hidden="true">${escapeHtml(calendarDate(d.date).slice(0,5)) || String(i+1)}</small></li>`).join('')}
                </ul>
                <button type="button" class="btn btn-outline btn-sm" data-md-open-uas7>Xem nhật ký UAS7</button>`;
            })()}
          </section>` : '';
      const main=detailProfile || aftercareCard;
      const context=(detailProfile ? aftercareCard : '')+timeline+uasSummary;
      tabBodyHtml=`<div class="rec-overview-layout${main?'':' rec-overview-single'}">
        ${main ? `<div class="rec-overview-main">${main}</div>` : ''}
        <div class="rec-overview-context">${context}</div>
      </div>`;
    } else if (activeTab === 'answers') {
      if (subMode === 'edit_answers') {
        // Older records only allow editing previously saved answers.
        const byQid=new Map(answers.map(a=>[String(a.question_id),a]));
        const visible=sections.map(s=>({...s,questions:s.questions.filter(q=>byQid.has(String(q.question_id)))})).filter(s=>s.questions.length);
        const known=new Set(visible.flatMap(s=>s.questions.map(q=>String(q.question_id))));
        const extras=answers.filter(a=>!known.has(String(a.question_id))).map(a=>({question_id:a.question_id,question_text:a.question_text||'Câu trả lời'}));
        const formGroups=extras.length?[...visible,{title:'Các câu trả lời khác',questions:extras}]:visible;
        const renderAnswerField=q=>{
          const a=byQid.get(String(q.question_id))??{};
          const id='ea-'+escapeHtml(q.question_id),qkey=escapeHtml(q.question_id),opts=q.options||[],wasSaved=hasSaved(q.question_id);
          const label=`<label for="${id}">${escapeHtml(q.question_text||'Câu trả lời')}${mustFill(q)?' <span class="cw-required">Bắt buộc</span>':''}</label>`;
          let html;
          if(q.type_question==='checkbox' && appState.nativeSchema){
            const selected=a.answer_value?.selected_values||[];
            html=`<select id="${id}" multiple data-ea-kind="multiple" data-ea-qid="${qkey}">${opts.map(o=>`<option value="${escapeHtml(o.option_value)}" ${selected.includes(o.option_value)?'selected':''}>${escapeHtml(o.option_text)}</option>`).join('')}</select>`;
          }else if(q.type_question==='boolean'&&appState.nativeSchema){
            html=`<select id="${id}" data-ea-kind="text" data-ea-qid="${qkey}"><option value="">Chưa điền</option><option value="true" ${String(a.answer_text)==='true'?'selected':''}>Có</option><option value="false" ${String(a.answer_text)==='false'?'selected':''}>Không</option></select>`;
          }else if(['radio','select'].includes(q.type_question)&&opts.length){
            html=`<select id="${id}" data-ea-kind="option" data-ea-qid="${qkey}"><option value="">Chưa điền</option>${opts.map(o=>`<option value="${escapeHtml(o.id)}" data-opt-text="${escapeHtml(o.option_text)}" ${a.question_option_id!=null&&String(a.question_option_id)===String(o.id)?'selected':''}>${escapeHtml(o.option_text)}</option>`).join('')}</select>`;
          }else if(['date','number'].includes(q.type_question)){
            html=`<input id="${id}" type="${q.type_question}" ${q.type_question==='number'?'step="any"':''} data-ea-kind="text" data-ea-qid="${qkey}" value="${escapeHtml(a.answer_text??'')}" />`;
          }else html=`<textarea rows="2" maxlength="2000" id="${id}" data-ea-kind="text" data-ea-qid="${qkey}"${mustFill(q) ? '' : ' data-empty-note placeholder="Không có"'}>${escapeHtml(a.answer_text??'')}</textarea>`;
          return `<div class="field cw-field" data-required="${mustFill(q)}" data-saved="${wasSaved}">${label}${html}</div>`;
        };
        const navSections=appState.nativeSchema ? sections.filter(sec=>sec.questions.length) : formGroups;
        const sideNav=staffRecord && editorAllowed && navSections.length ? `<nav class="card md-staff-form-nav" aria-label="Nội dung phiếu">
          <h3>Nội dung phiếu</h3><p class="muted">Mẫu khám chuyên môn</p>
          ${navSections.map((sec,i)=>`<button type="button" class="md-staff-form-jump" data-md-encounter-jump="${i}"><span aria-hidden="true">${String(i+1).padStart(2,'0')}</span>${escapeHtml(sec.title)}</button>`).join('')}
        </nav>` : '';
        tabBodyHtml=`<div class="cw-single ${sideNav?'md-staff-edit-workspace':''}">${sideNav}
          ${editorAllowed?`<section class="card cw-template" aria-labelledby="cw-template-title"><span class="care-kicker">Mẫu bệnh án của hồ sơ</span>
          <h2 id="cw-template-title">Phiếu câu hỏi theo mẫu</h2>
          <div id="ea-err" class="inline-notice notice-danger" role="alert" hidden></div>
          <form id="edit-ans-form">
          ${appState.nativeSchema ? renderEncounterSections(sections, savedClinical) :
            formGroups.map((sec,i)=>`<fieldset class="cw-template-group"><legend>${String(i+1).padStart(2,'0')} · ${escapeHtml(sec.title)}</legend><div class="cw-fields">${sec.questions.map(renderAnswerField).join('')}</div></fieldset>`).join('')}
          ${sideNav && eligibleTracking && trackingDays.some(day=>day.recorded) ? `<aside class="md-staff-form-reminder"><img src="${staffPulseIcon}" alt="">Nhật ký bệnh nhân có dữ liệu UAS7 trong tuần đang xem.</aside>` : ''}
          <div class="cw-foot"><span id="cw-answer-status" role="status">Chưa có thay đổi</span><button type="submit" id="btn-ea-save" class="btn btn-primary">Lưu câu trả lời theo mẫu</button></div></form></section>`:''}
          <button type="button" class="btn btn-outline btn-sm" id="btn-ea-cancel">Quay lại câu trả lời đã lưu</button></div>`;
      } else {
        const answerPage = pageRows('answers', answers, 10, 'Phân trang câu trả lời đã lưu');
        const groups = new Map();
        for (const answer of answerPage.rows) {
          const isIntake = answer.form_type === 'PHAN_LOAI';
          const meta = isIntake ? null : questionMeta(answer.question_id);
          const title = isIntake ? 'Câu hỏi tiếp nhận' : meta.sectionTitle;
          const source = isIntake ? 'Phiếu phân loại' : answer.form_type === 'BENH_AN' ? 'Bệnh án' : '';
          const key = JSON.stringify([source, title]);
          if (!groups.has(key)) groups.set(key, { title, source, entries: [] });
          groups.get(key).entries.push({ answer, meta });
        }
        tabBodyHtml = `
          ${sectionChecklist}
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Câu trả lời đã lưu${answerError?'':` (${answers.length})`}</h2>
              ${editorAllowed
                ? `<button type="button" id="btn-start-edit-answers" class="btn btn-outline btn-sm">Mở phiếu để điền hoặc sửa</button>`
                : '<span class="muted">Chỉ xem</span>'}
            </div>
            ${answerError ? `<div class="inline-notice notice-danger" role="alert">${escapeHtml(answerError)}</div>` : answers.length === 0
              ? '<div class="empty-state">Chưa có câu trả lời nào.</div>'
              : `<div class="rec-answer-groups">${[...groups.values()].map(({ title, source, entries }) => `
                <section class="rec-answer-group">
                  <div class="rec-answer-heading"><h3>${escapeHtml(title)}</h3>${source ? `<span class="badge badge-primary">${source}</span>` : ''}</div>
                  <dl class="rec-answer-list">
                    ${entries.map(({ answer: a, meta }) => {
                      const aid = String(a.answer_id || a.id);
                      const imgs = pageRows('answer-images-'+aid, sortPatientRows(answerImagesMap.get(aid)||[],'newest',im=>im.created_at), 6, 'Phân trang ảnh của câu trả lời');
                      const optLabel = a.question_option_id && meta?.question?.options
                        ? meta.question.options.find((o) => Number(o.id) === Number(a.question_option_id))?.option_text
                        : '';
                      const selectedLabels = a.answer_value?.selected_values?.map((value) =>
                        meta?.question?.options?.find((option) => option.option_value === value)?.option_text || value).join(', ');
                      const valText = a.answer_text || optLabel || selectedLabels || (a.answer_value ? JSON.stringify(a.answer_value) : '—');
                      return `
                        <div>
                          <dt>${escapeHtml(a.question_text || meta?.question?.question_text || 'Câu trả lời')}</dt>
                          <dd><span class="rec-answer-value">${escapeHtml(valText)}</span>
                            ${imgs.rows.length ? `<div class="image-grid">
                              ${imgs.rows.map((im) => `
                                <div class="image-tile">
                                  <button type="button" class="image-thumb-btn" data-view-img="${escapeHtml(im.attachment_id)}" data-view-cap="${escapeHtml(im.option_value || `Ảnh #${im.attachment_id}`)}" aria-label="Xem ảnh #${escapeHtml(im.attachment_id)}">
                                    <img data-auth-img="${escapeHtml(im.attachment_id)}" alt="Ảnh #${escapeHtml(im.attachment_id)}" />
                                  </button>
                                  <div class="image-tile-body">
                                    <span class="mono">Tệp #${escapeHtml(im.attachment_id)}</span>
                                    <span class="badge badge-ok">Đã gắn</span>
                                  </div>
                                </div>`).join('')}
                            </div>${imgs.controls}` : ''}
                          </dd>
                        </div>`;
                    }).join('')}
                  </dl>
                </section>`).join('')}</div>`}
            ${answerPage.controls}
          </div>
        `;
      }
    } else if (activeTab === 'images') {
      const imagePage = pageRows('images', sortPatientRows(allLinkedImages,'newest',im=>im.created_at), 12, 'Phân trang ảnh hồ sơ');
      tabBodyHtml = `
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Ảnh gắn trong hồ sơ ${escapeHtml(formatRecordCode(record.medical_record_id))}</h2>
            ${
              perms.canUploadImage
                ? '<button type="button" id="btn-record-image-upload" class="btn btn-primary btn-sm">Tải ảnh lên</button>'
                : ''
            }
            ${perms.canLinkAnswerImage && !appState.nativeSchema && answers.length
              ? '<button type="button" id="btn-quick-attach-img" class="btn btn-outline btn-sm">Tải &amp; gắn vào câu trả lời</button>' : ''}
          </div>
          ${
            (imageError || answerImageError) && allLinkedImages.length === 0 ? `<div class="inline-notice notice-danger" role="alert">${escapeHtml(imageError || answerImageError)}</div>` : allLinkedImages.length === 0
              ? `<div class="empty-state">${appState.nativeSchema ? 'Chưa có ảnh cho hồ sơ này.' : 'Chưa có ảnh nào gắn vào câu trả lời của hồ sơ này.'}</div>`
              : `<div class="image-grid">
                  ${imagePage.rows
                    .map(
                      (im) => `
                    <div class="image-tile">
                      <button type="button" class="image-thumb-btn" data-view-img="${escapeHtml(im.attachment_id)}" data-view-cap="${escapeHtml(im.questionLabel)}" aria-label="Mở trình xem ảnh #${escapeHtml(im.attachment_id)}">
                        <img data-auth-img="${escapeHtml(im.attachment_id)}" alt="Ảnh #${escapeHtml(im.attachment_id)}" />
                      </button>
                      <div class="image-tile-body">
                        <strong>Tệp #${escapeHtml(im.attachment_id)}</strong>
                        <span class="muted">${im.answerId ? 'Câu: ' : ''}${escapeHtml(im.questionLabel)}</span>
                        <span class="badge badge-ok">${im.answerId ? 'Đã gắn vào câu trả lời' : 'Ảnh hồ sơ'}</span>
                        ${
                          perms.canLinkAnswerImage && im.answerId
                            ? `<button type="button" class="btn btn-danger-soft btn-sm" data-unlink-img="${escapeHtml(im.id)}" data-img-label="Tệp #${escapeHtml(im.attachment_id)}">Gỡ ảnh khỏi câu trả lời</button>`
                            : ''
                        }
                      </div>
                    </div>
                  `
                    )
                    .join('')}
                </div>`
          }
          ${(imageError || answerImageError) && allLinkedImages.length ? `<p role="alert">${escapeHtml(imageError || answerImageError)}</p>` : ''}
          ${imagePage.controls}
        </div>
      `;
    } else if (activeTab === 'uas7') {
      const startDate = appState.viewCache.uas7.startDate || formatDateOffset(-6);
      const addScore = perms.canScore ? '<button type="button" id="btn-rec-uas-add" class="btn btn-primary btn-sm">Ghi điểm UAS7</button>' : '';
      if (!eligibleTracking) {
        tabBodyHtml = `<div class="card"><div class="card-header"><h2 class="card-title">UAS7</h2>${addScore}</div>
          ${trackingNotice('Nhật ký UAS7')}</div>`;
      } else {
        const w = buildUas7WeekModel(startDate, uas7WeekApi);
        const recentRows = uas7History.slice(0, 7);
        tabBodyHtml = `
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">UAS7 của ${escapeHtml(record.patient_name)} (Ngữ cảnh hồ sơ ${escapeHtml(formatRecordCode(record.medical_record_id))})</h2>
              ${addScore}
            </div>
            <div class="filter-bar" style="margin-bottom:12px;">
              <div class="field">
                <label for="rec-uas-start">Ngày đầu tuần</label>
                <input id="rec-uas-start" type="date" max="${escapeHtml(formatDateOffset(0))}" value="${escapeHtml(w.startDate)}" />
              </div>
            </div>
            <div id="rec-uas-results" ${related?.tab==='uas7'?'data-notification-target tabindex="-1"':''}>${uas7WeekApi?paintRecordWeek(w):`<div class="inline-notice notice-danger" role="alert">${escapeHtml(uas7Error || 'Chưa tải được tuần này. Chọn ngày đầu tuần để thử lại.')}</div>`}</div>
            ${recentRows.length ? `
              <div style="margin-top:16px;">
                <h3 style="margin:0 0 8px; font-size:0.95rem;">Lịch sử ghi điểm gần đây (${uas7History.length} ngày)</h3>
                <div class="card-list">
                  ${recentRows.map((entry) => {
                    const day = String(entry.score_date || '').slice(0, 10);
                    return `
                      <div class="list-card" style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
                        <div>
                          <strong class="mono">${escapeHtml(day)}</strong>
                          <div class="muted">Tổng: <strong>${escapeHtml(entry.daily_score)}</strong> · Ngứa: ${escapeHtml(entry.iss7)} · Sẩn phù: ${escapeHtml(entry.hss7)}${entry.medical_record_id ? ` · ${escapeHtml(formatRecordCode(entry.medical_record_id))}` : ''}</div>
                        </div>
                        <button type="button" class="btn btn-outline btn-sm" data-rec-uas-jump="${escapeHtml(day)}">Xem tuần này</button>
                      </div>
                    `;
                  }).join('')}
                </div>
              </div>
            ` : ''}
          </div>
        `;
      }
    } else if (activeTab === 'lesions') {
      const matchingEpisodes=sortPatientRows(lesionEpisodes.filter(ep=>dateInRange(ep.created_at,lesionRange)),lesionSort,ep=>ep.created_at);
      const episodePage = pageRows('episodes', matchingEpisodes, 5, 'Phân trang đợt tổn thương');
      tabBodyHtml = `
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Đợt tổn thương gắn với ${escapeHtml(formatRecordCode(record.medical_record_id))}${eligibleTracking && !lesionError ? ' ('+lesionEpisodes.length+')':''}</h2>
            <div class="page-actions">
              ${!lesionError&&eligibleTracking?searchFoldButton('rec-lesions','Tìm đợt tổn thương',lesionSearchOpen):''}
              ${(lesionRange.from||lesionRange.to||lesionRange.invalid||lesionSort!=='newest')?'<button type="button" id="rec-lesion-reset" class="btn btn-outline btn-sm">Bỏ lọc</button>':''}
              ${perms.canEditLesions ? '<button type="button" id="btn-rec-lesion-add" class="btn btn-primary btn-sm">Thêm đợt tổn thương</button>' : ''}
            </div>
          </div>
          ${!lesionError&&eligibleTracking?searchFoldPanel('rec-lesions',dateRangeMarkup('rec-lesion',lesionRange,'Ngày tạo đợt')+
            `<div class="field"><label for="rec-lesion-sort">Sắp xếp</label><select id="rec-lesion-sort"><option value="newest" ${lesionSort==='newest'?'selected':''}>Mới nhất trước</option><option value="oldest" ${lesionSort==='oldest'?'selected':''}>Cũ nhất trước</option></select></div>`,lesionSearchOpen):''}
          <div id="rec-lesion-results">
          ${
            lesionError ? `<div class="inline-notice notice-danger" role="alert">${escapeHtml(lesionError)}</div>` : matchingEpisodes.length === 0
              ? (eligibleTracking ? `<div class="empty-state">${lesionEpisodes.length?'Không có đợt tổn thương trong khoảng ngày đã chọn.':'Chưa có đợt tổn thương nào gắn với hồ sơ này.'}</div>` : trackingNotice('Theo dõi tổn thương'))
              : `<div class="card-list">
                  ${episodePage.rows
                    .map(
                      (ep) => {
                        const locations = pageRows('locations-'+ep.episode_id, newestCreatedRows(ep.locations||[],l=>l.created_at,l=>l.lesion_location_id), 4, 'Phân trang vị trí của đợt tổn thương');
                        return `
                    <div class="list-card">
                      <strong class="md-staff-icon-label">${staffRecord ? staffAsset(staffPhotoIcon) : ''}${escapeHtml(ep.name)}</strong>
                      <div class="muted">${escapeHtml(ep.description || '—')} · Tạo lúc ${formatTime(ep.created_at)}</div>
                      ${perms.canEditLesions ? `<div class="page-actions">
                        <button type="button" class="btn btn-outline btn-sm" data-rec-lesion-edit="${escapeHtml(ep.episode_id)}">Sửa đợt</button>
                        <button type="button" class="btn btn-outline btn-sm" data-rec-location-add="${escapeHtml(ep.episode_id)}">Thêm vị trí</button>
                      </div>` : ''}
                      ${
                        (ep.locations || []).length === 0
                          ? `<div class="muted">Chưa có vị trí cơ thể.</div>`
                          : locations.rows
                              .map(
                                (loc) => {
                                  const photos = pageRows('photos-'+loc.lesion_location_id, newestCreatedRows(loc.photos||[],p=>p.created_at,p=>p.photo_id), 6, 'Phân trang ảnh tại vị trí tổn thương');
                                  return `
                            <div style="margin-top:8px; padding-left:10px; border-left:3px solid var(--color-primary);">
                              <strong>Vị trí: ${escapeHtml(loc.body_part)}</strong> (${(loc.photos || []).length} ảnh)
                              ${perms.canEditLesions ? `<div class="page-actions">
                                <button type="button" class="btn btn-outline btn-sm" data-rec-location-edit="${escapeHtml(loc.lesion_location_id)}">Sửa vị trí</button>
                                <button type="button" class="btn btn-outline btn-sm" data-rec-lesion-photo="${escapeHtml(loc.lesion_location_id)}">Thêm ảnh</button>
                              </div>` : ''}
                              <div class="image-grid" style="margin-top:6px;">
                                ${photos.rows
                                  .map(
                                    (p) => `
                                  <div class="image-tile">
                                    <button type="button" class="image-thumb-btn" data-view-img="${escapeHtml(p.attachment_id)}" data-view-cap="${escapeHtml(ep.name + ' → ' + loc.body_part + ' → ' + milestoneLabel(p.milestone))}" aria-label="Xem ảnh tổn thương ${escapeHtml(milestoneLabel(p.milestone))}">
                                      <img data-auth-img="${escapeHtml(p.attachment_id)}" alt="${escapeHtml(milestoneLabel(p.milestone))}" />
                                    </button>
                                    <div class="image-tile-body">
                                      <strong>${escapeHtml(milestoneLabel(p.milestone))}</strong>
                                      <span class="muted">${formatTime(p.taken_at)}</span>
                                    </div>
                                  </div>
                                `
                                  )
                                  .join('')}
                              </div>
                              ${photos.controls}
                            </div>
                          `;
                                }
                              )
                              .join('') + locations.controls
                      }
                    </div>
                  `;
                      }
                    )
                    .join('')}
                </div>`
          }
          ${lesionError ? '' : episodePage.controls}
          </div>
        </div>
      `;
    } else if (activeTab === 'prescriptions' || activeTab === 'labs') {
      const labSize = 8;
      // A linked order can be on a later page. Select it once, never trap the
      // user on that page when they use Previous/Next after opening the link.
      const linked = related;
      // Preserve request creation order from the API, not the clinical date shown to users.
      const orderedLabs=labResults;
      if (activeTab === 'labs' && !pageNumbers.has('labs') && String(linked?.recordId)===recKey && linked?.tab==='labs' && linked.itemId) {
        const index = orderedLabs.findIndex(row => String(row.lab_request_id)===String(linked.itemId));
        if (index >= 0) pageNumbers.set('labs', Math.floor(index/labSize)+1);
      }
      const labsPage = activeTab === 'labs' ? pageRows('labs', orderedLabs, labSize, 'Phân trang kết quả xét nghiệm') : null;
      const latestRx = prescriptionSubmittedLocal || prescriptionFixture;
      const targetRx = related?.tab === 'prescriptions' && related.itemId;
      const targetLab = related?.tab === 'labs' && related.itemId;
      const rxView = targetRx ? relatedPrescription || (String(latestRx?.prescription_id) === targetRx ? latestRx : null) : latestRx;
      const orderError = activeTab === 'prescriptions' ? linkedRxError || rxError : labError;
      const targetNotice = orderError ? '' : activeTab === 'prescriptions' && targetRx && !rxView
        ? '<div class="inline-notice notice-warn">Không tìm thấy toa liên kết trong hồ sơ này.</div>'
        : activeTab === 'labs' && targetLab && !labResults.some((lab) => String(lab.lab_request_id) === targetLab)
          ? '<div class="inline-notice notice-warn">Không tìm thấy chỉ định liên kết trong hồ sơ này.</div>' : '';
      tabBodyHtml = `
        ${targetNotice}
        ${orderError ? `<div class="inline-notice notice-danger" role="alert">Không thể tải ${activeTab==='prescriptions'?'toa thuốc':'xét nghiệm'}: ${escapeHtml(orderError)}</div>` : ''}
        ${activeTab === 'prescriptions' ? `<div class="card">
          <div class="card-header">
            <h2 class="card-title">Toa thuốc</h2>
            <div class="page-actions">
              ${
                perms.canOrder && !latestRx && !targetRx && !rxError
                  ? `<button type="button" id="btn-open-rx-form" class="btn btn-primary btn-sm">Tạo toa</button>`
                  : ''
              }
            </div>
          </div>
          ${
            rxView
              ? `
            <div class="inline-notice notice-info" style="margin-bottom:10px;" ${targetRx ? 'data-notification-target tabindex="-1"' : ''}>
              <strong>Toa #${escapeHtml(rxView.prescription_id)}</strong> · Người kê: ${escapeHtml(rxView.doctor_name)} · ${formatTime(rxView.created_at)}
              ${
                rxView.source === 'fixture_readback'
                  ? `<br/><span class="badge badge-warn" style="margin-top:4px;">Đọc lại qua fixture cô lập (API chưa có GET toa)</span>`
                  : ''
              }
            </div>
            <div class="card-list">
              ${rxView.items
                .map(
                  (it, idx) => `
                <div class="list-card">
                  <strong>${idx + 1}. ${escapeHtml(it.medicine_name)}</strong>
                  <div class="muted">${rxSummary(it)}</div>
                  ${it.instruction ? `<div class="muted">Hướng dẫn: ${escapeHtml(it.instruction)}</div>` : ''}
                </div>
              `
                )
                .join('')}
            </div>
            ${rxView.note ? `<p style="margin-top:8px;"><strong>Ghi chú:</strong> ${escapeHtml(rxView.note)}</p>` : ''}
          `
              : orderError || targetRx ? '' : '<div class="empty-state">Chưa có toa thuốc cho hồ sơ này.</div>'
          }
        </div>` : `<div class="card">
          <div class="card-header">
            <h2 class="card-title">Chỉ định &amp; Kết quả xét nghiệm${labError ? '' : ' ('+labResults.length+')'}</h2>
            <div class="page-actions">
              <button type="button" id="btn-orders-reload" class="btn btn-outline btn-sm">Tải lại xét nghiệm</button>
              ${
                perms.canOrder
                  ? `<button type="button" id="btn-open-lab-form" class="btn btn-primary btn-sm">Chỉ định xét nghiệm</button>`
                  : ''
              }
            </div>
          </div>
          ${
            labResults.length === 0 && labError ? '' : labResults.length === 0
              ? `<div class="empty-state">Chưa có chỉ định xét nghiệm nào.</div>`
              : `<div class="card-list">
                  ${labsPage.rows
                    .map((lab) => {
                      const hasResult = readResult(lab);
                      return `
                        <div class="list-card" ${targetLab && String(lab.lab_request_id) === targetLab ? 'data-notification-target tabindex="-1"' : ''}>
                          <div class="list-card-row">
                            <strong class="md-staff-icon-label">${staffRecord ? staffAsset(staffFileIcon) : ''}${escapeHtml(lab.test_name)}</strong>${targetLab && String(lab.lab_request_id) === targetLab ? ` <span class="badge badge-info">Chỉ định #${escapeHtml(targetLab)}</span>` : ''}
                            <span class="badge ${hasResult ? 'badge-ok' : 'badge-warn'}">${
                              hasResult ? 'Đã có kết quả' : 'Chờ kết quả'
                            }</span>
                          </div>
                          ${
                            hasResult
                              ? `<div class="inline-notice notice-success" style="margin-top:6px;">
                                  <strong>Giá trị:</strong> ${escapeHtml(lab.result_value)} ${escapeHtml(lab.unit || '')}
                                  ${lab.reference_range ? `· <strong>Khoảng tham chiếu:</strong> ${escapeHtml(lab.reference_range)}` : ''}
                                  ${lab.note ? `<div class="muted" style="color:inherit; margin-top:2px;">${escapeHtml(lab.note)}</div>` : ''}
                                </div>`
                              : `<div class="muted">Chưa ghi nhận kết quả.</div>
                                ${perms.canEnterLabResult ? `<button type="button" class="btn btn-outline btn-sm"
                                  data-enter-lab-result="${escapeHtml(lab.id)}" aria-label="Nhập kết quả: ${escapeHtml(lab.test_name)}">Nhập kết quả</button>` : ''}`
                          }
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
          }
          ${labsPage.controls}
        </div>`}
      `;
    }

    const patientName = summary?.patient_name || record.patient_name || 'Bệnh nhân';
    const initials = [...patientName.trim()][0]?.toLocaleUpperCase('vi') || '•';
    const portrait = record.patient_avatar_url && (/^https:\/\//i.test(record.patient_avatar_url) || /^\/(?!\/)[^\\]/.test(record.patient_avatar_url))
      ? `<img src="${escapeHtml(record.patient_avatar_url)}" alt="" referrerpolicy="no-referrer" data-record-portrait>` : '';
    const doctorLink = doctorName(record)
      ? `<a id="rec-assigned-doctor" href="/records/${encodeURIComponent(recordId)}/doctor">${escapeHtml(doctorName(record))}</a>`
      : escapeHtml(doctorDisplay(record));

    root.innerHTML = `
      <section class="rec-detail${staffRecord?' md-staff-view md-staff-record':''}">
      <div class="back-bar rec-utilities">
        ${showOriginBack ? `<button type="button" id="btn-record-back" class="btn btn-outline btn-sm">← ${escapeHtml(origin.label)}</button>` : ''}
        <div class="page-actions">
          <button type="button" id="btn-record-reload" class="btn btn-outline btn-sm">${icon('reload')} Tải lại hồ sơ</button>
          <button type="button" id="btn-rec-copy" class="btn btn-outline btn-sm" title="Sao chép liên kết đến mục hiện tại; người mở vẫn cần quyền xem hồ sơ.">${icon('link')} Sao chép liên kết</button>
        </div>
      </div>

      <section class="card rec-header" aria-labelledby="rec-title">
        <div class="rec-header-row">
          <div class="rec-identity">
            <div class="user-avatar rec-avatar" aria-hidden="true"><span>${escapeHtml(initials)}</span>${portrait}</div>
            <div class="rec-identity-text">
              <div class="rec-case">
                <span class="rec-case-id">Hồ sơ <strong class="mono">${escapeHtml(formatRecordCode(record.medical_record_id))}</strong></span>
                <span class="badge badge-${escapeHtml(record.status)}" id="rec-status-badge">${escapeHtml(statusLabel(record.status))}</span>
              </div>
              <h1 class="page-title" id="rec-title"><span class="sr-only">Hồ sơ bệnh nhân: </span>${escapeHtml(patientName)}</h1>
              ${(birthAge||record.patient_gender) ? `<p class="rec-demographics">${escapeHtml([birthAge,sexLabel(record.patient_gender)].filter(notBlank).join(' · '))}</p>` : ''}
            </div>
          </div>
          <div class="page-actions rec-actions">
            ${perms.canAccept ? `<button type="button" id="btn-rec-accept" class="btn btn-primary">Tiếp nhận</button>` : ''}
            ${perms.canComplete ? `<button type="button" id="btn-rec-complete" class="btn btn-primary">Hoàn tất</button>` : ''}
            ${!perms.isAdmin && perms.canCancel ? '<button type="button" id="btn-rec-cancel" class="btn btn-outline">Hủy hồ sơ</button>' : ''}
            ${perms.isAdmin && (perms.canCancel || perms.canAdminDelete) ? `<details class="rec-admin-menu"><summary>Thao tác quản trị</summary><div>
              ${perms.canCancel ? '<button type="button" id="btn-rec-cancel" class="btn btn-danger-soft btn-sm">Hủy hồ sơ</button>' : ''}
              ${perms.canAdminDelete ? '<button type="button" id="btn-rec-admin-del" class="btn btn-danger-soft btn-sm">Xóa hồ sơ</button>' : ''}
            </div></details>` : ''}
          </div>
        </div>

        <dl class="rec-key-facts">
          <div><dt>${icon('user')} Bác sĩ phụ trách</dt><dd id="rec-header-doctor">${doctorLink}</dd></div>
          ${notBlank(visitLabel) ? `<div><dt>${icon('record')} Lượt khám</dt><dd>${escapeHtml(visitLabel)}</dd></div>` : ''}
          ${record.exam_date ? `<div><dt>${icon('calendar')} Ngày khám</dt><dd>${escapeHtml(calendarDate(record.exam_date))}</dd></div>` : ''}
        </dl>
        <dl class="rec-facts">
          <div><dt>Mã bệnh nhân</dt><dd class="mono">${record.patient_id != null ? `#${escapeHtml(record.patient_id)}` : '—'}</dd></div>
          <div><dt>Mẫu phiếu</dt><dd>${escapeHtml(publicTemplateLabel({code:record.template_id,name:template?.name||record.template_name},record.template_id?'Mẫu khám chưa có tên hiển thị':'Chưa ghi nhận'))}</dd></div>
          ${appState.nativeSchema ? `<div><dt>Loại bệnh án</dt><dd class="rec-kind-value"><span id="rec-record-kind">${escapeHtml(recordKindLabel(record.record_type))}</span>${perms.canEditRecordKind ? recordKindEditButton() : ''}</dd></div>` : ''}
        </dl>
      </section>

        ${tabs.length > 1 ? `
          <div class="card rec-navigation">
          <div class="tabs-bar rec-tabs" role="tablist" aria-label="Mục hồ sơ">
            ${tabs.map((t) => `
              <button type="button" role="tab" id="rec-tab-${t.id}" aria-controls="record-tab-content" aria-selected="${t.id === activeTab}" tabindex="${t.id === activeTab ? 0 : -1}" class="tab-btn ${t.id === activeTab ? 'active' : ''}" data-rec-tab="${t.id}">
                ${icon(t.glyph)} <span>${escapeHtml(t.label)}${tabHint(t.id)?`<small class="rec-tab-hint">${escapeHtml(tabHint(t.id))}</small>`:''}</span>
                ${progress(progressByTab[t.id])}
              </button>`).join('')}
          </div>
          <div class="mobile-tab-select rec-tab-select">
            <label for="mob-rec-tab" class="field-label">Mục hồ sơ</label>
            <select id="mob-rec-tab">
              ${tabs.map((t) => {
                const [done,total]=progressByTab[t.id];
                return `<option value="${t.id}" ${t.id === activeTab ? 'selected' : ''}>${escapeHtml(t.label)}${total ? ` · ${done}/${total}` : ''}${tabHint(t.id) ? ' · '+tabHint(t.id) : ''}</option>`;
              }).join('')}
            </select>
            ${progress(progressByTab[activeTab])}
          </div></div>` : ''}

      ${conflictBanner ? `<div class="inline-notice notice-warn" role="alert">${escapeHtml(conflictBanner)}</div>` : ''}

      <div id="record-tab-content" data-active-tab="${escapeHtml(activeTab)}" ${tabs.length > 1 ? `role="tabpanel" tabindex="0" aria-labelledby="rec-tab-${activeTab}"` : ''}>${tabBodyHtml}</div>
      </section>
    `;

    let retainedPageButton = null;
    for (const {key,prefix,page} of pagers) {
      bindPageJump(root,prefix,target=>{
        pageNumbers.set(key,target);
        render(undefined,{pageKey:key,direction:'jump'});
      });
      if(sectionControl?.pageKey===key && sectionControl.direction==='jump'){
        retainedPageButton=root.querySelector('#'+CSS.escape(prefix+'-page-number'));
      }
      for (const [suffix,delta] of [['prev',-1],['next',1]]) {
        const button = root.querySelector('#'+CSS.escape(prefix+'-'+suffix));
        if (!button || button.disabled) continue;
        if (sectionControl?.pageKey===key && (!retainedPageButton || sectionControl.direction===suffix)) retainedPageButton = button;
        button.addEventListener('click', () => {
          pageNumbers.set(key, page.current+delta);
          render(undefined,{pageKey:key,direction:suffix});
        });
      }
    }
    const questionElement = focusQuestionId ? root.querySelector(`#ea-${CSS.escape(focusQuestionId)}`) : null;
    const questionField = questionElement?.querySelector('[data-encounter-input]') || questionElement;
    const retainedControl = sectionControl === 'select' ? root.querySelector('#mob-rec-tab')
      : sectionControl === 'tab' ? root.querySelector(`#rec-tab-${activeTab}`)
      : sectionControl?.filterId ? root.querySelector('#'+CSS.escape(sectionControl.filterId)) : null;
    if (retainedPageButton) retainedPageButton.focus();
    else if (questionField) questionField.focus();
    else if (retainedControl?.getClientRects().length) retainedControl.focus({ preventScroll: true });
    else focusHeadingOrMain();
    const highlighted = !relatedFocused && root.querySelector('[data-notification-target]');
    if (highlighted) {
      relatedFocused = true;
      highlighted.focus({preventScroll:true});
      highlighted.scrollIntoView({block:'nearest'});
    }

    hydrateAuthImages(root);
    const profileDisclosure=root.querySelector('.rp-disclosure');
    if(profileDisclosure) profileDisclosure.addEventListener('toggle',()=>{if(profileDisclosure.isConnected)profileExpanded=profileDisclosure.open;});
    const preview = root.querySelector('[data-record-portrait]');
    if (preview) {
      const fallback = () => { preview.hidden = true; };
      preview.addEventListener('error', fallback, { once: true });
      if (preview.complete && preview.naturalWidth === 0) fallback();
    }
    root.querySelector('#rec-assigned-doctor')?.addEventListener('click', (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(event.currentTarget.getAttribute('href'));
    });
    bindRecordQuestions(root.querySelector('.rec-questions'), async questionId => {
      if (!editorAllowed) return;
      activeTab = 'answers';
      subMode = 'edit_answers';
      await render(questionId);
    });
    root.querySelectorAll('[data-md-encounter-jump]').forEach(btn=>btn.addEventListener('click',()=>{
      const sections=root.querySelectorAll('#edit-ans-form :is([data-encounter-section],.cw-template-group)');
      const target=sections[Number(btn.dataset.mdEncounterJump)];
      if (!target || target.hidden) return;
      if (target.tagName === 'DETAILS') target.open=true;
      const focus=target.querySelector('summary, input, select, textarea') || target;
      if (focus === target) target.tabIndex=-1;
      focus.focus({preventScroll:true});
      target.scrollIntoView({block:'start'});
    }));
    const staffEditForm=root.querySelector('.md-staff-edit-workspace #edit-ans-form');
    if (staffEditForm) {
      const syncMenu=()=>queueMicrotask(()=>{
        if (!staffEditForm.isConnected) return;
        const sections=staffEditForm.querySelectorAll(':is([data-encounter-section],.cw-template-group)');
        root.querySelectorAll('[data-md-encounter-jump]').forEach((btn,i)=>btn.hidden=Boolean(sections[i]?.hidden));
      });
      syncMenu();
      staffEditForm.addEventListener('input',syncMenu);
    }
    root.querySelector('[data-md-open-uas7]')?.addEventListener('click',()=>{
      const tab=root.querySelector('#rec-tab-uas7');
      if (tab) tab.click();
    });
    root.querySelector('#btn-rec-copy').addEventListener('click', async e => {
      const link=linkForTab(activeTab), opener=e.currentTarget;
      try {
        await navigator.clipboard.writeText(link);
        showToast('Đã sao chép liên kết đến mục đang xem.', 'success');
      } catch {
        openDialog({title:'Liên kết đến mục đang xem',opener,
          bodyHtml:`<label class="field-label" for="rec-share-link">Chọn và sao chép liên kết</label><input id="rec-share-link" type="text" readonly value="${escapeHtml(link)}"><p>Người nhận vẫn cần đăng nhập và có quyền xem hồ sơ này.</p>`,
          footerButtons:[{label:'Đóng'}]});
        const input=document.getElementById('rec-share-link');input?.focus();input?.select();
      }
    });
    root.querySelector('#btn-record-back')?.addEventListener('click', () => goBackToOrigin(origin));
    root.querySelector('#btn-record-reload').addEventListener('click', async () => {
      if (!await mayLeave()) return;
      dirty=false;conflictBanner = '';
      if (await loadRecordCore()) {
        await loadTabData();
        await render();
        showToast(`Đã tải lại ${formatRecordCode(record.medical_record_id)}`, 'success');
      }
    });

    const switchTab = async (newTab, source) => {
      const previousPanel=root.querySelector('#record-tab-content');
      if (!tabs.some(t=>t.id===newTab)) return;
      if (!await mayLeave()) {const select=root.querySelector('#mob-rec-tab');if(select)select.value=activeTab;return;}
      const returningToOverview = newTab === 'overview' && activeTab !== newTab;
      activeTab = newTab;
      subMode = null;
      dirty = false;
      if (returningToOverview) {
        const currentPanel = root.querySelector('#record-tab-content');
        const result = await apiRequest(`/api/medical_records/${encodeURIComponent(recordId)}/summary`);
        if (activeTab !== newTab || !currentPanel?.isConnected) return;
        if (result.ok) record.updated_at = result.data.updated_at;
      }
      await loadTabData();
      if (activeTab !== newTab || !previousPanel?.isConnected) return;
      await render(undefined, source);
    };
    root.querySelector('[data-rec-overview]')?.addEventListener('click',()=>switchTab('overview','tab'));
    const tabButtons = [...root.querySelectorAll('[data-rec-tab]')];
    tabButtons.forEach((btn, index) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.recTab, 'tab'));
      btn.addEventListener('keydown', (event) => {
        const count = tabButtons.length;
        const nextIndex = { ArrowLeft: (index - 1 + count) % count, ArrowRight: (index + 1) % count, Home: 0, End: count - 1 }[event.key];
        if (nextIndex == null) return;
        event.preventDefault();
        tabButtons.forEach((tab, i) => { tab.tabIndex = i === nextIndex ? 0 : -1; });
        tabButtons[nextIndex].focus();
      });
    });
    root.querySelector('#mob-rec-tab')?.addEventListener('change', (e) => switchTab(e.target.value, 'select'));

    root.querySelector('#btn-rec-kind-edit')?.addEventListener('click', event => {
      if(dirty){showToast('Hãy lưu hoặc hủy phần đang nhập trước khi sửa loại bệnh án.','error');return;}
      const opener=event.currentTarget;
      openRecordKindEditor(record,opener,async()=>{
        if(!opener.isConnected) return;
        if(await loadRecordCore()){await loadTabData();await render();}
      });
    });

    // Accept (POST /api/medical_records/:id/accept) with 1010 concurrency handling
    root.querySelector('#btn-rec-accept')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      if (btn.disabled) return;
      btn.disabled = true;
      btn.textContent = 'Đang tiếp nhận...';
      const res = await apiRequest(`/api/medical_records/${encodeURIComponent(record.medical_record_id)}/accept`, {
        method: 'POST',
        body: {},
      });
      if (!res.ok) {
        await loadRecordCore();
        conflictBanner =
          res.code === 1010
            ? `Hồ sơ đã được bác sĩ khác tiếp nhận trước đó (Mã 1010). Trạng thái mới: ${statusLabel(record.status)} · Phụ trách: ${
                doctorDisplay(record)
              }. Các nút kê toa/chỉ định/hoàn tất đã bị khóa.`
            : res.message;
        showToast(conflictBanner, 'error');
        await render();
        return;
      }
      conflictBanner = '';
      activeTab = 'overview';
      showToast('Đã tiếp nhận hồ sơ thành công', 'success');
      if (await loadRecordCore()) await render();
    });

    // Complete (PUT /api/medical_records/:id)
    root.querySelector('#btn-rec-complete')?.addEventListener('click', (e) => {
      if(dirty){showToast('Hãy lưu hoặc hủy phần đang nhập trước khi hoàn tất hồ sơ.','error');return;}
      openDialog({
        title: `Hoàn tất hồ sơ ${formatRecordCode(record.medical_record_id)}`,
        opener: e.currentTarget,
        initialFocus: '[data-dlg-close]',
        bodyHtml: `
          <div class="md-staff-complete-content">
          <div id="cmp-err" class="inline-notice notice-danger" role="alert" hidden></div>
          <button type="button" id="cmp-open-answers" class="btn btn-outline btn-sm" hidden>Điền câu trả lời bắt buộc</button>
          <p class="muted" style="margin:0;">Sau khi hoàn tất, các thao tác kê toa, chỉ định, sửa đáp án và ghi theo dõi mới trên hồ sơ này sẽ bị khóa.</p>
          <div class="field">
            <label for="cmp-guidance">Hướng dẫn sau khám</label>
            <textarea id="cmp-guidance" maxlength="5000" data-empty-note placeholder="Không có">${escapeHtml(completionGuidance)}</textarea>
          </div></div>
        `,
        footerButtons: [
          { label: 'Hủy', variant: 'btn-outline' },
          {
            label: 'Xác nhận hoàn tất',
            variant: 'btn-primary',
            onClick: async (dlg) => {
              const instructions = dlg.querySelector('#cmp-guidance').value.trim();
              const err = dlg.querySelector('#cmp-err');
              const openAnswers = dlg.querySelector('#cmp-open-answers');
              err.hidden = true;
              openAnswers.hidden = true;
              const res = await apiRequest(`/api/medical_records/${encodeURIComponent(record.medical_record_id)}`, {
                method: 'PUT',
                body: { status: 'completed', ...(instructions ? { instructions } : {}) },
              });
              if (!res.ok) {
                const missing = res.data?.missing_required_questions;
                if (Array.isArray(missing) && missing.length) {
                  err.textContent = `Phiếu khám còn câu bắt buộc chưa trả lời: ${missing.map((q) => q.question_text).join(', ')}.`;
                  openAnswers.hidden = false;
                  openAnswers.onclick = async () => {
                    completionGuidance = dlg.querySelector('#cmp-guidance').value;
                    closeDialog();
                    activeTab = 'answers';
                    subMode = 'edit_answers';
                    dirty = false;await loadTabData();
                    await render(missing[0].question_id);
                  };
                } else {
                  err.textContent = res.message;
                }
                err.hidden = false;
                return true;
              }
              completionGuidance = '';
              showToast('Đã hoàn tất hồ sơ khám', 'success');
              if (await loadRecordCore()) await render();
            },
          },
        ],
      });
    });

    // Cancel (PATCH /api/medical_records/:id/status)
    root.querySelector('#btn-rec-cancel')?.addEventListener('click', (e) => {
      if(dirty){showToast('Hãy lưu hoặc hủy phần đang nhập trước khi hủy hồ sơ.','error');return;}
      openDialog({
        title: `Hủy hồ sơ ${formatRecordCode(record.medical_record_id)}?`,
        opener: e.currentTarget,
        bodyHtml: `
          <div id="can-err" class="inline-notice notice-danger" role="alert" hidden></div>
          <div class="field">
            <label for="can-reason">Lý do hủy (không bắt buộc)</label>
            <input id="can-reason" type="text" placeholder="Nhập lý do hủy hồ sơ..." />
          </div>
        `,
        footerButtons: [
          { label: 'Đóng', variant: 'btn-outline' },
          {
            label: 'Xác nhận hủy',
            variant: 'btn-danger',
            onClick: async (dlg) => {
              const reason = dlg.querySelector('#can-reason').value.trim();
              const res = await apiRequest(`/api/medical_records/${encodeURIComponent(record.medical_record_id)}/status`, {
                method: 'PATCH',
                body: { status: 'cancelled', reason: reason || undefined },
              });
              if (!res.ok) {
                const err = dlg.querySelector('#can-err');
                err.textContent = res.message;
                err.hidden = false;
                return true;
              }
              showToast('Đã hủy hồ sơ khám', 'success');
              if (await loadRecordCore()) await render();
            },
          },
        ],
      });
    });

    // Admin Soft Delete (DELETE /api/medical_records/:id)
    root.querySelector('#btn-rec-admin-del')?.addEventListener('click', async (e) => {
      const ok = await confirmDialog({
        title: `Xóa hồ sơ ${formatRecordCode(record.medical_record_id)}?`,
        message: `Hồ sơ ${formatRecordCode(record.medical_record_id)} sẽ bị ẩn khỏi danh sách hồ sơ đang hoạt động. Thao tác này không xóa tài khoản bệnh nhân.`,
        confirmLabel: 'Xóa hồ sơ',
        danger: true,
        opener: e.currentTarget,
      });
      if (!ok) return;
      const res = await apiRequest(`/api/medical_records/${encodeURIComponent(record.medical_record_id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        showToast(res.message, 'error');
        return;
      }
      showToast('Đã xóa hồ sơ khỏi danh sách đang hoạt động', 'success');
      await goBackToOrigin(origin, { skipDirtyCheck: true });
    });

    // Answers Edit
    root.querySelector('#btn-start-edit-answers')?.addEventListener('click', () => {
      subMode = 'edit_answers';
      dirty = false;
      render();
    });
    const editor=root.querySelector('#edit-ans-form');
    const inputSelector='[data-ea-qid], [data-encounter-input]';
    mountQuickInputs(editor, 'select[data-ea-qid], input[type=number][data-ea-qid], select[data-encounter-input], input[type=number][data-encounter-input]');
    const readEncounterChanges=appState.nativeSchema&&editor
      ? bindEncounterForm(editor,allTemplateQuestions(),savedClinical) : null;
    const hasInput=el=>el.type==='checkbox'?el.checked:el.multiple?el.selectedOptions.length>0:Boolean(el.value.trim());
    const fieldInputs=field=>[...field.querySelectorAll(inputSelector)];
    const syncFieldStyles=()=>{
      if(!editor)return;
      for(const field of editor.querySelectorAll('[data-required]'))field.dataset.filled=String(fieldInputs(field).some(hasInput));
    };
    syncFieldStyles();
    editor?.addEventListener('input', () => {dirty=true;syncFieldStyles();editor.querySelector('#cw-answer-status').textContent='Đã chỉnh sửa · Chưa lưu';});
    root.querySelector('#btn-ea-cancel')?.addEventListener('click', async () => {
      if(!await mayLeave())return;
      subMode = null;
      dirty = false;
      render();
    });
    editor?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = root.querySelector('#ea-err');
      err.hidden = true;
      const blankSaved=[...editor.querySelectorAll('[data-saved="true"] [data-ea-qid]')].find(el=>!hasInput(el));
      if(blankSaved){err.textContent='Máy chủ chưa hỗ trợ xóa câu trả lời đã lưu bằng cách để trống. Hãy cập nhật giá trị hoặc quay lại.';err.hidden=false;blankSaved.focus();return;}
      const updatedAnswers = readEncounterChanges?.() || [];
      root.querySelectorAll('[data-ea-qid]').forEach((el) => {
        const qid = el.dataset.eaQid;
        if (el.dataset.eaKind === 'option') {
          if (!el.value) return;
          const optText = el.selectedOptions?.[0]?.dataset?.optText || '';
          updatedAnswers.push({
            question_id: qid,
            question_option_id: Number(el.value),
            answer_text: optText || undefined,
          });
        } else if (el.dataset.eaKind === 'multiple') {
          const selected = Array.from(el.selectedOptions, (option) => option.value);
          if (selected.length) updatedAnswers.push({ question_id: qid, answer_value: { selected_values: selected } });
        } else {
          const val = el.value.trim();
          if (val) updatedAnswers.push({ question_id: qid, answer_text: val });
        }
      });
      if(!updatedAnswers.length){err.textContent='Chưa có câu trả lời để lưu.';err.hidden=false;return;}
      const save=editor.querySelector('#btn-ea-save');if(save.disabled)return;save.disabled=true;save.textContent='Đang lưu…';
      const res = await apiRequest(`/api/medical_records/${encodeURIComponent(record.medical_record_id)}/answers`, {
        method: 'PUT',
        body: { answers: updatedAnswers },
      });
      save.disabled=false;save.textContent='Lưu câu trả lời theo mẫu';
      if (!res.ok) {
        err.textContent = res.message;
        err.hidden = false;
        return;
      }
      subMode = null;
      dirty = false;
      showToast('Đã lưu chỉnh sửa câu trả lời', 'success');
      if (await loadRecordCore()) {await loadTabData();await render();}
    });

    // Image viewer & quick upload/attach + unlink
    root.querySelectorAll('[data-view-img]').forEach((btn) => {
      btn.addEventListener('click', () => openAuthImageViewer(btn.dataset.viewImg, btn.dataset.viewCap, btn));
    });

    root.querySelector('#btn-record-image-upload')?.addEventListener('click', (e) =>
      uploadRecordImages(recordId, appState.user.id, e.currentTarget, refreshCurrentTab));
    root.querySelector('#btn-quick-attach-img')?.addEventListener('click', (e) => {
      openDialog({
        title: 'Tải lên & Gắn ảnh vào câu trả lời',
        opener: e.currentTarget,
        bodyHtml: `
          <div id="qa-err" class="inline-notice notice-danger" role="alert" hidden></div>
          <div class="form-stack">
            <div class="field">
              <label for="qa-ans">Câu trả lời đích</label>
              <select id="qa-ans">
                ${answers
                  .map((a) => {
                    const aid = a.answer_id || a.id;
                    const meta = questionMeta(a.question_id);
                    return `<option value="${escapeHtml(aid)}">${escapeHtml(meta.question?.question_text || a.question_id)}</option>`;
                  })
                  .join('')}
              </select>
            </div>
            <div class="field">
              <label for="qa-file">Chọn tệp ảnh (JPEG/PNG/WebP ≤ 10 MiB) <span class="req-mark">*</span></label>
              <input id="qa-file" type="file" accept="image/png,image/jpeg,image/webp" required />
            </div>
          </div>
        `,
        footerButtons: [
          { label: 'Hủy', variant: 'btn-outline' },
          {
            label: 'Tải lên & Gắn',
            variant: 'btn-primary',
            onClick: async (dlg) => {
              const err = dlg.querySelector('#qa-err');
              err.hidden = true;
              const file = dlg.querySelector('#qa-file').files?.[0];
              if (!file) {
                err.textContent = 'Vui lòng chọn một tệp ảnh.';
                err.hidden = false;
                return true;
              }
              const fd = new FormData();
              fd.append('file', file, file.name);
              fd.append('medical_record_id', String(record.medical_record_id));
              fd.append('media_type', 'image');
              const upRes = await apiRequest('/api/image-attachments/upload', { method: 'POST', body: fd });
              if (!upRes.ok) {
                err.textContent = upRes.message;
                err.hidden = false;
                return true;
              }
              const attRes = await apiRequest('/api/answer-images', {
                method: 'POST',
                body: {
                  answer_id: Number(dlg.querySelector('#qa-ans').value),
                  attachment_id: Number(upRes.data.attachment_id),
                },
              });
              if (!attRes.ok) {
                err.textContent = `Tệp đã tải lên (#${upRes.data.attachment_id}) nhưng gắn lỗi: ${attRes.message}`;
                err.hidden = false;
                return true;
              }
              showToast('Đã tải lên và gắn ảnh vào câu trả lời', 'success');
              if (await loadRecordCore()) await render();
            },
          },
        ],
      });
    });

    root.querySelectorAll('[data-unlink-img]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: 'Gỡ ảnh khỏi câu trả lời?',
          message: `Gỡ "${btn.dataset.imgLabel}" khỏi câu trả lời? Tệp ảnh gốc vẫn được giữ trong thư viện ảnh.`,
          confirmLabel: 'Gỡ ảnh',
          danger: true,
          opener: btn,
        });
        if (!ok) return;
        const res = await apiRequest(`/api/answer-images/${encodeURIComponent(btn.dataset.unlinkImg)}`, {
          method: 'DELETE',
        });
        if (!res.ok) {
          showToast(res.message, 'error');
          return;
        }
        showToast('Đã gỡ ảnh khỏi câu trả lời', 'success');
        if (await loadRecordCore()) await render();
      });
    });

    const recordWeekStart=root.querySelector('#rec-uas-start');
    if(recordWeekStart)bindSearchInput(recordWeekStart,start=>{
      const box=root.querySelector('#rec-uas-results');
      if(!start||!recordWeekStart.validity.valid){
        recordWeekSearch.cancel();box.removeAttribute('aria-busy');
        box.innerHTML='<div class="inline-notice notice-danger" role="alert">Chọn ngày đầu tuần hợp lệ, không sau hôm nay.</div>';
        return;
      }
      void recordWeekSearch.schedule({start,box});
    });
    root.querySelectorAll('[data-rec-uas-jump]').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-rec-uas-jump');
        const box = root.querySelector('#rec-uas-results');
        if (!target || !box) return;
        if (recordWeekStart) recordWeekStart.value = target;
        void recordWeekSearch.schedule({ start: target, box }, { immediate: true });
      });
    });
    bindSearchFold(root,'rec-lesions',{onToggle:open=>{lesionSearchOpen=open;}});
    root.querySelector('#rec-lesion-sort')?.addEventListener('change',event=>{
      lesionSort=event.target.value;
      pageNumbers.set('episodes',1);
      if(!lesionRange.invalid&&(!lesionRange.from||!lesionRange.to||lesionRange.from<=lesionRange.to))
        void recordLesionSearch.schedule({box:root.querySelector('#rec-lesion-results')},{immediate:true});
    });
    root.querySelector('#rec-lesion-reset')?.addEventListener('click',()=>{
      lesionSort='newest';
      root.querySelector('#search-fold-rec-lesions-toggle')?.focus();
      root.querySelector('#rec-lesion-clear')?.click();
    });
    bindDateRange(root,'rec-lesion',(range,error)=>{
      const box=root.querySelector('#rec-lesion-results');
      lesionRange=range;
      pageNumbers.set('episodes',1);
      if(error){
        recordLesionSearch.cancel();box.removeAttribute('aria-busy');
        box.innerHTML=`<p class="inline-notice notice-danger" role="alert">${escapeHtml(error)}</p>`;
      }else void recordLesionSearch.schedule({box});
    });

    async function refreshCurrentTab() {
      await loadTabData();
      await render(undefined, 'tab');
    }

    root.querySelector('#btn-rec-uas-add')?.addEventListener('click', (event) =>
      addRecordScore(recordId, formatDateOffset(0), event.currentTarget, refreshCurrentTab));
    root.querySelector('#btn-rec-lesion-add')?.addEventListener('click', (event) =>
      editRecordLesion({ recordId, opener: event.currentTarget, reload: refreshCurrentTab }));
    for (const episode of lesionEpisodes) {
      const episodeId = CSS.escape(String(episode.episode_id));
      const edit = (selector, fields = {}) => root.querySelector(selector)?.addEventListener('click', event =>
        editRecordLesion({ recordId, episode, ...fields, opener: event.currentTarget, reload: refreshCurrentTab }));
      edit(`[data-rec-lesion-edit="${episodeId}"]`);
      edit(`[data-rec-location-add="${episodeId}"]`, { addLocation: true });
      for (const location of episode.locations || []) {
        const locationId = CSS.escape(String(location.lesion_location_id));
        edit(`[data-rec-location-edit="${locationId}"]`, { location });
        root.querySelector(`[data-rec-lesion-photo="${locationId}"]`)?.addEventListener('click', (event) => {
          const files = recordImages.filter(file=>Number(file.user_id)===Number(appState.user.id));
          if (!files.length) {
            showToast('Tải ảnh của bạn trong tab Ảnh của hồ sơ trước khi gắn vào tổn thương.', 'info');
            return switchTab('images', 'tab');
          }
          addRecordLesionPhoto(episode, location, files, event.currentTarget, refreshCurrentTab);
        });
      }
    }

    root.querySelector('#btn-open-rx-form')?.addEventListener('click', () => {
      subMode = 'rx_form';
      dirty = false;
      render();
    });
    root.querySelector('#btn-open-lab-form')?.addEventListener('click', async () => {
      if (!appState.labOrderModeKnown) {
        showToast('Chưa xác nhận được chế độ danh mục xét nghiệm. Hãy tải lại trang rồi thử lại.', 'error');
        return;
      }
      if (appState.nativeSchema) {
        const res = await apiRequest(`/api/lab-catalog/${encodeURIComponent(record.medical_record_id)}`);
        labCatalog = res.ok ? usableCatalog(res.data) : [];
        if (!labCatalog.length) {
          showToast(res.ok ? 'Hồ sơ này chưa có xét nghiệm phù hợp trong danh mục.' : (res.message || 'Không tải được danh mục xét nghiệm. Vui lòng thử lại.'), 'error');
          return;
        }
      }
      subMode = 'lab_form';
      dirty = false;
      render();
    });
    root.querySelectorAll('[data-enter-lab-result]').forEach(button=>{
      button.addEventListener('click', ()=>openLabResultEntry(button,record.medical_record_id,button.dataset.enterLabResult,async()=>{
        if(!button.isConnected)return;
        await loadTabData('labs');
        if(!button.isConnected)return;
        await render();
        root.querySelector('#btn-orders-reload')?.focus();
      }));
    });
    root.querySelector('#btn-orders-reload')?.addEventListener('click', async event => {
      const button=event.currentTarget;
      button.disabled=true;button.setAttribute('aria-busy','true');button.textContent='Đang tải xét nghiệm…';
      await loadTabData('labs');
      if(!button.isConnected) return;
      await render();
      root.querySelector('#btn-orders-reload')?.focus();
      showToast(labError ? 'Chưa tải được kết quả xét nghiệm.' : 'Đã tải lại kết quả xét nghiệm',labError?'error':'success');
    });
  };

  if (await loadRecordCore()) {
    if(editEncounterOnOpen){
      activeTab='answers';
      if(computePermissions(record).canEditAnswers&& !answerError && template?.sections?.some(s=>s.questions?.length))subMode='edit_answers';
    }
    await loadTabData();
    await render();
  }
}
