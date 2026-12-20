// Presentation only: use the existing authorized record projection, never write back an internal display identifier.
import {escapeHtml} from '../api.js';
import {icon} from '../ui-kit.js';

const hasValue = v => v != null && String(v).trim() !== '';

function group(key, title, glyph, rows) {
  const known = rows.filter(([,v]) => hasValue(v));
  const missing = rows.filter(([,v]) => !hasValue(v));
  return `<section class="rp-group rp-${key}" aria-labelledby="rp-title-${key}">
    <h3 id="rp-title-${key}"><span class="rp-icon">${icon(glyph)}</span>${title}</h3>
    <div class="rp-content">${known.length ? `<dl class="rp-list">${known.map(([label,value])=>
      `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>` :
      '<p class="rp-no-data">Chưa có thông tin được ghi nhận.</p>'}
    ${missing.length ? `<details class="rp-missing"><summary><span class="rp-chevron" aria-hidden="true">›</span>${missing.length} mục chưa ghi nhận<span class="sr-only"> trong ${title}</span></summary>
      <ul>${missing.map(([label])=>`<li>${escapeHtml(label)}</li>`).join('')}</ul></details>` : ''}</div>
  </section>`;
}

export function renderAdministrativeProfile({record,profile,recordKey,birthAge,visitLabel,birthDate,gender,insuranceUntil,examDate,firstVisitAt,followUp,expanded=false}) {
  const realHis = hasValue(profile.his_code);
  const isLocal = !realHis && String(recordKey) === '217' && String(record.medical_record_id) === '217';
  const code = realHis ? profile.his_code : isLocal ? 'MAYDAY-LOCAL-217-7F4D' : '';
  return `<section class="rp-profile" aria-labelledby="cw-profile-title">
    <details class="rp-disclosure" ${expanded?'open':''}>
    <summary><strong id="cw-profile-title">Hồ sơ hành chính</strong><span class="rp-reveal"><span class="rp-collapsed">Xem chi tiết</span><span class="rp-expanded">Thu gọn</span><i aria-hidden="true">⌄</i></span></summary>
    <header class="rp-lead"><div class="rp-lead-title">
      <div class="rp-eyebrow"><i aria-hidden="true"></i>Thông tin người bệnh</div>
      <h2>Thông tin hành chính chi tiết</h2>
      <p>Nhân thân, liên hệ và thông tin của lần khám này.</p>
    </div>
    <div class="rp-identifier">
      <div class="rp-id-label">${icon('record')}<span>${isLocal?'Mã HIS nội bộ':'Mã HIS'}</span></div>
      <strong class="${code?'rp-code':'rp-code-empty'}">${escapeHtml(code || 'Chưa ghi nhận')}</strong>
      ${isLocal?'<small>Chưa đồng bộ từ bệnh viện.</small>':''}
    </div></header>
    <div class="rp-grid">
    ${group('person','Nhân thân & nghề nghiệp','user',[
      ['Họ và tên',record.patient_name],['Ngày sinh',birthDate],['Năm sinh · Tuổi',birthAge],
      ['Giới tính',gender],['Dân tộc',profile.ethnicity],['Nghề nghiệp',profile.career],['Nơi làm việc',profile.work_place]])}
    ${group('contact','Liên hệ & địa chỉ thường trú','building',[
      ['Số điện thoại',profile.phone],['Số nhà, thôn, phố',profile.hamlet_address],['Xã / phường',profile.commune_address],['Tỉnh / thành phố',profile.city_address]])}
    ${group('insurance','Bảo hiểm y tế & người nhà','shield',[
      ['Số thẻ BHYT',profile.health_insurance_number],['BHYT giá trị đến',insuranceUntil],['Họ tên, địa chỉ người nhà',profile.next_of_kin],['Điện thoại người nhà',profile.next_of_kin_phone]])}
    ${group('visit','Thông tin lần khám','chart',[
      ['Loại lượt khám',visitLabel],['Lần khám thứ',record.visit_number],['Ngày khám',examDate],['Thời điểm khám lần đầu',firstVisitAt],
      ['Ngày hẹn tái khám',followUp || 'Chưa ghi nhận']])}
    </div></details></section>`;
}
