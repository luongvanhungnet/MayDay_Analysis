export function pageJumpMarkup(prefix, page, lastPage) {
  const disabled = Number(lastPage) === 1 ? ' disabled' : '';
  return `<span class="page-jump">
    <label for="${prefix}-page-number">Đến trang</label>
    <input id="${prefix}-page-number" type="number" inputmode="numeric" min="1" step="1" ${lastPage == null ? '' : `max="${lastPage}"`} value="${page}"${disabled}>
    <button type="button" class="btn btn-outline btn-sm" id="${prefix}-go-page"${disabled}>Đi</button>
  </span>`;
}

export function paginationControls(prefix, page, lastPage, hasNext = lastPage == null || page < lastPage) {
  return `<div class="pagination-controls" role="group" aria-label="Chuyển trang">
    <button type="button" class="pagination-step" id="${prefix}-prev" ${page <= 1 ? 'disabled' : ''}>Trang trước</button>
    <input class="pagination-current" id="${prefix}-page-number" type="number" inputmode="numeric" enterkeyhint="go"
      aria-label="Trang hiện tại" aria-describedby="${prefix}-page-hint" title="Nhập số trang rồi nhấn Enter"
      min="1" step="1" ${lastPage == null ? '' : `max="${lastPage}"`} value="${page}">
    <button type="button" class="pagination-step pagination-step-next" id="${prefix}-next" ${hasNext ? '' : 'disabled'}>Trang sau</button>
    <span class="sr-only" id="${prefix}-page-hint">Nhập số trang rồi nhấn Enter để chuyển trang.</span>
  </div>`;
}

export function bindPageJump(root, prefix, go) {
  const input = root.querySelector('#' + CSS.escape(prefix + '-page-number'));
  if (!input) return;
  const jump = () => {
    const page = input.valueAsNumber;
    if (!input.reportValidity()) return;
    if (!Number.isSafeInteger(page) || page < 1) {
      input.setCustomValidity('Nhập số trang nguyên từ 1 trở lên.');
      input.reportValidity();
      input.setCustomValidity('');
      return;
    }
    if (page !== Number(input.defaultValue)) go(page);
  };
  input.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      jump();
    } else if (event.key === 'Escape' && input.value !== input.defaultValue) {
      input.value = input.defaultValue;
    }
  });
}
