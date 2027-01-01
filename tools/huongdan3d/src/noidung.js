/* Nội dung hướng dẫn Digital FnB: hai nhóm bước (nhà hàng, quán ăn / coffee, đồ uống), góc máy quay, màn hình minh họa (quán mẫu Quán Cây Bàng) */
import { kit, drawPhoneApp } from './mock.js';

export const TITLE = 'Digital FnB';
const O = '#c2410c', OD = '#9a3412';
const K = kit({ name: 'Digital FnB', shop: 'Quán Cây Bàng', bg: '#faf7f2', head: '#1f2937', headR: '#fdba74', acc: O, accD: OD, soft: '#fff1e8', key: 'DS1.' });
const B = (t, c) => '<b class="btn' + (c ? ' ' + c : '') + '">' + t + '</b>';

const MON = [[0.56, 1.78, 1.0], [0.42, 1.58, -0.28]];
const P_MON = [0.42, 1.95, -0.28], P_KPRN = [-0.25, 1.15, -1.95], P_TAB = [0.75, 1.3, -2.1], P_QR = [-2.05, 1.0, -0.5], P_PHONE = [-0.25, 1.36, -0.03], P_TV = [1.0, 2.45, -2.7], P_LPRN = [1.45, 1.1, -1.92];
const WIDE = [[0.1, 2.3, 2.6], [-0.45, 1.15, -0.8]];

function menu(c, W, H) {
  K.bg(c, W, H, 'Thực đơn');
  K.btn(c, 24, 92, 250, 48, '+ Món có công thức', true, true); K.btn(c, 288, 92, 210, 48, '+ Món / đồ uống'); K.btn(c, 512, 92, 180, 48, '+ Nguyên liệu');
  K.card(c, 24, 156, W * 0.52, H - 180);
  K.rows(c, 46, 190, W * 0.52 - 44, [['Món', 4], ['Nhóm', 2], ['Giá bán', 2, 'r']], [['Cơm gà xối mỡ', 'Món chính', '45.000'], ['Bún bò Huế', 'Món chính', '50.000'], ['Trà sữa trân châu', 'Đồ uống', '30.000'], ['Cà phê sữa đá', 'Đồ uống', '25.000'], ['Rau muống xào tỏi', 'Món rau', '35.000']], 0, 62);
  const x = W * 0.52 + 48, w = W - x - 24;
  K.card(c, x, 156, w, H - 180, 'Công thức: Cơm gà xối mỡ');
  K.rows(c, x + 22, 226, w - 44, [['Nguyên liệu', 4], ['Định lượng', 3, 'r']], [['Đùi gà', '1 cái'], ['Gạo', '150 g'], ['Dầu ăn', '20 ml'], ['Dưa leo', '40 g']], -1, 54);
  K.wrap(c, 'Bán một phần, kho nguyên liệu tự trừ theo định lượng.', x + 22, H - 110, 18, '#475569', w - 44, 26);
}
function dinecfg(c, W, H) {
  K.bg(c, W, H, 'Khu, bàn & trạm in');
  K.card(c, 24, 96, W * 0.56, H - 120, 'Khu / tầng');
  ['Tầng 1', 'Sân vườn'].forEach((a, k) => {
    const y = 160 + k * 200; K.text(c, a, 46, y, 20, '#0f172a', 800); K.btn(c, W * 0.56 - 210, y - 20, 180, 40, '+ Thêm nhiều bàn');
    for (let i = 0; i < 6; i++) { const bx = 46 + i * ((W * 0.56 - 60) / 6); K.fillRR(c, bx, y + 30, (W * 0.56 - 60) / 6 - 14, 96, 14, i === 2 && k === 0 ? '#fff1e8' : '#f8fafc', i === 2 && k === 0 ? O : '#d9e0e8'); K.text(c, 'Bàn ' + (k * 6 + i + 1), bx + ((W * 0.56 - 60) / 6 - 14) / 2, y + 78, 18, '#0f172a', 700, 'center'); }
  });
  K.btn(c, 46, H - 96, 200, 50, '+ Thêm khu');
  const x = W * 0.56 + 48, w = W - x - 24;
  K.card(c, x, 96, w, 300, 'Trạm chế biến & máy in phiếu');
  [['Bếp', 'Máy in bếp'], ['Bar', 'Máy in bar']].forEach(([a, b], i) => { const y = 168 + i * 56; K.fillRR(c, x + 22, y - 22, w - 44, 46, 10, '#f8fafc'); K.text(c, a, x + 40, y, 19, '#0f172a', 800); K.text(c, b, x + w - 40, y, 18, '#475569', 600, 'right'); });
  K.btn(c, x + 22, 300, w - 44, 46, '+ Thêm trạm (vd Quầy bia, Nướng)');
  K.card(c, x, 412, w, H - 436, 'Khách gọi món bằng mã QR');
  K.tick(c, x + 24, 478, 'Cho phép khách gọi món bằng QR');
  K.btn(c, x + 22, H - 96, w - 44, 50, 'In mã QR các bàn', true, true);
}
function pay(c, W, H) {
  K.bg(c, W, H, 'Sơ đồ bàn · Bàn 3');
  K.card(c, 24, 96, W * 0.55, H - 120, 'Thanh toán Bàn 3');
  K.rows(c, 46, 166, W * 0.55 - 44, [['Món', 5], ['SL', 1, 'r'], ['Tiền', 2, 'r']], [['Cơm gà xối mỡ', '2', '90.000'], ['Bún bò Huế', '1', '50.000'], ['Trà sữa trân châu', '2', '60.000'], ['Cà phê sữa đá', '1', '25.000']], -1, 56);
  K.text(c, 'Khách cần trả', 46, H - 150, 22, '#64748b', 700); K.text(c, '225.000 đ', W * 0.55, H - 150, 38, OD, 900, 'right');
  K.btn(c, 46, H - 104, 180, 52, 'Tiền mặt'); K.btn(c, 240, H - 104, 200, 52, 'Chuyển khoản', true, true); K.btn(c, 454, H - 104, W * 0.55 - 454, 52, 'In hóa đơn');
  const x = W * 0.55 + 48, w = W - x - 24;
  K.card(c, x, 96, w, H - 120, 'Mã VietQR');
  K.qr(c, x + (w - 260) / 2, 170, 260, 13);
  K.text(c, '225.000 đ · Bàn 3', x + w / 2, 480, 24, '#0f172a', 800, 'center');
  K.wrap(c, 'Khách quét bằng app ngân hàng. Bật tự xác nhận thì tiền về là phần mềm báo.', x + 22, 530, 18, '#475569', w - 44, 26);
}
function stock(c, W, H) {
  K.bg(c, W, H, 'Nguyên liệu & kho');
  K.btn(c, 24, 92, 200, 48, '+ Nguyên liệu', true, true); K.btn(c, 238, 92, 160, 48, 'Xuất Excel');
  K.card(c, 24, 156, W - 48, H - 180);
  K.rows(c, 46, 190, W - 92, [['Nguyên liệu', 4], ['Tồn', 2, 'r'], ['Giá vốn', 2, 'r'], ['Tình trạng', 3]], [
    ['Đùi gà', '18 cái', '22.000', ['Đủ dùng', '#e7f7ee', '#0f7d3f']], ['Gạo', '12,4 kg', '18.000', ['Đủ dùng', '#e7f7ee', '#0f7d3f']],
    ['Sữa tươi', '2,1 lít', '32.000', ['Sắp hết', '#fff1e8', O]], ['Trân châu đen', '1,8 kg', '45.000', ['Đủ dùng', '#e7f7ee', '#0f7d3f']],
    ['Cà phê bột', '0,6 kg', '220.000', ['Sắp hết', '#fff1e8', O]], ['Dầu ăn', '4 lít', '52.000', ['Đủ dùng', '#e7f7ee', '#0f7d3f']],
  ], 2, 62);
}
function drinkcfg(c, W, H) {
  K.bg(c, W, H, 'Quán đồ uống');
  K.card(c, 24, 96, W * 0.42, 190, 'Kiểu quán');
  K.btn(c, 46, 160, W * 0.42 / 2 - 34, 56, 'Nhà hàng / Quán ăn'); K.btn(c, W * 0.42 / 2 + 24, 160, W * 0.42 / 2 - 34, 56, 'Coffee / Đồ uống', true, true);
  K.card(c, 24, 302, W * 0.42, H - 326, 'Máy in tem');
  K.field(c, 46, 366, W * 0.42 - 44, 'Loại máy', 'Máy in tem (Xprinter, Gprinter… lệnh TSPL)'); K.field(c, 46, 444, W * 0.42 - 44, 'Khổ tem', '50 × 30 mm');
  K.tick(c, 48, 536, 'Tự in tem cho từng ly khi thanh toán'); K.tick(c, 48, 576, 'Màn hình gọi số đọc to "Mời số … nhận đồ"');
  const x = W * 0.42 + 48, w = W - x - 24;
  K.card(c, x, 96, w, H - 120, 'Lựa chọn');
  [['Size', ['M', 'L +10.000']], ['Đường', ['100%', '70%', '50%', '30%', '0%']], ['Đá', ['Bình thường', 'Ít đá', 'Không đá']], ['Topping (chọn nhiều)', ['Trân châu +5.000', 'Pudding +7.000', 'Thạch +5.000']]].forEach(([g, items], i) => {
    const y = 170 + i * 104; K.text(c, g, x + 22, y, 20, '#0f172a', 800);
    let xx = x + 22; items.forEach((s, j) => { xx += K.pill(c, xx, y + 42, s, j === 0 ? '#fff1e8' : '#f1f5f9', j === 0 ? OD : '#334155') + 10; });
  });
  K.btn(c, x + 22, H - 96, w - 44, 50, 'Lưu cài đặt quán đồ uống', true, true);
}
function recipeL(c, W, H) {
  K.bg(c, W, H, 'Thực đơn · Trà sữa trân châu');
  K.card(c, 24, 96, W * 0.5, H - 120, 'Công thức cho 1 ly size M');
  K.rows(c, 46, 166, W * 0.5 - 44, [['Nguyên liệu', 4], ['Định lượng', 3, 'r']], [['Trà đen', '150 ml'], ['Sữa tươi', '60 ml'], ['Đường nước', '20 ml'], ['Ly nhựa + nắp', '1 bộ']], -1, 56);
  const x = W * 0.5 + 48, w = W - x - 24;
  K.card(c, x, 96, w, 250, 'Size L');
  K.text(c, 'Giá cộng thêm', x + 22, 168, 18, '#64748b', 700); K.text(c, '+10.000 đ', x + w - 22, 168, 22, OD, 900, 'right');
  K.text(c, 'Định lượng tăng', x + 22, 214, 18, '#64748b', 700); K.text(c, '× 1,3', x + w - 22, 214, 22, OD, 900, 'right');
  K.wrap(c, 'Bán ly size L, kho tự trừ nhiều hơn theo tỉ lệ này.', x + 22, 266, 18, '#475569', w - 44, 26);
  K.card(c, x, 362, w, H - 386, 'Topping: Trân châu');
  K.text(c, 'Nguyên liệu thêm / ly', x + 22, 430, 18, '#64748b', 700); K.text(c, 'Trân châu đen 40 g', x + 22, 466, 20, '#0f172a', 800);
  K.wrap(c, 'Chọn topping nào, kho trừ thêm nguyên liệu của topping đó.', x + 22, 520, 18, '#475569', w - 44, 26);
}
function report(c, W, H) {
  K.bg(c, W, H, 'Báo cáo · 7 ngày');
  [['Doanh thu', '32.480.000 đ'], ['Lãi gộp', '12.130.000 đ'], ['Số hóa đơn', '936']].forEach(([a, b], i) => { const x = 24 + i * ((W - 48 + 16) / 3); K.card(c, x, 96, (W - 48 - 32) / 3, 110); K.text(c, a, x + 22, 130, 18, '#64748b', 700); K.text(c, b, x + 22, 172, 30, i === 1 ? OD : '#0f172a', 900); });
  K.card(c, 24, 222, W * 0.62, H - 246, 'Doanh thu theo ngày');
  const v = [3.9, 4.2, 4.0, 4.6, 5.1, 6.0, 5.4], bw = (W * 0.62 - 90) / 7;
  v.forEach((n, i) => { const h = n / 6 * (H - 390); const x = 50 + i * bw; K.fillRR(c, x, H - 64 - h, bw - 18, h, 8, i === 5 ? OD : '#f5b48c'); K.text(c, ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'][i], x + (bw - 18) / 2, H - 44, 16, '#64748b', 700, 'center'); });
  const x = W * 0.62 + 48, w = W - x - 24;
  K.card(c, x, 222, w, H - 246, 'Bán chạy');
  [['Trà sữa trân châu', '286 ly'], ['Cà phê sữa đá', '241 ly'], ['Cơm gà xối mỡ', '158 phần'], ['Bún bò Huế', '121 tô']].forEach(([a, b], i) => { const y = 290 + i * 52; K.text(c, a, x + 22, y, 18, '#1e293b', 600, 'left', w - 150); K.text(c, b, x + w - 22, y, 18, '#0f172a', 800, 'right'); });
  K.btn(c, x + 22, H - 96, w - 44, 52, 'Xuất Excel', true, true);
}
const phoneApp = (c, W, H) => drawPhoneApp(c, W, H, 'Digital FnB', O, [['Bàn 3 · Tầng 1', '4 món · 25 phút', '225.000'], ['Bàn 5 · Tầng 1', '2 món · 8 phút', '80.000'], ['Bàn 8 · Sân vườn', 'Khách gọi qua QR', 'Mới'], ['Mang đi #25', 'Đang pha', '36.000']]);

/* các bước dùng chung hai kiểu quán */
const S_FB = { title: 'Giờ vàng, khuyến mãi và bài Facebook', t: [19.9, 24.6], cam: 'scene', shot: 2.6,
  html: '<ol><li>Mục <b>Giờ vàng & khuyến mãi</b>: đặt giảm giá theo khung giờ, theo món, hoặc bấm ' + B('+ Tạo combo', 'pri') + '.</li>' +
    '<li>Ở form món hoặc chương trình khuyến mãi, bấm ' + B('Soạn bài Facebook') + ': ảnh và nội dung được soạn sẵn.</li>' +
    '<li>Bấm ' + B('Sao chép và mở Facebook', 'pri') + ', dán vào trang của quán rồi đăng.</li></ol>' };
const S_REPORT = { title: 'Báo cáo và sổ quỹ', t: 0.6, cam: MON, pos: report,
  html: '<ol><li>Mục <b>Báo cáo</b>: doanh thu, lãi, món bán chạy theo ngày, tuần, tháng hoặc khoảng tự chọn.</li>' +
    '<li>Bấm ' + B('Xuất Excel', 'grn') + ' để gửi kế toán.</li><li>Mục <b>Sổ quỹ</b>: ghi thu, chi. Cuối ngày đối chiếu tiền mặt với số trên máy.</li></ol>' +
    '<div class="tip">Chỉ người có quyền xem giá vốn mới thấy lãi.</div>' };
const S_STAFF = { title: 'Nhân viên và điện thoại', t: 0.6, cam: WIDE, pos: K.staff, phone: phoneApp,
  tags: [['Điện thoại dùng cùng wifi', 'sea', P_PHONE], ['Máy thu ngân', '', P_MON]],
  html: '<ol><li>Cài đặt, phần <b>Nhân viên & mã PIN</b>: bấm ' + B('+ Thêm nhân viên', 'pri') + ', chọn vai trò (thu ngân, thủ kho, kế toán, quản lý) và đặt mã PIN.</li>' +
    '<li>Nhân viên phục vụ cài ứng dụng Digital FnB trên điện thoại, bắt cùng wifi với máy thu ngân là gọi món, xem bàn được ngay.</li>' +
    '<li>Máy tính bảng đặt ở bếp, bar mở mục <b>Bếp / Bar</b> để xem món cần làm.</li></ol>' };
const S_LIC = { title: 'Thông tin bản quyền và hỗ trợ', t: 0.6, cam: MON, pos: K.license,
  html: '<ol><li>Phần mềm cho dùng thử 15 ngày, đầy đủ tính năng.</li>' +
    '<li>Vào mục <b>Thông tin bản quyền</b>, bấm ' + B('Mua bản quyền', 'pri') + '. Chuyển khoản xong, phần mềm tự nhận mã và kích hoạt trong khoảng 1 phút. Chưa thấy thì bấm ' + B('Nhận mã đã mua') + '.</li>' +
    '<li>Cập nhật phần mềm ở mục <b>Cài đặt</b>. Dữ liệu bán hàng được giữ nguyên.</li></ol>' +
    '<div class="tip">Hỗ trợ: Zalo 0968.646.853, email hotro@namlinh.com.vn, từ 8:00 đến 18:00.</div>' };

const FOOD = [
  { title: 'Thực đơn và công thức', t: 0.6, cam: MON, pos: menu,
    html: '<ol><li>Vào mục <b>Thực đơn</b>. Món bán kèm nguyên liệu thì bấm ' + B('+ Món có công thức', 'pri') + ', món mua về bán lại thì bấm ' + B('+ Món / đồ uống') + '.</li>' +
      '<li>Nhập tên, nhóm, giá bán. Với món có công thức, thêm từng nguyên liệu và định lượng cho một phần.</li>' +
      '<li>Đã có danh sách trong Excel (KiotViet, MISA): dùng mục <b>Nhập từ Excel</b>.</li></ol>' +
      '<div class="tip">Có công thức thì mỗi lần bán, kho nguyên liệu tự trừ đúng định lượng.</div>' },
  { title: 'Khu, bàn và trạm in', t: 0.6, cam: [[0.7, 2.45, 2.05], [-0.6, 1.0, -0.9]], pos: dinecfg,
    tags: [['Mã QR gọi món trên bàn', 'amber', P_QR], ['Máy in phiếu bếp', 'sea', P_KPRN], ['Máy tính bảng ở bar', 'sea', P_TAB]],
    html: '<ol><li>Mục <b>Khu, bàn & trạm in</b>: bấm ' + B('+ Thêm khu') + ' (Tầng 1, Sân vườn…), rồi ' + B('+ Thêm nhiều bàn') + '.</li>' +
      '<li>Phần <b>Trạm chế biến & máy in phiếu</b>: tạo trạm Bếp, Bar và chọn máy in cho từng trạm. Món thuộc trạm nào thì phiếu in ra ở trạm đó.</li>' +
      '<li>Muốn khách tự gọi món: tích <b>Cho phép khách gọi món bằng QR</b>, bấm ' + B('In mã QR các bàn', 'pri') + ' rồi dán lên bàn.</li></ol>' },
  { title: 'Khách quét mã QR gọi món tại bàn', t: [0, 4.7], cam: 'scene', shot: 3.8,
    html: '<ol><li>Khách quét mã QR trên bàn bằng điện thoại, chọn món rồi gửi.</li>' +
      '<li>Máy thu ngân báo <b>🔔 Khách gọi món</b> ở đúng bàn trên <b>Sơ đồ bàn</b>.</li>' +
      '<li>Nhân viên cũng gọi món được: chạm vào bàn trên Sơ đồ bàn, chạm món bên trái để thêm.</li></ol>' +
      '<div class="tip">Khách cần bắt wifi của quán để gửi món. Tên, mật khẩu wifi nhập ở phần gọi món bằng QR.</div>' },
  { title: 'Bếp, bar nhận phiếu', t: [4.8, 9.7], cam: 'scene', shot: 3.4,
    html: '<ol><li>Món gửi đi được in phiếu ở máy in của trạm (Bếp, Bar) đã chọn.</li>' +
      '<li>Máy tính bảng ở bếp, bar mở mục <b>Bếp / Bar</b>: thấy món cần làm theo thứ tự.</li>' +
      '<li>Làm xong bấm ' + B('Xong', 'grn') + ' từng món, hoặc ' + B('Xong cả phiếu', 'grn') + '.</li></ol>' },
  { title: 'Thanh toán và in hóa đơn', t: 0.6, cam: MON, pos: pay,
    html: '<ol><li>Trên <b>Sơ đồ bàn</b>, chạm bàn khách muốn tính tiền, bấm ' + B('Thanh toán', 'pri') + '.</li>' +
      '<li>Chọn ' + B('Tiền mặt') + ' hoặc ' + B('Chuyển khoản') + '. Chuyển khoản hiện mã VietQR có sẵn số tiền.</li>' +
      '<li>Bấm ' + B('In hóa đơn') + ', hoặc bật tự in trong Cài đặt.</li></ol>' +
      '<div class="tip">Số tài khoản nhận tiền nhập ở Cài đặt, phần Nhận chuyển khoản.</div>' },
  { title: 'Nguyên liệu, nhập hàng và kiểm kho', t: 0.6, cam: MON, pos: stock,
    html: '<ol><li>Mục <b>Nguyên liệu & kho</b>: xem tồn của từng nguyên liệu, nguyên liệu sắp hết được đánh dấu.</li>' +
      '<li>Mục <b>Nhập nguyên liệu</b>: tạo phiếu nhập, ghi số lượng và giá nhập.</li>' +
      '<li>Mục <b>Kiểm kho</b>: nhập số đếm thực tế để phần mềm ghi chênh lệch.</li></ol>' },
  S_FB, S_REPORT, S_STAFF, S_LIC,
];

const DRINK = [
  { title: 'Chọn kiểu quán và các lựa chọn đồ uống', t: 0.6, cam: MON, pos: drinkcfg,
    html: '<ol><li>Lần đầu mở phần mềm, chọn kiểu quán <b>Coffee / Đồ uống</b>. Đổi lại sau ở mục <b>Quán đồ uống</b>, phần Kiểu quán.</li>' +
      '<li>Mục <b>Quán đồ uống</b> có sẵn mẫu size, đường, đá, topping. Sửa giá cộng thêm, bấm ' + B('+ Thêm nhóm') + ' hoặc ' + B('+ Thêm lựa chọn') + ' nếu cần.</li>' +
      '<li>Chọn máy in tem dán ly và khổ tem, tích <b>Tự in tem cho từng ly khi khách thanh toán ở quầy</b>.</li>' +
      '<li>Bấm ' + B('Lưu cài đặt quán đồ uống', 'pri') + '.</li></ol>' },
  { title: 'Quầy order: size, đường, đá, topping', t: [9.9, 13.6], cam: 'scene', shot: 3.0,
    html: '<ol><li>Vào mục <b>Quầy order</b>, bấm vào đồ uống để chọn size, đường, đá, topping. Giá tự cộng theo lựa chọn.</li>' +
      '<li>Chọn ' + B('Mang đi') + ' hoặc ' + B('Tại chỗ') + ', thu tiền bằng ' + B('Tiền mặt') + ' hoặc ' + B('Chuyển khoản') + '.</li>' +
      '<li>Mỗi đơn có <b>số thứ tự</b> trong ngày để gọi khách nhận đồ.</li></ol>' +
      '<div class="tip">Khách ngồi lại trả khi về: tích <b>Cho phép gửi pha chế trước, thu tiền sau</b> trong mục Quán đồ uống, rồi bấm ' + B('Gửi pha chế trước, thu tiền sau') + ' ở quầy.</div>' },
  { title: 'Tem dán ly và pha chế', t: [13.8, 16.2], cam: 'scene', shot: 1.6,
    tags: [['Máy in tem dán ly', 'sea', P_LPRN]],
    html: '<ol><li>Thu tiền xong, máy in tem ra tem cho từng ly: số thứ tự, size, đường, đá, topping.</li>' +
      '<li>Người pha chế mở mục <b>Pha chế & gọi số</b> trên máy tính bảng, làm theo tem và danh sách món.</li>' +
      '<li>Tem bị hỏng thì bấm nút ' + B('Tem') + ' trên phiếu để in lại.</li></ol>' },
  { title: 'Gọi số nhận đồ', t: [16.3, 19.5], cam: 'scene', shot: 1.2,
    html: '<ol><li>Pha xong, ở mục <b>Pha chế & gọi số</b> bấm ' + B('Xong · gọi số', 'pri') + ': màn hình gọi số hiện số và đọc to “Mời số … nhận đồ”.</li>' +
      '<li>Bấm ' + B('Màn hình gọi số cho khách') + ' để mở màn hình này trên tivi hoặc máy tính bảng hướng về khách.</li>' +
      '<li>Khách nhận rồi bấm ' + B('Đã giao', 'grn') + '. Khách chưa tới thì ' + B('Gọi lại') + '.</li></ol>' },
  { title: 'Công thức theo size và topping', t: 0.6, cam: MON, pos: recipeL,
    html: '<ol><li>Ở mục <b>Thực đơn</b>, mở đồ uống và nhập công thức cho 1 ly size chuẩn.</li>' +
      '<li>Size lớn có giá cộng thêm và tỉ lệ tăng định lượng, nên kho trừ đúng theo size.</li>' +
      '<li>Topping có <b>Nguyên liệu thêm / ly</b>: khách chọn topping nào, kho trừ thêm nguyên liệu đó.</li></ol>' },
  { title: 'Khách quét mã QR gọi món tại bàn', t: [0, 4.7], cam: 'scene', shot: 3.8,
    html: '<ol><li>Quán có bàn ngồi: bật gọi món bằng QR ở mục <b>Khu, bàn & trạm in</b> và in mã dán lên bàn.</li>' +
      '<li>Khách quét mã, chọn đồ uống và lựa chọn, rồi gửi.</li><li>Đơn hiện ở quầy và chuyển sang pha chế như đơn gọi tại quầy.</li></ol>' },
  S_FB, S_REPORT, S_STAFF, S_LIC,
];

export const MODES = [
  { id: 'food', name: 'Nhà hàng / Quán ăn', steps: FOOD },
  { id: 'drink', name: 'Coffee / Đồ uống', steps: DRINK },
];
