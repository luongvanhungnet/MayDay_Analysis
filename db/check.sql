-- Synthetic rows. Run only on a disposable local copy after migration.
BEGIN;
DO $$
BEGIN
 IF current_database() NOT LIKE 'mayday_test_%' THEN RAISE EXCEPTION 'Test database required'; END IF;
END $$;
INSERT INTO vaitro(ma_vai_tro,ten_vai_tro,ten_hien_thi) OVERRIDING SYSTEM VALUE VALUES(-1,'qa','QA');
INSERT INTO nguoi(ma_nguoi,ho_ten,so_dien_thoai,gioi_tinh) OVERRIDING SYSTEM VALUE VALUES(-1,'Test','0999999999','Khac');
INSERT INTO taikhoan(ma_tai_khoan,ma_nguoi,ma_vai_tro,ten_dang_nhap,mat_khau_ma_hoa) OVERRIDING SYSTEM VALUE VALUES(-1,-1,-1,'qa','disabled');
INSERT INTO benhnhan(ma_benh_nhan) VALUES(-1);
INSERT INTO refreshtoken(ma_tai_khoan,token_hash,otp_nonce,thoi_diem_het_han) VALUES(-1,sha256('test'::bytea),decode(repeat('01',16),'hex'),now()+interval '5 minutes');
INSERT INTO templates(code_template,name,record_type) VALUES('QA','Test','MAN');
WITH section AS (INSERT INTO template_sections(template_id,title) VALUES('QA','Test') RETURNING section_id)
INSERT INTO questions(question_id,section_id,question_text,type_question) SELECT 'QA1',section_id,'Test','text' FROM section;
INSERT INTO hosobenhan(ma_ho_so,ma_benh_nhan,loai_benh_an,template_id,trang_thai,created_by) OVERRIDING SYSTEM VALUE VALUES(-1,-1,'MAN','QA','pending',-1);
INSERT INTO benhanmaydayman(ma_ho_so) VALUES(-1);
INSERT INTO answers(medical_record_id,question_id,answer_text) VALUES(-1,'QA1','First');
INSERT INTO classification_rules(template_id,conditions)
VALUES('QA','[{"question_id":"QA1","option_value":"demo"}]');
INSERT INTO nhatkyuashangngay(ma_benh_nhan,ma_ho_so_man,ngay_cham_diem,diem_san_phu_hss,diem_ngua_iss,medical_record_id)
VALUES(-1,-1,current_date,2,1,-1);
INSERT INTO tepdinhkem(ma_ho_so,ma_tai_khoan,ten_tep_goc,duong_dan_luu_tru) VALUES(-1,-1,'test.png','test');
SET CONSTRAINTS ALL IMMEDIATE;
DO $$
BEGIN
 BEGIN
   UPDATE refreshtoken SET attempts=6 WHERE ma_tai_khoan=-1;
   RAISE EXCEPTION 'Expected OTP attempts check';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 BEGIN
   INSERT INTO answers(medical_record_id,question_id,answer_text) VALUES(-1,'QA1','Duplicate');
   RAISE EXCEPTION 'Expected unique answer';
 EXCEPTION WHEN unique_violation THEN NULL;
 END;
 IF NOT cancel_medical_record(-1,-1,'test') THEN RAISE EXCEPTION 'Cancellation failed'; END IF;
 IF NOT EXISTS (SELECT 1 FROM hosobenhan WHERE ma_ho_so=-1 AND trang_thai='cancelled' AND cancelled_by=-1 AND cancelled_at IS NOT NULL AND cancellation_reason='test') THEN
   RAISE EXCEPTION 'Cancellation or audit failed';
 END IF;
 IF EXISTS (SELECT FROM visible_medical_records WHERE ma_ho_so=-1) OR NOT EXISTS(SELECT FROM tepdinhkem WHERE ma_ho_so=-1) OR NOT EXISTS (SELECT FROM answers WHERE medical_record_id=-1) THEN
   RAISE EXCEPTION 'Cancellation visibility or data retention failed';
 END IF;
END $$;
-- The HTTP DELETE additionally hides records from direct lookups.
UPDATE hosobenhan SET deleted_at=now() WHERE ma_ho_so=-1;
DO $$
BEGIN
 IF NOT EXISTS (SELECT FROM nhatkyuashangngay WHERE medical_record_id=-1 AND archived_at IS NOT NULL) THEN
   RAISE EXCEPTION 'Associated UAS7 score was not archived';
 END IF;
END $$;
ROLLBACK;
