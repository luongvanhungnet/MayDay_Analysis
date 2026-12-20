import {apiRequest, escapeHtml, openDialog, showToast} from '../api.js';

const kinds = {
  MAN: 'Mạn tính',
  CAP: 'Cấp tính',
  TUY_CHINH: 'Theo mẫu khám (tùy chỉnh)',
};

export function recordKindLabel(code) {
  return Object.hasOwn(kinds, code) ? kinds[code] : 'Chưa xác định';
}

export function recordTrackingNotice(feature, code) {
  const name = recordKindLabel(code);
  const type = Object.hasOwn(kinds, code)
    ? 'Loại hồ sơ hiện tại: ' + name + '.'
    : 'Máy chủ chưa trả về loại bệnh án của hồ sơ này.';
  return {
    heading: feature + ' chỉ áp dụng cho hồ sơ loại Mạn tính',
    detail: type + ' Loại bệnh án do bác sĩ phụ trách xác định, không tự suy ra từ tên mẫu hay câu trả lời.',
  };
}


export function recordKindEditButton() {
  return `<button type="button" id="btn-rec-kind-edit" class="icon-btn" aria-label="Sửa loại bệnh án" title="Sửa loại bệnh án">
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 20h9M16 4a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg></button>`;
}

export function openRecordKindEditor(record, opener, onSaved) {
  const expected = record.record_type;
  openDialog({
    title:'Sửa loại bệnh án',
    opener,
    bodyHtml:`<p>Hiện tại: <strong>${escapeHtml(recordKindLabel(expected))}</strong></p>
      <div class="field"><label for="rec-new-kind">Loại bệnh án mới</label>
        <select id="rec-new-kind" aria-describedby="rec-kind-help">
          <option value="">Chọn loại bệnh án</option>
          ${['CAP','MAN'].map(kind=>`<option value="${kind}" ${expected===kind?'disabled':''}>${recordKindLabel(kind)}</option>`).join('')}
        </select>
      </div>
      <p id="rec-kind-help" class="muted">Đổi loại không thay mẫu khám hay câu trả lời đã lưu. Chỉ loại Mạn tính có tab theo dõi UAS7 và tổn thương.</p>
      <div id="rec-kind-error" class="inline-notice notice-danger" role="alert" hidden></div>`,
    footerButtons:[
      {label:'Hủy'},
      {label:'Lưu loại bệnh án',variant:'btn-primary',onClick:async dlg=>{
        const target = dlg.querySelector('#rec-new-kind').value;
        const err = dlg.querySelector('#rec-kind-error');
        const displayError = msg => {err.textContent=msg;err.hidden=false;return true;};
        if (!['CAP','MAN'].includes(target)||target===expected) return displayError('Vui lòng chọn loại bệnh án khác.');
        err.hidden=true;
        const res=await apiRequest(`/api/medical_records/${encodeURIComponent(record.medical_record_id)}/record-type`,{
          method:'PATCH',body:{record_type:target,expected_record_type:expected},
        });
        if (!res.ok) {
          const conflict=res.data?.record_type_conflict;
          return displayError(conflict==='existing_clinical_data'
            ? 'Không thể đổi loại vì đã có dữ liệu lâm sàng của loại hiện tại. Không có dữ liệu nào bị thay đổi.'
            : conflict==='visit_history'
              ? 'Không thể đổi loại vì hồ sơ đã có lịch sử lần khám. Không có dữ liệu nào bị thay đổi.'
              : conflict==='stale_record'
                ? 'Loại bệnh án đã được cập nhật. Vui lòng đóng hộp thoại và tải lại hồ sơ.'
                : res.message);
        }
        showToast('Đã cập nhật loại bệnh án', 'success');
        await onSaved();
      }},
    ],
  });
}
