CREATE OR REPLACE FUNCTION public.fn_trg_phieutraloi() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_trang_thai_mau TEXT;
BEGIN
    IF TG_OP = 'INSERT' THEN
        SELECT trang_thai, loai_mau INTO v_trang_thai_mau, NEW.loai_mau
        FROM public.maubieu WHERE ma_mau = NEW.ma_mau;
        IF NEW.loai_mau='BENH_AN' THEN
            IF NOT EXISTS (SELECT FROM public.phienkham pk
                WHERE pk.ma_phien_kham=NEW.ma_phien_kham
                  AND pk.ma_bac_si=public.fn_bac_si_hien_tai()) THEN
                RAISE EXCEPTION 'Chỉ bác sĩ khám được tạo phiếu bệnh án' USING ERRCODE='42501';
            END IF;
        ELSIF NEW.loai_mau='PHIEU_KHAM_API' THEN
            IF NEW.ma_ho_so IS NULL OR NOT EXISTS (
                SELECT FROM public.hosobenhan h JOIN public.maubieu m ON m.api_code=h.template_id
                WHERE h.ma_ho_so=NEW.ma_ho_so AND m.ma_mau=NEW.ma_mau AND m.api_active='1'
            ) THEN
                RAISE EXCEPTION 'Phiếu API phải gắn hồ sơ có cùng mẫu đang dùng';
            END IF;
        ELSIF v_trang_thai_mau IS DISTINCT FROM 'DANG_DUNG' THEN
            RAISE EXCEPTION 'Chỉ tạo phiếu cho mẫu đang dùng (DANG_DUNG)';
        END IF;
        RETURN NEW;
    END IF;

    IF TG_OP = 'DELETE' THEN
        IF OLD.trang_thai = 'DA_NOP' THEN
            RAISE EXCEPTION 'Phiếu % đã nộp, không xóa được', OLD.ma_phieu;
        END IF;
        RETURN OLD;
    END IF;

    IF ROW(NEW.ma_mau, NEW.loai_mau, NEW.thoi_diem_tao)
       IS DISTINCT FROM ROW(OLD.ma_mau, OLD.loai_mau, OLD.thoi_diem_tao) THEN
        RAISE EXCEPTION 'Không đổi mẫu hoặc thời điểm tạo của phiếu';
    END IF;
    IF OLD.ma_benh_nhan IS NOT NULL AND NEW.ma_benh_nhan IS DISTINCT FROM OLD.ma_benh_nhan THEN
        RAISE EXCEPTION 'Phiếu % đã gắn bệnh nhân, không đổi được', OLD.ma_phieu;
    END IF;
    IF OLD.ma_ho_so IS NOT NULL AND NEW.ma_ho_so IS DISTINCT FROM OLD.ma_ho_so THEN
        RAISE EXCEPTION 'Phiếu % đã gắn hồ sơ, không đổi được', OLD.ma_phieu;
    END IF;
    IF OLD.trang_thai = 'DA_NOP'
       AND ROW(NEW.trang_thai, NEW.thoi_diem_nop) IS DISTINCT FROM ROW(OLD.trang_thai, OLD.thoi_diem_nop) THEN
        RAISE EXCEPTION 'Phiếu % đã nộp, không đổi trạng thái được', OLD.ma_phieu;
    END IF;
    RETURN NEW;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_phieutraloi_api_record ON phieutraloi(ma_ho_so)
    WHERE loai_mau='PHIEU_KHAM_API';
ALTER TABLE cautraloi
    ADD COLUMN IF NOT EXISTS api_record_id bigint REFERENCES hosobenhan(ma_ho_so) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS api_question_id varchar(50) REFERENCES cauhoi(api_question_id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS api_option_id bigint REFERENCES luachon(ma_lua_chon),
    ADD COLUMN IF NOT EXISTS api_text text,
    ADD COLUMN IF NOT EXISTS api_value jsonb,
    ADD COLUMN IF NOT EXISTS api_actor bigint REFERENCES taikhoan(ma_tai_khoan) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS api_created_at timestamptz NOT NULL DEFAULT now();
CREATE UNIQUE INDEX IF NOT EXISTS uq_cautraloi_api_record_question ON cautraloi(api_record_id, api_question_id);

-- Extend the original typed-value check once. API values can carry JSON
-- (including structured choices), while native answers retain their checks.
DO $$
DECLARE native_check text;
BEGIN
    SELECT pg_get_expr(conbin,conrelid) INTO native_check FROM pg_constraint
    WHERE conrelid='cautraloi'::regclass AND conname='ck_cau_tra_loi_gia_tri';
    IF native_check IS NOT NULL THEN
        ALTER TABLE cautraloi DROP CONSTRAINT ck_cau_tra_loi_gia_tri;
        EXECUTE 'ALTER TABLE cautraloi ADD CONSTRAINT ck_cautraloi_value CHECK (
            CASE WHEN api_record_id IS NULL THEN (' || native_check || ')
            ELSE api_question_id IS NOT NULL AND num_nonnulls(api_text,api_value,api_option_id)>0 END
        )';
    END IF;
END $$;

CREATE OR REPLACE FUNCTION public.bind_api_answer() RETURNS trigger
LANGUAGE plpgsql SET search_path=public,pg_catalog AS $$
DECLARE
    record_row hosobenhan%ROWTYPE;
BEGIN
    IF NEW.api_record_id IS NULL THEN RETURN NEW; END IF;
    SELECT * INTO STRICT record_row FROM hosobenhan WHERE ma_ho_so=NEW.api_record_id FOR UPDATE;
    SELECT q.ma_cau_hoi,q.ma_mau,q.loai_cau_hoi
    INTO STRICT NEW.ma_cau_hoi,NEW.ma_mau,NEW.loai_cau_hoi
    FROM cauhoi q JOIN maubieu m USING (ma_mau)
    WHERE q.api_question_id=NEW.api_question_id AND m.api_code=record_row.template_id;
    IF NEW.api_option_id IS NOT NULL AND NOT EXISTS (
        SELECT FROM luachon WHERE ma_lua_chon=NEW.api_option_id AND ma_cau_hoi=NEW.ma_cau_hoi
    ) THEN
        RAISE EXCEPTION 'Lựa chọn phải thuộc câu hỏi' USING ERRCODE='23503';
    END IF;
    SELECT ma_phieu INTO NEW.ma_phieu FROM phieutraloi
    WHERE ma_ho_so=NEW.api_record_id AND loai_mau='PHIEU_KHAM_API';
    IF NEW.ma_phieu IS NULL THEN
        INSERT INTO phieutraloi(ma_mau, ma_benh_nhan, ma_ho_so)
        VALUES(NEW.ma_mau, record_row.ma_benh_nhan, NEW.api_record_id)
        RETURNING ma_phieu INTO NEW.ma_phieu;
    END IF;
    NEW.gia_tri_chu := CASE WHEN NEW.loai_cau_hoi='CHU' THEN NEW.api_text END;
    NEW.ma_lua_chon := CASE WHEN NEW.loai_cau_hoi='CHON_MOT' THEN NEW.api_option_id END;
    RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER api_bind_answer BEFORE INSERT OR UPDATE ON cautraloi
    FOR EACH ROW EXECUTE FUNCTION bind_api_answer();

CREATE OR REPLACE VIEW answers AS
SELECT ma_cau_tra_loi AS answer_id, api_record_id AS medical_record_id, api_question_id AS question_id,
       api_option_id AS question_option_id, api_text AS answer_text, api_value AS answer_value,
       api_created_at AS created_at, thoi_diem_cap_nhat AS updated_at, api_actor AS answered_by
FROM cautraloi WHERE api_record_id IS NOT NULL WITH LOCAL CHECK OPTION;
