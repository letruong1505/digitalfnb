package main

import ("bytes";"os";"path/filepath";"strings";"testing")

func TestTextFallback(t *testing.T) {
	body := `<div class="rc"><div class="c shop">Tạp hóa Đức Thắng</div><div class="c">Hóa đơn HD001</div><hr><table><tr><td>Mì tôm Hảo Hảo thùng 30 gói đặc biệt</td><td class="r">150.000</td></tr><tr><td>2 × 5.000</td><td class="r">10.000</td></tr></table><hr><div class="big">Tổng cộng 160.000đ</div></div>`
	lines := htmlToLines(body, 32)
	j := strings.Join(lines, "\n")
	for _, w := range []string{"Tap hoa", "Thang", "150.000", "2 x 5.000", "Tong cong 160.000d"} {
		if !strings.Contains(j, w) { t.Fatalf("thiếu %q trong:\n%s", w, j) }
	}
	for _, l := range lines { if len(l) > 32 { t.Fatalf("dòng dài %d: %q", len(l), l) } }
	f := filepath.Join(t.TempDir(), "raw")
	t.Setenv("DS_PRINT_BROWSER", filepath.Join(t.TempDir(), "khong-co"))
	t.Setenv("DS_PRINT_RAWFILE", f)
	if err := rawPrint(body, "58", "x", 2, true, false); err != nil { t.Fatal(err) }
	b, _ := os.ReadFile(f)
	if !strings.Contains(string(b), "Tap hoa") { t.Fatalf("không in chữ dự phòng: %q", b) }
	t.Log("\n" + j)
}

func TestTextStyled(t *testing.T) {
	body := `<div class="rc"><div class="c shop">Quán nhậu Hải</div><div class="c">Hùng Châu</div><hr><div class="c big">HÓA ĐƠN BÁN HÀNG</div><div class="c">HD000003 · 09/12 22:52/2026</div><div class="c big">Bàn 1</div><div>Thu ngân: Anh Hai</div><hr><table><tr><td colspan="3">Bia Tiger Nâu lon</td></tr><tr><td>3 Lon x 17.000</td><td></td><td class="r">51.000</td></tr></table><hr><table><tr><td class="big">TỔNG CỘNG</td><td colspan="2" class="r big">51.000</td></tr><tr><td>Tiền mặt</td><td colspan="2" class="r">51.000</td></tr></table><hr><div class="c">Cảm ơn quý khách!</div></div>`
	rows := htmlToRows(body, 44)
	var shop, tot *prow
	for i := range rows {
		if strings.HasPrefix(rows[i].Text, "Quan nhau") { shop = &rows[i] }
		if strings.HasPrefix(rows[i].Text, "TONG CONG") { tot = &rows[i] }
		if len(rows[i].Text) > 44 { t.Fatalf("dòng dài: %q", rows[i].Text) }
	}
	if shop == nil || !shop.Center || !shop.Bold || shop.Size != 2 { t.Fatalf("tên quán phải giữa, đậm, cỡ lớn: %+v", shop) }
	if tot == nil || !tot.Bold || tot.Size != 1 || len(tot.Text) != 44 { t.Fatalf("tổng cộng: %+v", tot) }
	for _, r := range rows { t.Logf("%v %v %d |%s|", r.Center, r.Bold, r.Size, r.Text) }
	b := escposRows(rows, "80", 3, true, false)
	if !bytes.Contains(b, []byte{0x1D, 0x4C, 24, 0}) || !bytes.Contains(b, []byte{0x1D, 0x21, 0x11}) { t.Fatal("thiếu lệnh lề / cỡ chữ") }
}
