package main

import (
	"time"
	"strings"
	"testing"
)

func TestDineFlow(t *testing.T) {
	db, err := OpenDB(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	owner := &User{ID: "o", Name: "Chủ", Role: "owner"}
	waiter := &User{ID: "w", Name: "Lan", Role: "cashier"}
	beer, err := db.SaveProduct(ProductReq{Product: Product{Name: "Bia Tiger", Unit: "lon", Price: 20000, Station: "bar"}}, owner)
	if err != nil {
		t.Fatal(err)
	}
	crab, _ := db.SaveProduct(ProductReq{Product: Product{Name: "Ghẹ hấp", Unit: "kg", Price: 0, Station: "bep", Weighed: true}}, owner)
	ar, err := db.SaveArea(Area{Name: "Sân vườn"})
	if err != nil {
		t.Fatal(err)
	}
	t1, _ := db.SaveTable(Table{AreaID: ar.ID, Name: "Bàn 1", Seats: 4})
	t2, _ := db.SaveTable(Table{AreaID: ar.ID, Name: "Bàn 2", Seats: 4})
	if _, err := db.SaveTable(Table{AreaID: ar.ID, Name: "bàn 1"}); err == nil {
		t.Fatal("trùng tên bàn phải lỗi")
	}

	b, err := db.BillOpen(t1.ID, 3, waiter)
	if err != nil {
		t.Fatal(err)
	}
	if b2, _ := db.BillOpen(t1.ID, 0, waiter); b2.ID != b.ID {
		t.Fatal("một bàn một đơn")
	}

	// món thời giá phải có giá
	if _, _, err := db.BillEdit(b.ID, BillEdit{Ops: []BillOp{{Op: "add", PID: crab.ID, Qty: 1.2}}}, waiter); err == nil {
		t.Fatal("thiếu giá phải lỗi")
	}
	b, jobs, err := db.BillEdit(b.ID, BillEdit{Ops: []BillOp{{Op: "add", PID: beer.ID, Qty: 6}, {Op: "add", PID: crab.ID, Qty: 1.2, Price: 350000, Note: "ít cay"}}}, waiter)
	if err != nil || len(jobs) != 0 {
		t.Fatal(err, jobs)
	}
	if b.total() != 6*20000+420000 {
		t.Fatalf("total %v", b.total())
	}

	// gửi: 2 trạm
	b, jobs, err = db.BillSend(b.ID, waiter)
	if err != nil || len(jobs) != 2 {
		t.Fatal(err, jobs)
	}
	if _, _, err := db.BillSend(b.ID, waiter); err == nil {
		t.Fatal("không còn món mới")
	}

	// gọi thêm món đã gửi → dòng mới, chỉ phiếu phần thêm
	var bl BillLine
	for _, l := range b.Lines {
		if l.PID == beer.ID {
			bl = l
		}
	}
	b, _, _ = db.BillEdit(b.ID, BillEdit{Ops: []BillOp{{Op: "qty", Line: bl.ID, Qty: 10}}}, waiter)
	b, jobs, _ = db.BillSend(b.ID, waiter)
	if len(jobs) != 1 || jobs[0].Lines[0].Qty != 4 {
		t.Fatalf("jobs %+v", jobs)
	}

	// trả bớt món đã gửi: cần lý do, sinh phiếu hủy
	if _, _, err := db.BillEdit(b.ID, BillEdit{Ops: []BillOp{{Op: "qty", Line: bl.ID, Qty: 5}}}, waiter); err == nil {
		t.Fatal("thiếu lý do")
	}
	b, jobs, err = db.BillEdit(b.ID, BillEdit{Ops: []BillOp{{Op: "qty", Line: bl.ID, Qty: 5, Reason: "khách đổi ý"}}}, waiter)
	if err != nil || len(jobs) != 1 || jobs[0].Kind != "cancel" || jobs[0].Lines[0].Qty != 1 {
		t.Fatal(err, jobs)
	}

	// chuyển bàn rồi gộp
	b, err = db.BillMove(b.ID, t2.ID, waiter)
	if err != nil || b.TableName != "Bàn 2" {
		t.Fatal(err)
	}
	o2, _ := db.BillOpen(t1.ID, 2, waiter)
	db.BillEdit(o2.ID, BillEdit{Ops: []BillOp{{Op: "add", PID: beer.ID, Qty: 1}}}, waiter)
	m, err := db.BillMove(o2.ID, t2.ID, waiter)
	if err != nil || m.ID != b.ID {
		t.Fatal("gộp vào đơn bàn đích", err)
	}
	b = m
	if openBillFor(&State{Bills: map[string]*Bill{}}, t1.ID) != nil {
		t.Fatal()
	}

	// tách bill: trả 3 lon, tiền mặt
	var beerLine string
	for _, l := range b.Lines {
		if l.PID == beer.ID && l.Sent > 0 {
			beerLine = l.ID
			break
		}
	}
	inv, b, err := db.BillPay(b.ID, BillPay{CID: "p1", Lines: []BillPayLine{{Line: beerLine, Qty: 3}}, Method: "cash", Given: 100000}, waiter)
	if err != nil || inv.Total != 60000 || inv.Table != "Bàn 2" || b.Status != "open" {
		t.Fatalf("%v %+v", err, inv)
	}
	// gửi lại cùng CID → không trùng
	if inv2, _, _ := db.BillPay(b.ID, BillPay{CID: "p1", Method: "cash"}, waiter); inv2.ID != inv.ID {
		t.Fatal("idempotent")
	}
	// trả phần còn lại: tiền mặt + chuyển khoản
	rest := b.total()
	inv, b, err = db.BillPay(b.ID, BillPay{CID: "p2", Method: "mix", BankPart: 200000, Given: rest - 200000}, waiter)
	if err != nil || b.Status != "closed" || inv.Total != rest || inv.Bank != 200000 {
		t.Fatalf("%v %+v %+v", err, inv, b)
	}
	// bàn trống lại
	nb, _ := db.BillOpen(t2.ID, 1, waiter)
	if nb.ID == b.ID {
		t.Fatal("bàn phải trống")
	}
	// hủy đơn chưa gửi
	if _, _, err := db.BillCancel(nb.ID, "", waiter); err != nil {
		t.Fatal(err)
	}
	if err := db.DeleteTable(t2.ID); err != nil {
		t.Fatal(err)
	}
	if err := db.DeleteArea(ar.ID); err == nil {
		t.Fatal("khu còn bàn")
	}
}

func TestNaturalLess(t *testing.T) {
	if !naturalLess("Bàn 2", "Bàn 10") || naturalLess("Bàn 10", "Bàn 2") {
		t.Fatal()
	}
}

func TestTicketHTML(t *testing.T) {
	j := ticketJob{Kind: "cancel", Table: "SV 1", Area: "Sân vườn", Staff: "Lan", Guests: 3, Time: nowMs(), Lines: []ticketLine{{Name: "Ghẹ <hấp>", Unit: "kg", Note: "ít cay", Qty: 1.2}}}
	h := ticketHTML(j, &Station{Name: "Bếp"})
	for _, w := range []string{"HỦY MÓN", "SV 1", "BẾP", "Ghẹ &lt;hấp&gt;", "ít cay", "1,2"} {
		if !strings.Contains(h, w) {
			t.Fatalf("thiếu %q trong %s", w, h)
		}
	}
}

func TestKitchenReadyAndResv(t *testing.T) {
	db, _ := OpenDB(t.TempDir())
	owner := &User{ID: "o", Name: "Chủ", Role: "owner"}
	dish, _ := db.SaveProduct(ProductReq{Product: Product{Name: "Gỏi", Unit: "dĩa", Price: 50000, Station: "bep"}}, owner)
	water, _ := db.SaveProduct(ProductReq{Product: Product{Name: "Nước", Unit: "chai", Price: 10000, Instant: true}}, owner)
	hold, _ := db.SaveProduct(ProductReq{Product: Product{Name: "Hạt dưa", Unit: "đĩa", Price: 20000}}, owner)
	ar, _ := db.SaveArea(Area{Name: "Tầng 1"})
	t1, _ := db.SaveTable(Table{AreaID: ar.ID, Name: "B1"})
	t2, _ := db.SaveTable(Table{AreaID: ar.ID, Name: "B2"})
	b, _ := db.BillOpen(t1.ID, 2, owner)
	b, _, _ = db.BillEdit(b.ID, BillEdit{Ops: []BillOp{{Op: "add", PID: dish.ID, Qty: 3}, {Op: "add", PID: water.ID, Qty: 1}, {Op: "add", PID: hold.ID, Qty: 1}}}, owner)
	b, _, _ = db.BillSend(b.ID, owner)
	var dl, wl BillLine
	var hl BillLine
	for _, l := range b.Lines { switch l.PID { case dish.ID: dl = l; case water.ID: wl = l; default: hl = l } }
	if dl.Ready != 0 || dl.SentAt == 0 { t.Fatalf("món bếp chưa làm: %+v", dl) }
	if wl.Ready != wl.Sent { t.Fatalf("món lấy ngay coi như ra luôn: %+v", wl) }
	if hl.Ready != 0 { t.Fatalf("món không quầy, không phải lấy ngay: chờ nhân viên bấm: %+v", hl) }
	if b2, err := db.BillReady(b.ID, []string{hl.ID}, false, owner); err != nil || b2.line(hl.ID).Ready != hl.Sent { t.Fatal("nhân viên bấm Ra món", err) }
	b, err := db.BillReady(b.ID, []string{dl.ID}, false, owner)
	if err != nil { t.Fatal(err) }
	for _, l := range b.Lines { if l.PID == dish.ID && l.Ready != 3 { t.Fatalf("ready %v", l.Ready) } }
	// hủy bớt 2 → ready không vượt sent
	b, _, err = db.BillEdit(b.ID, BillEdit{Ops: []BillOp{{Op: "qty", Line: dl.ID, Qty: 1, Reason: "hết"}}}, owner)
	if err != nil { t.Fatal(err) }
	for _, l := range b.Lines { if l.PID == dish.ID && l.Ready != 1 { t.Fatalf("ready sau hủy %v", l.Ready) } }

	// đặt bàn
	at := nowMs() + 3600*1000
	r, err := db.SaveResv(Resv{Name: "Anh Nam", Phone: "0900", Guests: 6, Time: at, TableID: t2.ID}, owner)
	if err != nil { t.Fatal(err) }
	if _, err := db.SaveResv(Resv{Name: "Chị Hoa", Time: at + 1800*1000, TableID: t2.ID}, owner); err == nil { t.Fatal("trùng bàn gần giờ phải lỗi") }
	if _, err := db.SaveResv(Resv{Name: "Chị Hoa", Time: at + 3*3600*1000, TableID: t2.ID}, owner); err != nil { t.Fatal(err) }
	if _, err := db.SeatResv(r.ID, t1.ID, owner); err == nil { t.Fatal("bàn B1 đang có khách") }
	nb, err := db.SeatResv(r.ID, "", owner)
	if err != nil || nb.TableName != "B2" || nb.Guests != 6 { t.Fatal(err, nb) }
	if _, err := db.SeatResv(r.ID, "", owner); err == nil { t.Fatal("đã nhận bàn rồi") }
	var got *Resv
	db.Read(func(s *State) { got = s.Resvs[r.ID] })
	if got.Status != "seated" || got.BillID != nb.ID { t.Fatalf("%+v", got) }
	if err := db.CloseResv(r.ID, "noshow"); err == nil { t.Fatal("đã seated") }
}

func TestDineSyncIdempotent(t *testing.T) {
	db, _ := OpenDB(t.TempDir())
	u := &User{ID: "w", Name: "Lan", Role: "owner"}
	beer, _ := db.SaveProduct(ProductReq{Product: Product{Name: "Bia", Unit: "lon", Price: 20000, Station: "bar"}}, u)
	ar, _ := db.SaveArea(Area{Name: "T1"})
	tb, _ := db.SaveTable(Table{AreaID: ar.ID, Name: "B1"})
	in := DineSync{CID: "off-1", TableID: tb.ID, Guests: 2, Lines: []BillOp{{PID: beer.ID, Qty: 3}}, Send: true}
	b, _, jobs, err := db.DineSync(in, u)
	if err != nil || len(b.Lines) != 1 || b.Lines[0].Qty != 3 || len(jobs) != 1 { t.Fatal(err, b, jobs) }
	b2, _, jobs2, err := db.DineSync(in, u) // gửi lại do mất phản hồi
	if err != nil || b2.ID != b.ID || b2.Lines[0].Qty != 3 || len(jobs2) != 0 { t.Fatalf("trùng: %v %+v %v", err, b2.Lines, jobs2) }
	pay := DineSync{CID: "off-2", TableID: tb.ID, Pay: &BillPay{Method: "cash", Given: 100000}}
	b3, inv, _, err := db.DineSync(pay, u)
	if err != nil || inv == nil || inv.Total != 60000 || b3.Status != "closed" { t.Fatal(err, inv, b3) }
	_, inv2, _, err := db.DineSync(pay, u) // gửi lại lần nữa
	if err != nil || inv2 == nil || inv2.ID != inv.ID { t.Fatal("thanh toán trùng", err) }
	n := 0
	db.Read(func(s *State) { for _, i := range s.Invoices { if !i.Void { n++ } } })
	if n != 1 { t.Fatalf("có %d hóa đơn", n) }
}

func TestQROrder(t *testing.T) {
	db, _ := OpenDB(t.TempDir())
	u := &User{ID: "w", Name: "Lan", Role: "owner"}
	db.Do(func(s *State, tx *Tx) error { s.Settings.SellNegative = false; tx.put("settings", "", s.Settings); return nil })
	beer, _ := db.SaveProduct(ProductReq{Product: Product{Name: "Bia", Unit: "lon", Price: 20000, Station: "bar", Stock: 5}}, u)
	db.Do(func(s *State, tx *Tx) error { p := *s.Products[beer.ID]; p.Stock = 5; s.Products[p.ID] = &p; tx.put("product", p.ID, &p); return nil })
	ar, _ := db.SaveArea(Area{Name: "T1"})
	tb, _ := db.SaveTable(Table{AreaID: ar.ID, Name: "B1"})
	tok := tb.QR
	if len(tok) < 8 { t.Fatal("bàn chưa có mã QR") }
	one := func(q float64) qrIn { var in qrIn; in.Lines = append(in.Lines, struct { PID string `json:"pid"`; Qty float64 `json:"qty"`; Note string `json:"note"` }{beer.ID, q, "ướp lạnh"}); return in }
	if _, err := db.QROrder(tok, one(2)); err == nil { t.Fatal("chưa bật QR mà vẫn nhận") }
	db.QRSetup(true, "Quan", "12345678")
	if _, err := db.QROrder("saitoken1234", one(1)); err == nil { t.Fatal("mã sai vẫn nhận") }
	r1, err := db.QROrder(tok, one(3))
	if err != nil || r1.More { t.Fatal(err, r1) }
	if _, err := db.QROrder(tok, one(3)); err == nil { t.Fatal("quá tồn kho (3+3>5) vẫn nhận") }
	var left float64
	db.Read(func(s *State) { left = qrLeft(s, s.Products[beer.ID], qrCommitted(s)) })
	if left != 2 { t.Fatalf("còn %v, muốn 2", left) }
	jobs, err := db.QRDecide(r1.ID, true, "", u)
	if err != nil || len(jobs) != 1 { t.Fatal(err, jobs) }
	if _, err := db.QRDecide(r1.ID, true, "", u); err == nil { t.Fatal("duyệt hai lần") }
	var b *Bill
	db.Read(func(s *State) { b = openBillFor(s, tb.ID) })
	if b == nil || len(b.Lines) != 1 || b.Lines[0].Qty != 3 || b.Lines[0].Sent != 3 || b.Lines[0].Note != "ướp lạnh" { t.Fatalf("%+v", b) }
	db.Read(func(s *State) { left = qrLeft(s, s.Products[beer.ID], qrCommitted(s)) })
	if left != 2 { t.Fatalf("sau duyệt còn %v, muốn 2", left) }
	r2, err := db.QROrder(tok, one(2))
	if err != nil || !r2.More { t.Fatal("gọi thêm:", err, r2) }
	if _, err := db.QRDecide(r2.ID, false, "hết đá", u); err != nil { t.Fatal(err) }
	db.Read(func(s *State) { left = qrLeft(s, s.Products[beer.ID], qrCommitted(s)) })
	if left != 2 || len(qrPending(db.S)) != 0 { t.Fatalf("từ chối phải trả lại tồn: %v", left) }
	// yêu cầu tính tiền: một yêu cầu chờ mỗi bàn, không đụng tới đơn, thu ngân "đã biết" thì không thêm món
	p1, fresh, err := db.QRPay(tok)
	if err != nil || !fresh || p1.Kind != "pay" || p1.Total != 60000 { t.Fatal(err, p1) }
	if p2, fresh2, _ := db.QRPay(tok); fresh2 || p2.ID != p1.ID { t.Fatal("trùng yêu cầu tính tiền") }
	if _, err := db.QRDecide(p1.ID, true, "", u); err != nil { t.Fatal(err) }
	db.Read(func(s *State) { b = openBillFor(s, tb.ID) })
	if len(b.Lines) != 1 { t.Fatalf("tính tiền không được thêm món: %+v", b.Lines) }
	if _, _, err := db.QRPay(tok + "x"); err == nil { t.Fatal("mã sai vẫn nhận") }
	// món hết hàng (tồn 0) phải báo hết; món "không theo dõi" thì luôn gọi được
	fish, _ := db.SaveProduct(ProductReq{Product: Product{Name: "Cá lóc nướng", Unit: "con", Price: 180000, Station: "bep"}}, u)
	free, _ := db.SaveProduct(ProductReq{Product: Product{Name: "Nước đá", Unit: "ly", Price: 1000, NoTrack: true}}, u)
	var fl qrIn
	fl.Lines = append(fl.Lines, struct { PID string `json:"pid"`; Qty float64 `json:"qty"`; Note string `json:"note"` }{fish.ID, 1, ""})
	if _, err := db.QROrder(tok, fl); err == nil { t.Fatal("món tồn 0 vẫn nhận") }
	var fr qrIn
	fr.Lines = append(fr.Lines, struct { PID string `json:"pid"`; Qty float64 `json:"qty"`; Note string `json:"note"` }{free.ID, 3, ""})
	if _, err := db.QROrder(tok, fr); err != nil { t.Fatal("món không theo dõi phải gọi được:", err) }
}

func TestQRCampaign(t *testing.T) {
	db, _ := OpenDB(t.TempDir())
	u := &User{ID: "w", Name: "Lan", Role: "owner"}
	beer, _ := db.SaveProduct(ProductReq{Product: Product{Name: "Bia", Unit: "lon", Group: "Bia", Price: 20000}}, u)
	now := time.Now()
	day := func(n int) string { return now.AddDate(0, 0, n).Format("2006-01-02") }
	if err := db.SaveCampaigns([]Campaign{
		{Name: "Khai trương", Active: true, From: day(-1), To: day(1), Lines: []CampLine{{Scope: "group", Target: "Bia", Kind: "pct", Value: 10}}},
		{Name: "Sắp tới", Active: true, From: day(5), To: day(7), Lines: []CampLine{{Scope: "group", Target: "Bia", Kind: "pct", Value: 50}}},
		{Name: "Đã tắt", Active: false, From: day(-1), To: day(1), Lines: []CampLine{{Scope: "group", Target: "Bia", Kind: "amt", Value: 9000}}},
	}); err != nil { t.Fatal(err) }
	db.Read(func(s *State) {
		cs := qrCampaigns(s, now)
		if len(cs) != 1 || cs[0].Name != "Khai trương" { t.Fatalf("chỉ chiến dịch đang chạy: %+v", cs) }
		if p, n := qrSale(s.Products[beer.ID], cs); p != 18000 || n != "Khai trương" { t.Fatalf("giá sau giảm %v %q", p, n) }
		if tx := qrCampText(s, cs[0]); len(tx) != 1 || tx[0] != "Giảm 10% Bia" { t.Fatalf("%v", tx) }
	})
}
