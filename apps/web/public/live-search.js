// A search starts on input, not when the network request fires. Only the
// newest input may commit data, even if the transport ignores cancellation.
export function createLiveSearch({delay=250,pending,run}) {
  let timer, controller, generation=0;
  function cancel() {
    generation++;
    clearTimeout(timer);
    controller?.abort();
  }
  function schedule(value,{immediate=false}={}) {
    cancel();
    const ticket=generation;
    const request=new AbortController();
    controller=request;
    const isCurrent=()=>ticket===generation && !request.signal.aborted;
    pending?.(value);
    return new Promise(resolve=>{
      // Resolve superseded scheduled calls too, so refresh/pagination callers
      // waiting for a result are not left pending.
      request.signal.addEventListener('abort',()=>resolve(false),{once:true});
      const start=async()=>{
        if (!isCurrent()) return resolve(false);
        try {resolve(await run(value,{signal:request.signal,isCurrent}));}
        catch (error) {if (isCurrent()) console.error('Search failed',error);resolve(false);}
      };
      if (immediate) void start();
      else timer=setTimeout(start,delay);
    });
  }
  return {schedule,cancel};
}

export function searchSpinner(label='Đang tìm kiếm…') {
  const span = String(label).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  return `<div class="live-search-progress" role="status"><span class="initial-orbit" aria-hidden="true"></span><span>${span}</span></div>`;
}

export const normalizeSearch = value => String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/đ/g,'d').trim();
export const matchesSearch = (query,...values) => {
  const normalized=normalizeSearch(values.filter(x=>x!=null).join(' '));
  return normalizeSearch(query).split(/\s+/).every(word=>normalized.includes(word));
};

// Do not start queries for partially composed Vietnamese/other IME text.
export function bindSearchInput(input,callback) {
  let composing=false, previous=input.value;
  input.addEventListener('live-search-reset',()=>{previous=input.value;composing=false;});
  input.addEventListener('compositionstart',()=>{composing=true;});
  const commit=e=>{
    if(composing || e.isComposing || previous===input.value) return;
    previous=input.value;
    callback(input.value);
  };
  input.addEventListener('compositionend',e=>{composing=false;commit(e);});
  input.addEventListener('input',commit);
  input.addEventListener('change',commit);
}

export function preserveSearchFocus(root, render) {
  const field=document.activeElement;
  const selected=root.contains(field) && field?.id && field.matches('input,select') ?
    {id:field.id,start:field.selectionStart,end:field.selectionEnd} : null;
  render();
  const next=selected && document.getElementById(selected.id);
  if (!next || !root.contains(next)) return;
  next.focus({preventScroll:true});
  if (selected.start!=null) next.setSelectionRange(selected.start,selected.end);
}
