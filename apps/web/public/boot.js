import('./app.js').catch(() => {
  const initial = document.getElementById('initial-loader');
  if (!initial) return;
  const alert = document.createElement('div');
  alert.setAttribute('role', 'alert');
  alert.textContent = 'Không mở được DrMayDay. Kiểm tra kết nối rồi thử lại.';
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'btn btn-outline';
  retry.textContent = 'Tải lại trang';
  retry.addEventListener('click', () => window.location.reload());
  initial.replaceChildren(alert, retry);
});
