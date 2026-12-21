import { publicContact } from './site-contact.js';

// Decorative, local-only artwork. Permissions and clinical state stay in the views.
const glyphs = {
  menu:'M3 6h18M3 12h18M3 18h18',
  record:'M7 3h8l4 4v14H5V3h2Zm8 0v5h4M8 12h8M8 16h5',
  chart:'M3 16h4l3-9 4 13 3-8h4',
  calendar:'M4 6h16v15H4zM8 3v6m8-6v6M4 11h16',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3 2',
  link:'M10 13.5l4-4m-6 7-1 1a3.5 3.5 0 0 1-5-5l4-4a3.5 3.5 0 0 1 5 0m2 2a3.5 3.5 0 0 0 5 0l4-4a3.5 3.5 0 0 0-5-5l-1 1',
  reload:'M20 5v5h-5m5 0a8 8 0 1 0 0 5',
  pill:'M9.5 20.5a4.2 4.2 0 0 1-6-6l11-11a4.2 4.2 0 0 1 6 6Zm-.5-11 5.5 5.5',
  lab:'M8 3h8m-6 0v7l-6 8a2 2 0 0 0 2 3h12a2 2 0 0 0 2-3l-6-8V3M7 15h10',
  layers:'m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5',
  photos:'M4 4h16v16H4zM5 17l5-5 4 4 3-3 3 3M8 8h.01',
  bell:'M5 16c2-2 2-4 2-7a5 5 0 0 1 10 0c0 3 0 5 2 7l1 1H4l1-1Zm5 4a2 2 0 0 0 4 0',
  user:'M15.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM5 20v-2a7 6 0 0 1 14 0v2',
  queue:'M8 5h12M8 12h12M8 19h12M3 5h.01M3 12h.01M3 19h.01',
  search:'M16.5 10.5a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-1 4.5 5 5',
  building:'M3 21h18M5 20V5l7-2v17M12 8h7v12M8.5 7v1m0 3v1m0 3v1M15.5 11v1m0 3v1',
  team:'M13.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM3 20v-2a7 6 0 0 1 14 0v2M16 5a3 3 0 0 1 0 6m3 3a5 5 0 0 1 2 4v2',
  shield:'m12 3 8 3v5c0 5-4 8-8 10-4-2-8-5-8-10V6l8-3Zm-3 9 2 2 4-5',
  arrow:'M4 12h15m-6-6 6 6-6 6',
  plus:'M12 5v14M5 12h14'
};
export function icon(name) {
  return '<svg class="ui-icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="'+(glyphs[name] || glyphs.record)+'"/></svg>';
}

export function contactLink(className = '') {
  const phone = publicContact.phone?.trim();
  if (!phone || !/^\+?[\d(). -]{3,25}$/.test(phone)) return '';
  return `<a class="contact-call ${className}" href="tel:${phone.replace(/[^+\d]/g, '')}" aria-label="Gọi cơ sở y tế">
    <img src="/figma-ui/phone.svg" width="20" height="20" alt="">
  </a>`;
}

export const authPanel = `
  <aside class="auth-panel" aria-label="DrMayDay">
    <div class="brand-compact"><span class="auth-mark" aria-hidden="true"></span><strong class="brand-title">DrMayDay</strong></div>
    ${contactLink('auth-call')}
    <div class="auth-art" aria-hidden="true">
      <img class="auth-orbit auth-orbit-1" src="/figma-ui/orbit-1.svg" width="423.077" height="208.718" alt="">
      <img class="auth-orbit auth-orbit-2" src="/figma-ui/orbit-2.svg" width="373.718" height="187.564" alt="">
      <img class="auth-orbit auth-orbit-3" src="/figma-ui/orbit-3.svg" width="324.359" height="166.41" alt="">
      <img class="auth-orbit auth-orbit-4" src="/figma-ui/orbit-4.svg" width="275" height="145.256" alt="">
      <img class="auth-orbit auth-orbit-5" src="/figma-ui/orbit-5.svg" width="225.641" height="124.103" alt="">
      <span class="auth-art-dot"></span><span class="auth-art-dot"></span><span class="auth-art-dot"></span>
      <span class="auth-mark auth-art-mark"></span>
    </div>
    <div class="auth-story">
      <p class="auth-story-name">DrMayDay</p>
      <p class="display-type">Cổng chăm sóc<br>mề đay</p>
      <p class="auth-deck">Hồ sơ, nhật ký và trao đổi trong quá trình thăm khám.</p>
    </div>
  </aside>`;
