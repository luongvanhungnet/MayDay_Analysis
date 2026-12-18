export const doctorName = record => typeof record?.assigned_doctor_name === 'string'
  ? record.assigned_doctor_name.trim() : '';

export const doctorDisplay = record => doctorName(record) || (
  record?.has_assigned_doctor || record?.assigned_doctor_id
    ? 'Chưa có thông tin tên bác sĩ'
    : 'Chưa phân công bác sĩ'
);
