# Quy tắc dự án MayDay

## Schema database cố định

- Giữ nguyên schema database hiện có ở mọi môi trường của dự án. Không thêm hoặc sửa migration, chạy DDL, hay thay đổi bảng, cột, kiểu dữ liệu, ràng buộc, chỉ mục, view, hàm hoặc trigger.
- Thực hiện thay đổi tính năng trong UI và backend. Backend đọc và ghi dữ liệu qua cấu trúc có sẵn theo quyền được cấp. Phiếu khám dùng `maubieu`, `phanmau`, `cauhoi`, `luachon`, `phieutraloi`, `cautraloi` và `cautraloiluachon`.
- Kiểm thử thay đổi trên bản sao cô lập của schema hiện có.
