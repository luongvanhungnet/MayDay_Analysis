// Labels are presentation only. Native template codes remain the exact keys sent to the API.
// Never infer a diagnosis or a template's contents from an unknown identifier.
const standard = 'KHAM_MAY_DAY_CHUYEN_MON';
const knownNames = new Map([[standard,'Phiếu khám mề đay – Chuyên môn'],
  ['KHAM_MAY_DAY_DEMO','Phiếu khám mề đay (bản minh họa)']]);
const codeOf = t => String(t?.code ?? t?.template_id ?? '').trim();
const rawName = t => String(t?.name ?? t?.template_name ?? '').trim();
function authoredName(t) {
  const name=rawName(t);
  if (!name || name===codeOf(t) || !/\p{L}/u.test(name) ||
      /^[\w.-]+_[\w.-]+$/.test(name) || /^\d+(?:[ .-]\d+)*$/.test(name)) return '';
  return name;
}
export function publicTemplateLabel(t, fallback='Mẫu khám chưa có tên hiển thị') {
  return authoredName(t) || knownNames.get(codeOf(t)) || fallback;
}
function suggested(t) {
  return Boolean(publicTemplateLabel(t,'')) && !/^\d+$/.test(codeOf(t)) && !/(?:^|[ _.-])(?:demo|smoke|test|qa)(?:$|[ _.-])/i.test(codeOf(t)+' '+rawName(t));
}
export function intakeTemplateChoices(templates, configuredCode) {
  const preferred = templates.filter(suggested);
  const other = templates.filter(t=>!suggested(t));
  const defaultCode = (configuredCode && preferred.find(t=>t.code===configuredCode)?.code)
    || preferred.find(t=>t.code===standard)?.code
    || (preferred.length===1 ? preferred[0].code : '');
  const sorted=[...preferred,...other];
  const labels=new Map();
  const seen=new Map();
  for (const t of sorted) {
    const base=publicTemplateLabel(t);
    const n=(seen.get(base)||0)+1;
    seen.set(base,n);
    labels.set(t.code,n>1 ? base+' ('+n+')' : base);
  }
  return {preferred,other,labels,defaultCode};
}
