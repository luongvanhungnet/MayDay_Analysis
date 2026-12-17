import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');

const ROLE_LABELS = {
  admin: 'Quản trị',
  nurse: 'Điều dưỡng',
  doctor: 'Bác sĩ',
  patient: 'Bệnh nhân',
};

const STATUS_LABELS = {
  draft: 'Bản nháp',
  pending: 'Chờ tiếp nhận',
  in_progress: 'Đang khám',
  completed: 'Đã hoàn tất',
  cancelled: 'Đã hủy',
};

function formatDateOffset(offsetDays) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function nowIso() {
  return new Date().toISOString();
}

function maskPhone(phone = '') {
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length <= 4) return '••••';
  return `••••${digits.slice(-4)}`;
}

function createInitialState(preset = 'default') {
  const today = formatDateOffset(0);
  const dMinus3 = formatDateOffset(-3);
  const dMinus2 = formatDateOffset(-2);
  const dMinus1 = formatDateOffset(-1);

  const branches = [
    { id: 'br-1', name: 'Chi nhánh Mẫu', phone: '0280000101', address: 'Số 10 Đường Mẫu, Quận 1 (Fixture)' },
    { id: 'br-2', name: 'Chi nhánh Phụ (Mẫu)', phone: '0280000202', address: 'Số 20 Đường Phụ, Quận 3 (Fixture)' },
  ];

  const departments = [
    { id: 'dep-1', branchId: 'br-1', name: 'Khoa Da liễu', description: 'Khoa Da liễu giả lập cho diễn tập HS-01' },
    { id: 'dep-2', branchId: 'br-2', name: 'Khoa Tổng quát (Mẫu)', description: 'Khoa ngoài phạm vi của ĐD Linh' },
  ];

  const rooms = [
    { id: 'rm-1', departmentId: 'dep-1', name: 'Phòng A', description: 'Phòng khám mẫu A' },
    { id: 'rm-2', departmentId: 'dep-1', name: 'Phòng B', description: 'Phòng khám mẫu B' },
    { id: 'rm-3', departmentId: 'dep-2', name: 'Phòng C', description: 'Phòng ngoài phạm vi' },
  ];

  const roles = [
    { id: 'admin', name: 'Quản trị', description: 'Quản lý cơ sở, tài khoản, phân quyền và mẫu phiếu', parentId: null },
    { id: 'doctor', name: 'Bác sĩ', description: 'Tìm bệnh nhân, tiếp nhận hồ sơ, kê toa, chỉ định và hoàn tất', parentId: null },
    { id: 'nurse', name: 'Điều dưỡng', description: 'Rà soát hàng đợi, tổng quan, câu trả lời và ảnh trong phạm vi', parentId: null },
    { id: 'patient', name: 'Bệnh nhân', description: 'Gửi phiếu khám, gắn ảnh, theo dõi UAS7, tổn thương và xem kết quả', parentId: null },
  ];

  const permissions = [
    { id: 'perm-facility', name: 'facility:manage', description: 'Quản lý chi nhánh, khoa, phòng' },
    { id: 'perm-user', name: 'user:manage', description: 'Quản lý tài khoản và phân công nhân viên' },
    { id: 'perm-template', name: 'template:manage', description: 'Quản lý và xem trước mẫu phiếu' },
    { id: 'perm-record-read', name: 'record:read', description: 'Đọc hồ sơ trong phạm vi được phép' },
    { id: 'perm-record-accept', name: 'record:accept', description: 'Tiếp nhận hồ sơ chờ khám' },
    { id: 'perm-record-order', name: 'record:order', description: 'Tạo toa thuốc và chỉ định xét nghiệm giả lập' },
    { id: 'perm-record-complete', name: 'record:complete', description: 'Hoàn tất lượt khám kèm hướng dẫn' },
  ];

  const rolePermissions = {
    admin: ['perm-facility', 'perm-user', 'perm-template', 'perm-record-read'],
    doctor: ['perm-record-read', 'perm-record-accept', 'perm-record-order', 'perm-record-complete'],
    nurse: ['perm-record-read'],
    patient: ['perm-record-read'],
  };

  const users = [
    {
      id: 'usr-qt-mai',
      name: 'QT Mai',
      phone: '0900000001',
      password: 'demo',
      gender: 'Nữ',
      birthYear: 1986,
      role: 'admin',
      active: true,
      deleted: false,
      assignment: { branchId: 'br-1', departmentId: null, roomId: null },
    },
    {
      id: 'usr-dd-linh',
      name: 'ĐD Linh',
      phone: '0900000002',
      password: 'demo',
      gender: 'Nữ',
      birthYear: 1992,
      role: 'nurse',
      active: true,
      deleted: false,
      assignment: { branchId: 'br-1', departmentId: 'dep-1', roomId: 'rm-1' },
    },
    {
      id: 'usr-bs-minh',
      name: 'BS Minh',
      phone: '0900000003',
      password: 'demo',
      gender: 'Nam',
      birthYear: 1984,
      role: 'doctor',
      active: true,
      deleted: false,
      assignment: { branchId: 'br-1', departmentId: 'dep-1', roomId: 'rm-1' },
    },
    {
      id: 'usr-bs-vy',
      name: 'BS Vy',
      phone: '0900000004',
      password: 'demo',
      gender: 'Nữ',
      birthYear: 1989,
      role: 'doctor',
      active: true,
      deleted: false,
      assignment: { branchId: 'br-1', departmentId: 'dep-1', roomId: 'rm-2' },
    },
    {
      id: 'usr-bn-an',
      name: 'Nguyễn Mẫu An',
      shortLabel: 'BN An',
      phone: '0900000123',
      password: 'demo',
      gender: 'Nữ',
      birthYear: 1994,
      role: 'patient',
      active: true,
      deleted: false,
      assignment: null,
    },
    {
      id: 'usr-bn-an2',
      name: 'Nguyễn Mẫu An',
      shortLabel: 'BN An (Trùng tên)',
      phone: '0900000456',
      password: 'demo',
      gender: 'Nam',
      birthYear: 1994,
      role: 'patient',
      active: true,
      deleted: false,
      assignment: null,
    },
    {
      id: 'usr-bn-binh',
      name: 'Trần Mẫu Bình',
      shortLabel: 'BN Bình',
      phone: '0900000789',
      password: 'demo',
      gender: 'Nam',
      birthYear: 1988,
      role: 'patient',
      active: true,
      deleted: false,
      assignment: null,
    },
  ];

  const templates = [
    {
      code: 'MAU-DA-LIEU',
      name: 'Phiếu khám Da liễu (Mẫu)',
      description: 'Mẫu phiếu giả lập cho ca HS-01 (không chứa khuyến nghị y khoa thật)',
      version: '1.0',
      recordType: 'DERM_SAMPLE',
      active: true,
      used: false,
      sections: [
        {
          id: 'sec-1',
          title: 'Nhóm 1 · Thông tin triệu chứng mẫu',
          order: 1,
          required: true,
          inputRole: 'patient',
          questions: [
            {
              id: 'q_symptom',
              code: 'Q_SYMPTOM',
              label: 'Triệu chứng chính quan sát được (mẫu)',
              type: 'select',
              order: 1,
              required: true,
              allowImages: false,
              options: ['Ngứa da (mẫu)', 'Mẩn đỏ (mẫu)', 'Khô bong vảy (mẫu)'],
              parentQuestionId: null,
              parentExpectedValue: null,
              helpText: 'Chọn một mô tả mẫu để đi tiếp.',
            },
            {
              id: 'q_has_flare',
              code: 'Q_HAS_FLARE',
              label: 'Có đợt bùng phát gần đây không? (mẫu)',
              type: 'radio',
              order: 2,
              required: true,
              allowImages: false,
              options: ['Có', 'Không'],
              parentQuestionId: null,
              parentExpectedValue: null,
              helpText: 'Chọn "Có" để mở câu hỏi nhánh con.',
            },
            {
              id: 'q_flare_detail',
              code: 'Q_FLARE_DETAIL',
              label: 'Mô tả vị trí/mức độ đợt bùng phát (mẫu)',
              type: 'textarea',
              order: 3,
              required: true,
              allowImages: true,
              options: [],
              parentQuestionId: 'q_has_flare',
              parentExpectedValue: 'Có',
              helpText: 'Câu hỏi nhánh phụ thuộc: chỉ hiển thị và gửi khi chọn "Có".',
            },
          ],
        },
        {
          id: 'sec-2',
          title: 'Nhóm 2 · Thời gian và ghi chú mẫu',
          order: 2,
          required: true,
          inputRole: 'patient',
          questions: [
            {
              id: 'q_duration',
              code: 'Q_DURATION',
              label: 'Thời gian xuất hiện (mẫu)',
              type: 'select',
              order: 1,
              required: true,
              allowImages: false,
              options: ['Dưới 1 tuần (mẫu)', '1–4 tuần (mẫu)', 'Trên 4 tuần (mẫu)'],
              parentQuestionId: null,
              parentExpectedValue: null,
              helpText: 'Giá trị giả lập để kiểm thử biểu mẫu.',
            },
            {
              id: 'q_note',
              code: 'Q_NOTE',
              label: 'Ghi chú bổ sung của bệnh nhân (mẫu)',
              type: 'textarea',
              order: 2,
              required: false,
              allowImages: true,
              options: [],
              parentQuestionId: null,
              parentExpectedValue: null,
              helpText: 'Có thể gắn ảnh mẫu cho câu trả lời này.',
            },
          ],
        },
        {
          id: 'sec-3',
          title: 'Nhóm 3 · Ghi nhận thăm khám mẫu (Bác sĩ)',
          order: 3,
          required: false,
          inputRole: 'doctor',
          questions: [
            {
              id: 'q_doc_obs',
              code: 'Q_DOC_OBS',
              label: 'Ghi nhận thăm khám mô phỏng (chỉ hiển thị vai trò Bác sĩ)',
              type: 'textarea',
              order: 1,
              required: false,
              allowImages: false,
              options: [],
              parentQuestionId: null,
              parentExpectedValue: null,
              helpText: 'Dùng khi xem trước vai trò BS.',
            },
          ],
        },
      ],
    },
    {
      code: 'MAU-TONG-QUAT',
      name: 'Phiếu khám Tổng quát (Mẫu)',
      description: 'Mẫu phụ để thử đổi phân loại sàng lọc',
      version: '1.0',
      recordType: 'GENERAL_SAMPLE',
      active: true,
      used: false,
      sections: [
        {
          id: 'sec-tq-1',
          title: 'Nhóm 1 · Thông tin chung (mẫu)',
          order: 1,
          required: true,
          inputRole: 'patient',
          questions: [
            {
              id: 'q_tq_reason',
              code: 'Q_TQ_REASON',
              label: 'Lý do khám giả lập (mẫu)',
              type: 'text',
              order: 1,
              required: true,
              allowImages: false,
              options: [],
              parentQuestionId: null,
              parentExpectedValue: null,
              helpText: 'Nhập lý do thử nghiệm.',
            },
          ],
        },
      ],
    },
    {
      code: 'MAU-A',
      name: 'Mẫu phiếu đã dùng (MAU-A)',
      description: 'Mẫu đã gắn hồ sơ lịch sử, kiểm thử mã lỗi 1010 và Sao chép thành mã mới',
      version: '1.0',
      recordType: 'DERM_SAMPLE',
      active: true,
      used: true,
      sections: [
        {
          id: 'sec-a-1',
          title: 'Nhóm A · Khai báo mẫu cũ',
          order: 1,
          required: true,
          inputRole: 'patient',
          questions: [
            {
              id: 'q_a_1',
              code: 'Q_A_1',
              label: 'Câu hỏi mẫu A1',
              type: 'radio',
              order: 1,
              required: true,
              allowImages: false,
              options: ['Lựa chọn 1', 'Lựa chọn 2'],
              parentQuestionId: null,
              parentExpectedValue: null,
              helpText: '',
            },
            {
              id: 'q_a_2',
              code: 'Q_A_2',
              label: 'Câu hỏi nhánh phụ A2',
              type: 'text',
              order: 2,
              required: false,
              allowImages: false,
              options: [],
              parentQuestionId: 'q_a_1',
              parentExpectedValue: 'Lựa chọn 1',
              helpText: '',
            },
          ],
        },
      ],
    },
  ];

  const screeningQuestions = [
    {
      id: 'sq_group',
      label: 'Nhóm biểu hiện chính cần rà soát (mẫu)',
      required: true,
      options: ['Biểu hiện ngoài da (mẫu)', 'Khám tổng quát (mẫu)'],
    },
    {
      id: 'sq_recent',
      label: 'Mức độ cần theo dõi (mẫu)',
      required: true,
      options: ['Theo dõi định kỳ (mẫu)', 'Cần khám trong ngày (mẫu)'],
    },
  ];

  const screeningRules = [
    {
      id: 'rule-1',
      matchQuestionId: 'sq_group',
      matchValue: 'Biểu hiện ngoài da (mẫu)',
      templateCode: 'MAU-DA-LIEU',
      guidance: 'Chỉ dẫn phân loại mẫu: Hệ thống chọn Phiếu khám Da liễu (MAU-DA-LIEU). Nội dung chỉ phục vụ kiểm thử giao diện.',
      active: true,
    },
    {
      id: 'rule-2',
      matchQuestionId: 'sq_group',
      matchValue: 'Khám tổng quát (mẫu)',
      templateCode: 'MAU-TONG-QUAT',
      guidance: 'Chỉ dẫn phân loại mẫu: Hệ thống chọn Phiếu khám Tổng quát (MAU-TONG-QUAT).',
      active: true,
    },
  ];

  const images = [
    {
      id: 'img-seed-1',
      ownerUserId: 'usr-bn-an',
      recordId: 'HS-03',
      branchId: 'br-1',
      fileName: 'anh-mau-ho-so-cu.png',
      description: 'Ảnh mẫu hồ sơ lịch sử HS-03',
      uploadedAt: `${dMinus3}T09:15:00.000Z`,
      accent: '#2563eb',
      label: 'ANH MAU HS-03',
    },
    {
      id: 'img-seed-lesion',
      ownerUserId: 'usr-bn-an',
      recordId: null,
      branchId: 'br-1',
      fileName: 'anh-moc-ton-thuong-mau.png',
      description: 'Ảnh mẫu sẵn trong thư viện cho mốc tổn thương',
      uploadedAt: `${dMinus1}T08:30:00.000Z`,
      accent: '#0f766e',
      label: 'ANH MOC BAN DAU (FIXTURE)',
    },
    {
      id: 'img-seed-scope',
      ownerUserId: 'usr-bn-an2',
      recordId: 'HS-06',
      branchId: 'br-2',
      fileName: 'anh-ngoai-pham-vi.png',
      description: 'Ảnh thuộc Chi nhánh Phụ (ngoài phạm vi ĐD Linh)',
      uploadedAt: `${dMinus1}T10:00:00.000Z`,
      accent: '#dc2626',
      label: 'NGOAI PHAM VI',
    },
  ];

  const records = [
    {
      id: 'HS-02',
      patientId: 'usr-bn-binh',
      branchId: 'br-1',
      departmentId: 'dep-1',
      roomId: 'rm-1',
      templateCode: 'MAU-A',
      templateName: 'Mẫu phiếu đã dùng (MAU-A)',
      status: 'in_progress',
      assignedDoctorId: 'usr-bs-minh',
      createdAt: `${dMinus1}T08:20:00.000Z`,
      updatedAt: `${dMinus1}T09:10:00.000Z`,
      guidance: '',
      cancelReason: '',
      deleted: false,
      answers: [
        {
          id: 'ans-hs02-1',
          sectionId: 'sec-a-1',
          sectionTitle: 'Nhóm A · Khai báo mẫu cũ',
          questionId: 'q_a_1',
          questionLabel: 'Câu hỏi mẫu A1',
          value: 'Lựa chọn 1',
          images: [],
        },
      ],
      prescription: null,
      labOrders: [
        {
          id: 'lab-hs02-1',
          testName: 'Xét nghiệm mẫu XN-02 (fixture)',
          description: 'Mục xét nghiệm đang chờ kết quả mẫu',
          note: 'Dữ liệu giả lập',
          status: 'pending',
          result: null,
          createdAt: `${dMinus1}T09:12:00.000Z`,
        },
        {
          id: 'lab-hs02-2',
          testName: 'Xét nghiệm mẫu XN-00 (fixture)',
          description: 'Mục xét nghiệm đã có kết quả mẫu',
          note: 'Dữ liệu giả lập',
          status: 'completed',
          result: {
            value: '8.2',
            unit: 'đơn vị mẫu',
            referenceRange: '5.0 – 12.0 (fixture)',
            note: 'Kết quả giả lập để kiểm thử giao diện',
            reportedAt: `${dMinus1}T14:00:00.000Z`,
          },
          createdAt: `${dMinus1}T09:10:00.000Z`,
        },
      ],
    },
    {
      id: 'HS-03',
      patientId: 'usr-bn-an',
      branchId: 'br-1',
      departmentId: 'dep-1',
      roomId: 'rm-1',
      templateCode: 'MAU-A',
      templateName: 'Mẫu phiếu đã dùng (MAU-A)',
      status: 'completed',
      assignedDoctorId: 'usr-bs-minh',
      createdAt: `${dMinus3}T09:00:00.000Z`,
      updatedAt: `${dMinus3}T11:30:00.000Z`,
      guidance: 'Hướng dẫn giả lập sau khám cho HS-03 (chỉ là dữ liệu fixture kiểm thử UI).',
      cancelReason: '',
      deleted: false,
      answers: [
        {
          id: 'ans-hs03-1',
          sectionId: 'sec-a-1',
          sectionTitle: 'Nhóm A · Khai báo mẫu cũ',
          questionId: 'q_a_1',
          questionLabel: 'Câu hỏi mẫu A1',
          value: 'Lựa chọn 2',
          images: [{ linkId: 'lnk-seed-1', imageId: 'img-seed-1', caption: 'Ảnh mẫu HS-03' }],
        },
      ],
      prescription: {
        id: 'rx-hs03',
        note: 'Toa giả lập lưu sẵn cho HS-03 (fixture)',
        createdAt: `${dMinus3}T10:30:00.000Z`,
        doctorName: 'BS Minh',
        items: [
          {
            drugName: 'Sản phẩm mẫu A (fixture)',
            dose: '1 đơn vị mẫu',
            frequency: '1 lần/ngày (mẫu)',
            duration: '5 ngày (mẫu)',
            instruction: 'Chỉ dẫn mẫu kiểm thử UI',
          },
        ],
      },
      labOrders: [
        {
          id: 'lab-hs03-1',
          testName: 'Xét nghiệm mẫu lịch sử (fixture)',
          description: 'Kiểm tra hiển thị mục đã có kết quả',
          note: 'Fixture',
          status: 'completed',
          result: {
            value: '10.5',
            unit: 'đơn vị mẫu',
            referenceRange: '6.0 – 14.0 (fixture)',
            note: 'Dữ liệu giả lập',
            reportedAt: `${dMinus3}T11:00:00.000Z`,
          },
          createdAt: `${dMinus3}T10:00:00.000Z`,
        },
      ],
    },
    {
      id: 'HS-04',
      patientId: 'usr-bn-binh',
      branchId: 'br-1',
      departmentId: 'dep-1',
      roomId: 'rm-1',
      templateCode: 'MAU-DA-LIEU',
      templateName: 'Phiếu khám Da liễu (Mẫu)',
      status: 'pending',
      assignedDoctorId: null,
      createdAt: `${dMinus2}T10:15:00.000Z`,
      updatedAt: `${dMinus2}T10:15:00.000Z`,
      guidance: '',
      cancelReason: '',
      deleted: false,
      answers: [
        {
          id: 'ans-hs04-1',
          sectionId: 'sec-1',
          sectionTitle: 'Nhóm 1 · Thông tin triệu chứng mẫu',
          questionId: 'q_symptom',
          questionLabel: 'Triệu chứng chính quan sát được (mẫu)',
          value: 'Mẩn đỏ (mẫu)',
          images: [],
        },
      ],
      prescription: null,
      labOrders: [],
    },
    {
      id: 'HS-05',
      patientId: 'usr-bn-an',
      branchId: 'br-1',
      departmentId: 'dep-1',
      roomId: 'rm-1',
      templateCode: 'MAU-TONG-QUAT',
      templateName: 'Phiếu khám Tổng quát (Mẫu)',
      status: 'pending',
      assignedDoctorId: null,
      createdAt: `${dMinus2}T07:45:00.000Z`,
      updatedAt: `${dMinus2}T07:45:00.000Z`,
      guidance: '',
      cancelReason: '',
      deleted: false,
      answers: [
        {
          id: 'ans-hs05-1',
          sectionId: 'sec-tq-1',
          sectionTitle: 'Nhóm 1 · Thông tin chung (mẫu)',
          questionId: 'q_tq_reason',
          questionLabel: 'Lý do khám giả lập (mẫu)',
          value: 'Hồ sơ phụ dùng kiểm thử phân trang hoặc hủy',
          images: [],
        },
      ],
      prescription: null,
      labOrders: [],
    },
    {
      id: 'HS-06',
      patientId: 'usr-bn-an2',
      branchId: 'br-2',
      departmentId: 'dep-2',
      roomId: 'rm-3',
      templateCode: 'MAU-A',
      templateName: 'Mẫu phiếu đã dùng (MAU-A)',
      status: 'in_progress',
      assignedDoctorId: 'usr-bs-vy',
      createdAt: `${dMinus1}T11:00:00.000Z`,
      updatedAt: `${dMinus1}T11:20:00.000Z`,
      guidance: '',
      cancelReason: '',
      deleted: false,
      answers: [
        {
          id: 'ans-hs06-1',
          sectionId: 'sec-a-1',
          sectionTitle: 'Nhóm A · Khai báo mẫu cũ',
          questionId: 'q_a_1',
          questionLabel: 'Câu hỏi mẫu A1',
          value: 'Dữ liệu ngoài phạm vi Chi nhánh Mẫu',
          images: [{ linkId: 'lnk-scope', imageId: 'img-seed-scope', caption: 'Ảnh ngoài phạm vi' }],
        },
      ],
      prescription: null,
      labOrders: [],
    },
    {
      id: 'HS-07',
      patientId: 'usr-bn-binh',
      branchId: 'br-1',
      departmentId: 'dep-1',
      roomId: 'rm-1',
      templateCode: 'MAU-A',
      templateName: 'Mẫu phiếu đã dùng (MAU-A)',
      status: 'cancelled',
      assignedDoctorId: null,
      createdAt: `${dMinus3}T08:00:00.000Z`,
      updatedAt: `${dMinus3}T08:15:00.000Z`,
      guidance: '',
      cancelReason: 'Hủy mẫu để kiểm tra bộ lọc mặc định loại mục đã hủy',
      deleted: false,
      answers: [],
      prescription: null,
      labOrders: [],
    },
  ];

  // Seed 3 UAS7 days before today so when BN An logs today, the 7-day week starting at dMinus3 has 4/7 recorded (3 missing)
  const uas7Scores = [
    { id: 'uas-1', patientId: 'usr-bn-an', date: dMinus3, iss: 2, hss: 1, total: 3, note: 'Ngày mẫu 1 (fixture)' },
    { id: 'uas-2', patientId: 'usr-bn-an', date: dMinus2, iss: 1, hss: 2, total: 3, note: 'Ngày mẫu 2 (fixture)' },
    { id: 'uas-3', patientId: 'usr-bn-an', date: dMinus1, iss: 2, hss: 1, total: 3, note: 'Ngày mẫu 3 (fixture)' },
  ];

  const lesionEpisodes = [];

  const notifications = [
    {
      id: 'noti-1',
      userId: 'usr-bn-an',
      type: 'Cập nhật hồ sơ',
      preview: 'Bạn có thông báo mới',
      detail: 'Hồ sơ HS-03 đã hoàn tất. Mở hồ sơ để xem hướng dẫn giả lập và kết quả mẫu.',
      recordId: 'HS-03',
      targetTab: 'overview',
      read: true,
      createdAt: `${dMinus3}T11:35:00.000Z`,
    },
    {
      id: 'noti-2',
      userId: 'usr-bn-an',
      type: 'Kết quả xét nghiệm',
      preview: 'Bạn có thông báo mới',
      detail: 'Hồ sơ HS-03 có kết quả xét nghiệm mẫu.',
      recordId: 'HS-03',
      targetTab: 'orders',
      read: false,
      createdAt: `${dMinus3}T11:05:00.000Z`,
    },
    {
      id: 'noti-3',
      userId: 'usr-bn-an',
      type: 'Nhắc theo dõi',
      preview: 'Bạn có thông báo mới',
      detail: 'Nhắc ghi điểm theo dõi mẫu cho hồ sơ HS-05.',
      recordId: 'HS-05',
      targetTab: 'overview',
      read: false,
      createdAt: `${dMinus2}T09:00:00.000Z`,
    },
    {
      id: 'noti-4',
      userId: 'usr-bn-an',
      type: 'Thông báo hệ thống',
      preview: 'Bạn có thông báo mới',
      detail: 'Thông báo mẫu trỏ tới hồ sơ không còn quyền truy cập (HS-06) để kiểm tra chặn đích.',
      recordId: 'HS-06',
      targetTab: 'overview',
      read: false,
      createdAt: `${dMinus1}T12:00:00.000Z`,
    },
    {
      id: 'noti-5',
      userId: 'usr-bn-an',
      type: 'Nhắc lịch mẫu',
      preview: 'Bạn có thông báo mới',
      detail: 'Thông báo mẫu ở trang 2 để kiểm thử phân trang hộp thư.',
      recordId: 'HS-03',
      targetTab: 'overview',
      read: true,
      createdAt: `${dMinus3}T08:00:00.000Z`,
    },
  ];

  const state = {
    preset,
    nextHs01Available: true,
    recordSeq: 8,
    defaultWeekStart: dMinus3,
    today,
    branches,
    departments,
    rooms,
    roles,
    permissions,
    rolePermissions,
    users,
    templates,
    screeningQuestions,
    screeningRules,
    images,
    records,
    uas7Scores,
    lesionEpisodes,
    notifications,
    otpStore: {},
    pushTokens: {},
    sessions: new Map(),
  };

  if (preset === 'hs01_in_progress') {
    state.nextHs01Available = false;
    state.templates[0].used = true;
    state.images.unshift(
      {
        id: 'img-hs01-1',
        ownerUserId: 'usr-bn-an',
        recordId: 'HS-01',
        branchId: 'br-1',
        fileName: 'hs01-anh-mau-1.png',
        description: 'Ảnh mẫu 1 gắn vào HS-01',
        uploadedAt: `${today}T08:05:00.000Z`,
        accent: '#0284c7',
        label: 'HS-01 ANH 1 (FIXTURE)',
      },
      {
        id: 'img-hs01-2',
        ownerUserId: 'usr-bn-an',
        recordId: 'HS-01',
        branchId: 'br-1',
        fileName: 'hs01-anh-mau-2.png',
        description: 'Ảnh mẫu 2 gắn vào HS-01',
        uploadedAt: `${today}T08:06:00.000Z`,
        accent: '#7c3aed',
        label: 'HS-01 ANH 2 (FIXTURE)',
      }
    );
    state.records.unshift({
      id: 'HS-01',
      patientId: 'usr-bn-an',
      branchId: 'br-1',
      departmentId: 'dep-1',
      roomId: 'rm-1',
      templateCode: 'MAU-DA-LIEU',
      templateName: 'Phiếu khám Da liễu (Mẫu)',
      status: 'in_progress',
      assignedDoctorId: 'usr-bs-minh',
      createdAt: `${today}T08:00:00.000Z`,
      updatedAt: `${today}T08:15:00.000Z`,
      guidance: '',
      cancelReason: '',
      deleted: false,
      answers: [
        {
          id: 'ans-hs01-1',
          sectionId: 'sec-1',
          sectionTitle: 'Nhóm 1 · Thông tin triệu chứng mẫu',
          questionId: 'q_symptom',
          questionLabel: 'Triệu chứng chính quan sát được (mẫu)',
          value: 'Ngứa da (mẫu)',
          images: [],
        },
        {
          id: 'ans-hs01-2',
          sectionId: 'sec-1',
          sectionTitle: 'Nhóm 1 · Thông tin triệu chứng mẫu',
          questionId: 'q_has_flare',
          questionLabel: 'Có đợt bùng phát gần đây không? (mẫu)',
          value: 'Có',
          images: [],
        },
        {
          id: 'ans-hs01-3',
          sectionId: 'sec-1',
          sectionTitle: 'Nhóm 1 · Thông tin triệu chứng mẫu',
          questionId: 'q_flare_detail',
          questionLabel: 'Mô tả vị trí/mức độ đợt bùng phát (mẫu)',
          value: 'Vùng cẳng tay trái, mức độ mẫu để kiểm thử UI',
          images: [
            { linkId: 'lnk-hs01-1', imageId: 'img-hs01-1', caption: 'Ảnh mẫu 1' },
            { linkId: 'lnk-hs01-2', imageId: 'img-hs01-2', caption: 'Ảnh mẫu 2' },
          ],
        },
        {
          id: 'ans-hs01-4',
          sectionId: 'sec-2',
          sectionTitle: 'Nhóm 2 · Thời gian và ghi chú mẫu',
          questionId: 'q_duration',
          questionLabel: 'Thời gian xuất hiện (mẫu)',
          value: '1–4 tuần (mẫu)',
          images: [],
        },
      ],
      prescription: null,
      labOrders: [
        {
          id: 'lab-hs01-1',
          testName: 'Xét nghiệm mẫu XN-01 (fixture)',
          description: 'Chỉ định mẫu đang chờ kết quả cho HS-01',
          note: 'Dữ liệu giả lập kiểm thử UI',
          status: 'pending',
          result: null,
          createdAt: `${today}T08:20:00.000Z`,
        },
      ],
    });
    state.uas7Scores.push({
      id: 'uas-4',
      patientId: 'usr-bn-an',
      date: today,
      iss: 2,
      hss: 1,
      total: 3,
      note: 'Điểm mẫu hôm nay (4/7 ngày)',
    });
    state.lesionEpisodes.push({
      id: 'ep-hs01-1',
      patientId: 'usr-bn-an',
      recordId: 'HS-01',
      name: 'Đợt A (mẫu)',
      description: 'Đợt theo dõi mẫu gắn với HS-01',
      startedAt: today,
      context: 'Bối cảnh mẫu kiểm thử',
      locations: [
        {
          id: 'loc-hs01-1',
          bodyPart: 'Cẳng tay trái',
          description: 'Vị trí mẫu kiểm thử',
          photos: [
            {
              id: 'lp-hs01-1',
              imageId: 'img-seed-lesion',
              milestone: 'Ảnh mốc ban đầu',
              capturedAt: today,
              symptomScore: 2,
            },
          ],
        },
      ],
    });
    state.notifications.unshift({
      id: 'noti-hs01-lab',
      userId: 'usr-bn-an',
      type: 'Chỉ định xét nghiệm',
      preview: 'Bạn có thông báo mới',
      detail: 'Hồ sơ HS-01 có chỉ định xét nghiệm mới đang chờ kết quả (fixture).',
      recordId: 'HS-01',
      targetTab: 'orders',
      read: false,
      createdAt: `${today}T08:21:00.000Z`,
    });
  }

  return state;
}

export function createPrototypeServer() {
  let state = createInitialState('default');

  function sendJson(res, status, payload) {
    const body = JSON.stringify(payload);
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(body);
  }

  function ok(res, data = {}, message = 'Thành công') {
    sendJson(res, 200, { code: 1000, message, data });
  }

  function fail(res, code, message, data = null, httpStatus = 200) {
    sendJson(res, httpStatus, { code, message, data });
  }

  function parseBody(req) {
    return new Promise((resolve, reject) => {
      let raw = '';
      req.on('data', (chunk) => {
        raw += chunk;
        if (raw.length > 2 * 1024 * 1024) {
          reject(new Error('Payload too large'));
        }
      });
      req.on('end', () => {
        if (!raw) return resolve({});
        try {
          resolve(JSON.parse(raw));
        } catch {
          resolve({});
        }
      });
      req.on('error', reject);
    });
  }

  function getSessionUser(req) {
    const sid = req.headers['x-proto-session'];
    if (!sid) return null;
    const sess = state.sessions.get(sid);
    if (!sess) return null;
    const user = state.users.find((u) => u.id === sess.userId && !u.deleted && u.active);
    return user || null;
  }

  function sanitizeUser(u, includeFullPhone = false) {
    if (!u) return null;
    const branch = u.assignment?.branchId ? state.branches.find((b) => b.id === u.assignment.branchId) : null;
    const dept = u.assignment?.departmentId ? state.departments.find((d) => d.id === u.assignment.departmentId) : null;
    const room = u.assignment?.roomId ? state.rooms.find((r) => r.id === u.assignment.roomId) : null;
    return {
      id: u.id,
      name: u.name,
      shortLabel: u.shortLabel || u.name,
      phoneMasked: maskPhone(u.phone),
      ...(includeFullPhone ? { phone: u.phone } : {}),
      gender: u.gender,
      birthYear: u.birthYear,
      role: u.role,
      roleLabel: ROLE_LABELS[u.role] || u.role,
      active: u.active,
      assignment: u.assignment
        ? {
            branchId: u.assignment.branchId || '',
            branchName: branch?.name || '',
            departmentId: u.assignment.departmentId || '',
            departmentName: dept?.name || '',
            roomId: u.assignment.roomId || '',
            roomName: room?.name || '',
          }
        : null,
    };
  }

  function canAccessRecord(user, record) {
    if (!user || !record || record.deleted) return false;
    if (user.role === 'patient') {
      return record.patientId === user.id;
    }
    if (user.role === 'admin') {
      return true;
    }
    if (user.role === 'nurse') {
      // Branch scope enforcement: ĐD Linh (br-1) cannot access HS-06 (br-2)
      return !user.assignment?.branchId || record.branchId === user.assignment.branchId;
    }
    if (user.role === 'doctor') {
      // Assigned doctor or same branch
      if (record.assignedDoctorId === user.id) return true;
      return !user.assignment?.branchId || record.branchId === user.assignment.branchId;
    }
    return false;
  }

  function canAccessPatientTracking(user, patientId) {
    if (!user) return false;
    if (user.role === 'patient') return user.id === patientId;
    // Staff can access if they can access at least one record of that patient
    return state.records.some((r) => !r.deleted && r.patientId === patientId && canAccessRecord(user, r));
  }

  function formatRecordSummary(r) {
    const patient = state.users.find((u) => u.id === r.patientId);
    const doctor = r.assignedDoctorId ? state.users.find((u) => u.id === r.assignedDoctorId) : null;
    const branch = state.branches.find((b) => b.id === r.branchId);
    const dept = state.departments.find((d) => d.id === r.departmentId);
    const room = state.rooms.find((rm) => rm.id === r.roomId);
    return {
      id: r.id,
      patientId: r.patientId,
      patientName: patient?.name || 'Bệnh nhân mẫu',
      patientBirthYear: patient?.birthYear || 1994,
      patientPhoneMasked: maskPhone(patient?.phone || ''),
      templateCode: r.templateCode,
      templateName: r.templateName,
      status: r.status,
      statusLabel: STATUS_LABELS[r.status] || r.status,
      assignedDoctorId: r.assignedDoctorId,
      assignedDoctorName: doctor?.name || 'Chưa phân công',
      branchId: r.branchId,
      branchName: branch?.name || '',
      departmentName: dept?.name || '',
      roomName: room?.name || '',
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      guidance: r.guidance,
      cancelReason: r.cancelReason,
      hasPendingLab: r.labOrders.some((l) => l.status === 'pending'),
      labOrderCount: r.labOrders.length,
      hasPrescription: Boolean(r.prescription),
    };
  }

  function formatRecordDetail(r, user) {
    const summary = formatRecordSummary(r);
    const isAdminAuditOnly = user.role === 'admin';
    const allImagesMap = new Map(state.images.map((im) => [im.id, im]));
    const answers = isAdminAuditOnly
      ? []
      : r.answers.map((a) => ({
          ...a,
          images: (a.images || []).map((lnk) => {
            const img = allImagesMap.get(lnk.imageId);
            return {
              ...lnk,
              fileName: img?.fileName || 'anh-mau.png',
              description: img?.description || '',
              uploadedAt: img?.uploadedAt || '',
            };
          }),
        }));

    return {
      ...summary,
      isAdminAuditOnly,
      answers,
      prescription: isAdminAuditOnly ? null : r.prescription,
      labOrders: isAdminAuditOnly ? [] : r.labOrders,
      permissions: {
        canAccept: user.role === 'doctor' && r.status === 'pending',
        canEditAnswers:
          ['pending', 'in_progress'].includes(r.status) &&
          ((user.role === 'patient' && r.patientId === user.id) ||
            (user.role === 'doctor' && (!r.assignedDoctorId || r.assignedDoctorId === user.id))),
        canOrder: user.role === 'doctor' && r.status === 'in_progress' && r.assignedDoctorId === user.id,
        canComplete: user.role === 'doctor' && r.status === 'in_progress' && r.assignedDoctorId === user.id,
        canCancel:
          (user.role === 'patient' && r.patientId === user.id && r.status === 'pending') ||
          (user.role === 'doctor' && r.assignedDoctorId === user.id && r.status === 'in_progress') ||
          (user.role === 'admin' && ['pending', 'in_progress'].includes(r.status)),
        canAdminDelete: user.role === 'admin',
        canAttachImage:
          ['pending', 'in_progress'].includes(r.status) &&
          (user.role === 'patient' || user.role === 'doctor' || user.role === 'nurse'),
      },
    };
  }

  function pushNotification({ userId, type, detail, recordId, targetTab = 'overview' }) {
    state.notifications.unshift({
      id: `noti-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      userId,
      type,
      preview: 'Bạn có thông báo mới',
      detail,
      recordId,
      targetTab,
      read: false,
      createdAt: nowIso(),
    });
  }

  function buildWeekUas7(patientId, startDateStr) {
    const start = startDateStr || state.defaultWeekStart;
    const base = new Date(`${start}T12:00:00`);
    const days = [];
    let recordedCount = 0;
    let totalScore = 0;
    const scoreByDate = new Map(
      state.uas7Scores.filter((s) => s.patientId === patientId).map((s) => [s.date, s])
    );

    for (let i = 0; i < 7; i += 1) {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const iso = `${y}-${m}-${day}`;
      const found = scoreByDate.get(iso) || null;
      if (found) {
        recordedCount += 1;
        totalScore += found.total;
      }
      days.push({
        date: iso,
        recorded: Boolean(found),
        iss: found ? found.iss : null,
        hss: found ? found.hss : null,
        total: found ? found.total : null,
        note: found ? found.note : '',
      });
    }

    return {
      startDate: start,
      endDate: days[6].date,
      recordedDays: recordedCount,
      missingDays: 7 - recordedCount,
      totalScore,
      isCompleteWeek: recordedCount === 7,
      summaryBanner:
        recordedCount === 7
          ? `${totalScore} điểm · 7/7 ngày đã ghi`
          : `${totalScore} điểm · ${recordedCount}/7 ngày đã ghi · Tuần chưa đủ dữ liệu`,
      days,
    };
  }

  function serveStatic(req, res, pathname) {
    let relPath = pathname === '/' ? '/index.html' : pathname;
    const safePath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
    let filePath = path.join(PUBLIC_DIR, safePath);

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      // SPA History API fallback
      filePath = path.join(PUBLIC_DIR, 'index.html');
    }

    const ext = path.extname(filePath);
    const mime =
      {
        '.html': 'text/html; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.js': 'application/javascript; charset=utf-8',
        '.mjs': 'application/javascript; charset=utf-8',
        '.json': 'application/json; charset=utf-8',
        '.svg': 'image/svg+xml',
      }[ext] || 'application/octet-stream';

    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' });
    fs.createReadStream(filePath).pipe(res);
  }

  const server = http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
      const pathname = urlObj.pathname;
      const method = req.method;

      if (!pathname.startsWith('/api/proto')) {
        return serveStatic(req, res, pathname);
      }

      // ---- Prototype control endpoints (fixture reset & lab result injection) ----
      if (method === 'POST' && pathname === '/api/proto/reset') {
        const body = await parseBody(req);
        const preset = body.preset === 'hs01_in_progress' ? 'hs01_in_progress' : 'default';
        state = createInitialState(preset);
        return ok(res, { preset, today: state.today, defaultWeekStart: state.defaultWeekStart }, 'Đã đặt lại dữ liệu giả lập');
      }

      if (method === 'POST' && pathname === '/api/proto/fixtures/lab-result') {
        const body = await parseBody(req);
        const recordId = body.recordId || 'HS-01';
        const rec = state.records.find((r) => r.id === recordId && !r.deleted);
        if (!rec) return fail(res, 9992, `Chưa có hồ sơ ${recordId} để nạp kết quả mẫu`);
        const pendingOrders = rec.labOrders.filter((l) => l.status === 'pending');
        if (!pendingOrders.length) {
          return fail(res, 9994, `Hồ sơ ${recordId} không có chỉ định đang chờ kết quả`);
        }
        for (const order of pendingOrders) {
          order.status = 'completed';
          order.result = {
            value: body.value || '12.4',
            unit: body.unit || 'đơn vị mẫu',
            referenceRange: body.referenceRange || '5.0 – 15.0 (fixture)',
            note: body.note || 'Kết quả xét nghiệm giả lập (chỉ dùng kiểm thử giao diện)',
            reportedAt: nowIso(),
          };
        }
        rec.updatedAt = nowIso();
        pushNotification({
          userId: rec.patientId,
          type: 'Kết quả xét nghiệm',
          detail: `Hồ sơ ${rec.id} đã có kết quả xét nghiệm mẫu (fixture). Mở hồ sơ để xem chi tiết.`,
          recordId: rec.id,
          targetTab: 'orders',
        });
        return ok(res, { recordId: rec.id, updatedCount: pendingOrders.length, labOrders: rec.labOrders }, 'Đã nạp fixture kết quả xét nghiệm');
      }

      if (method === 'GET' && pathname === '/api/proto/meta') {
        return ok(res, {
          preset: state.preset,
          today: state.today,
          defaultWeekStart: state.defaultWeekStart,
          demoAccounts: state.users
            .filter((u) => ['usr-qt-mai', 'usr-dd-linh', 'usr-bs-minh', 'usr-bs-vy', 'usr-bn-an'].includes(u.id))
            .map((u) => ({
              id: u.id,
              name: u.shortLabel || u.name,
              fullName: u.name,
              role: u.role,
              roleLabel: ROLE_LABELS[u.role],
              phone: u.phone,
              passwordHint: 'demo',
            })),
        });
      }

      // ---- Auth endpoints ----
      if (method === 'POST' && pathname === '/api/proto/auth/login') {
        const body = await parseBody(req);
        const phone = String(body.phone || '').trim();
        const password = String(body.password || '');
        if (!phone || !password) {
          return fail(res, 1002, 'Vui lòng nhập đầy đủ số điện thoại và mật khẩu');
        }
        const user = state.users.find((u) => u.phone === phone && !u.deleted);
        if (!user || user.password !== password) {
          return fail(res, 1009, 'Số điện thoại hoặc mật khẩu mẫu không khớp');
        }
        if (!user.active) {
          return fail(res, 1009, 'Tài khoản này đã ngừng hoạt động');
        }
        const sid = `sid_${crypto.randomBytes(12).toString('hex')}`;
        state.sessions.set(sid, { userId: user.id, createdAt: nowIso() });
        return ok(res, { sessionId: sid, user: sanitizeUser(user, true) }, 'Đăng nhập thành công');
      }

      if (method === 'POST' && pathname === '/api/proto/auth/signup') {
        const body = await parseBody(req);
        const name = String(body.name || '').trim();
        const phone = String(body.phone || '').trim();
        const gender = String(body.gender || 'Nữ');
        const password = String(body.password || '');
        if (!name || !phone || !password) {
          return fail(res, 1002, 'Vui lòng nhập họ tên, số điện thoại và mật khẩu');
        }
        if (state.users.some((u) => u.phone === phone && !u.deleted)) {
          return fail(res, 9996, 'Số điện thoại này đã tồn tại trong danh sách mẫu');
        }
        const newUser = {
          id: `usr-bn-${Date.now()}`,
          name,
          shortLabel: name,
          phone,
          password,
          gender,
          birthYear: Number(body.birthYear) || 1995,
          role: 'patient',
          active: true,
          deleted: false,
          assignment: null,
        };
        state.users.push(newUser);
        return ok(res, { user: sanitizeUser(newUser, false) }, 'Đăng ký tài khoản bệnh nhân mẫu thành công');
      }

      if (method === 'POST' && pathname === '/api/proto/auth/forgot-password') {
        const body = await parseBody(req);
        const phone = String(body.phone || '').trim();
        if (!phone) return fail(res, 1002, 'Vui lòng nhập số điện thoại');
        const user = state.users.find((u) => u.phone === phone && !u.deleted);
        if (!user) return fail(res, 9992, 'Không tìm thấy số điện thoại trong dữ liệu mẫu');
        state.otpStore[phone] = { code: '123456', used: false };
        return ok(res, { phone, otpHint: '123456 (mã 000000 mô phỏng hết hạn)' }, 'Đã gửi mã OTP giả lập');
      }

      if (method === 'POST' && pathname === '/api/proto/auth/reset-password') {
        const body = await parseBody(req);
        const phone = String(body.phone || '').trim();
        const otp = String(body.otp || '').trim();
        const newPassword = String(body.newPassword || '');
        if (!phone || !otp || !newPassword) {
          return fail(res, 1002, 'Vui lòng nhập đủ OTP và mật khẩu mới');
        }
        const entry = state.otpStore[phone];
        if (otp === '000000' || !entry || entry.used || entry.code !== otp) {
          return fail(res, 9993, 'Mã OTP không hợp lệ, đã dùng hoặc đã hết hạn (9993)');
        }
        const user = state.users.find((u) => u.phone === phone && !u.deleted);
        if (!user) return fail(res, 9992, 'Tài khoản không còn khả dụng');
        user.password = newPassword;
        entry.used = true;
        return ok(res, { phone }, 'Đặt lại mật khẩu thành công');
      }

      if (method === 'POST' && pathname === '/api/proto/auth/logout') {
        const sid = req.headers['x-proto-session'];
        if (sid) state.sessions.delete(sid);
        return ok(res, {}, 'Đã đăng xuất');
      }

      // ---- Authenticated routes ----
      const currentUser = getSessionUser(req);
      if (!currentUser) {
        return fail(res, 1009, 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn', null, 401);
      }

      if (method === 'GET' && pathname === '/api/proto/me') {
        const unreadCount = state.notifications.filter((n) => n.userId === currentUser.id && !n.read).length;
        return ok(res, {
          user: sanitizeUser(currentUser, true),
          unreadCount,
          today: state.today,
          defaultWeekStart: state.defaultWeekStart,
        });
      }

      if (method === 'PUT' && pathname === '/api/proto/profile') {
        const body = await parseBody(req);
        const name = String(body.name || '').trim();
        if (!name) return fail(res, 1002, 'Họ tên không được để trống');
        currentUser.name = name;
        if (body.gender) currentUser.gender = body.gender;
        if (body.birthYear) currentUser.birthYear = Number(body.birthYear);
        return ok(res, { user: sanitizeUser(currentUser, true) }, 'Đã cập nhật hồ sơ cá nhân');
      }

      if (method === 'POST' && pathname === '/api/proto/profile/change-password') {
        const body = await parseBody(req);
        if (body.oldPassword !== currentUser.password) {
          return fail(res, 1004, 'Mật khẩu hiện tại không đúng');
        }
        if (!body.newPassword || body.newPassword.length < 4) {
          return fail(res, 1002, 'Mật khẩu mới cần tối thiểu 4 ký tự');
        }
        currentUser.password = body.newPassword;
        return ok(res, {}, 'Đã đổi mật khẩu thành công');
      }

      // ---- Image content endpoint (auth + scope checked!) ----
      if (method === 'GET' && pathname.startsWith('/api/proto/images/')) {
        const imageId = pathname.split('/').pop();
        const img = state.images.find((i) => i.id === imageId);
        if (!img) return fail(res, 9992, 'Không tìm thấy ảnh', null, 404);
        const allowed =
          currentUser.role === 'admin' ||
          img.ownerUserId === currentUser.id ||
          (currentUser.role !== 'patient' &&
            (!currentUser.assignment?.branchId || img.branchId === currentUser.assignment.branchId));
        if (!allowed) {
          return fail(res, 1009, 'Không có quyền xem tệp ảnh ngoài phạm vi', null, 403);
        }
        const safeLabel = String(img.label || img.fileName).replace(/[<>&"]/g, '');
        const safeDesc = String(img.description || 'Fixture image').replace(/[<>&"]/g, '');
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420" viewBox="0 0 640 420">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${img.accent || '#0284c7'}" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="#0f172a" stop-opacity="0.06"/>
    </linearGradient>
  </defs>
  <rect width="640" height="420" rx="16" fill="#f8fafc"/>
  <rect x="20" y="20" width="600" height="380" rx="14" fill="url(#g)" stroke="${img.accent || '#0284c7'}" stroke-width="3"/>
  <circle cx="320" cy="170" r="64" fill="${img.accent || '#0284c7'}" fill-opacity="0.22" stroke="${img.accent || '#0284c7'}" stroke-width="2" stroke-dasharray="6 4"/>
  <text x="320" y="176" text-anchor="middle" font-family="sans-serif" font-size="18" font-weight="700" fill="#0f172a">${safeLabel}</text>
  <text x="320" y="275" text-anchor="middle" font-family="sans-serif" font-size="15" fill="#334155">${safeDesc}</text>
  <text x="320" y="315" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#64748b">ID: ${img.id} · Dữ liệu ảnh giả lập kiểm thử prototype</text>
</svg>`;
        res.writeHead(200, {
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(svg);
        return;
      }

      // ---- Facilities (Branches -> Departments -> Rooms) ----
      if (method === 'GET' && pathname === '/api/proto/facilities') {
        return ok(res, {
          branches: state.branches,
          departments: state.departments,
          rooms: state.rooms,
        });
      }

      if (method === 'POST' && pathname === '/api/proto/branches') {
        if (currentUser.role !== 'admin') return fail(res, 1009, 'Chỉ Quản trị mới được thêm chi nhánh');
        const body = await parseBody(req);
        if (!body.name?.trim()) return fail(res, 1002, 'Vui lòng nhập tên chi nhánh');
        const br = {
          id: `br-${Date.now()}`,
          name: body.name.trim(),
          phone: String(body.phone || '').trim(),
          address: String(body.address || '').trim(),
        };
        state.branches.push(br);
        return ok(res, { branch: br }, 'Đã thêm chi nhánh');
      }

      if (method === 'PUT' && pathname.startsWith('/api/proto/branches/')) {
        if (currentUser.role !== 'admin') return fail(res, 1009, 'Chỉ Quản trị mới được sửa chi nhánh');
        const id = pathname.split('/').pop();
        const br = state.branches.find((b) => b.id === id);
        if (!br) return fail(res, 9992, 'Không tìm thấy chi nhánh');
        const body = await parseBody(req);
        if (!body.name?.trim()) return fail(res, 1002, 'Tên chi nhánh không được trống');
        br.name = body.name.trim();
        br.phone = String(body.phone || '').trim();
        br.address = String(body.address || '').trim();
        return ok(res, { branch: br }, 'Đã cập nhật chi nhánh');
      }

      if (method === 'DELETE' && pathname.startsWith('/api/proto/branches/')) {
        if (currentUser.role !== 'admin') return fail(res, 1009, 'Chỉ Quản trị mới được xóa chi nhánh');
        const id = pathname.split('/').pop();
        if (state.departments.some((d) => d.branchId === id)) {
          return fail(res, 1010, 'Không thể xóa chi nhánh vì còn khoa phụ thuộc');
        }
        if (state.users.some((u) => !u.deleted && u.assignment?.branchId === id)) {
          return fail(res, 1010, 'Không thể xóa chi nhánh vì còn nhân viên được phân công');
        }
        state.branches = state.branches.filter((b) => b.id !== id);
        return ok(res, {}, 'Đã xóa chi nhánh');
      }

      if (method === 'POST' && pathname === '/api/proto/departments') {
        if (currentUser.role !== 'admin') return fail(res, 1009, 'Chỉ Quản trị mới được thêm khoa');
        const body = await parseBody(req);
        if (!body.name?.trim() || !body.branchId) return fail(res, 1002, 'Vui lòng chọn chi nhánh và nhập tên khoa');
        const dep = {
          id: `dep-${Date.now()}`,
          branchId: body.branchId,
          name: body.name.trim(),
          description: String(body.description || '').trim(),
        };
        state.departments.push(dep);
        return ok(res, { department: dep }, 'Đã thêm khoa');
      }

      if (method === 'PUT' && pathname.startsWith('/api/proto/departments/')) {
        if (currentUser.role !== 'admin') return fail(res, 1009, 'Chỉ Quản trị mới được sửa khoa');
        const id = pathname.split('/').pop();
        const dep = state.departments.find((d) => d.id === id);
        if (!dep) return fail(res, 9992, 'Không tìm thấy khoa');
        const body = await parseBody(req);
        if (!body.name?.trim()) return fail(res, 1002, 'Tên khoa không được trống');
        dep.name = body.name.trim();
        dep.description = String(body.description || '').trim();
        return ok(res, { department: dep }, 'Đã cập nhật khoa');
      }

      if (method === 'DELETE' && pathname.startsWith('/api/proto/departments/')) {
        if (currentUser.role !== 'admin') return fail(res, 1009, 'Chỉ Quản trị mới được xóa khoa');
        const id = pathname.split('/').pop();
        if (state.rooms.some((r) => r.departmentId === id)) {
          return fail(res, 1010, 'Không thể xóa khoa vì còn phòng phụ thuộc');
        }
        state.departments = state.departments.filter((d) => d.id !== id);
        return ok(res, {}, 'Đã xóa khoa');
      }

      if (method === 'POST' && pathname === '/api/proto/rooms') {
        if (currentUser.role !== 'admin') return fail(res, 1009, 'Chỉ Quản trị mới được thêm phòng');
        const body = await parseBody(req);
        if (!body.name?.trim() || !body.departmentId) return fail(res, 1002, 'Vui lòng chọn khoa và nhập tên phòng');
        const rm = {
          id: `rm-${Date.now()}`,
          departmentId: body.departmentId,
          name: body.name.trim(),
          description: String(body.description || '').trim(),
        };
        state.rooms.push(rm);
        return ok(res, { room: rm }, 'Đã thêm phòng');
      }

      if (method === 'PUT' && pathname.startsWith('/api/proto/rooms/')) {
        if (currentUser.role !== 'admin') return fail(res, 1009, 'Chỉ Quản trị mới được sửa phòng');
        const id = pathname.split('/').pop();
        const rm = state.rooms.find((r) => r.id === id);
        if (!rm) return fail(res, 9992, 'Không tìm thấy phòng');
        const body = await parseBody(req);
        if (!body.name?.trim()) return fail(res, 1002, 'Tên phòng không được trống');
        rm.name = body.name.trim();
        rm.description = String(body.description || '').trim();
        return ok(res, { room: rm }, 'Đã cập nhật phòng');
      }

      if (method === 'DELETE' && pathname.startsWith('/api/proto/rooms/')) {
        if (currentUser.role !== 'admin') return fail(res, 1009, 'Chỉ Quản trị mới được xóa phòng');
        const id = pathname.split('/').pop();
        if (state.users.some((u) => !u.deleted && u.assignment?.roomId === id)) {
          return fail(res, 1010, 'Không thể xóa phòng vì còn nhân viên được phân công');
        }
        state.rooms = state.rooms.filter((r) => r.id !== id);
        return ok(res, {}, 'Đã xóa phòng');
      }

      // ---- Admin Users & Staff Assignment ----
      if (method === 'GET' && pathname === '/api/proto/admin/users') {
        if (currentUser.role !== 'admin') return fail(res, 1009, 'Không có quyền quản trị tài khoản');
        const role = urlObj.searchParams.get('role') || 'all';
        const page = Math.max(1, Number(urlObj.searchParams.get('page')) || 1);
        const limit = Math.max(1, Number(urlObj.searchParams.get('limit')) || 5);
        let list = state.users.filter((u) => !u.deleted);
        if (role && role !== 'all') {
          list = list.filter((u) => u.role === role);
        }
        const total = list.length;
        const totalPages = Math.max(1, Math.ceil(total / limit));
        const safePage = Math.min(page, totalPages);
        const items = list.slice((safePage - 1) * limit, safePage * limit).map((u) => sanitizeUser(u, false));
        return ok(res, { items, page: safePage, limit, total, totalPages });
      }

      if (method === 'GET' && /^\/api\/proto\/admin\/users\/[^/]+$/.test(pathname)) {
        if (currentUser.role !== 'admin') return fail(res, 1009, 'Không có quyền xem chi tiết tài khoản');
        const id = pathname.split('/').pop();
        const u = state.users.find((x) => x.id === id && !x.deleted);
        if (!u) return fail(res, 9992, 'Không tìm thấy tài khoản');
        return ok(res, { user: sanitizeUser(u, true) });
      }

      if (method === 'POST' && pathname === '/api/proto/admin/staff') {
        if (currentUser.role !== 'admin') return fail(res, 1009, 'Không có quyền thêm nhân viên');
        const body = await parseBody(req);
        const name = String(body.name || '').trim();
        const phone = String(body.phone || '').trim();
        const role = body.role;
        const password = String(body.password || 'demo');
        if (!name || !phone || !['doctor', 'nurse'].includes(role) || !body.branchId || !body.departmentId) {
          return fail(res, 1002, 'Vui lòng nhập họ tên, điện thoại, vai trò và chọn Chi nhánh → Khoa');
        }
        if (state.users.some((u) => u.phone === phone && !u.deleted)) {
          return fail(res, 9996, 'Số điện thoại đã được sử dụng');
        }
        const dep = state.departments.find((d) => d.id === body.departmentId && d.branchId === body.branchId);
        if (!dep) return fail(res, 1004, 'Khoa không thuộc chi nhánh đã chọn');
        if (body.roomId) {
          const rm = state.rooms.find((r) => r.id === body.roomId && r.departmentId === body.departmentId);
          if (!rm) return fail(res, 1004, 'Phòng không thuộc khoa đã chọn');
        }
        const staff = {
          id: `usr-${role}-${Date.now()}`,
          name,
          shortLabel: name,
          phone,
          password,
          gender: body.gender || 'Nữ',
          birthYear: Number(body.birthYear) || 1990,
          role,
          active: true,
          deleted: false,
          assignment: {
            branchId: body.branchId,
            departmentId: body.departmentId,
            roomId: body.roomId || null,
          },
        };
        state.users.push(staff);
        return ok(res, { user: sanitizeUser(staff, true) }, 'Đã thêm nhân viên và lưu phân công');
      }

      if (method === 'PUT' && /^\/api\/proto\/admin\/users\/[^/]+\/assign$/.test(pathname)) {
        if (currentUser.role !== 'admin') return fail(res, 1009, 'Không có quyền phân công');
        const id = pathname.split('/')[5];
        const u = state.users.find((x) => x.id === id && !x.deleted);
        if (!u) return fail(res, 9992, 'Không tìm thấy tài khoản');
        const body = await parseBody(req);
        if (!body.branchId || !body.departmentId) {
          return fail(res, 1002, 'Vui lòng chọn Chi nhánh và Khoa');
        }
        const dep = state.departments.find((d) => d.id === body.departmentId && d.branchId === body.branchId);
        if (!dep) return fail(res, 1004, 'Khoa không khớp chi nhánh');
        if (body.roomId) {
          const rm = state.rooms.find((r) => r.id === body.roomId && r.departmentId === body.departmentId);
          if (!rm) return fail(res, 1004, 'Phòng không khớp khoa');
        }
        u.assignment = {
          branchId: body.branchId,
          departmentId: body.departmentId,
          roomId: body.roomId || null,
        };
        return ok(res, { user: sanitizeUser(u, true) }, 'Đã cập nhật phân công cơ sở');
      }

      if (method === 'PUT' && /^\/api\/proto\/admin\/users\/[^/]+$/.test(pathname)) {
        if (currentUser.role !== 'admin') return fail(res, 1009, 'Không có quyền sửa tài khoản');
        const id = pathname.split('/').pop();
        const u = state.users.find((x) => x.id === id && !x.deleted);
        if (!u) return fail(res, 9992, 'Không tìm thấy tài khoản');
        const body = await parseBody(req);
        if (u.id === currentUser.id && (body.active === false || (body.role && body.role !== 'admin'))) {
          return fail(res, 1010, 'Không thể tự ngừng hoạt động hoặc hạ quyền tài khoản Quản trị đang dùng');
        }
        if (body.name?.trim()) u.name = body.name.trim();
        if (typeof body.active === 'boolean') u.active = body.active;
        if (body.role && ROLE_LABELS[body.role]) u.role = body.role;
        return ok(res, { user: sanitizeUser(u, true) }, 'Đã cập nhật tài khoản');
      }

      if (method === 'DELETE' && /^\/api\/proto\/admin\/users\/[^/]+$/.test(pathname)) {
        if (currentUser.role !== 'admin') return fail(res, 1009, 'Không có quyền xóa tài khoản');
        const id = pathname.split('/').pop();
        if (id === currentUser.id) return fail(res, 1010, 'Không thể tự xóa tài khoản đang đăng nhập');
        const u = state.users.find((x) => x.id === id && !x.deleted);
        if (!u) return fail(res, 9992, 'Không tìm thấy tài khoản');
        u.deleted = true;
        return ok(res, {}, 'Đã xóa mềm tài khoản');
      }

      // ---- Roles & Permissions ----
      if (method === 'GET' && pathname === '/api/proto/admin/roles') {
        if (currentUser.role !== 'admin') return fail(res, 1009, 'Không có quyền xem vai trò & quyền');
        return ok(res, {
          roles: state.roles,
          permissions: state.permissions,
          rolePermissions: state.rolePermissions,
        });
      }

      if (method === 'POST' && pathname === '/api/proto/admin/role-permissions') {
        if (currentUser.role !== 'admin') return fail(res, 1009, 'Không có quyền cấp quyền');
        const body = await parseBody(req);
        const list = state.rolePermissions[body.roleId];
        if (!list) return fail(res, 9992, 'Vai trò không tồn tại');
        if (!list.includes(body.permissionId)) list.push(body.permissionId);
        return ok(res, { rolePermissions: state.rolePermissions }, 'Đã cấp quyền cho vai trò');
      }

      if (method === 'DELETE' && pathname === '/api/proto/admin/role-permissions') {
        if (currentUser.role !== 'admin') return fail(res, 1009, 'Không có quyền thu hồi quyền');
        const body = await parseBody(req);
        const list = state.rolePermissions[body.roleId];
        if (!list) return fail(res, 9992, 'Vai trò không tồn tại');
        state.rolePermissions[body.roleId] = list.filter((p) => p !== body.permissionId);
        return ok(res, { rolePermissions: state.rolePermissions }, 'Đã thu hồi quyền khỏi vai trò');
      }

      // ---- Templates & Screening Rules Fixture ----
      if (method === 'GET' && pathname === '/api/proto/templates') {
        const page = Math.max(1, Number(urlObj.searchParams.get('page')) || 1);
        const limit = Math.max(1, Number(urlObj.searchParams.get('limit')) || 5);
        const total = state.templates.length;
        const totalPages = Math.max(1, Math.ceil(total / limit));
        const safePage = Math.min(page, totalPages);
        const items = state.templates.slice((safePage - 1) * limit, safePage * limit).map((t) => ({
          code: t.code,
          name: t.name,
          description: t.description,
          version: t.version,
          recordType: t.recordType,
          active: t.active,
          used: t.used,
          sectionCount: t.sections.length,
        }));
        return ok(res, { items, page: safePage, limit, total, totalPages });
      }

      if (method === 'GET' && /^\/api\/proto\/templates\/[^/]+$/.test(pathname)) {
        const code = decodeURIComponent(pathname.split('/').pop());
        const tpl = state.templates.find((t) => t.code === code);
        if (!tpl) return fail(res, 9992, 'Không tìm thấy mẫu phiếu');
        return ok(res, {
          template: tpl,
          screeningQuestions: state.screeningQuestions,
          screeningRules: state.screeningRules,
        });
      }

      if (method === 'PUT' && /^\/api\/proto\/templates\/[^/]+$/.test(pathname)) {
        if (currentUser.role !== 'admin') return fail(res, 1009, 'Chỉ Quản trị mới được sửa mẫu phiếu');
        const code = decodeURIComponent(pathname.split('/').pop());
        const tpl = state.templates.find((t) => t.code === code);
        if (!tpl) return fail(res, 9992, 'Không tìm thấy mẫu phiếu');
        const body = await parseBody(req);
        if (body.structureChange && tpl.used) {
          return fail(res, 1010, 'Mẫu phiếu đã có hồ sơ sử dụng (1010). Vui lòng dùng "Sao chép thành mã mới" để đổi cấu trúc.');
        }
        if (body.name?.trim()) tpl.name = body.name.trim();
        if (typeof body.description === 'string') tpl.description = body.description.trim();
        if (typeof body.active === 'boolean') tpl.active = body.active;
        if (body.sections && !tpl.used) tpl.sections = body.sections;
        return ok(res, { template: tpl }, 'Đã lưu mẫu phiếu');
      }

      if (method === 'DELETE' && /^\/api\/proto\/templates\/[^/]+$/.test(pathname)) {
        if (currentUser.role !== 'admin') return fail(res, 1009, 'Chỉ Quản trị mới được xóa mẫu phiếu');
        const code = decodeURIComponent(pathname.split('/').pop());
        const tpl = state.templates.find((t) => t.code === code);
        if (!tpl) return fail(res, 9992, 'Không tìm thấy mẫu phiếu');
        if (tpl.used) {
          return fail(res, 1010, 'Mẫu phiếu đã được sử dụng trong hồ sơ khám (1010), không thể xóa.');
        }
        state.templates = state.templates.filter((t) => t.code !== code);
        return ok(res, {}, 'Đã xóa mẫu phiếu');
      }

      if (method === 'POST' && /^\/api\/proto\/templates\/[^/]+\/copy$/.test(pathname)) {
        if (currentUser.role !== 'admin') return fail(res, 1009, 'Chỉ Quản trị mới được sao chép mẫu');
        const code = decodeURIComponent(pathname.split('/')[4]);
        const src = state.templates.find((t) => t.code === code);
        if (!src) return fail(res, 9992, 'Không tìm thấy mẫu nguồn');
        const body = await parseBody(req);
        const newCode = String(body.newCode || '').trim().toUpperCase();
        if (!newCode) return fail(res, 1002, 'Vui lòng nhập mã mẫu mới');
        if (state.templates.some((t) => t.code === newCode)) {
          return fail(res, 9996, 'Mã mẫu mới đã tồn tại');
        }
        const idMap = new Map();
        const clonedSections = src.sections.map((sec, sIdx) => ({
          ...sec,
          id: `${newCode.toLowerCase()}-sec-${sIdx + 1}`,
          questions: sec.questions.map((q, qIdx) => {
            const newId = `${newCode.toLowerCase()}-q-${sIdx + 1}-${qIdx + 1}`;
            idMap.set(q.id, newId);
            return { ...q, id: newId, code: `${newCode}_Q${sIdx + 1}_${qIdx + 1}`, options: [...(q.options || [])] };
          }),
        }));
        for (const sec of clonedSections) {
          for (const q of sec.questions) {
            if (q.parentQuestionId && idMap.has(q.parentQuestionId)) {
              q.parentQuestionId = idMap.get(q.parentQuestionId);
            }
          }
        }
        const copy = {
          code: newCode,
          name: body.newName?.trim() || `${src.name} (Bản sao)`,
          description: src.description,
          version: '1.1',
          recordType: src.recordType,
          active: true,
          used: false,
          sections: clonedSections,
        };
        state.templates.push(copy);
        return ok(res, { template: copy }, `Đã sao chép thành mã mới ${newCode}`);
      }

      if (method === 'PUT' && pathname === '/api/proto/screening-rules') {
        if (currentUser.role !== 'admin') return fail(res, 1009, 'Chỉ Quản trị mới được cập nhật quy tắc sàng lọc giả lập');
        const body = await parseBody(req);
        const rule = state.screeningRules.find((r) => r.id === body.ruleId) || state.screeningRules[0];
        if (!rule) return fail(res, 9992, 'Không tìm thấy quy tắc');
        if (body.templateCode) {
          const tpl = state.templates.find((t) => t.code === body.templateCode && t.active);
          if (!tpl) return fail(res, 1004, 'Mẫu đích không tồn tại hoặc chưa hoạt động');
          rule.templateCode = tpl.code;
        }
        if (typeof body.guidance === 'string' && body.guidance.trim()) {
          rule.guidance = body.guidance.trim();
        }
        rule.active = true;
        return ok(res, { screeningRules: state.screeningRules }, 'Đã lưu quy tắc sàng lọc giả lập');
      }

      // ---- Screening & Intake ----
      if (method === 'GET' && pathname === '/api/proto/screening/questions') {
        return ok(res, { questions: state.screeningQuestions });
      }

      if (method === 'POST' && pathname === '/api/proto/screening/classify') {
        const body = await parseBody(req);
        const answers = body.answers || {};
        if (!answers.sq_group || !answers.sq_recent) {
          return fail(res, 1002, 'Vui lòng chọn đủ các câu hỏi sàng lọc');
        }
        const rule = state.screeningRules.find(
          (r) => r.active && answers[r.matchQuestionId] === r.matchValue
        );
        if (!rule) {
          return fail(res, 9994, 'Không có quy tắc sàng lọc phù hợp với lựa chọn hiện tại');
        }
        const tpl = state.templates.find((t) => t.code === rule.templateCode && t.active);
        if (!tpl) {
          return fail(res, 9992, 'Mẫu phiếu gắn với quy tắc hiện không hoạt động');
        }
        return ok(res, {
          templateCode: tpl.code,
          templateName: tpl.name,
          guidance: rule.guidance,
          template: tpl,
        });
      }

      // ---- Records: Create, Queue, Patient History, Detail, Actions ----
      if (method === 'POST' && pathname === '/api/proto/records') {
        const body = await parseBody(req);
        const tpl = state.templates.find((t) => t.code === body.templateCode && t.active);
        if (!tpl) return fail(res, 9992, 'Mẫu phiếu không khả dụng');

        let patientId = currentUser.id;
        if (currentUser.role !== 'patient') {
          if (!body.patientId) return fail(res, 1002, 'Thiếu mã bệnh nhân');
          patientId = body.patientId;
        }

        const recordId = state.nextHs01Available ? 'HS-01' : `HS-${String(state.recordSeq++).padStart(2, '0')}`;
        if (recordId === 'HS-01') state.nextHs01Available = false;

        const isDoctorCreated = currentUser.role === 'doctor';
        const answersInput = Array.isArray(body.answers) ? body.answers : [];
        const answers = answersInput.map((a, idx) => ({
          id: `ans-${recordId.toLowerCase()}-${idx + 1}`,
          sectionId: a.sectionId,
          sectionTitle: a.sectionTitle,
          questionId: a.questionId,
          questionLabel: a.questionLabel,
          value: a.value,
          images: [],
        }));

        const rec = {
          id: recordId,
          patientId,
          branchId: 'br-1',
          departmentId: 'dep-1',
          roomId: 'rm-1',
          templateCode: tpl.code,
          templateName: tpl.name,
          status: isDoctorCreated ? 'in_progress' : 'pending',
          assignedDoctorId: isDoctorCreated ? currentUser.id : null,
          createdAt: nowIso(),
          updatedAt: nowIso(),
          guidance: '',
          cancelReason: '',
          deleted: false,
          answers,
          prescription: null,
          labOrders: [],
        };
        tpl.used = true;
        state.records.unshift(rec);

        return ok(
          res,
          { record: formatRecordDetail(rec, currentUser) },
          `Đã tạo hồ sơ ${recordId} (${STATUS_LABELS[rec.status]})`
        );
      }

      if (method === 'GET' && pathname === '/api/proto/records/my') {
        const page = Math.max(1, Number(urlObj.searchParams.get('page')) || 1);
        const limit = Math.max(1, Number(urlObj.searchParams.get('limit')) || 5);
        const list = state.records
          .filter((r) => !r.deleted && r.patientId === currentUser.id && r.status !== 'cancelled')
          .map(formatRecordSummary);
        const total = list.length;
        const totalPages = Math.max(1, Math.ceil(total / limit));
        const safePage = Math.min(page, totalPages);
        return ok(res, {
          items: list.slice((safePage - 1) * limit, safePage * limit),
          page: safePage,
          limit,
          total,
          totalPages,
        });
      }

      if (method === 'GET' && pathname === '/api/proto/records/queue') {
        if (currentUser.role === 'patient') return fail(res, 1009, 'Bệnh nhân không truy cập hàng đợi nhân viên');
        const status = urlObj.searchParams.get('status') || 'active';
        const patientId = urlObj.searchParams.get('patient_id') || '';
        const page = Math.max(1, Number(urlObj.searchParams.get('page')) || 1);
        const limit = Math.max(1, Number(urlObj.searchParams.get('limit')) || 4);

        let list = state.records.filter((r) => !r.deleted && canAccessRecord(currentUser, r));
        if (status === 'active') {
          list = list.filter((r) => r.status !== 'cancelled');
        } else if (status !== 'all') {
          list = list.filter((r) => r.status === status);
        }
        if (patientId) {
          list = list.filter((r) => r.patientId === patientId);
        }
        const total = list.length;
        const totalPages = Math.max(1, Math.ceil(total / limit));
        const safePage = Math.min(page, totalPages);
        return ok(res, {
          items: list.slice((safePage - 1) * limit, safePage * limit).map(formatRecordSummary),
          page: safePage,
          limit,
          total,
          totalPages,
        });
      }

      if (method === 'GET' && /^\/api\/proto\/records\/patient\/[^/]+$/.test(pathname)) {
        const patientId = pathname.split('/').pop();
        if (currentUser.role === 'patient' && currentUser.id !== patientId) {
          return fail(res, 1009, 'Không có quyền xem lịch sử của bệnh nhân khác');
        }
        const patient = state.users.find((u) => u.id === patientId && u.role === 'patient' && !u.deleted);
        if (!patient) return fail(res, 9992, 'Không tìm thấy bệnh nhân');
        const list = state.records
          .filter((r) => !r.deleted && r.patientId === patientId && r.status !== 'cancelled' && canAccessRecord(currentUser, r))
          .map(formatRecordSummary);
        return ok(res, {
          patient: sanitizeUser(patient, currentUser.role !== 'patient'),
          items: list,
        });
      }

      // ---- Doctor Patient Search & Create (Simulated per spec) ----
      if (method === 'POST' && pathname === '/api/proto/doctor/patients/search') {
        if (currentUser.role !== 'doctor') return fail(res, 1009, 'Chức năng Tìm bệnh nhân chỉ dành cho Bác sĩ');
        const body = await parseBody(req);
        const keyword = String(body.keyword || '').trim().toLowerCase();
        const gender = String(body.gender || '').trim();
        const minYear = body.minYear ? Number(body.minYear) : null;
        const maxYear = body.maxYear ? Number(body.maxYear) : null;
        const page = Math.max(1, Number(body.page) || 1);
        const limit = Math.max(1, Number(body.limit) || 4);

        if (minYear && maxYear && minYear > maxYear) {
          return fail(res, 1004, 'Năm sinh bắt đầu không được lớn hơn năm sinh kết thúc');
        }

        let list = state.users.filter((u) => u.role === 'patient' && !u.deleted);
        if (keyword) {
          list = list.filter(
            (u) => u.name.toLowerCase().includes(keyword) || u.phone.toLowerCase().includes(keyword)
          );
        }
        if (gender && gender !== 'all') {
          list = list.filter((u) => u.gender === gender);
        }
        if (minYear && !maxYear) {
          list = list.filter((u) => u.birthYear === minYear);
        } else if (minYear && maxYear) {
          list = list.filter((u) => u.birthYear >= minYear && u.birthYear <= maxYear);
        }

        const total = list.length;
        const totalPages = Math.max(1, Math.ceil(total / limit));
        const safePage = Math.min(page, totalPages);
        return ok(res, {
          items: list.slice((safePage - 1) * limit, safePage * limit).map((u) => sanitizeUser(u, false)),
          page: safePage,
          limit,
          total,
          totalPages,
        });
      }

      if (method === 'POST' && pathname === '/api/proto/doctor/patients') {
        if (currentUser.role !== 'doctor') return fail(res, 1009, 'Chỉ Bác sĩ được tạo bệnh nhân mẫu trong luồng này');
        const body = await parseBody(req);
        const name = String(body.name || '').trim();
        const phone = String(body.phone || '').trim();
        const gender = String(body.gender || 'Nữ');
        const birthYear = Number(body.birthYear) || 1995;
        if (!name || !phone) return fail(res, 1002, 'Vui lòng nhập họ tên và số điện thoại');
        if (state.users.some((u) => u.phone === phone && !u.deleted)) {
          return fail(res, 9996, 'Số điện thoại đã trùng với một bệnh nhân hiện có (9996). Quay lại kết quả tìm kiếm để đối chiếu.');
        }
        const pat = {
          id: `usr-bn-new-${Date.now()}`,
          name,
          shortLabel: name,
          phone,
          password: 'demo',
          gender,
          birthYear,
          role: 'patient',
          active: true,
          deleted: false,
          assignment: null,
        };
        state.users.push(pat);
        return ok(res, { patient: sanitizeUser(pat, false) }, 'Đã tạo hồ sơ bệnh nhân mẫu');
      }

      // ---- Single Record Detail & Actions ----
      if (method === 'GET' && /^\/api\/proto\/records\/[^/]+$/.test(pathname)) {
        const recordId = decodeURIComponent(pathname.split('/').pop());
        const rec = state.records.find((r) => r.id === recordId && !r.deleted);
        if (!rec) return fail(res, 9992, `Hồ sơ ${recordId} không tồn tại hoặc đã bị xóa`);
        if (!canAccessRecord(currentUser, rec)) {
          return fail(res, 1009, `Bạn không có quyền truy cập hồ sơ ${recordId} (ngoài phạm vi được phép)`);
        }
        return ok(res, { record: formatRecordDetail(rec, currentUser) });
      }

      if (method === 'POST' && /^\/api\/proto\/records\/[^/]+\/accept$/.test(pathname)) {
        if (currentUser.role !== 'doctor') return fail(res, 1009, 'Chỉ Bác sĩ mới có thể tiếp nhận hồ sơ');
        const recordId = decodeURIComponent(pathname.split('/')[4]);
        const rec = state.records.find((r) => r.id === recordId && !r.deleted);
        if (!rec || !canAccessRecord(currentUser, rec)) return fail(res, 1009, 'Không có quyền truy cập hồ sơ');
        if (rec.status !== 'pending') {
          const assignedDoc = state.users.find((u) => u.id === rec.assignedDoctorId);
          return fail(
            res,
            1010,
            `Hồ sơ ${rec.id} đã được ${assignedDoc?.name || 'bác sĩ khác'} tiếp nhận (${STATUS_LABELS[rec.status]}). Đã tải lại trạng thái mới nhất.`,
            { record: formatRecordDetail(rec, currentUser) }
          );
        }
        rec.status = 'in_progress';
        rec.assignedDoctorId = currentUser.id;
        rec.updatedAt = nowIso();
        pushNotification({
          userId: rec.patientId,
          type: 'Tiếp nhận khám',
          detail: `Hồ sơ ${rec.id} đã được ${currentUser.name} tiếp nhận (Đang khám). Bạn có thể ghi theo dõi UAS7 và tổn thương.`,
          recordId: rec.id,
          targetTab: 'overview',
        });
        return ok(res, { record: formatRecordDetail(rec, currentUser) }, `Đã tiếp nhận hồ sơ ${rec.id}`);
      }

      if (method === 'PUT' && /^\/api\/proto\/records\/[^/]+\/answers$/.test(pathname)) {
        const recordId = decodeURIComponent(pathname.split('/')[4]);
        const rec = state.records.find((r) => r.id === recordId && !r.deleted);
        if (!rec || !canAccessRecord(currentUser, rec)) return fail(res, 1009, 'Không có quyền sửa câu trả lời');
        const detail = formatRecordDetail(rec, currentUser);
        if (!detail.permissions.canEditAnswers) {
          return fail(res, 1010, 'Hồ sơ hiện không cho phép sửa câu trả lời theo trạng thái/quyền');
        }
        const body = await parseBody(req);
        const updates = body.updates || {};
        for (const ans of rec.answers) {
          if (Object.prototype.hasOwnProperty.call(updates, ans.id)) {
            ans.value = String(updates[ans.id] || '').trim();
          }
        }
        rec.updatedAt = nowIso();
        return ok(res, { record: formatRecordDetail(rec, currentUser) }, 'Đã lưu chỉnh sửa câu trả lời');
      }

      if (method === 'POST' && /^\/api\/proto\/records\/[^/]+\/prescription$/.test(pathname)) {
        const recordId = decodeURIComponent(pathname.split('/')[4]);
        const rec = state.records.find((r) => r.id === recordId && !r.deleted);
        if (!rec || !canAccessRecord(currentUser, rec)) return fail(res, 1009, 'Không có quyền truy cập hồ sơ');
        if (currentUser.role !== 'doctor' || rec.assignedDoctorId !== currentUser.id || rec.status !== 'in_progress') {
          return fail(res, 1009, 'Chỉ bác sĩ được phân công khi hồ sơ Đang khám mới được kê toa');
        }
        if (rec.prescription) {
          return fail(res, 1010, 'Mỗi hồ sơ chỉ tạo một toa mẫu theo đặc tả hiện tại (1010)');
        }
        const body = await parseBody(req);
        const items = Array.isArray(body.items) ? body.items.filter((i) => i.drugName?.trim()) : [];
        if (!items.length) return fail(res, 1002, 'Vui lòng nhập ít nhất một dòng thuốc giả lập');
        if (items.length > 30) return fail(res, 1004, 'Toa thuốc tối đa 30 dòng');
        rec.prescription = {
          id: `rx-${rec.id.toLowerCase()}`,
          note: String(body.note || '').trim(),
          createdAt: nowIso(),
          doctorName: currentUser.name,
          items,
        };
        rec.updatedAt = nowIso();
        pushNotification({
          userId: rec.patientId,
          type: 'Toa thuốc',
          detail: `Hồ sơ ${rec.id} đã có toa giả lập mới từ ${currentUser.name}. Mở hồ sơ để xem lại.`,
          recordId: rec.id,
          targetTab: 'orders',
        });
        return ok(res, { record: formatRecordDetail(rec, currentUser) }, 'Đã gửi toa mẫu thành công');
      }

      if (method === 'POST' && /^\/api\/proto\/records\/[^/]+\/lab-orders$/.test(pathname)) {
        const recordId = decodeURIComponent(pathname.split('/')[4]);
        const rec = state.records.find((r) => r.id === recordId && !r.deleted);
        if (!rec || !canAccessRecord(currentUser, rec)) return fail(res, 1009, 'Không có quyền truy cập hồ sơ');
        if (currentUser.role !== 'doctor' || rec.assignedDoctorId !== currentUser.id || rec.status !== 'in_progress') {
          return fail(res, 1009, 'Chỉ bác sĩ được phân công khi hồ sơ Đang khám mới được gửi chỉ định');
        }
        const body = await parseBody(req);
        const items = Array.isArray(body.items) ? body.items.filter((i) => i.testName?.trim()) : [];
        if (!items.length) return fail(res, 1002, 'Vui lòng nhập ít nhất một chỉ định xét nghiệm giả lập');
        if (items.length > 20) return fail(res, 1004, 'Tối đa 20 dòng chỉ định mỗi lần');
        const created = items.map((i, idx) => ({
          id: `lab-${rec.id.toLowerCase()}-${Date.now()}-${idx}`,
          testName: i.testName.trim(),
          description: String(i.description || '').trim(),
          note: String(body.note || '').trim(),
          status: 'pending',
          result: null,
          createdAt: nowIso(),
        }));
        rec.labOrders.push(...created);
        rec.updatedAt = nowIso();
        pushNotification({
          userId: rec.patientId,
          type: 'Chỉ định xét nghiệm',
          detail: `Hồ sơ ${rec.id} có ${created.length} chỉ định xét nghiệm mẫu đang chờ kết quả.`,
          recordId: rec.id,
          targetTab: 'orders',
        });
        return ok(res, { record: formatRecordDetail(rec, currentUser) }, 'Đã gửi chỉ định xét nghiệm (Chờ kết quả)');
      }

      if (method === 'POST' && /^\/api\/proto\/records\/[^/]+\/complete$/.test(pathname)) {
        const recordId = decodeURIComponent(pathname.split('/')[4]);
        const rec = state.records.find((r) => r.id === recordId && !r.deleted);
        if (!rec || !canAccessRecord(currentUser, rec)) return fail(res, 1009, 'Không có quyền truy cập hồ sơ');
        if (currentUser.role !== 'doctor' || rec.assignedDoctorId !== currentUser.id || rec.status !== 'in_progress') {
          return fail(res, 1010, 'Chỉ bác sĩ được phân công mới được hoàn tất hồ sơ Đang khám');
        }
        const body = await parseBody(req);
        const guidance = String(body.guidance || '').trim();
        if (!guidance) return fail(res, 1002, 'Vui lòng nhập hướng dẫn sau khám (mẫu)');
        rec.status = 'completed';
        rec.guidance = guidance;
        rec.updatedAt = nowIso();
        pushNotification({
          userId: rec.patientId,
          type: 'Hoàn tất khám',
          detail: `Hồ sơ ${rec.id} đã hoàn tất. Mở hồ sơ để xem hướng dẫn mẫu, toa và kết quả.`,
          recordId: rec.id,
          targetTab: 'overview',
        });
        return ok(res, { record: formatRecordDetail(rec, currentUser) }, `Đã hoàn tất hồ sơ ${rec.id}`);
      }

      if (method === 'PATCH' && /^\/api\/proto\/records\/[^/]+\/cancel$/.test(pathname)) {
        const recordId = decodeURIComponent(pathname.split('/')[4]);
        const rec = state.records.find((r) => r.id === recordId && !r.deleted);
        if (!rec || !canAccessRecord(currentUser, rec)) return fail(res, 1009, 'Không có quyền hủy hồ sơ');
        const detail = formatRecordDetail(rec, currentUser);
        if (!detail.permissions.canCancel) return fail(res, 1010, 'Không thể hủy hồ sơ ở trạng thái hiện tại');
        const body = await parseBody(req);
        rec.status = 'cancelled';
        rec.cancelReason = String(body.reason || 'Hủy trong kịch bản thử nghiệm').trim();
        rec.updatedAt = nowIso();
        return ok(res, { record: formatRecordDetail(rec, currentUser) }, `Đã hủy hồ sơ ${rec.id}`);
      }

      if (method === 'DELETE' && /^\/api\/proto\/records\/[^/]+$/.test(pathname)) {
        if (currentUser.role !== 'admin') return fail(res, 1009, 'Chỉ Quản trị mới được xóa mềm hồ sơ');
        const recordId = decodeURIComponent(pathname.split('/').pop());
        const rec = state.records.find((r) => r.id === recordId && !r.deleted);
        if (!rec) return fail(res, 9992, 'Không tìm thấy hồ sơ');
        rec.deleted = true;
        return ok(res, {}, `Đã xóa mềm hồ sơ ${rec.id}`);
      }

      // ---- Images & Answer-Image Attachments ----
      if (method === 'GET' && pathname === '/api/proto/images') {
        const ownerId = urlObj.searchParams.get('user_id') || currentUser.id;
        if (currentUser.role === 'patient' && ownerId !== currentUser.id) {
          return fail(res, 1009, 'Không có quyền xem thư viện ảnh của người khác');
        }
        const linkedIds = new Set();
        for (const r of state.records) {
          for (const a of r.answers) {
            for (const lnk of a.images || []) linkedIds.add(lnk.imageId);
          }
        }
        const items = state.images
          .filter((im) => im.ownerUserId === ownerId)
          .map((im) => ({ ...im, isLinked: linkedIds.has(im.id) }));
        return ok(res, { items });
      }

      if (method === 'POST' && pathname === '/api/proto/images/upload') {
        const body = await parseBody(req);
        const files = Array.isArray(body.files) ? body.files : [];
        if (!files.length) return fail(res, 1002, 'Chưa chọn tệp ảnh mẫu');
        const accents = ['#0284c7', '#7c3aed', '#0f766e', '#d97706'];
        const uploaded = files.map((f, idx) => {
          const item = {
            id: `img-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
            ownerUserId: currentUser.id,
            recordId: body.recordId || null,
            branchId: 'br-1',
            fileName: String(f.fileName || `anh-mau-${idx + 1}.png`),
            description: String(f.description || 'Ảnh mẫu tải lên từ giao diện prototype'),
            uploadedAt: nowIso(),
            accent: accents[idx % accents.length],
            label: String(f.label || f.fileName || `ANH MAU ${idx + 1}`).toUpperCase(),
          };
          state.images.unshift(item);
          return item;
        });
        return ok(res, { items: uploaded }, `Đã tải lên ${uploaded.length} tệp ảnh mẫu`);
      }

      if (method === 'POST' && pathname === '/api/proto/answer-images') {
        const body = await parseBody(req);
        const rec = state.records.find((r) => r.id === body.recordId && !r.deleted);
        if (!rec || !canAccessRecord(currentUser, rec)) return fail(res, 1009, 'Không có quyền gắn ảnh vào hồ sơ này');
        if (!['pending', 'in_progress'].includes(rec.status)) {
          return fail(res, 1010, 'Hồ sơ đã đóng, không thể gắn thêm ảnh');
        }
        const ans = rec.answers.find((a) => a.id === body.answerId) || rec.answers[0];
        if (!ans) return fail(res, 9992, 'Không tìm thấy câu trả lời');
        const img = state.images.find((i) => i.id === body.imageId);
        if (!img) return fail(res, 9992, 'Không tìm thấy tệp ảnh đã tải lên');
        if (body.simulateFailOnce) {
          return fail(res, 1007, 'Mô phỏng mất kết nối khi gắn ảnh (tệp đã tải vẫn còn ID để thử lại)');
        }
        if (ans.images.some((x) => x.imageId === img.id)) {
          return ok(res, { alreadyLinked: true, answer: ans }, 'Ảnh đã được gắn trước đó');
        }
        img.recordId = rec.id;
        ans.images.push({
          linkId: `lnk-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          imageId: img.id,
          caption: body.caption || img.fileName,
        });
        return ok(res, { answer: ans }, 'Đã gắn ảnh vào câu trả lời');
      }

      if (method === 'DELETE' && /^\/api\/proto\/answer-images\/[^/]+$/.test(pathname)) {
        const linkId = pathname.split('/').pop();
        for (const r of state.records) {
          if (!canAccessRecord(currentUser, r)) continue;
          for (const a of r.answers) {
            const idx = a.images.findIndex((x) => x.linkId === linkId);
            if (idx !== -1) {
              if (!['pending', 'in_progress'].includes(r.status)) {
                return fail(res, 1010, 'Hồ sơ đã đóng, không thể gỡ ảnh');
              }
              a.images.splice(idx, 1);
              return ok(res, {}, 'Đã gỡ ảnh khỏi câu trả lời (tệp vẫn còn trong thư viện)');
            }
          }
        }
        return fail(res, 9992, 'Không tìm thấy liên kết ảnh');
      }

      if (method === 'DELETE' && /^\/api\/proto\/images\/[^/]+$/.test(pathname)) {
        const imageId = pathname.split('/').pop();
        const img = state.images.find((i) => i.id === imageId);
        if (!img) return fail(res, 9992, 'Không tìm thấy tệp ảnh');
        if (currentUser.role !== 'admin' && img.ownerUserId !== currentUser.id) {
          return fail(res, 1009, 'Không có quyền xóa tệp này');
        }
        const linked = state.records.some((r) => r.answers.some((a) => a.images.some((x) => x.imageId === imageId)));
        if (linked) return fail(res, 1010, 'Không thể xóa tệp đang gắn vào câu trả lời');
        state.images = state.images.filter((i) => i.id !== imageId);
        return ok(res, {}, 'Đã xóa tệp ảnh khỏi thư viện');
      }

      // ---- UAS7 ----
      if (method === 'GET' && pathname === '/api/proto/uas7') {
        const patientId = urlObj.searchParams.get('patient_id') || currentUser.id;
        const startDate = urlObj.searchParams.get('start_date') || state.defaultWeekStart;
        if (!canAccessPatientTracking(currentUser, patientId)) {
          return fail(res, 1009, 'Không có quyền xem dữ liệu UAS7 của bệnh nhân này');
        }
        const activeInProgressRecord = state.records.find(
          (r) => !r.deleted && r.patientId === patientId && r.status === 'in_progress'
        );
        const eligible = currentUser.role === 'patient' && Boolean(activeInProgressRecord);
        const history = state.uas7Scores
          .filter((s) => s.patientId === patientId)
          .sort((a, b) => (a.date < b.date ? 1 : -1));
        const week = buildWeekUas7(patientId, startDate);
        return ok(res, {
          patientId,
          eligible,
          activeRecordId: activeInProgressRecord?.id || null,
          eligibilityReason: eligible
            ? `Đủ điều kiện ghi điểm (đang khám hồ sơ ${activeInProgressRecord.id})`
            : currentUser.role !== 'patient'
              ? 'Chế độ chỉ đọc theo ngữ cảnh hồ sơ đang xem'
              : 'Chỉ ghi điểm mới khi có hồ sơ ở trạng thái Đang khám (lịch sử vẫn đọc được)',
          today: state.today,
          defaultWeekStart: state.defaultWeekStart,
          history,
          week,
        });
      }

      if (method === 'POST' && pathname === '/api/proto/uas7') {
        if (currentUser.role !== 'patient') return fail(res, 1009, 'Chỉ bệnh nhân tự ghi điểm UAS7');
        const activeRec = state.records.find(
          (r) => !r.deleted && r.patientId === currentUser.id && r.status === 'in_progress'
        );
        if (!activeRec) {
          return fail(res, 1010, 'Chưa đủ điều kiện ghi UAS7: cần hồ sơ ở trạng thái Đang khám');
        }
        const body = await parseBody(req);
        const date = String(body.date || '').trim();
        const iss = Number(body.iss);
        const hss = Number(body.hss);
        if (!date) return fail(res, 1002, 'Vui lòng chọn ngày ghi điểm');
        if (date > state.today) return fail(res, 1004, 'Không thể ghi điểm cho ngày trong tương lai');
        if (Number.isNaN(iss) || iss < 0 || iss > 3 || Number.isNaN(hss) || hss < 0 || hss > 3) {
          return fail(res, 1004, 'Điểm ngứa và Điểm sẩn phù phải nằm trong khoảng 0–3');
        }
        if (state.uas7Scores.some((s) => s.patientId === currentUser.id && s.date === date)) {
          return fail(res, 1010, `Ngày ${date} đã được ghi điểm trước đó (1010). Đã tải lại lịch sử.`);
        }
        const entry = {
          id: `uas-${Date.now()}`,
          patientId: currentUser.id,
          date,
          iss,
          hss,
          total: iss + hss,
          note: String(body.note || '').trim(),
        };
        state.uas7Scores.push(entry);
        return ok(res, { entry, week: buildWeekUas7(currentUser.id, body.startDate || state.defaultWeekStart) }, 'Đã lưu điểm UAS7');
      }

      // ---- Lesion Tracking ----
      if (method === 'GET' && pathname === '/api/proto/lesions') {
        const recordId = urlObj.searchParams.get('record_id') || '';
        let list = [];
        if (recordId) {
          const rec = state.records.find((r) => r.id === recordId && !r.deleted);
          if (!rec || !canAccessRecord(currentUser, rec)) {
            return fail(res, 1009, 'Không có quyền xem đợt tổn thương của hồ sơ này');
          }
          list = state.lesionEpisodes.filter((e) => e.recordId === recordId);
        } else {
          if (currentUser.role !== 'patient') return fail(res, 1002, 'Cần mã hồ sơ để xem đợt tổn thương');
          list = state.lesionEpisodes.filter((e) => e.patientId === currentUser.id);
        }
        const activeRecords = state.records
          .filter((r) => !r.deleted && r.patientId === currentUser.id && r.status === 'in_progress')
          .map(formatRecordSummary);
        return ok(res, {
          episodes: list,
          writableRecords: currentUser.role === 'patient' ? activeRecords : [],
        });
      }

      if (method === 'POST' && pathname === '/api/proto/lesions/episodes') {
        const body = await parseBody(req);
        const rec = state.records.find((r) => r.id === body.recordId && !r.deleted);
        if (!rec || !canAccessRecord(currentUser, rec)) return fail(res, 1009, 'Không có quyền tạo đợt trên hồ sơ này');
        if (rec.status !== 'in_progress') {
          return fail(res, 1010, 'Chỉ thêm đợt tổn thương khi hồ sơ ở trạng thái Đang khám');
        }
        if (!body.name?.trim()) return fail(res, 1002, 'Vui lòng nhập tên đợt tổn thương');
        const ep = {
          id: `ep-${Date.now()}`,
          patientId: rec.patientId,
          recordId: rec.id,
          name: body.name.trim(),
          description: String(body.description || '').trim(),
          startedAt: body.startedAt || state.today,
          context: String(body.context || '').trim(),
          locations: [],
        };
        state.lesionEpisodes.unshift(ep);
        return ok(res, { episode: ep }, 'Đã tạo đợt tổn thương');
      }

      if (method === 'POST' && /^\/api\/proto\/lesions\/episodes\/[^/]+\/locations$/.test(pathname)) {
        const epId = pathname.split('/')[5];
        const ep = state.lesionEpisodes.find((e) => e.id === epId);
        if (!ep) return fail(res, 9992, 'Không tìm thấy đợt tổn thương');
        const rec = state.records.find((r) => r.id === ep.recordId);
        if (!rec || !canAccessRecord(currentUser, rec)) return fail(res, 1009, 'Không có quyền sửa đợt này');
        if (rec.status !== 'in_progress') return fail(res, 1010, 'Hồ sơ đã đóng, không thể thêm vị trí');
        const body = await parseBody(req);
        if (!body.bodyPart?.trim()) return fail(res, 1002, 'Vui lòng nhập vùng cơ thể');
        const loc = {
          id: `loc-${Date.now()}`,
          bodyPart: body.bodyPart.trim(),
          description: String(body.description || '').trim(),
          photos: [],
        };
        ep.locations.push(loc);
        return ok(res, { location: loc, episode: ep }, 'Đã thêm vị trí tổn thương');
      }

      if (method === 'POST' && /^\/api\/proto\/lesions\/locations\/[^/]+\/photos$/.test(pathname)) {
        const locId = pathname.split('/')[5];
        const body = await parseBody(req);
        for (const ep of state.lesionEpisodes) {
          const loc = ep.locations.find((l) => l.id === locId);
          if (loc) {
            const rec = state.records.find((r) => r.id === ep.recordId);
            if (!rec || !canAccessRecord(currentUser, rec)) return fail(res, 1009, 'Không có quyền thêm ảnh tổn thương');
            if (rec.status !== 'in_progress') return fail(res, 1010, 'Hồ sơ đã đóng, không thể thêm ảnh');
            const img = state.images.find((i) => i.id === body.imageId);
            if (!img) return fail(res, 1002, 'Vui lòng chọn tệp ảnh từ thư viện đã tải');
            const photo = {
              id: `lp-${Date.now()}`,
              imageId: img.id,
              milestone: body.milestone || 'Ảnh mốc ban đầu',
              capturedAt: body.capturedAt || state.today,
              symptomScore: body.symptomScore !== undefined ? Number(body.symptomScore) : null,
            };
            loc.photos.unshift(photo);
            return ok(res, { photo, location: loc, episode: ep }, 'Đã thêm ảnh vào dòng thời gian');
          }
        }
        return fail(res, 9992, 'Không tìm thấy vị trí cơ thể');
      }

      if (method === 'DELETE' && /^\/api\/proto\/lesions\/episodes\/[^/]+$/.test(pathname)) {
        const epId = pathname.split('/').pop();
        const ep = state.lesionEpisodes.find((e) => e.id === epId);
        if (!ep) return fail(res, 9992, 'Không tìm thấy đợt');
        const rec = state.records.find((r) => r.id === ep.recordId);
        if (!rec || !canAccessRecord(currentUser, rec)) return fail(res, 1009, 'Không có quyền xóa đợt');
        if (rec.status !== 'in_progress') return fail(res, 1010, 'Hồ sơ đã đóng, không thể xóa đợt');
        state.lesionEpisodes = state.lesionEpisodes.filter((e) => e.id !== epId);
        return ok(res, {}, 'Đã xóa đợt và các vị trí/ảnh liên quan khỏi dòng thời gian');
      }

      // ---- Notifications ----
      if (method === 'GET' && pathname === '/api/proto/notifications') {
        const page = Math.max(1, Number(urlObj.searchParams.get('page')) || 1);
        const limit = Math.max(1, Number(urlObj.searchParams.get('limit')) || 4);
        const list = state.notifications.filter((n) => n.userId === currentUser.id);
        const total = list.length;
        const totalPages = Math.max(1, Math.ceil(total / limit));
        const safePage = Math.min(page, totalPages);
        const items = list.slice((safePage - 1) * limit, safePage * limit).map((n) => {
          const rec = n.recordId ? state.records.find((r) => r.id === n.recordId && !r.deleted) : null;
          return {
            ...n,
            canOpenTarget: Boolean(rec && canAccessRecord(currentUser, rec)),
          };
        });
        return ok(res, {
          items,
          page: safePage,
          limit,
          total,
          totalPages,
          unreadCount: list.filter((n) => !n.read).length,
          pushRegistered: Boolean(state.pushTokens[currentUser.id]),
        });
      }

      if (method === 'PUT' && /^\/api\/proto\/notifications\/[^/]+\/read$/.test(pathname)) {
        const id = pathname.split('/')[4];
        const noti = state.notifications.find((n) => n.id === id && n.userId === currentUser.id);
        if (!noti) return fail(res, 9992, 'Không tìm thấy thông báo');
        noti.read = true;
        return ok(res, { notification: noti }, 'Đã đánh dấu đã đọc');
      }

      if (method === 'DELETE' && /^\/api\/proto\/notifications\/[^/]+$/.test(pathname)) {
        const id = pathname.split('/').pop();
        const idx = state.notifications.findIndex((n) => n.id === id && n.userId === currentUser.id);
        if (idx === -1) return fail(res, 9992, 'Không tìm thấy thông báo');
        state.notifications.splice(idx, 1);
        return ok(res, {}, 'Đã xóa thông báo');
      }

      if (method === 'POST' && pathname === '/api/proto/notifications/register-token') {
        state.pushTokens[currentUser.id] = `proto-token-${Date.now()}`;
        return ok(res, { pushRegistered: true }, 'Đã đăng ký nhận thông báo giả lập cho phiên này');
      }

      return fail(res, 9992, `Endpoint prototype chưa hỗ trợ: ${method} ${pathname}`, null, 404);
    } catch (err) {
      sendJson(res, 500, { code: 9999, message: err.message || 'Lỗi máy chủ prototype' });
    }
  });

  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 4173;
  const host = process.env.HOST || '127.0.0.1';
  const srv = createPrototypeServer();
  srv.listen(port, host, () => {
    console.log(`DrMayDay Interactive Prototype running at http://${host}:${port}/`);
  });
}
