import {escapeHtml} from './api.js';

const clinicCalendar=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'});
const dayPattern=/^\d{4}-\d{2}-\d{2}$/;
function validDay(value) {
  if(typeof value!=='string'||!dayPattern.test(value)||value.startsWith('0000'))return false;
  const date=new Date(value+'T00:00:00Z');
  return !Number.isNaN(+date)&&date.toISOString().slice(0,10)===value;
}
export function clinicDay(value) {
  if(typeof value!=='string'||!value)return '';
  if(dayPattern.test(value))return validDay(value)?value:'';
  // Unzoned timestamps in this API are local clinic calendar values.
  const local=value.match(/^(\d{4}-\d{2}-\d{2})[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/);
  if(local)return validDay(local[1])?local[1]:'';
  if(!/^\d{4}-\d{2}-\d{2}[T ]/.test(value)||!validDay(value.slice(0,10)))return '';
  const instant=new Date(value);
  if(Number.isNaN(+instant))return '';
  const parts=Object.fromEntries(clinicCalendar.formatToParts(instant).map(p=>[p.type,p.value]));
  return `${parts.year.padStart(4,'0')}-${parts.month}-${parts.day}`;
}
export function dateRangeError({from='',to='',invalid=false}={}) {
  if(invalid || (from&&!validDay(from)) || (to&&!validDay(to)))return 'Nhập ngày hợp lệ.';
  if(from&&to&&from>to)return 'Ngày bắt đầu không được sau ngày kết thúc.';
  return '';
}
export function dateInRange(value,{from='',to='',invalid=false}={}) {
  if(!from&&!to&&!invalid)return true;
  if(dateRangeError({from,to,invalid}))return false;
  const day=clinicDay(value);
  return !!day&&(!from||day>=from)&&(!to||day<=to);
}
export function dateRangeMarkup(prefix,{from='',to=''}={},label='Khoảng ngày',{showClear=true}={}) {
  return `<fieldset class="date-range"><legend>${escapeHtml(label)}</legend>
    <div class="field"><label for="${prefix}-from">Từ ngày</label><input type="date" id="${prefix}-from" value="${escapeHtml(from)}"></div>
    <div class="field"><label for="${prefix}-to">Đến ngày</label><input type="date" id="${prefix}-to" value="${escapeHtml(to)}"></div>
    ${showClear?`<button type="button" id="${prefix}-clear" class="btn btn-outline btn-sm">Xóa khoảng ngày</button>`:''}
  </fieldset>`;
}
export function bindDateRange(root,prefix,onRange) {
  const from=root.querySelector('#'+prefix+'-from'),to=root.querySelector('#'+prefix+'-to');
  if(!from||!to)return;
  const read=()=>({from:from.value,to:to.value,invalid:from.validity.badInput||to.validity.badInput});
  let last=JSON.stringify(read());
  const update=(force=false)=>{
    const range=read(),key=JSON.stringify(range);
    if(!force&&key===last)return;
    last=key;
    const error=dateRangeError(range);
    for(const field of [from,to]) {
      if(error)field.setAttribute('aria-invalid','true');else field.removeAttribute('aria-invalid');
    }
    onRange(range,error);
  };
  for(const field of [from,to]) {
    field.addEventListener('input',()=>update());
    field.addEventListener('change',()=>update());
  }
  const reset=()=>{from.value='';to.value='';update(true);};
  root.querySelector('#'+prefix+'-clear')?.addEventListener('click',reset);
  return reset;
}
