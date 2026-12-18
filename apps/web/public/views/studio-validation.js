// Mirror native-template-studio.ts code() and core.ts str(); identifiers stay explicit.
export const CODE_HINT = '3–50 ký tự. Bắt đầu bằng chữ A–Z; sau đó chỉ dùng A–Z, số 0–9 hoặc dấu gạch dưới (_). Không dùng dấu tiếng Việt hay khoảng trắng.';
const codePattern = /^[A-Z][A-Z0-9_]{2,49}$/;
const isChoice = type => ['CHON_MOT','CHON_NHIEU','radio','checkbox'].includes(type);

export function suggestCode(name) {
  const result = String(name || '').normalize('NFD').replace(/\p{M}/gu,'')
    .replace(/[đĐ]/g,'D').toUpperCase().replace(/[^A-Z0-9]+/g,'_').replace(/^_+|_+$/g,'');
  if (!result) return '';
  return (codePattern.test(result.slice(0,50)) ? result : 'MAU_'+result).slice(0,50).replace(/_+$/,'');
}

export function validateOptions(raw) {
  const seen = new Set();
  const options = [];
  for (const [index,line] of String(raw || '').split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const at = line.indexOf(':'), code = line.slice(0,at).trim(), text = line.slice(at+1).trim();
    const where = 'Dòng '+(index+1)+': ';
    if (at < 0) return {error:where+'thiếu dấu hai chấm. Ví dụ: LUA_CHON_1: Có.'};
    if (!codePattern.test(code)) return {error:where+'mã lựa chọn chưa đúng. '+CODE_HINT+' Ví dụ: LUA_CHON_1.'};
    if (seen.has(code)) return {error:where+'mã '+code+' đã xuất hiện ở dòng trước. Hãy dùng mã khác.'};
    if (!text || text.length > 200 || /[<>]/.test(text)) return {error:where+'nội dung sau dấu hai chấm phải có 1–200 ký tự và không dùng < hoặc >.'};
    if (options.length >= 50) return {error:'Mỗi câu hỏi chỉ nhận tối đa 50 lựa chọn.'};
    seen.add(code); options.push({code,text});
  }
  return options.length ? {options} : {error:'Cần ít nhất một lựa chọn. Ví dụ: LUA_CHON_1: Có.'};
}
export function validateStudioForm(fields, type) {
  const errors = {};
  if ('code' in fields && !codePattern.test(fields.code.trim())) {
    errors.code = (fields.code.trim() ? 'Mã chưa đúng định dạng. ' : 'Chưa nhập mã. ')+CODE_HINT+' Ví dụ: '+('name' in fields?'KHAM_DA_LIEU':'MUC_DO_NGUA')+'.';
  }
  const textFields = {name:['Tên mẫu',200,true], title:['Tên phần',200,true], text:['Nội dung câu hỏi',1000,true], description:['Mô tả',1000,false]};
  for (const [key,[label,max,required]] of Object.entries(textFields)) {
    if (!(key in fields)) continue;
    const v=fields[key].trim();
    if (!v && required) errors[key]='Chưa nhập '+label.toLocaleLowerCase('vi')+'.';
    else if (v.length>max || /[<>]/.test(v)) errors[key]=label+' tối đa '+max+' ký tự và không dùng < hoặc >.';
  }
  if (isChoice(type)) {
    const {error}=validateOptions(fields.options);
    if (error) errors.options=error;
  }
  return errors;
}
export function setupStudioValidation(form) {
  form.noValidate = true;
  const byName = name => form.elements.namedItem(name);
  const getType = () => byName('type')?.value || form.dataset.questionType;
  const options = byName('options');
  const updateOptions = () => {
    if (!options) return;
    options.disabled = !isChoice(getType());
    options.closest('label').hidden = options.disabled;
  };
  byName('type')?.addEventListener('change',updateOptions);
  updateOptions();
  const showError = (field,msg) => {
    const errId = form.id+'-'+field.name+'-error';
    let err = form.querySelector('#'+errId);
    if (!err) {
      err=document.createElement('small');err.id=errId;
      err.className='studio-field-error';err.setAttribute('aria-live','polite');
      field.insertAdjacentElement('afterend',err);
      field.setAttribute('aria-describedby',[field.getAttribute('aria-describedby'),errId].filter(Boolean).join(' '));
    }
    err.textContent=msg || '';err.hidden=!msg;
    if (msg) field.setAttribute('aria-invalid','true');else field.removeAttribute('aria-invalid');
  };
  const check = (focus=true) => {
    const fields=Object.fromEntries(new FormData(form));
    const errors=validateStudioForm(fields,getType());
    let first;
    for (const field of form.elements) {
      if (!field.name || !['INPUT','TEXTAREA','SELECT'].includes(field.tagName)) continue;
      const msg=errors[field.name];
      if (msg && !first) first=field;
      if (msg || field.getAttribute('aria-invalid')==='true') showError(field,msg);
    }
    if (focus && first) first.focus();
    return !first;
  };
  form.addEventListener('input',e=>{
    // Only update errors already shown; wait until submission before flagging other fields.
    const field=e.target;
    if (!field.name || field.getAttribute('aria-invalid')!=='true') return;
    showError(field,validateStudioForm(Object.fromEntries(new FormData(form)),getType())[field.name]);
  });
  form.querySelector('[data-suggest-code]')?.addEventListener('click',()=>{
    const input=byName('code'), name=byName('name');
    if(input.value.trim()){input.focus();input.select();return;}
    const suggested=suggestCode(name.value);
    if(!suggested){showError(name,'Nhập tên mẫu có chữ hoặc số để gợi ý mã, hoặc tự điền mã bên dưới.');name.focus();return;}
    input.value=suggested;input.dispatchEvent(new Event('input',{bubbles:true})); input.focus();
  });
  return {check,showError};
}
