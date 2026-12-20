import {bodyZoneOptions} from './body-zones.js';
import { apiRequest, escapeHtml, openDialog, renderSkeleton, showToast } from '../api.js';
import { focusHeadingOrMain } from '../router.js';
import { mountQuickInputs } from '../quick-inputs.js';

const input = (id, label, markup) => `<div class="field"><label for="${id}">${label}</label>${markup}</div>`;
const options = (pairs) => pairs.map(([value, label]) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`).join('');

function editRecord({ title, fields, opener, save, reload, enhance }) {
  openDialog({
    title, opener,
    bodyHtml: `<form class="form-stack" data-record-input>${fields}<div class="inline-notice notice-danger" role="alert" hidden></div></form>`,
    onMount(dialog) {
      const form = dialog.querySelector('[data-record-input]');
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        dialog.querySelector('[data-dlg-btn="1"]').click();
      });
      if (enhance) mountQuickInputs(form, enhance);
    },
    footerButtons: [
      { label: 'Hủy', variant: 'btn-outline' },
      { label: 'Lưu', variant: 'btn-primary', async onClick(dialog) {
        const form = dialog.querySelector('[data-record-input]');
        if (!form.reportValidity()) return true;
        const error = form.querySelector('[role="alert"]');
        error.hidden = true;
        const result = await save(new FormData(form));
        if (!result.ok) {
          error.textContent = result.message;
          error.hidden = false;
          return true;
        }
        showToast('Đã lưu vào hồ sơ', 'success');
        await reload();
      } },
    ],
  });
}

export function uploadRecordImages(recordId, userId, opener, reload) {
  editRecord({
    title: 'Tải ảnh vào hồ sơ', opener, reload,
    fields: input('rec-upload-files', 'Ảnh JPG, PNG hoặc WebP', '<input id="rec-upload-files" name="files" type="file" accept="image/jpeg,image/png,image/webp" multiple required>')
      + input('rec-upload-desc', 'Mô tả', '<input id="rec-upload-desc" name="description" type="text" maxlength="255" data-empty-note placeholder="Không có">'),
    save(form) {
      const files = form.getAll('files');
      if (files.length > 10 || files.some(file => file.size === 0 || file.size > 10 * 1024 * 1024)) {
        return { ok: false, message: 'Chọn tối đa 10 ảnh, mỗi ảnh không vượt quá 10 MiB.' };
      }
      const multiple = files.length > 1;
      const body = new FormData();
      body.set('medical_record_id', String(recordId));
      if (multiple) body.set('user_id', String(userId));
      if (form.get('description').trim()) body.set('description', form.get('description').trim());
      for (const file of files) body.append(multiple ? 'images[]' : 'file', file, file.name);
      return apiRequest(`/api/image-attachments/${multiple ? 'upload-multiple' : 'upload'}`, { method: 'POST', body });
    },
  });
}

export function addRecordScore(recordId, today, opener, reload) {
  const scores = options([[0,'0'],[1,'1'],[2,'2'],[3,'3']]);
  const scoreField = (id, label) => input(id, label, `<select id="${id}" name="${id}" required><option value="">Chọn điểm</option>${scores}</select>`);
  editRecord({
    title: 'Ghi điểm UAS7', opener, reload, enhance: 'select',
    fields: input('score_date', 'Ngày ghi điểm', `<input id="score_date" name="score_date" type="date" value="${today}" max="${today}" required>`)
      + scoreField('iss7', 'Điểm ngứa') + scoreField('hss7', 'Điểm sẩn phù'),
    save: form => apiRequest('/api/uas7-scores', { method: 'POST', body: { ...Object.fromEntries(form), medical_record_id: recordId } }),
  });
}

export function editRecordLesion({ recordId, episode, location, addLocation, opener, reload }) {
  const isLocation = addLocation || Boolean(location);
  const exists = isLocation ? location : episode;
  const key = isLocation ? 'body_part' : 'name';
  const path = isLocation ? '/api/lesion-locations' : '/api/lesion-episodes';
  const rowId = isLocation ? location?.lesion_location_id : episode?.episode_id;
  const current = exists?.[key] || '';
  editRecord({
    title: `${exists ? 'Sửa' : 'Thêm'} ${isLocation ? 'vị trí tổn thương' : 'đợt tổn thương'}`, opener, reload,
    fields: input('rec-lesion-title', isLocation ? 'Vị trí cơ thể' : 'Tên đợt', isLocation ? `<select id="rec-lesion-title" name="body_part" required>${bodyZoneOptions(current)}</select>` : `<input id="rec-lesion-title" name="${key}" value="${escapeHtml(current)}" maxlength="100" required>`)
      + (isLocation ? '' : input('rec-lesion-desc', 'Mô tả', `<textarea id="rec-lesion-desc" name="description" maxlength="1000" data-empty-note placeholder="Không có">${escapeHtml(episode?.description || '')}</textarea>`)),
    save: form => {
      if (!form.get(key).trim()) return { ok: false, message: 'Vui lòng nhập tên trước khi lưu.' };
      return apiRequest(rowId ? `${path}/${encodeURIComponent(rowId)}` : path, {
        method: rowId ? 'PATCH' : 'POST',
        body: { ...Object.fromEntries(form), ...(isLocation ? { episode_id: episode.episode_id } : { medical_record_id: recordId }) },
      });
    },
  });
}

export function addRecordLesionPhoto(episode, location, files, opener, reload) {
  editRecord({
    title: 'Thêm ảnh vào dòng thời gian', opener, reload, enhance: '#rec-photo-milestone',
    fields: input('rec-photo-file', 'Ảnh đã tải vào hồ sơ', `<select id="rec-photo-file" name="attachment_id" required><option value="">Chọn ảnh</option>${options(files.map(file=>[file.attachment_id,file.file_name]))}</select>`)
      + input('rec-photo-milestone', 'Mốc tổn thương', `<select id="rec-photo-milestone" name="milestone" required><option value="">Chọn mốc</option>${options([['start','Ban đầu'],['peak','Đỉnh điểm'],['recovery','Hồi phục'],['end','Kết thúc']])}</select>`),
    save: form => apiRequest('/api/lesion-photos', { method: 'POST', body: {
      ...Object.fromEntries(form), episode_id: episode.episode_id, location_id: location.lesion_location_id,
    } }),
  });
}

export async function renderAssignedDoctor(root, id) {
  const recordPath = `/records/${encodeURIComponent(id)}`;
  root.innerHTML = renderSkeleton('Đang tải thông tin bác sĩ…');
  const res = await apiRequest(`/api/medical_records/${encodeURIComponent(id)}/doctor`);
  const doctor = res.data;
  root.innerHTML = `<div class="back-bar"><a class="btn btn-outline btn-sm" href="${recordPath}">← Quay lại hồ sơ</a></div>
    <section class="card"><h1 class="page-title">${escapeHtml(res.ok ? doctor.name : 'Thông tin bác sĩ')}</h1>
    ${res.ok ? `<dl class="rec-facts">${[
      ['Cơ sở',doctor.branch],['Khoa',doctor.department],['Phòng khám',doctor.room],
      ['Địa chỉ cơ sở',doctor.clinic_address],['Điện thoại cơ sở',doctor.clinic_phone],
    ].filter(([,value])=>value).map(([label,value])=>`<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>`
    : `<p role="alert">${escapeHtml(res.message)}</p>`}</section>`;
  focusHeadingOrMain();
}
