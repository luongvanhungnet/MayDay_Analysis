const clinicClock = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric',
  hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit',
});

export function formatMilestone(value) {
  const date = value ? new Date(value) : null;
  if (!date || !Number.isFinite(date.getTime())) return 'Chưa ghi nhận thời điểm';
  const parts = Object.fromEntries(clinicClock.formatToParts(date).map(({type, value}) => [type, value]));
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}:${parts.second}`;
}
