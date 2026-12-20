import {escapeHtml} from './api.js';
import {icon} from './ui-kit.js';

const ids = id => ({toggle:'search-fold-'+id+'-toggle', panel:'search-fold-'+id+'-panel'});
const closeIcon = '<svg class="ui-icon search-fold-close" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true" focusable="false"><path d="m6 6 12 12M18 6 6 18" stroke-linecap="round"/></svg>';

export function searchFoldButton(id, label, open=false) {
  const {toggle,panel} = ids(id);
  const action = open ? 'Thu gọn '+label.toLocaleLowerCase('vi') : label;
  return `<button type="button" class="btn btn-outline btn-sm search-fold-toggle" id="${escapeHtml(toggle)}"
    data-label="${escapeHtml(label)}" aria-controls="${escapeHtml(panel)}" aria-expanded="${open}" aria-label="${escapeHtml(action)}" title="${escapeHtml(action)}">
    <span class="search-fold-open">${icon('search')}</span>${closeIcon}
  </button>`;
}

export function searchFoldPanel(id, markup, open=false) {
  return `<div class="search-fold-panel" id="${escapeHtml(ids(id).panel)}"${open?'':' hidden'}>${markup}</div>`;
}

export function bindSearchFold(root, id, {onToggle, initialFocus} = {}) {
  const {toggle:toggleId,panel:panelId} = ids(id);
  const toggle=root.querySelector('#'+CSS.escape(toggleId)),panel=root.querySelector('#'+CSS.escape(panelId));
  if(!toggle||!panel)return null;
  const label=toggle.dataset.label;
  function setOpen(open,{moveFocus=true}={}) {
    open=Boolean(open);
    if(!toggle.isConnected || open===!panel.hidden)return;
    panel.hidden=!open;
    toggle.setAttribute('aria-expanded',String(open));
    const action=open?'Thu gọn '+label.toLocaleLowerCase('vi'):label;
    toggle.setAttribute('aria-label',action);
    toggle.title=action;
    if(moveFocus) {
      if(open) {
        const candidate=(initialFocus && panel.querySelector(initialFocus))
          || panel.querySelector('input[type=search]:not([disabled]), input[type=text]:not([disabled]), input[type=date]:not([disabled]),select:not([disabled])');
        (candidate || toggle).focus({preventScroll:true});
      } else toggle.focus({preventScroll:true});
    }
    onToggle?.(open);
  }
  toggle.addEventListener('click',()=>setOpen(panel.hidden));
  panel.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&!event.isComposing&&!event.defaultPrevented) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    }
  });
  return {get open(){return !panel.hidden;},setOpen};
}
