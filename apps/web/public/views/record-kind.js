const kinds = {
  MAN: 'Mạn tính',
  CAP: 'Cấp tính',
  TUY_CHINH: 'Theo mẫu khám (tùy chỉnh)',
};

export function recordKindLabel(code) {
  return Object.hasOwn(kinds, code) ? kinds[code] : 'Chưa xác định';
}

export function recordTrackingNotice(feature, code) {
  const name = recordKindLabel(code);
  const type = Object.hasOwn(kinds, code)
    ? 'Loại hồ sơ hiện tại: ' + name + '.'
    : 'Máy chủ chưa trả về loại bệnh án của hồ sơ này.';
  return {
    heading: feature + ' chỉ áp dụng cho hồ sơ loại Mạn tính',
    detail: type + ' Loại bệnh án được lưu khi tạo phiếu, không tự suy ra từ tên mẫu hay câu trả lời.',
  };
}
