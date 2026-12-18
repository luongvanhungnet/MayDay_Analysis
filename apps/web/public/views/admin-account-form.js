// General account dialog only. Keep these rules in sync with register(), phone(),
// password() in accounts.ts and str() in core.ts. Never retain the draft outside this dialog.
import {escapeHtml, roleLabelFromKey} from '../api.js';

const ids = ['name', 'phone', 'role', 'pwd'];
export function accountFormHtml(roles,nativeSchema) {
  const mark='<span class="req-mark" aria-hidden="true">*</span>';
  const error=id=>`<small id="au-${id}-error" class="field-error" hidden></small>`;
  return `<div id="au-err" class="inline-notice notice-danger" role="alert" tabindex="-1" hidden></div>
    <form id="au-form" class="form-stack" autocomplete="off" novalidate>
      <p class="muted">Các mục có dấu * là bắt buộc.</p>
      <div class="field"><label for="au-name">Họ tên ${mark}</label>
        <input id="au-name" required maxlength="100" aria-describedby="au-name-error" />${error('name')}</div>
      <div class="two-col-grid">
        <div class="field"><label for="au-phone">Số điện thoại ${mark}</label>
          <input id="au-phone" type="tel" required inputmode="tel" aria-describedby="au-phone-hint au-phone-error"/>
          <small id="au-phone-hint" class="muted">10 chữ số, bắt đầu bằng 03, 05, 07, 08 hoặc 09.</small>${error('phone')}</div>
        <div class="field"><label for="au-gender">Giới tính</label><select id="au-gender">
          <option value="female">Nữ</option><option value="male">Nam</option>${nativeSchema?'':'<option value="other">Khác</option>'}
        </select></div>
      </div>
      <div class="two-col-grid">
        <div class="field"><label for="au-role">Vai trò ${mark}</label>
          <select id="au-role" required aria-describedby="au-role-error"><option value="">Chọn vai trò</option>
          ${roles.map(r=>`<option value="${escapeHtml(r.id)}">${escapeHtml(roleLabelFromKey(r.name))}</option>`).join('')}</select>${error('role')}</div>
        <div class="field"><label for="au-pwd">Mật khẩu khởi tạo ${mark}</label>
          <input id="au-pwd" type="password" required autocomplete="new-password" aria-describedby="au-pwd-hint au-pwd-error"/>
          <small id="au-pwd-hint" class="muted">6–64 ký tự, tối đa 72 byte UTF-8.</small>${error('pwd')}</div>
      </div>
      <label style="display:flex;align-items:center;gap:8px;"><input id="au-active" type="checkbox" checked/> Kích hoạt ngay sau khi tạo</label>
      <button type="submit" hidden tabindex="-1">Lưu tài khoản</button>
    </form>`;
}
const get=(dlg,id)=>dlg.querySelector('#au-'+id);
export function accountFormValues(dlg) {
  return {full_name:get(dlg,'name').value.trim(),phone:get(dlg,'phone').value.trim(),
    role_id:Number(get(dlg,'role').value),password:get(dlg,'pwd').value,
    gender:get(dlg,'gender').value,is_active:get(dlg,'active').checked ? 1 : 0};
}
function errorsFor(v) {
  const errors={};
  if (!v.full_name) errors.name='Nhập họ tên của chủ tài khoản.';
  else if (v.full_name.length>100 || /[<>]/.test(v.full_name)) errors.name='Họ tên tối đa 100 ký tự, không dùng dấu < hoặc >.';
  if (!v.phone) errors.phone='Nhập số điện thoại dùng để đăng nhập.';
  else if (!/^0[35789]\d{8}$/.test(v.phone)) errors.phone='Nhập đúng 10 chữ số, bắt đầu bằng 03, 05, 07, 08 hoặc 09.';
  if (!v.role_id) errors.role='Chọn một vai trò cho tài khoản.';
  if (!v.password.trim()) errors.pwd='Nhập mật khẩu; không dùng toàn khoảng trắng.';
  else if (v.password.length<6 || v.password.length>64) errors.pwd='Mật khẩu phải có từ 6 đến 64 ký tự.';
  else if (new TextEncoder().encode(v.password).length>72) errors.pwd='Mật khẩu vượt 72 byte UTF-8. Hãy rút ngắn mật khẩu, nhất là khi dùng chữ có dấu hoặc emoji.';
  return errors;
}
function fieldError(dlg,id,message) {
  const field=get(dlg,id), error=get(dlg,id+'-error');
  if (message) field.setAttribute('aria-invalid','true'); else field.removeAttribute('aria-invalid');
  error.textContent=message||''; error.hidden=!message;
}
export function validateAccountForm(dlg) {
  const errors=errorsFor(accountFormValues(dlg));
  ids.forEach(id=>fieldError(dlg,id,errors[id]));
  const first=ids.find(id=>errors[id]);
  const alert=get(dlg,'err');
  alert.textContent=first?'Kiểm tra các mục được đánh dấu bên dưới.':'';
  alert.hidden=!first;
  if(first)get(dlg,first).focus();
  return !first;
}
export function wireAccountForm(dlg) {
  const form=get(dlg,'form');
  // The modal footer lives outside this form. Enter must use the same guarded button as a click.
  form.addEventListener('submit',e=>{e.preventDefault();dlg.querySelector('[data-dlg-btn="1"]').click();});
  const onEdit=e=>{
    const id=e.target.id.slice(3);
    if (!ids.includes(id)) return;
    if (e.target.hasAttribute('aria-invalid')) fieldError(dlg,id,errorsFor(accountFormValues(dlg))[id]);
    if(!form.querySelector('[aria-invalid="true"]'))get(dlg,'err').hidden=true;
  };
  form.addEventListener('input',onEdit);
  form.addEventListener('change',onEdit);
  queueMicrotask(()=>{if(form.isConnected)get(dlg,'name')?.focus();});
}
export function accountServerError(dlg,res) {
  const alert=get(dlg,'err');
  if(res.code===9996) {
    fieldError(dlg,'phone','Số điện thoại này đã được sử dụng.');
    alert.textContent='Chưa tạo được tài khoản. Hãy kiểm tra số điện thoại.';
    alert.hidden=false;get(dlg,'phone').focus();
  } else {
    alert.textContent=res.message;alert.hidden=false;alert.focus();
  }
}
