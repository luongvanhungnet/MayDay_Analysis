import {escapeHtml as h} from '../api.js';
const option=(value,label,selected)=>`<option value="${h(value)}" ${selected?'selected':''}>${h(label)}</option>`;
const zones=[
  ['Đầu và cổ',['Da đầu','Trán','Mặt','Tai trái','Tai phải','Cổ','Gáy']],
  ['Thân mình',['Ngực','Bụng','Lưng trên','Lưng dưới','Vai trái','Vai phải','Hông trái','Hông phải','Mông']],
  ['Chi trên',['Cánh tay trái','Cánh tay phải','Khuỷu tay trái','Khuỷu tay phải','Cẳng tay trái','Cẳng tay phải','Cổ tay trái','Cổ tay phải','Bàn tay trái','Bàn tay phải']],
  ['Chi dưới',['Đùi trái','Đùi phải','Đầu gối trái','Đầu gối phải','Cẳng chân trái','Cẳng chân phải','Mắt cá trái','Mắt cá phải','Bàn chân trái','Bàn chân phải']],
  ['Khác',['Toàn thân','Vùng khác']],
];
export const bodyZoneOptions=(value='')=>'<option value="">Chọn vùng cơ thể</option>'+
  (value&&!zones.some(([,names])=>names.includes(value))?option(value,'Vị trí đã ghi: '+value,true):'')+
  zones.map(([group,names])=>`<optgroup label="${h(group)}">${names.map(n=>option(n,n,n===value)).join('')}</optgroup>`).join('');
