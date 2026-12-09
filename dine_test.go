package main

import (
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
