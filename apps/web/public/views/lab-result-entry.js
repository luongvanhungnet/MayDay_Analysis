import {apiRequest, closeDialog, escapeHtml, openDialog, showToast} from '../api.js';

const errText=(res,fields=[])=>{
  if(res.data?.unsupported_lab_result)return 'Danh mục hiện chưa có trường kết quả phù hợp cho mục xét nghiệm này.';
  if(res.data?.require_positive_asst)return 'Chỉ nhập đường kính ASST khi chọn test huyết thanh tự thân dương tính.';
  const field=fields.find(f=>f.key===res.data?.field);
  if(field?.kind==='number')return `${field.label}: nhập số không âm, tối đa 8 chữ số phần nguyên và 4 chữ số thập phân.`;
  if(field)return `${field.label}: vui lòng chọn một giá trị hợp lệ.`;
  if(Number(res.code)===1010)return 'Mục này đã có kết quả. Tải lại danh sách để xem kết quả đã lưu.';
  if(Number(res.code)===1002)return 'Nhập ít nhất một giá trị kết quả thực tế trước khi lưu.';
  return res.message || 'Không thể tải hoặc lưu kết quả. Vui lòng thử lại.';
};

export async function openLabResultEntry(button,recordId,itemId,refresh){
  const path=`/api/lab-results/${encodeURIComponent(recordId)}/${encodeURIComponent(itemId)}`;
  const oldLabel=button.textContent;
  button.disabled=true;
  button.setAttribute('aria-busy','true');
  button.textContent='Đang tải…';
  const response=await apiRequest(path).finally(()=>{
    button.disabled=false;
    button.removeAttribute('aria-busy');
    button.textContent=oldLabel;
  });
  if(!button.isConnected)return;
  if(!response.ok||!response.data?.fields?.length){showToast(errText(response),'error');return;}
  const {test_name,fields}=response.data;
  openDialog({
    title:'Nhập kết quả xét nghiệm', opener:button,
    bodyHtml:`<p style="margin:0;"><strong>${escapeHtml(test_name)}</strong> · Mục #${escapeHtml(itemId)}</p>
      <p class="muted" style="margin:0;">Chỉ nhập giá trị có trong phiếu kết quả. Ô chưa có dữ liệu có thể để trống.</p>
      <div id="lab-result-error" class="inline-notice notice-danger" role="alert" hidden></div>
      <div class="cw-fields">${fields.map((f,i)=>{
        const inputId='lab-result-field-'+i;
        const label=`<label for="${inputId}">${escapeHtml(f.label)}</label>`;
        const control=Array.isArray(f.options)?
          `<select id="${inputId}"><option value="">Chọn kết quả</option>${f.options.map(opt=>`<option value="${escapeHtml(opt.value)}">${escapeHtml(opt.label)}</option>`).join('')}</select>`:
          f.kind==='number'?`<input id="${inputId}" type="text" inputmode="decimal" maxlength="13" autocomplete="off" placeholder="Ví dụ: 6,25">`:
          f.max_length>=1000?`<textarea id="${inputId}" maxlength="${f.max_length===1000?1000:255}" rows="2"></textarea>`:
          `<input id="${inputId}" type="text" maxlength="${f.max_length===50?50:150}" autocomplete="off">`;
        return `<div class="field">${label}${control}</div>`;
      }).join('')}</div>`,
    onMount(dialog){
      for(const name of ['input','change'])dialog.addEventListener(name,event=>{
        if(event.target.id?.startsWith('lab-result-field-'))dialog.querySelector('#lab-result-error').hidden=true;
      });
    },
    footerButtons:[
      {label:'Hủy',variant:'btn-outline'},
      {label:'Lưu kết quả',variant:'btn-primary',onClick:async(dialog)=>{
        const error=dialog.querySelector('#lab-result-error');
        const values=Object.fromEntries(fields.map((f,i)=>[f.key,dialog.querySelector('#lab-result-field-'+i).value.trim()]));
        error.hidden=true;
        const save=await apiRequest(path,{method:'PUT',body:{values}});
        if(!dialog.isConnected)return true;
        if(!save.ok){
          error.textContent=errText(save,fields);
          error.hidden=false;
          const i=fields.findIndex(f=>f.key===save.data?.field);
          if(i>=0)dialog.querySelector('#lab-result-field-'+i)?.focus();
          return true;
        }
        closeDialog();
        showToast('Đã lưu kết quả xét nghiệm.','success');
        await refresh();
        return true;
      }},
    ],
  });
}
