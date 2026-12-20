// Static, patient-facing instructions only. Never load profile, medical data or external illustrations here.
const chapters = [
  {
    key: 'intake', title: 'Gửi phiếu khám', tab: 'Gửi phiếu khám', action: 'Mở hồ sơ của tôi', to: '/patient/records',
    intro: 'Gửi thông tin để cơ sở tiếp nhận trước khi bác sĩ khám.',
    alt: 'Minh họa phiếu khám: sàng lọc, điền phiếu, xem lại và gửi.',
    steps: [
      ['Bắt đầu từ hồ sơ', 'Trong Hồ sơ của tôi, chọn Gửi phiếu khám. Đọc và trả lời câu hỏi sàng lọc rồi bấm Tiếp tục.'],
      ['Điền phiếu phù hợp', 'Chọn mẫu khám và cơ sở nếu màn hình yêu cầu. Điền đủ các ô có dấu *.'],
      ['Xem lại rồi gửi', 'Bấm Xem lại để rà thông tin. Nếu cần sửa, quay lại bước trước. Bấm Gửi phiếu khi đã đúng.'],
    ],
    tip: 'Sau khi gửi, vào Hồ sơ của tôi để theo dõi trạng thái tiếp nhận. Nếu hệ thống mở bước đính kèm, bạn có thể làm theo hướng dẫn trên màn hình.',
  },
  {
    key: 'records', title: 'Tìm và mở hồ sơ', tab: 'Hồ sơ của tôi', action: 'Mở hồ sơ của tôi', to: '/patient/records',
    intro: 'Xem nhanh trạng thái hoặc mở toàn bộ nội dung của một hồ sơ.',
    alt: 'Minh họa danh sách hồ sơ: kính lúp ở đầu danh sách, ô số trang cạnh nút Đi, và nút Chi tiết trên dòng hồ sơ.',
    steps: [
      ['Lọc khi cần', 'Bấm kính lúp. Gõ từ khóa, chọn trạng thái hoặc khoảng ngày. Bấm X để thu gọn mà không mất bộ lọc; dùng Đặt lại để xóa lọc.'],
      ['Đến trang cần xem', 'Khi danh sách có nhiều trang, nhập số trang trong ô cạnh nút Đi, rồi bấm Đi.'],
      ['Chọn đúng mức chi tiết', 'Bấm Xem tóm tắt để kiểm tra nhanh; bấm Chi tiết để mở hồ sơ đầy đủ.'],
    ],
    tip: 'Nếu không thấy hồ sơ, thử đặt lại bộ lọc trước khi đổi trang.',
  },
  {
    key: 'uas7', title: 'Ghi và xem nhật ký UAS7', tab: 'Nhật ký UAS7', action: 'Mở nhật ký UAS7', to: '/patient/tracking/uas7',
    intro: 'Ghi điểm mỗi ngày và xem những ngày đã ghi trên biểu đồ.',
    alt: 'Minh họa biểu đồ UAS7 bảy ngày: ngày có dữ liệu có điểm hoặc cột, ngày chưa ghi có dấu gạch ngang.',
    steps: [
      ['Mở hộp ghi điểm', 'Vào Theo dõi · UAS7, bấm Ghi điểm hôm nay nếu có hồ sơ đủ điều kiện.'],
      ['Điền và lưu', 'Chọn hồ sơ nếu được yêu cầu. Điền mức ngứa và sẩn phù theo các lựa chọn trên màn hình, rồi bấm lưu.'],
      ['Đọc biểu đồ', 'Tổng quan hiển thị 7 ngày gần nhất tính cả hôm nay. Ở trang UAS7, bạn có thể xem tuần đang chọn hoặc lịch sử.'],
    ],
    tip: 'Dấu “—” là chưa ghi, không phải 0 điểm.',
  },
  {
    key: 'lesions', title: 'Ghi nhận tổn thương trong một lần', tab: 'Tổn thương', action: 'Mở theo dõi tổn thương', to: '/patient/tracking/lesions',
    intro: 'Ghi đợt, vị trí và ảnh ban đầu trong cùng một biểu mẫu.',
    alt: 'Minh họa hộp ghi nhận tổn thương với tên đợt, vùng cơ thể, nút chọn ảnh và một nút lưu.',
    steps: [
      ['Mở biểu mẫu', 'Trong Theo dõi · Tổn thương, bấm Ghi nhận tổn thương và chọn hồ sơ đủ điều kiện.'],
      ['Chọn vùng cơ thể', 'Nhập tên đợt và chọn một vùng cơ thể. Có thể thêm một ảnh ngay hoặc bỏ qua để thêm sau.'],
      ['Lưu và mở ảnh', 'Bấm lưu một lần. Sau đó chọn đợt và vị trí để xem lưới ảnh. Nếu chưa lưu xong, đọc trạng thái rồi dùng Tiếp tục ghi nhận, không tạo đợt mới.'],
    ],
    tip: 'Khi cần, chọn vị trí rồi dùng chức năng thêm ảnh ở lưới ảnh.',
  },
  {
    key: 'prescriptions', title: 'Theo dõi toa thuốc', tab: 'Toa thuốc', action: 'Mở theo dõi toa thuốc', to: '/care/prescriptions',
    intro: 'Xem các toa đã được ghi nhận mà không phải mở từng hồ sơ.',
    alt: 'Minh họa trang Theo dõi toa thuốc với thẻ toa, ngày ghi, trạng thái và mã hồ sơ tham chiếu.',
    steps: [
      ['Mở danh sách', 'Chọn Theo dõi toa thuốc trên thanh điều hướng.'],
      ['Tìm đúng toa', 'Bấm kính lúp để mở bộ lọc. Dùng từ khóa hoặc phạm vi ngày nếu có nhiều kết quả.'],
      ['Xem nội dung đã ghi', 'Đọc thông tin toa và hướng dẫn được hiển thị. Nếu cần xem lần khám, dùng mã hồ sơ trên toa để tìm trong Hồ sơ của tôi.'],
    ],
    tip: 'Trang này dùng để xem thông tin toa, không chỉnh đơn hoặc hướng dẫn của cơ sở.',
  },
  {
    key: 'labs', title: 'Theo dõi xét nghiệm', tab: 'Xét nghiệm', action: 'Mở theo dõi xét nghiệm', to: '/care/labs',
    intro: 'Kiểm tra chỉ định, trạng thái và nội dung kết quả đã được đăng.',
    alt: 'Minh họa trang xét nghiệm: một mục chờ kết quả và một mục đã có kết quả.',
    steps: [
      ['Mở danh sách', 'Chọn Theo dõi xét nghiệm trên thanh điều hướng.'],
      ['Thu hẹp danh sách', 'Mở kính lúp và nhập tên xét nghiệm hoặc dùng bộ lọc ngày, trạng thái phù hợp.'],
      ['Đọc trạng thái và kết quả', 'Mục Chờ kết quả chưa có kết quả để xem. Khi đã có, đọc nội dung hiển thị. Dùng mã hồ sơ để tìm lại lần khám trong Hồ sơ của tôi nếu cần.'],
    ],
    tip: 'Bộ lọc có thể làm ẩn mục đang chờ. Dùng Đặt lại để xem lại danh sách mặc định.',
  },
  {
    key: 'account', title: 'Thông báo và tài khoản', tab: 'Thông báo & tài khoản', action: 'Mở hộp thư thông báo', to: '/notifications',
    second: { to: '/profile', action: 'Mở hồ sơ cá nhân' },
    intro: 'Xem tin mới, tìm công cụ hoặc cập nhật thông tin cá nhân từ đầu trang.',
    alt: 'Minh họa thanh công cụ với kính lúp, chuông báo, ảnh đại diện và hộp tin thông báo.',
    steps: [
      ['Mở chuông thông báo', 'Bấm chuông để xem tin. Bấm một tin để mở nội dung liên quan và đánh dấu tin đã đọc.'],
      ['Tìm nhanh công cụ', 'Bấm kính lúp trên thanh đầu trang, gõ tên chức năng và chọn từ kết quả.'],
      ['Mở hồ sơ cá nhân', 'Bấm ảnh đại diện, rồi chọn Hồ sơ cá nhân để xem hoặc cập nhật các trường được phép sửa.'],
    ],
    tip: 'Kính lúp ở đầu trang tìm công cụ; kính lúp trong từng danh sách chỉ lọc danh sách đó.',
  },
];

export function createPatientGuide({navigate, beforeOpen}) {
  const trigger = document.getElementById('btn-patient-guide');
  const dialog = document.getElementById('patient-guide-dialog');
  let owner = null, current = 0;
  dialog.innerHTML = `
    <header class="md-guide-head"><div><span class="md-guide-kicker">Trợ giúp · Cổng bệnh nhân</span><h2 id="patient-guide-title">Hướng dẫn sử dụng DrMayDay</h2></div>
      <button type="button" id="patient-guide-close" class="md-action" aria-label="Đóng hướng dẫn" autofocus>×</button></header>
    <div class="md-guide-layout">
      <nav class="md-guide-nav" aria-label="Chủ đề hướng dẫn"><p>Chọn chủ đề</p>
        ${chapters.map((chapter,i)=>`<button type="button" data-guide-chapter="${i}"><span aria-hidden="true">${i+1}</span>${chapter.tab}</button>`).join('')}
      </nav>
      <article id="patient-guide-chapter" class="md-guide-chapter"></article>
    </div>`;
  const pane = dialog.querySelector('#patient-guide-chapter');
  const close = dialog.querySelector('#patient-guide-close');
  const tabs = [...dialog.querySelectorAll('[data-guide-chapter]')];
  function draw(index, focus = false) {
    const chapter = chapters[index];
    current = index;
    tabs.forEach((btn,i)=>i === index ? btn.setAttribute('aria-current','true') : btn.removeAttribute('aria-current'));
    pane.innerHTML = `<header><span class="md-guide-kicker">Chủ đề ${index+1}/${chapters.length}</span><h3 tabindex="-1">${chapter.title}</h3><p>${chapter.intro}</p></header>
      <figure><img src="${new URL('./patient-guide/'+chapter.key+'.svg',import.meta.url).pathname}" alt="${chapter.alt}" width="640" height="290"><figcaption>Minh họa giao diện · Dữ liệu ví dụ</figcaption></figure>
      <ol class="md-guide-steps">${chapter.steps.map(([label,step])=>`<li><b>${label}</b><p>${step}</p></li>`).join('')}</ol>
      <aside class="md-guide-tip"><b>Lưu ý</b> · ${chapter.tip}</aside>
      <footer class="md-guide-actions">
        <button class="btn btn-primary" type="button" data-guide-route="${chapter.to}">${chapter.action}</button>
        ${chapter.second ? `<button class="btn btn-outline" type="button" data-guide-route="${chapter.second.to}">${chapter.second.action}</button>` : ''}
        <div class="md-guide-paging">
          ${index > 0 ? `<button class="btn btn-outline" type="button" data-guide-step="${index-1}">Trước</button>` : ''}
          ${index < chapters.length-1 ? `<button class="btn btn-outline" type="button" data-guide-step="${index+1}">Tiếp theo</button>` : ''}
        </div>
      </footer>`;
    if (focus) {
      const heading=pane.querySelector('h3');
      heading.focus({preventScroll:true});
      heading.scrollIntoView({block:'nearest'});
    }
  }
  trigger.addEventListener('click',()=>{
    if (!owner || trigger.hidden || dialog.open || document.querySelector('dialog[open], #dialog-root:not([hidden])')) return;
    beforeOpen?.();
    draw(current);
    dialog.showModal();
    close.focus({preventScroll:true});
    dialog.scrollTop = 0;
  });
  function dismiss() {
    dialog.close();
    if (owner && !trigger.hidden) trigger.focus({preventScroll:true});
  }
  close.addEventListener('click',dismiss);
  dialog.addEventListener('cancel',event=>{
    event.preventDefault();
    dismiss();
  });
  dialog.addEventListener('click',event=>{
    const control=event.target.closest('button');
    if (!control) return;
    const { guideChapter, guideStep, guideRoute }=control.dataset;
    if (guideChapter != null || guideStep != null) draw(Number(guideChapter ?? guideStep),true);
    if (guideRoute && owner) {
      dialog.close();
      void navigate(guideRoute);
    }
  });
  return {
    sync(user) {
      const next = user?.role === 'patient' ? String(user.id) : null;
      trigger.hidden = next === null;
      if (owner !== next) {
        owner = next;
        if (dialog.open) dialog.close();
        current = 0;
        pane.replaceChildren();
      }
    },
  };
}
