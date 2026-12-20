const assert = require('node:assert/strict');
const {test} = require('node:test');
const {pool} = require('../dist/core');
const {nativeIntake} = require('../dist/native-intake');

test('native intake returns the chosen public template and pins its version on submit',async () => {
  const saved=[], templateCalls=[];
  let patientBranches=[];
  const originalQuery=pool.query, originalConnect=pool.connect;
  const rows=(...rows)=>({rows});
  pool.query=async (statement,p=[]) => {
    const q=statement.trim();
    if(q.includes('from taikhoan a') && q.includes('join benhnhan b'))
      return rows({person:80,account:8,phone:'0900000008'});
    if(q.includes('from nhanvien') && !q.includes('select distinct')) return rows({ma_chi_nhanh:1});
    if(q.startsWith('select distinct')) return rows(...patientBranches);
    if(q.startsWith('select h.ma_ho_so from')) return rows();
    if(q.startsWith('select ma_tai_khoan from')) return rows({ma_tai_khoan:8});
    if(q.startsWith('select ma_mau') && q.includes('from maubieu')){
      assert(q.includes("loai_mau='BENH_AN'")&&q.includes("trang_thai='DANG_DUNG'")&&q.includes("pham_vi_chia_se='CONG_KHAI'"));
      const t={MOT:11,HAI:12}[p[0]];
      return t ? rows({id:t,ma_mau:t,code:p[0],name:'Mẫu '+p[0]}) : rows();
    }
    if(q.startsWith('SELECT s.ma_phan')){
      templateCalls.push(p[0]); return rows({questions:[{question_id:'Q_'+p[0]}]});
    }
    if(q.includes('fn_bo_cau_hoi_phan_loai')) return rows({form:{ma_mau:99}});
    if(q.startsWith('insert into hosobenhan')){saved.push([...p]);return rows({ma_ho_so:23});}
    if(q.startsWith('insert into phieutraloi')){saved.push([...p]);return rows({ma_phieu:40});}
    if(q.includes('fn_luu_cau_tra_loi')){saved.push([...p]);return rows();}
    if(q.includes('fn_kiem_tra_cau_bat_buoc')||['BEGIN','COMMIT','ROLLBACK'].includes(q))return rows();
    throw Error('Unexpected query: '+q);
  };
  pool.connect=async()=>({query:pool.query,release(){}});
  const actor={role:'doctor',person:30,id:3};
  const create=(version,patient_phone='0900000008')=>nativeIntake({actor,method:'POST',body:{patient_id:8,patient_phone,
    template_id:'HAI',template_version:version,screening_version:99,screening_answers:{Q_99:'Tiếp nhận'}}});
  const preview=(template_code)=>nativeIntake({actor,method:'GET',query:{patient_id:8,template_code},
    res:{set:(key,value)=>assert.deepEqual([key,value],['Cache-Control','private, no-store'])}});
  try {
    assert.equal((await preview('MOT')).sections[0].questions[0].question_id,'Q_11');
    assert.equal((await preview('HAI')).sections[0].questions[0].question_id,'Q_12');
    await assert.rejects(preview('RIENG_TU'),{code:9992});
    assert.deepEqual(templateCalls,[11,12]);
    await assert.rejects(create(11),{code:1010});
    assert.deepEqual(saved,[]);
    await assert.rejects(create(12,'0900000009'),e=>e.code===1009&&e.data.intake_conflict==='patient_phone_mismatch');
    patientBranches=[{branch:2}];
    await assert.rejects(create(12,'+84 900-000-008'),e=>e.code===1009&&e.data.intake_conflict==='patient_outside_branch');
    assert.deepEqual(saved,[]);
    patientBranches=[{branch:'1'}];
    assert.deepEqual(await create(12,'+84 900-000-008'),{medical_record_id:23,status:'pending'});
    assert.deepEqual(saved,[[80,'TUY_CHINH',12],[99,80,23,30],[40,'{"Q_99":"Tiếp nhận"}']]);
  } finally {
    pool.query=originalQuery;
    pool.connect=originalConnect;
  }
});
