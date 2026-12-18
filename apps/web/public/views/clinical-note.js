import {mountQuickInputs} from '../quick-inputs.js';
// A clinician-authored supplement, distinct from template answers and executable orders.
// Matrix cells share a stable named row; blank controls never stand for a negative result.
import { escapeHtml as esc } from '../api.js';

const yn=['Có','Không','Không rõ'];
const pm=['Dương tính','Âm tính','Nghi ngờ','Chưa làm'];
const f=(key,label,type='text',options)=>({key,label,type,options});
const sel=(key,label,opts=yn)=>f(key,label,'select',opts);
const n=(key,label)=>f(key,label,'number');
const long=(key,label)=>f(key,label,'area');
const group=(key,title,...fields)=>({key,title,fields});
const tuple=(key,label,columns)=>({key,label,type:'tuple',columns});
const lines=(key,label,columns)=>({key,label,type:'rows',columns});
const hist=(key,label)=>tuple(key,label,[sel('present','Tình trạng'),f('type','Loại / tác nhân'),f('details','Biểu hiện / ghi rõ')]);
const medication=[f('name','Tên thuốc / phương pháp'),f('dose','Liều dùng'),f('duration','Thời gian dùng')];
const lesionColumns=[sel('present','Ghi nhận tổn thương'),f('variation','Kích thước: đồng đều / thay đổi'),n('size','Kích thước (mm)'),n('from','Từ (mm)'),n('to','Đến (mm)'),f('duration','Thời gian tồn tại'),f('onset','Thời điểm xuất hiện'),f('count','Số lượng'),f('location','Vị trí')];
const shapes=[['tron','Hình tròn'],['dut_doan','Hình đứt đoạn'],['dat_san','Dát sẩn'],['cham','Hình chấm'],['ban_do','Hình bản đồ'],['vong','Hình vòng'],['halo','Hình halo'],['dai','Hình dải']];
const prov=(k,t,p)=>tuple(k,t,[sel('result','Kết quả',pm),f('measure',p),n('itch','Ngứa (NRS /10)'),n('pain','Đau (NRS /10)'),n('burn','Bỏng rát (NRS /10)')]);

export const noteSections=[
 group('hanh_chinh','Hành chính & tiếp nhận',f('noi_lam_viec','Nơi làm việc'),f('dieu_tri_tu_ngay','Bắt đầu điều trị ngoại trú','date'),f('dieu_tri_den_ngay','Kết thúc điều trị ngoại trú','date'),long('chan_doan_tuyen_truoc','Chẩn đoán tuyến trước'),long('chan_doan_ban_dau','Chẩn đoán ban đầu tại phòng khám'),long('benh_phu','Bệnh phụ'),lines('cd_tai_kham','Chẩn đoán tái khám',[n('visit','Lần tái khám'),f('diagnosis','Chẩn đoán')]),sel('ket_qua_dieu_tri','Kết quả điều trị',['Khỏi','Đỡ, giảm','Không thay đổi','Nặng hơn','Tử vong','Khác']),sel('luu_huyet_thanh','Lưu huyết thanh')),
 group('bieu_hien','Diễn biến & biểu hiện',n('khoi_phat_tuan','Thời gian từ khi khởi phát (tuần)'),sel('bieu_hien','Biểu hiện trong quá trình bệnh',['Chỉ sẩn phù','Chỉ phù mạch','Sẩn phù và phù mạch']),sel('hoan_canh_san_phu','Hoàn cảnh xuất hiện sẩn phù',['Ngẫu nhiên','Sau kích thích','Cả hai','Không rõ']),f('yeu_to_san_phu','Các yếu tố kích thích'),f('vat_cu_the','Vật tiếp xúc cụ thể'),f('yeu_to_khac','Yếu tố kích thích khác'),tuple('uu_the','Diễn biến ưu thế',[f('mode','Tình huống ưu thế'),n('spont','Ngẫu nhiên (tuần)'),n('trigger','Sau kích thích (tuần)')]),sel('hien_tai_san_phu','Hiện tại có sẩn phù'),f('yeu_to_lam_nang','Yếu tố làm nặng'),f('lam_nang_thuc_an','Ghi rõ thức ăn'),f('lam_nang_thuoc','Ghi rõ thuốc'),f('lam_nang_khac','Yếu tố làm nặng khác')),
 ...[['kdt','khi không dùng thuốc'],['dt','khi dùng thuốc']].map(([k,t])=>group('san_phu_'+k,'Đặc điểm sẩn phù '+t,...shapes.map(([s,name])=>tuple(k+'_'+s,name,lesionColumns)))),
 group('phu_mach','Đặc điểm phù mạch',sel('phu_mach_trong_dot','Trong đợt này có phù mạch'),sel('phu_mach_hien_tai','Hiện tại có phù mạch'),n('phu_mach_so_lan','Số lần trong đợt'),n('phu_mach_so_lan_nang','Số lần nặng'),f('phu_mach_vi_tri','Vị trí'),f('phu_mach_vi_tri_khac','Vị trí khác'),f('phu_mach_ben','Bên tổn thương'),f('phu_mach_hoan_canh','Hoàn cảnh xuất hiện'),f('phu_mach_kich_thich','Yếu tố kích thích / ghi rõ yếu tố khác'),f('phu_mach_thuoc','Thuốc nghi ngờ / ghi rõ thuốc khác'),f('phu_mach_tg_kdt','Thời gian tồn tại khi không dùng thuốc'),f('phu_mach_tg_dt','Thời gian tồn tại khi dùng thuốc')),
 group('danh_gia','Nhật ký & thang điểm',sel('uas_du_lieu','Dữ liệu nhật ký',['Đủ 7 ngày','Chưa đủ 7 ngày','Không rõ']),...[['kdt','Không dùng thuốc'],['deu','Dùng thuốc đều'],['kdeu','Dùng thuốc không đều']].map(([k,t])=>tuple('nhat_ky_'+k,t,[n('iss','ISS7 (ngứa, /21)'),n('hss','HSS7 (sẩn phù, /21)'),n('uas','UAS7 (/42)')])),n('aas7','AAS7 (/105)'),n('uct','UCT (/16)'),n('aect','AECT (/16)'),n('dlqi','DLQI (/30)'),n('cu_q2ol','CU-Q2oL (/100)')),
 group('test','Test kích thích CIndU',tuple('truoc_test','Chuẩn bị trước test',[sel('h','Đã ngừng kháng histamine'),n('hd','Thời gian ngừng (ngày)'),sel('c','Đã ngừng corticoid'),n('cd','Thời gian ngừng (ngày)')]),prov('test_da_ve_noi','Chứng da vẽ nổi','Fric score'),prov('test_cholin','Mày đay cholinergic','Thời gian xuất hiện (phút)'),prov('test_nong','TempTest nóng','Ngưỡng (°C)'),prov('test_lanh','TempTest lạnh','Vùng nhiệt độ dương tính (°C)'),prov('test_da','Test cục đá','Ngưỡng thời gian (phút)'),prov('test_ap_luc','Áp lực chậm','Ngưỡng áp lực (kg)'),prov('test_anh_sang','Ánh sáng','Bước sóng dương tính'),prov('test_nuoc','Nước','Thời gian xuất hiện (phút)'),prov('test_khac','Căn nguyên khác','Tên / phương pháp')),
 group('tien_su','Bệnh sử & tiền sử',sel('dot_tuong_tu','Đã từng có đợt tương tự'),n('tuoi_khoi_phat','Tuổi khởi phát'),n('so_dot_truoc','Số đợt trước'),f('cach_dot_gan_nhat','Thời gian từ đợt gần nhất'),f('kieu_dien_bien','Kiểu diễn biến'),f('bieu_hien_dot_truoc','Biểu hiện các đợt trước'),sel('nhap_vien','Từng cấp cứu / nhập viện'),n('so_lan_nhap_vien','Số lần cấp cứu / nhập viện'),long('dien_bien_dot_truoc','Diễn biến các đợt trước'),sel('da_dieu_tri','Đã điều trị trước lần khám'),lines('thuoc_truoc_kham','Điều trị trước đó',[...medication,f('adherence','Tuân thủ')]),hist('ts_co_dia','Bệnh lý cơ địa'),hist('ts_tuyen_giap','Bệnh lý tuyến giáp'),hist('ts_tu_mien','Bệnh tự miễn'),hist('ts_di_ung','Dị ứng'),hist('ts_phan_ve','Phản vệ'),hist('ts_viem_nhiem','Viêm nhiễm mạn tính'),hist('ts_khac','Bệnh khác'),sel('ts_gia_dinh','Tiền sử gia đình'),f('ts_gia_dinh_chi_tiet','Thành viên / bệnh lý / diễn biến')),
 group('thuc_the','Khám thực thể',sel('sot','Sốt'),n('nhiet_do','Nhiệt độ (°C)'),n('mach','Mạch (lần/phút)'),n('ha_tam_thu','Huyết áp tâm thu (mmHg)'),n('ha_tam_truong','Huyết áp tâm trương (mmHg)'),sel('bat_thuong','Bất thường cơ quan khác'),f('bat_thuong_khac','Bất thường ghi nhận')),
 group('xet_nghiem','Cận lâm sàng',sel('asst','Test huyết thanh tự thân (ASST)',pm),n('asst_dk','Đường kính ASST (mm)'),sel('bat','Basophil activation test (BAT)',pm),sel('ige_tpo','IgE kháng TPO',pm),sel('ige_il24','IgE kháng IL-24',pm),tuple('cong_thuc_mau','Huyết học & viêm',[n('wbc','WBC (G/L)'),n('eo','EO (G/L)'),n('ba','BA (G/L)'),n('crp','CRP (mg/L)'),n('ml1','Máu lắng 1h (mm)'),n('ml2','Máu lắng 2h (mm)')]),tuple('tuyen_giap','Tuyến giáp & miễn dịch',[n('ft3','FT3 (pmol/L)'),n('ft4','FT4 (pmol/L)'),n('tsh','TSH (µU/mL)'),n('ige','IgE toàn phần (IU/mL)'),n('anti_tpo','Anti-TPO (IU/mL)'),sel('ana','ANA Hep2',pm)]),f('sa_tuyen_giap','Siêu âm tuyến giáp'),f('xn_khac','Xét nghiệm khác'),long('xn_ghi_chu','Ghi chú cận lâm sàng')),
 group('chan_doan','Chẩn đoán xác định',f('chan_doan_chinh','Chẩn đoán chính'),f('phan_nhom_csu','Phân nhóm CSU'),f('phan_nhom_cindu','Phân nhóm CIndU chính'),f('phan_nhom_cindu_khac','Phân nhóm CIndU khác / ghi rõ')),
 group('dieu_tri','Điều trị & theo dõi',lines('dieu_tri','Các dòng điều trị',[f('group','Nhóm điều trị'),...medication]),long('dieu_tri_ghi_chu','Ghi chú điều trị'),sel('ngung_thuoc','Cần ngừng thuốc trước lần khám tiếp theo'),lines('ngung_thuoc_ds','Thuốc cần ngừng',[f('name','Tên thuốc'),f('date','Ngừng từ ngày','date'),n('days','Số ngày'),f('purpose','Mục đích')]),f('hen_tai_kham','Ngày hẹn tái khám ghi trên phiếu','date'),long('tom_tat','Tóm tắt buổi khám'),long('ke_hoach','Hướng xử trí lần sau')),
];

const fieldIds=noteSections.flatMap(s=>s.fields.map(f=>f.key));
const parse=(s,fallback)=>{try{return JSON.parse(s)??fallback}catch{return fallback}};
const control=(def,value,attrs)=>{
 const current=String(value??'');
 const id=attrs.id;
 const quickSpecs=[
  ['date', ['dieu_tri_tu_ngay','dieu_tri_den_ngay'].includes(def.key)?'history':''],
  ['scale', def.type==='number'&&/\/10\)/.test(def.label)?'10':''],
  ['text', ['phu_mach_ben','variation'].includes(def.key)?def.key:'']
 ];
 const q=`id="${esc(id)}" ${attrs.data} ${quickSpecs.filter(([,value])=>value).map(([attr,val])=>`data-quick-${attr}="${esc(val)}"`).join(' ')}`;
 const options=def.options??[];
 return `<div class="field cw-field"><label for="${esc(id)}">${esc(def.label)}</label>${def.type==='select'
 ?`<select ${q}><option value="">Chưa ghi</option>${(current&&!options.includes(current)?[current,...options]:options).map(o=>`<option value="${esc(o)}" ${o===current?'selected':''}>${esc(o)}</option>`).join('')}</select>`
 :def.type==='area'?`<textarea ${q} rows="2" maxlength="2000">${esc(current)}</textarea>`
 :`<input ${q} type="${['number','date'].includes(def.type)?def.type:'text'}" ${def.type==='number'?'step="any"':''} maxlength="2000" value="${esc(current)}">`}</div>`;
};
function rowFields(def,vals,index){
 const v=vals??{};
 return `<div class="cw-matrix-row" data-row="${index}"><div class="cw-fields">${def.columns.map(c=>control(c,v[c.key],{id:'cn-'+def.key+'-'+index+'-'+c.key,data:`data-cell="${c.key}"`})).join('')}</div>${def.type==='rows'?`<button type="button" class="btn btn-outline btn-sm" data-note-remove aria-label="Xóa dòng ${index+1}: ${esc(def.label)}">Xóa dòng</button>`:''}</div>`;
}
function noteField(def,fields){
 const value=fields[def.key];
 if(!def.columns)return control(def,value,{id:'cn-'+def.key,data:`data-note-key="${def.key}"`});
 const entries=def.type==='rows'?parse(value,[]):[parse(value,{})];
 const rows=Array.isArray(entries)?entries:[];
 return `<fieldset class="cw-matrix" data-note-block="${def.key}"><legend>${esc(def.label)}</legend><div data-rows>${rows.map((row,index)=>rowFields(def,row,index)).join('')}</div>${def.type==='rows'?`<button type="button" data-note-add="${def.key}" class="btn btn-outline btn-sm">+ Thêm dòng</button>`:''}</fieldset>`;
}

export function renderClinicalNote(note){
 if(!note?.available)return `<aside class="inline-notice notice-warn" role="status">Chưa thể mở phiếu khám chi tiết: ${esc(note?.message||'máy chủ chưa bật lưu trữ phiếu bổ sung.')} Không thể lưu phiếu lúc này.</aside>`;
 const fields=note.fields??{};
 return `<section class="card cw-note" aria-labelledby="cn-title"><span class="care-kicker">Phiếu khám chi tiết</span><h2 id="cn-title">Ghi nhận chuyên môn</h2>
 <p>Ghi các mục phù hợp trên một trang; để trống nếu chưa ghi nhận. Phiếu bổ sung này không sửa hồ sơ hành chính, tạo toa thuốc, lịch hẹn hay gửi lời nhắc.</p>
 <form id="clinical-note-form"><div class="cw-toolbar"><label for="cn-jump">Đến mục</label><select id="cn-jump"><option value="">Chọn mục trên trang…</option>${noteSections.map((s,i)=>`<option value="${s.key}">${i+1}. ${esc(s.title)}</option>`).join('')}</select><button id="cn-expand" type="button" class="btn btn-outline btn-sm" aria-expanded="false">Mở tất cả mục</button></div>
 <fieldset class="cw-note-fields" ${note.editable?'':'disabled'}>${noteSections.map((s,i)=>`<details class="cw-group" id="cn-section-${s.key}" ${i===0?'open':''}><summary><span><small>${String(i+1).padStart(2,'0')}</small> ${esc(s.title)}</span><span data-note-count class="care-chip">${s.fields.filter(f=>fields[f.key]).length}/${s.fields.length}</span></summary><div class="cw-fields">${s.fields.map(f=>noteField(f,fields)).join('')}</div></details>`).join('')}</fieldset>
 <div class="cw-foot"><span role="status" id="cn-status">${note.editable?'Chưa có thay đổi':'Chỉ xem · Hồ sơ đã khóa'}</span>${note.editable?'<button type="submit" class="btn btn-primary" id="cn-save">Lưu phiếu khám chi tiết</button>':''}</div>
 </form></section>`;
}

export function bindClinicalNote(root,note,save,onDirty){
 const form=root.querySelector('#clinical-note-form');
 const enhance=()=>mountQuickInputs(form,'.cw-note-fields select,.cw-note-fields input[type=number],.cw-note-fields input[data-quick-date],.cw-note-fields input[data-quick-text]');
 if(note?.editable)enhance();
 if(!form)return;
 const defs=new Map(noteSections.flatMap(s=>s.fields.map(f=>[f.key,f])));
 const fields=()=>{const state={...(note.fields??{})};form.querySelectorAll('[data-note-key]').forEach(el=>{if(el.value.trim())state[el.dataset.noteKey]=el.value.trim();else delete state[el.dataset.noteKey]});
 form.querySelectorAll('[data-note-block]').forEach(el=>{const key=el.dataset.noteBlock;const rows=[...el.querySelectorAll('[data-row]')].map(r=>Object.fromEntries([...r.querySelectorAll('[data-cell]')].filter(c=>c.value.trim()).map(c=>[c.dataset.cell,c.value.trim()]))).filter(r=>Object.keys(r).length);
 if(rows.length)state[key]=JSON.stringify(defs.get(key).type==='rows'?rows:rows[0]);else delete state[key];});return state;};
 const status=form.querySelector('#cn-status');
 const refresh=()=>{const data=fields();const unsaved=fieldIds.some(k=>(data[k]??'')!==(note.fields[k]??''));onDirty(unsaved);
 noteSections.forEach(s=>{form.querySelector('#cn-section-'+s.key+' [data-note-count]').textContent=`${s.fields.filter(f=>data[f.key]).length}/${s.fields.length}`;});status.textContent=unsaved?'Đã chỉnh sửa · Chưa lưu':'Chưa có thay đổi';return data;};
 form.addEventListener('input',refresh);
 form.addEventListener('click',e=>{const add=e.target.closest('[data-note-add]'),remove=e.target.closest('[data-note-remove]');if(add){const key=add.dataset.noteAdd;const rows=add.parentElement.querySelector('[data-rows]');const next=Number(rows.lastElementChild?.dataset.row??-1)+1;rows.insertAdjacentHTML('beforeend',rowFields(defs.get(key),{},next));enhance();rows.lastElementChild.querySelector('input,select,textarea')?.focus();}if(remove){const box=remove.closest('[data-note-block]');remove.closest('[data-row]').remove();box.querySelector('[data-note-add]')?.focus();refresh();}});
 const groups=[...form.querySelectorAll('.cw-note-fields > .cw-group')],expand=form.querySelector('#cn-expand');
 const syncExpand=()=>{const all=groups.every(d=>d.open);expand.setAttribute('aria-expanded',String(all));expand.textContent=all?'Thu gọn tất cả mục':'Mở tất cả mục';};groups.forEach(g=>g.addEventListener('toggle',syncExpand));
 expand.onclick=()=>{const open=!groups.every(d=>d.open);groups.forEach(d=>d.open=open);syncExpand();};
 form.querySelector('#cn-jump').onchange=e=>{const dest=groups.find(g=>g.id==='cn-section-'+e.target.value);if(dest){dest.open=true;dest.querySelector('summary').focus();dest.scrollIntoView({block:'start'});}e.target.value='';};
 let locked=false;
 form.onsubmit=async e=>{e.preventDefault();if(!note.editable||locked)return;
 const values=refresh();if(Object.values(values).some(v=>v.length>2000)||new TextEncoder().encode(JSON.stringify(values)).length>60*1024){status.textContent='Phiếu quá dài. Rút gọn mục vượt 2.000 ký tự hoặc tổng phiếu vượt 60 KB.';return;}
 locked=true;const btn=form.querySelector('#cn-save'),set=form.querySelector('.cw-note-fields');btn.disabled=true;set.disabled=true;status.textContent='Đang lưu phiếu…';
 let conflict=false;
 try{const res=await save(values,note.revision);if(!res.ok){conflict=String(res.code)==='1010';status.textContent=conflict?'Phiếu đã thay đổi ở phiên khác. Chưa lưu nội dung này; hãy sao chép phần cần giữ rồi tải lại hồ sơ.':res.message||'Chưa lưu được phiếu. Vui lòng thử lại.';return;}Object.assign(note,res.data);
 for(const el of form.querySelectorAll('[data-note-key],[data-cell]')){
   if(el.tagName==='SELECT')for(const opt of el.options)opt.defaultSelected=opt.selected;
   else if(['checkbox','radio'].includes(el.type))el.defaultChecked=el.checked;
   else el.defaultValue=el.value;
 }onDirty(false);status.textContent='Đã lưu phiếu khám chi tiết';}
 catch{status.textContent='Không kết nối được máy chủ. Nội dung chưa lưu vẫn còn trên trang.';}finally{locked=conflict;btn.disabled=conflict;set.disabled=false;}};
}
