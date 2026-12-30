package main

import "testing"

func TestDailyDish(t *testing.T) {
	db, err := OpenDB(t.TempDir())
	if err != nil { t.Fatal(err) }
	owner := &User{ID: "o", Name: "Chủ", Role: "owner"}
	dish, err := db.SaveProduct(ProductReq{Product: Product{Name: "Dê tái", Unit: "đĩa", Price: 1, Daily: true}}, owner)
	if err != nil { t.Fatal(err) }
	ar, _ := db.SaveArea(Area{Name: "A"})
	tb, _ := db.SaveTable(Table{AreaID: ar.ID, Name: "B1", Seats: 4})
	b, _ := db.BillOpen(tb.ID, 1, owner)
	add := func(q float64) error {
		_, _, err := db.BillEdit(b.ID, BillEdit{Ops: []BillOp{{Op: "add", PID: dish.ID, Qty: q}}}, owner)
		return err
	}
	if add(1) == nil { t.Fatal("chưa bật thì không gọi được") }
	if _, err := db.SetDaily(DailyReq{ID: dish.ID, On: true, Price: 0, Qty: 3}, owner); err == nil { t.Fatal("thiếu giá") }
	if _, err := db.SetDaily(DailyReq{ID: dish.ID, On: true, Price: 250000, Qty: 0}, owner); err == nil { t.Fatal("thiếu số lượng") }
	p, err := db.SetDaily(DailyReq{ID: dish.ID, On: true, Price: 250000, Qty: 3}, owner)
	if err != nil || p.Price != 250000 || p.Stock != 3 || p.DayOn != bizDay() { t.Fatal(err, p) }
	if err := add(2); err != nil { t.Fatal(err) }
	if add(2) == nil { t.Fatal("vượt số lượng còn phải lỗi") }
	if err := add(1); err != nil { t.Fatal(err) }
	if add(1) == nil { t.Fatal("hết phải lỗi") }
	// lưu lại món không làm mất ngày bật
	p.Name = "Dê tái chanh"
	p2, _ := db.SaveProduct(ProductReq{Product: *p}, owner)
	if p2.DayOn != bizDay() { t.Fatal("mất DayOn") }
	// sang ngày mới: tự tắt
	db.Do(func(s *State, tx *Tx) error { s.Products[dish.ID].DayOn = "2000-01-01"; return nil })
	off := false
	db.Read(func(s *State) { off = s.Products[dish.ID].offToday() })
	if !off { t.Fatal("phải tắt") }
	if _, err := db.SetDaily(DailyReq{ID: dish.ID, On: false}, owner); err != nil { t.Fatal(err) }
	// món thường không bị ảnh hưởng
	norm, _ := db.SaveProduct(ProductReq{Product: Product{Name: "Bia", Unit: "lon", Price: 1000}}, owner)
	if norm.offToday() { t.Fatal("món thường") }
}

func TestDailyHide(t *testing.T) {
	db, err := OpenDB(t.TempDir())
	if err != nil { t.Fatal(err) }
	o := &User{ID: "o", Name: "Chủ", Role: "owner"}
	p, _ := db.SaveProduct(ProductReq{Product: Product{Name: "Ba ba", Unit: "đĩa", Price: 1, Daily: true}}, o)
	h := true
	q, err := db.SetDaily(DailyReq{ID: p.ID, Hide: &h}, o)
	if err != nil || !q.DayHide { t.Fatal(err, q) }
	q.Name = "Ba ba hấp"
	r, _ := db.SaveProduct(ProductReq{Product: *q}, o)
	if !r.DayHide { t.Fatal("lưu lại món làm mất trạng thái ẩn") }
	if _, err := db.SetDaily(DailyReq{ID: p.ID, On: true, Price: 400000, Qty: 2}, o); err != nil { t.Fatal(err) }
	db.Read(func(s *State) { if s.Products[p.ID].DayHide || s.Products[p.ID].offToday() { t.Fatal("bật bán phải hiện lại") } })
}
