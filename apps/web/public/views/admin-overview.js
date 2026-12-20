import { apiRequest } from '../api.js';
import { clearDirtyGuard, navigate } from '../router.js';

const metrics = Object.freeze([
  { key:'accounts', label:'Tài khoản hoạt động', url:'/api/admin/users?active=1&page=1&limit=1', description:'Theo phạm vi quản lý' },
  { key:'facilities', label:'Cơ sở y tế', url:'/api/branches', description:'Chi nhánh trong danh mục', entireList:true },
  { key:'templates', label:'Mẫu phiếu', url:'/api/templates/all?page=1&limit=1', description:'Trong danh mục mẫu' },
]);
const formatCount = new Intl.NumberFormat('vi-VN');
export function adminOverviewCount(response, entireList=false) {
  if (!response?.ok) return null;
  const raw=response.total ?? response.data?.total;
  if ((typeof raw==='number'||typeof raw==='string'&&/^\d+$/.test(raw))&&
      Number.isSafeInteger(Number(raw))&&Number(raw)>=0) return Number(raw);
  if (Array.isArray(response.data) && (entireList || response.data.length===0)) return response.data.length;
  return null;
}
export async function renderAdminOverviewView(root) {
  clearDirtyGuard();
  root.innerHTML=`
    <section class="copy-admin-overview" aria-labelledby="copy-admin-title">
      <div class="copy-admin-intro">
        <div><p class="admin-section-label">Vận hành hệ thống</p><h1 id="copy-admin-title">Tổng quan vận hành</h1><p>Theo dõi tài khoản, cơ sở y tế và danh mục mẫu phiếu.</p></div>
        <button type="button" class="btn btn-primary" data-overview-route="/admin/users">Quản lý tài khoản</button>
      </div>
      <div class="copy-admin-metrics" aria-label="Số liệu quản trị" aria-busy="true">
        ${metrics.map(m=>`<article class="care-panel copy-admin-metric">
          <div><h2>${m.label}</h2><p data-overview-count="${m.key}" role="status">Đang tải…</p><small>${m.description}</small></div>
          <span class="copy-admin-metric-icon"><img src="${new URL('../figma-ui/copy-admin-'+m.key+'.svg',import.meta.url).href}" width="20" height="20" alt=""></span>
        </article>`).join('')}
      </div>
      <section class="care-panel copy-admin-shortcuts"><h2>Truy cập nhanh</h2>
        <button type="button" class="btn btn-outline" data-overview-route="/admin/facilities">Cơ sở y tế</button>
        <button type="button" class="btn btn-outline" data-overview-route="/admin/roles">Vai trò &amp; quyền</button>
        <button type="button" class="btn btn-outline" data-overview-route="/admin/templates">Mẫu phiếu</button>
      </section>
    </section>`;
  const view=root.firstElementChild;
  view.querySelectorAll('[data-overview-route]').forEach(button=>button.addEventListener('click',()=>void navigate(button.dataset.overviewRoute)));
  await Promise.all(metrics.map(async m=>{
    const response=await apiRequest(m.url,{signal:AbortSignal.timeout(8000)});
    if (!view.isConnected || root.firstElementChild!==view) return;
    const count=adminOverviewCount(response,m.entireList);
    const slot=view.querySelector(`[data-overview-count="${m.key}"]`);
    slot.textContent=count===null?'Chưa có số liệu':formatCount.format(count);
    slot.classList.toggle('unavailable',count===null);
  }));
  if(view.isConnected) view.querySelector('.copy-admin-metrics').setAttribute('aria-busy','false');
}
