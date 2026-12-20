// Address picker on OpenStreetMap data: Leaflet draws tiles from the German
// OSM community server and Photon (komoot) does search and reverse geocoding.
// All are free, keyless and CORS-enabled. openstreetmap.org itself is not used:
// some Vietnamese ISPs' DNS does not resolve it. Leaflet loads on first use.
import {escapeHtml} from '../api.js';

const LEAFLET = 'https://unpkg.com/leaflet@1.9.4/dist/';
const LEAFLET_CSS_SRI = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=';
const LEAFLET_JS_SRI = 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=';
const PHOTON = 'https://photon.komoot.io';
const VIETNAM_BBOX = '102.1,8.2,109.5,23.4';
const DEFAULT_CENTER = [21.0285, 105.8542]; // Hà Nội
let leafletPromise = null;

function loadLeaflet() {
  if (window.L?.map) return Promise.resolve(window.L);
  leafletPromise ??= new Promise((resolve, reject) => {
    if (!document.querySelector('link[data-leaflet]')) {
      const css = Object.assign(document.createElement('link'), {rel:'stylesheet', href:LEAFLET+'leaflet.css', integrity:LEAFLET_CSS_SRI, crossOrigin:''});
      css.dataset.leaflet = '';
      document.head.append(css);
    }
    const script = Object.assign(document.createElement('script'), {src:LEAFLET+'leaflet.js', integrity:LEAFLET_JS_SRI, crossOrigin:'', async:true});
    script.onload = () => (window.L?.map ? resolve(window.L) : reject(Error('leaflet')));
    script.onerror = () => { script.remove(); reject(Error('leaflet')); };
    document.head.append(script);
  }).catch((error) => { leafletPromise = null; throw error; });
  return leafletPromise;
}

async function photon(path, params, signal) {
  const query = new URLSearchParams({lang:'default', ...params});
  const res = await fetch(`${PHOTON}/${path}?${query}`, {signal, referrerPolicy:'strict-origin-when-cross-origin', headers:{accept:'application/json'}});
  if (!res.ok) throw Error('photon '+res.status);
  const data = await res.json();
  return Array.isArray(data?.features) ? data.features : [];
}

/** "Tên địa điểm, Số nhà Đường, Phường, Thành phố" from a Photon feature. */
export function formatAddress(feature) {
  const p = feature?.properties || {};
  const road = [p.housenumber, p.street].filter(Boolean).join(' ');
  const parts = [p.name && p.name !== p.street && p.name.length > 3 ? p.name : '', road, p.district, p.city || p.state || p.county];
  return parts.map((part) => String(part || '').trim()).filter((part, i, all) => part && all.indexOf(part) === i).join(', ');
}
const coords = (feature) => { const [lon, lat] = feature.geometry.coordinates; return [Number(lat), Number(lon)]; };

const pinIcon = (L) => L.divIcon({
  className:'map-picker-pin',
  html:'<svg viewBox="0 0 24 32" width="28" height="38" aria-hidden="true"><path d="M12 1C6 1 1.5 5.4 1.5 11.2 1.5 19 12 31 12 31s10.5-12 10.5-19.8C22.5 5.4 18 1 12 1Z" fill="#0d695f" stroke="#fff" stroke-width="2"/><circle cx="12" cy="11" r="4" fill="#fff"/></svg>',
  iconSize:[28,38], iconAnchor:[14,37],
});

/**
 * Renders search + map into `container`. `onPick(address)` runs when the user
 * confirms. Returns {destroy}.
 */
export function mountMapPicker(container, {initialQuery = '', onPick, onCancel} = {}) {
  container.innerHTML = `
    <div class="map-picker">
      <div class="map-picker-search" role="search">
        <label class="sr-only" for="map-picker-q">Tìm địa điểm trên bản đồ</label>
        <input id="map-picker-q" type="search" autocomplete="off" maxlength="200" placeholder="Tìm địa điểm, ví dụ: 1 Đại Cồ Việt, Hà Nội" value="${escapeHtml(initialQuery)}">
        <button type="button" class="btn btn-outline btn-sm" data-map-search>Tìm</button>
      </div>
      <ul class="map-picker-results" hidden></ul>
      <div class="map-picker-map" role="application" aria-label="Bản đồ. Bấm vào một vị trí để lấy địa chỉ."></div>
      <p class="map-picker-status" role="status" aria-live="polite">Đang tải bản đồ…</p>
      <div class="map-picker-actions">
        <button type="button" class="btn btn-outline btn-sm" data-map-cancel>Đóng bản đồ</button>
        <button type="button" class="btn btn-primary btn-sm" data-map-use disabled>Dùng địa chỉ này</button>
      </div>
    </div>`;
  const $ = (sel) => container.querySelector(sel);
  const field = $('#map-picker-q'), results = $('.map-picker-results');
  const status = $('.map-picker-status'), useBtn = $('[data-map-use]'), mapEl = $('.map-picker-map');
  let map = null, marker = null, picked = '', seq = 0, controller = null, destroyed = false;

  const say = (text, tone = '') => { status.textContent = text; status.dataset.tone = tone; };
  const request = () => { controller?.abort(); controller = new AbortController(); return {signal:controller.signal, id:++seq}; };
  const choose = (address) => {
    picked = String(address || '').trim();
    useBtn.disabled = !picked;
    say(picked ? 'Địa chỉ đã chọn: '+picked : 'Không xác định được địa chỉ tại vị trí này.', picked ? 'ok' : 'warn');
  };
  const place = (L, lat, lon, zoom) => {
    if (!marker) {
      marker = L.marker([lat, lon], {icon:pinIcon(L), draggable:true, keyboard:false}).addTo(map);
      marker.on('dragend', () => { const p = marker.getLatLng(); lookup(p.lat, p.lng); });
    } else marker.setLatLng([lat, lon]);
    map.setView([lat, lon], zoom ?? Math.max(map.getZoom(), 16));
  };
  async function lookup(lat, lon) {
    const {signal, id} = request();
    useBtn.disabled = true;
    say('Đang lấy địa chỉ tại vị trí đã chọn…');
    try {
      const [hit] = await photon('reverse', {lat:String(lat), lon:String(lon), limit:'1'}, signal);
      if (id === seq && !destroyed) choose(formatAddress(hit));
    } catch (error) {
      if (id === seq && !destroyed && error.name !== 'AbortError') say('Không lấy được địa chỉ. Kiểm tra kết nối mạng rồi thử lại.', 'warn');
    }
  }
  async function search(q, {silent = false} = {}) {
    const L = window.L;
    if (!q || !L || !map) return;
    const {signal, id} = request();
    if (!silent) say('Đang tìm “'+q+'”…');
    try {
      const center = map.getCenter();
      const rows = await photon('api/', {q, limit:'5', bbox:VIETNAM_BBOX, lat:String(center.lat), lon:String(center.lng)}, signal);
      if (id !== seq || destroyed) return;
      if (!rows.length) { results.hidden = true; if (!silent) say('Không tìm thấy địa điểm phù hợp. Thử từ khóa khác hoặc bấm trực tiếp lên bản đồ.', 'warn'); else say('Bấm vào bản đồ hoặc tìm địa điểm để lấy địa chỉ.'); return; }
      if (silent || rows.length === 1) {
        results.hidden = true;
        place(L, ...coords(rows[0]), 17);
        if (silent) say('Bấm vào bản đồ hoặc kéo ghim để chọn đúng vị trí.'); else choose(formatAddress(rows[0]));
        return;
      }
      results.innerHTML = rows.map((row, i) => `<li><button type="button" data-hit="${i}">${escapeHtml(formatAddress(row))}</button></li>`).join('');
      results.hidden = false;
      say(rows.length+' kết quả. Chọn một địa điểm.');
      results.querySelectorAll('[data-hit]').forEach((btn) => btn.addEventListener('click', () => {
        const row = rows[Number(btn.dataset.hit)];
        results.hidden = true;
        place(L, ...coords(row), 17);
        choose(formatAddress(row));
      }));
    } catch (error) {
      if (id === seq && !destroyed && error.name !== 'AbortError') say('Không tìm được địa điểm. Kiểm tra kết nối mạng rồi thử lại.', 'warn');
    }
  }

  // Not a <form>: the picker sits inside other forms, and Enter must not submit them.
  field.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); search(field.value.trim()); }
  });
  $('[data-map-search]').addEventListener('click', () => search(field.value.trim()));
  useBtn.addEventListener('click', () => { if (picked) onPick?.(picked); });
  $('[data-map-cancel]').addEventListener('click', () => onCancel?.());

  loadLeaflet().then((L) => {
    if (destroyed || !mapEl.isConnected) return;
    map = L.map(mapEl, {zoomControl:true, attributionControl:true}).setView(DEFAULT_CENTER, 13);
    L.tileLayer('https://tile.openstreetmap.de/{z}/{x}/{y}.png', {
      maxZoom:18,
      attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · Photon',
    }).addTo(map);
    map.on('click', (event) => { results.hidden = true; place(L, event.latlng.lat, event.latlng.lng); lookup(event.latlng.lat, event.latlng.lng); });
    requestAnimationFrame(() => map?.invalidateSize());
    say('Bấm vào bản đồ hoặc tìm địa điểm để lấy địa chỉ.');
    if (initialQuery.trim()) search(initialQuery.trim(), {silent:true});
  }).catch(() => {
    if (!destroyed) { mapEl.hidden = true; say('Không tải được bản đồ. Kiểm tra kết nối mạng rồi thử lại.', 'warn'); }
  });

  return {
    destroy() { destroyed = true; controller?.abort(); map?.remove(); map = null; container.innerHTML = ''; },
  };
}
