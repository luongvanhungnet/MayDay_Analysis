export function pageJumpMarkup(prefix, page, lastPage) {
  const disabled = Number(lastPage) === 1 ? ' disabled' : '';
  return `<span class="page-jump">
    <label for="${prefix}-page-number">Đến trang</label>
    <input id="${prefix}-page-number" type="number" inputmode="numeric" min="1" step="1" ${lastPage == null ? '' : `max="${lastPage}"`} value="${page}"${disabled}>
    <button type="button" class="btn btn-outline btn-sm" id="${prefix}-go-page"${disabled}>Đi</button>
  </span>`;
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
    go(page);
  };
  input.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    jump();
  });
  root.querySelector('#' + CSS.escape(prefix + '-go-page'))?.addEventListener('click', jump);
}
