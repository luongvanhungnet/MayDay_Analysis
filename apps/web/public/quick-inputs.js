// Enhancement only: native controls remain the source of truth and keep
// existing validation, draft guards, keyboard support and explicit save.
const mounted = new WeakSet();
const vietnamDay = (offset, anchor) => {
  const start=anchor&&/^\d{4}-\d{2}-\d{2}$/.test(anchor)?Date.parse(anchor+'T00:00:00Z'):Date.now();
  const date = new Date(start + offset * 86400000);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date).map(({type,value})=>[type,value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};
const specificTextChoices = {
  phu_mach_ben: ['Bên trái', 'Bên phải', 'Hai bên', 'Không rõ'],
  variation: ['Đồng đều', 'Thay đổi', 'Không rõ'],
};
const optionUsable = option => Boolean(option.value && !option.disabled && !option.parentElement?.disabled);

export function mountQuickInputs(form, selector) {
  if (!form) return;
  for (const field of form.querySelectorAll(selector)) {
    if (mounted.has(field) || field.matches(':disabled,[readonly]')) continue;
    const chips = [];
    let featuredCount=6;
    let extraLabel=null;
    if (field.tagName === 'SELECT') {
      for (const option of field.options) {
        if (optionUsable(option)) chips.push({value:option.value, label:option.textContent.trim(), option});
      }
    } else if (field.type === 'date' && field.dataset.quickDate === 'history') {
      chips.push({day:0,label:'Hôm nay'}, {day:-1,label:'Hôm qua'}, {day:-7,label:'7 ngày trước'});
    } else if (field.type === 'number') {
      const limits = field.dataset.quickScale ? [0, Number(field.dataset.quickScale)]
        : field.min !== '' && field.max !== '' ? [Number(field.min), Number(field.max)] : [];
      if (limits.length && limits.every(Number.isSafeInteger) && limits[1]>=limits[0] && limits[1]-limits[0]<=10) {
        const scale=limits[0]===0&&limits[1]===10;
        const range=Array.from({length:limits[1]-limits[0]+1},(_,i)=>i+limits[0]);
        const values=scale?[2,4,6,8,10,0,1,3,5,7,9]:range;
        if(scale){featuredCount=5;extraLabel='Điểm khác (0 và số lẻ)';}
        for(const point of values) chips.push({value:String(point),label:String(point)});
      } else {
        const step=Number(field.step||1);
        const basis=field.step==='any'?0.1:(Number.isFinite(step)&&step>0?step:1);
        const changes=field.step==='any'?[-1,-0.1,0.1,1]:[-5*basis,-basis,basis,5*basis];
        for (const delta of changes) chips.push({delta,label:(delta<0?'−':'+')+String(Number(Math.abs(delta).toFixed(6))).replace('.',',')});
      }
    } else if (field.dataset.quickText && Object.hasOwn(specificTextChoices, field.dataset.quickText)) {
      for (const val of specificTextChoices[field.dataset.quickText]) chips.push({value:val,label:val});
    }
    if (chips.length<2) continue;
    mounted.add(field);
    const box = document.createElement('div');
    box.className='quick-inputs';
    box.setAttribute('role','group');
    const label = field.labels?.[0]?.textContent.trim() || field.getAttribute('aria-label');
    box.setAttribute('aria-label',label ? `Nhập nhanh: ${label}` : 'Nhập nhanh');
    const rows = document.createElement('div');
    rows.className='quick-inputs-chips';
    box.append(rows);
    let more = null;
    if (chips.length>featuredCount) {
      const details=document.createElement('details'), summary=document.createElement('summary');
      summary.textContent=extraLabel??`Thêm ${chips.length-featuredCount} lựa chọn`;
      more=document.createElement('div');
      more.className='quick-inputs-chips';
      details.append(summary,more);
      box.append(details);
    }
    const numericDelta=chips.some(chip=>chip.delta!=null);
    if(numericDelta) {
      const hint=document.createElement('span');
      hint.className='quick-inputs-help';
      hint.textContent='Nhập số đo trước, rồi bấm để tăng hoặc giảm.';
      box.append(hint);
    }
    const value = chip => chip.day!=null ? vietnamDay(chip.day, field.dataset.quickDateAnchor==='max'?field.max:'') : chip.value;
    const paint=()=>{
      for(const chip of chips){
        if(chip.delta!=null)chip.button.disabled=field.value===''||field.matches(':disabled');
        else {
          const selected=chip.option?chip.option.selected:field.value===value(chip);
          chip.button.setAttribute('aria-pressed',String(selected));
        }
      }
    };
    chips.forEach((chip,i)=>{
      const button=document.createElement('button');
      chip.button=button;
      button.type='button';
      button.className='quick-input-chip';
      button.textContent=chip.label;
      if(chip.delta!=null) {
        button.dataset.quickDelta=String(chip.delta);
        button.setAttribute('aria-label',`${chip.delta<0?'Giảm':'Tăng'} ${Math.abs(chip.delta)}`);
      } else button.dataset.quickValue=value(chip);
      button.addEventListener('click',()=>{
        if(field.matches(':disabled,[readonly]'))return;
        const before=field.value;
        if(chip.option){
          if(!optionUsable(chip.option)||!field.contains(chip.option))return;
          if(field.multiple)chip.option.selected=!chip.option.selected;
          else if(!chip.option.selected)field.selectedIndex=chip.option.index;
          else return;
        }else if(chip.delta!=null){
          if(!Number.isFinite(field.valueAsNumber))return;
          field.value=String(Math.round((field.valueAsNumber+chip.delta)*1000000)/1000000);
        }else field.value=value(chip);
        if(!chip.option&&(!field.value||!field.validity.valid)){
          field.value=before;
          return;
        }
        field.dispatchEvent(new Event('input',{bubbles:true}));
        field.dispatchEvent(new Event('change',{bubbles:true}));
        paint();
      });
      (i<featuredCount?rows:more).append(button);
    });
    field.addEventListener('input',paint);
    field.addEventListener('change',paint);
    field.insertAdjacentElement('afterend',box);
    paint();
  }
}
