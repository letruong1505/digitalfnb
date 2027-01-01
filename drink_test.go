package main

import (
	"bytes"
	"strings"
	"testing"
)

func drinkSetup(t *testing.T) (*DB, *User, *User, map[string]*Product) {
	db, err := OpenDB(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	owner := &User{ID: "o", Name: "Chủ", Role: "owner"}
	staff := &User{ID: "c", Name: "Mai", Role: "cashier"}
	P := map[string]*Product{}
	mk := func(k string, p Product) {
		x, err := db.SaveProduct(ProductReq{Product: p, SetStock: ptrF(1000)}, owner)
		if err != nil {
			t.Fatal(k, err)
		}
		P[k] = x
	}
	mk("tra", Product{Name: "Trà đen", Unit: "ml", Ingredient: true, Cost: 10})
	mk("sua", Product{Name: "Sữa béo", Unit: "ml", Ingredient: true, Cost: 20})
	mk("tc", Product{Name: "Trân châu đen", Unit: "g", Ingredient: true, Cost: 50})
	mk("suoi", Product{Name: "Nước suối", Unit: "chai", Price: 10000, Cost: 4000, Instant: true})
	if err := db.SaveDrinkSettings(DrinkSettings{ShopKind: "drink"}); err != nil {
		t.Fatal(err)
	}
	var gs []OptGroup
	db.Read(func(s *State) { gs = s.Settings.OptGroups })
	if len(gs) != 4 {
		t.Fatalf("bộ tùy chọn mẫu: %d nhóm", len(gs))
	}
	// topping trân châu trừ 30 g nguyên liệu
	gs[3].Items[0].Use = []ComboItem{{PID: P["tc"].ID, Qty: 30}}
	if err := db.SaveDrinkSettings(DrinkSettings{ShopKind: "drink", OptGroups: gs, LabelSize: "50x30"}); err != nil {
		t.Fatal(err)
	}
	ts, err := db.SaveProduct(ProductReq{Product: Product{Name: "Trà sữa", Unit: "ly", Price: 35000, IsCombo: true, Station: "bar",
		Items: []ComboItem{{PID: P["tra"].ID, Qty: 100}, {PID: P["sua"].ID, Qty: 50}}, Opts: []string{"size", "duong", "da", "topping"}}}, owner)
	if err != nil {
		t.Fatal(err)
	}
	P["ts"] = ts
	return db, owner, staff, P
}

func ptrF(f float64) *float64 { return &f }

func stockOf(db *DB, id string) float64 {
	var v float64
	db.Read(func(s *State) { v = s.Products[id].Stock })
	return v
}

func TestDrinkOptsAndCounter(t *testing.T) {
	db, owner, staff, P := drinkSetup(t)

	// lựa chọn sai nhóm / sai tên / chọn 2 size
	var err error
	db.Read(func(s *State) { _, _, _, err = resolveOpts(s, P["suoi"], []OptPick{{G: "size", N: "L"}}) })
	if err == nil {
		t.Fatal("món không có tùy chọn size phải lỗi")
	}
	db.Read(func(s *State) { _, _, _, err = resolveOpts(s, P["ts"], []OptPick{{G: "size", N: "XL"}}) })
	if err == nil {
		t.Fatal("size XL không có phải lỗi")
	}
	db.Read(func(s *State) { _, _, _, err = resolveOpts(s, P["ts"], []OptPick{{G: "size", N: "M"}, {G: "size", N: "L"}}) })
	if err == nil {
		t.Fatal("chọn hai size phải lỗi")
	}

	inv, cup, err := db.CounterSale(CounterReq{CID: "c1", Mode: "go", Method: "cash", Lines: []CounterLine{
		{PID: P["ts"].ID, Qty: 2, Opts: []OptPick{{G: "size", N: "L"}, {G: "duong", N: "50% đường"}, {G: "topping", N: "Trân châu đen"}}, Note: "ít ngọt"},
		{PID: P["suoi"].ID, Qty: 1},
	}}, staff)
	if err != nil {
		t.Fatal(err)
	}
	if cup.No != 1 || !cup.Paid || cup.Status != "making" {
		t.Fatalf("cup %+v", cup)
	}
	l := cup.Lines[0]
	if l.Price != 35000+10000+5000 {
		t.Fatalf("giá ly %v", l.Price)
	}
	if l.Opts != "L · 50% đường · 100% đá · + Trân châu đen" {
		t.Fatalf("nhãn %q", l.Opts)
	}
	if cup.Lines[1].Done != 1 {
		t.Fatal("nước suối đưa ngay")
	}
	if inv.Total != 2*50000+10000 {
		t.Fatalf("tổng %v", inv.Total)
	}
	if !strings.HasPrefix(inv.Note, "Số 1 · Mang đi") {
		t.Fatalf("ghi chú hóa đơn %q", inv.Note)
	}
	// kho: size L nhân 1,3 công thức, trân châu 30 g/ly
	if s := stockOf(db, P["tra"].ID); s != 1000-2*130 {
		t.Fatalf("trà còn %v", s)
	}
	if s := stockOf(db, P["sua"].ID); s != 1000-2*65 {
		t.Fatalf("sữa còn %v", s)
	}
	if s := stockOf(db, P["tc"].ID); s != 1000-60 {
		t.Fatalf("trân châu còn %v", s)
	}
	// giá vốn có cả phần tùy chọn: 130*10 + 65*20 + 30*50 = 4100
	if inv.Lines[0].Cost != 4100 {
		t.Fatalf("giá vốn %v", inv.Lines[0].Cost)
	}
	// gửi lại cùng mã: không tạo lượt mới
	if _, c2, _ := db.CounterSale(CounterReq{CID: "c1", Lines: []CounterLine{{PID: P["suoi"].ID, Qty: 1}}}, staff); c2.ID != cup.ID {
		t.Fatal("gửi lại phải trả lượt cũ")
	}
	// hủy hóa đơn: trả kho cả phần tùy chọn
	if err := db.Do(func(s *State, tx *Tx) error { return voidInvoiceTx(s, tx, inv.ID, owner) }); err != nil {
		t.Fatal(err)
	}
	if stockOf(db, P["tc"].ID) != 1000 || stockOf(db, P["tra"].ID) != 1000 {
		t.Fatal("hủy hóa đơn chưa trả đủ kho")
	}

	// khách gửi hóa đơn thường kèm mix tự chế: bị bỏ qua
	_, err = db.CreateInvoice(SaleReq{Method: "cash", Lines: []Line{{PID: P["suoi"].ID, Qty: 1, Price: 10000, Mix: []ComboItem{{PID: P["tc"].ID, Qty: -500}}}}}, staff)
	if err != nil {
		t.Fatal(err)
	}
	if stockOf(db, P["tc"].ID) != 1000 {
		t.Fatal("mix từ máy khách không được tính")
	}
}

func TestCupFlowAndPayLater(t *testing.T) {
	db, owner, staff, P := drinkSetup(t)
	if _, _, err := db.CounterSale(CounterReq{PayLater: true, Lines: []CounterLine{{PID: P["ts"].ID, Qty: 1}}}, staff); err == nil {
		t.Fatal("chưa bật thu sau phải lỗi")
	}
	var gs []OptGroup
	db.Read(func(s *State) { gs = s.Settings.OptGroups })
	db.SaveDrinkSettings(DrinkSettings{ShopKind: "drink", OptGroups: gs, CupPayLater: true})
	_, c, err := db.CounterSale(CounterReq{PayLater: true, Mode: "here", Tag: "Bàn 3", Lines: []CounterLine{{PID: P["ts"].ID, Qty: 2}}}, staff)
	if err != nil {
		t.Fatal(err)
	}
	if c.No != 1 || c.Paid || c.Lines[0].Opts != "M · 100% đường · 100% đá" || c.Lines[0].Price != 35000 {
		t.Fatalf("%+v", c)
	}
	if stockOf(db, P["tra"].ID) != 1000 {
		t.Fatal("chưa thu tiền thì chưa trừ kho")
	}
	if _, err := db.CupMove(c.ID, "done", "", staff); err == nil {
		t.Fatal("chưa thu tiền không giao")
	}
	c, _ = db.CupMove(c.ID, "tick", c.Lines[0].ID, staff)
	if c.Status != "ready" || c.ReadyAt == 0 {
		t.Fatal("tích hết ly → chờ nhận")
	}
	c, _ = db.CupMove(c.ID, "tick", c.Lines[0].ID, staff)
	if c.Status != "making" {
		t.Fatal("bỏ tích → đang pha")
	}
	db.CupMove(c.ID, "ready", "", staff)
	inv, c, err := db.CupPay(c.ID, CounterReq{Method: "bank"}, staff)
	if err != nil || !c.Paid || inv.Bank != 70000 {
		t.Fatal(err, inv)
	}
	if stockOf(db, P["tra"].ID) != 800 {
		t.Fatal("thu tiền xong mới trừ kho")
	}
	c, err = db.CupMove(c.ID, "done", "", staff)
	if err != nil || c.Status != "done" {
		t.Fatal(err)
	}
	// số thứ tự tăng dần trong ngày
	_, c2, _ := db.CounterSale(CounterReq{Lines: []CounterLine{{PID: P["suoi"].ID, Qty: 1}}}, staff)
	if c2.No != 2 || c2.Status != "ready" {
		t.Fatalf("số 2: %+v", c2)
	}
	// hủy lượt đã thu: nhân viên không được, quản lý được (hủy luôn hóa đơn)
	if _, err := db.CupMove(c2.ID, "void", "", staff); err == nil {
		t.Fatal("nhân viên không hủy được lượt đã thu")
	}
	if _, err := db.CupMove(c2.ID, "void", "", owner); err != nil {
		t.Fatal(err)
	}
	db.Read(func(s *State) {
		if !s.Invoices[c2.InvID].Void {
			t.Fatal("hóa đơn phải bị hủy")
		}
	})
	// cài đặt chung lưu lại không làm mất cài đặt đồ uống
	db.Read(func(s *State) {
		if s.Settings.ShopKind != "drink" || len(s.Settings.OptGroups) != 4 {
			t.Fatal("mất cài đặt đồ uống")
		}
	})
}

func TestLabelData(t *testing.T) {
	c := &CupOrder{No: 25, Mode: "go", Created: 1767225600000, Tag: "Chị Hoa"}
	l := CupLine{Name: "Trà sữa trân châu đường đen", Opts: "L · 50% đường · Ít đá · + Trân châu đen, Pudding trứng", Note: "ít ngọt", Qty: 2, Price: 58000}
	rows := labelRows(c, l, 1, 2, "50x30")
	if !strings.HasPrefix(rows[0].Text, "#25 MANG ĐI") || !strings.HasSuffix(rows[0].Text, "07:00") && !strings.Contains(rows[0].Text, ":") {
		t.Fatalf("dòng đầu %q", rows[0].Text)
	}
	for _, r := range rows {
		if n := len([]rune(r.Text)); n > 30 {
			t.Fatalf("dòng quá dài %q", r.Text)
		}
	}
	d := labelData(rows, "50x30", "tspl")
	if !bytes.HasPrefix(d, []byte("SIZE 50 mm,30 mm")) || !bytes.HasSuffix(d, []byte("PRINT 1,1\r\n")) {
		t.Fatal("lệnh TSPL sai")
	}
	if e := labelData(rows, "40x30", "escpos"); !bytes.HasPrefix(e, []byte{0x1B, 0x40}) {
		t.Fatal("lệnh ESC/POS sai")
	}
}

func TestSetupDrink(t *testing.T) {
	var s Settings
	setupDrink(&s)
	if s.ShopKind != "drink" || len(s.OptGroups) != 4 || s.DisplayKey == "" || s.Stations[0].ID != "bar" {
		t.Fatalf("%+v", s)
	}
}
