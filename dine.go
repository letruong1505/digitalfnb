package main

// Nhà hàng / quán nhậu: sơ đồ bàn theo khu, đơn bàn (gọi món), gửi món xuống bếp/bar,
// hủy/trả món, chuyển/gộp bàn, tách bill và thanh toán nhiều lần.
//
// Một bàn có tối đa một đơn đang mở. Đơn "mang về" không gắn bàn nên mở được nhiều đơn.
// Thanh toán chỉ tạo hóa đơn bán cho các dòng được chọn (hoặc tất cả); phần còn lại ở lại đơn.

import (
	"encoding/json"
	"fmt"
	"html"
	"net/http"
	"sort"
	"strings"
	"time"
)

type Area struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Order int    `json:"order"`
}

type Table struct {
	ID     string `json:"id"`
	AreaID string `json:"areaId"`
	Name   string `json:"name"`
	Seats  int    `json:"seats"`
	Order  int    `json:"order"`
	QR     string `json:"qr,omitempty"` // mã bí mật trong QR gọi món của bàn
}

// Station: nơi chế biến (bếp, bar, quầy bia…) và máy in phiếu của nơi đó. Printer rỗng = không in (xem trên màn hình / báo miệng).
type Station struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Printer string `json:"printer"`
	Paper   string `json:"paper"` // "80" | "58"
}

type BillLine struct {
	ID        string  `json:"id"`
	PID       string  `json:"pid"`
	Name      string  `json:"name"`
	Unit      string  `json:"unit"`
	Qty       float64 `json:"qty"`   // số lượng còn hiệu lực
	Price     float64 `json:"price"` // giá một đơn vị
	Note      string  `json:"note,omitempty"`
	Station   string  `json:"station,omitempty"`
	Instant   bool    `json:"instant,omitempty"`   // món lấy ngay: không cần ai bấm "Ra món"
	Sent      float64 `json:"sent"`                // phần đã gửi xuống bếp/bar
	Ready     float64 `json:"ready,omitempty"`     // phần bếp/bar đã làm xong
	SentAt    int64   `json:"sentAt,omitempty"`    // lúc gửi gần nhất
	Cancelled float64 `json:"cancelled,omitempty"` // phần đã hủy/trả sau khi gửi
	Staff     string  `json:"staff"`
	Time      int64   `json:"time"`
}

type BillLog struct {
	Time  int64  `json:"time"`
	Staff string `json:"staff"`
	Text  string `json:"text"`
}

type Bill struct {
	ID        string     `json:"id"`
	Code      string     `json:"code"`
	TableID   string     `json:"tableId"` // rỗng = mang về
	TableName string     `json:"tableName"`
	AreaName  string     `json:"areaName"`
	Guests    int        `json:"guests"`
	Opened    int64      `json:"opened"`
	Staff     string     `json:"staff"`
	Note      string     `json:"note,omitempty"`
	CustID    string     `json:"custId,omitempty"`
	Lines     []BillLine `json:"lines"`
	Status    string     `json:"status"` // open | closed | void | merged
	Closed    int64      `json:"closed,omitempty"`
	InvIDs    []string   `json:"invIds,omitempty"`
	Syncs     []string   `json:"syncs,omitempty"`     // mã các lần đồng bộ từ app ngoại tuyến đã áp dụng (chống nhập trùng khi gửi lại)
	Unprinted []string   `json:"unprinted,omitempty"` // trạm chưa nhận được phiếu (in lỗi) → bấm in lại
	MergedTo  string     `json:"mergedTo,omitempty"`
	Log       []BillLog  `json:"log,omitempty"`
}

func (b *Bill) clone() *Bill {
	c := *b
	c.Lines = append([]BillLine(nil), b.Lines...)
	c.InvIDs = append([]string(nil), b.InvIDs...)
	c.Unprinted = append([]string(nil), b.Unprinted...)
	c.Syncs = append([]string(nil), b.Syncs...)
	c.Log = append([]BillLog(nil), b.Log...)
	return &c
}

func (b *Bill) total() float64 {
	t := 0.0
	for _, l := range b.Lines {
		t += l.Qty * l.Price
	}
	return r0(t)
}

func (b *Bill) logf(u *User, f string, a ...any) {
	b.Log = append(b.Log, BillLog{Time: nowMs(), Staff: u.Name, Text: fmt.Sprintf(f, a...)})
	if len(b.Log) > 200 {
		b.Log = b.Log[len(b.Log)-200:]
	}
}

func (b *Bill) line(id string) *BillLine {
	for i := range b.Lines {
		if b.Lines[i].ID == id {
			return &b.Lines[i]
		}
	}
	return nil
}

// ticketJob: một phiếu cần in tại một trạm.
type ticketJob struct {
	BillID  string
	Station string
	Kind    string // new | cancel | reprint
	Lines   []ticketLine
	Table   string
	Area    string
	Staff   string
	Guests  int
	Time    int64
}

type ticketLine struct {
	Name string
	Unit string
	Note string
	Qty  float64
}

func stationOf(set *Settings, id string) *Station {
	for i := range set.Stations {
		if set.Stations[i].ID == id {
			return &set.Stations[i]
		}
	}
	return nil
}

func ticketHTML(j ticketJob, st *Station) string {
	title := strings.ToUpper(st.Name)
	head := ""
	switch j.Kind {
	case "cancel":
		head = `<div style="text-align:center;font-size:20px;font-weight:700;border:2px solid #000;padding:4px;margin:4px 0">*** HỦY MÓN ***</div>`
	case "reprint":
		head = `<div style="text-align:center;font-weight:700">(IN LẠI)</div>`
	}
	var b strings.Builder
	b.WriteString(`<div class="rc"><div style="text-align:center;font-weight:700;font-size:16px">` + html.EscapeString(title) + `</div>` + head)
	b.WriteString(`<div style="text-align:center;font-size:26px;font-weight:700;margin:4px 0">` + html.EscapeString(j.Table) + `</div>`)
	b.WriteString(`<div style="text-align:center">` + html.EscapeString(j.Area))
	if j.Guests > 0 {
		b.WriteString(fmt.Sprintf(" · %d khách", j.Guests))
	}
	b.WriteString(`</div><div style="text-align:center">` + time.UnixMilli(j.Time).Format("15:04 02/01") + ` · ` + html.EscapeString(j.Staff) + `</div><hr>`)
	for _, l := range j.Lines {
		b.WriteString(`<div style="font-size:18px;font-weight:700">` + fq(l.Qty) + ` × ` + html.EscapeString(l.Name))
		if l.Unit != "" {
			b.WriteString(` <span style="font-size:13px;font-weight:400">(` + html.EscapeString(l.Unit) + `)</span>`)
		}
		b.WriteString(`</div>`)
		if l.Note != "" {
			b.WriteString(`<div style="font-size:15px;padding-left:14px">→ ` + html.EscapeString(l.Note) + `</div>`)
		}
	}
	b.WriteString(`<hr></div>`)
	return b.String()
}

// ---------- thao tác trên đơn ----------

func tableCtx(s *State, id string) (name, area string, err error) {
	if id == "" {
		return "Mang về", "", nil
	}
	t := s.Tables[id]
	if t == nil {
		return "", "", uerr("Không tìm thấy bàn")
	}
	if a := s.Areas[t.AreaID]; a != nil {
		area = a.Name
	}
	return t.Name, area, nil
}

func openBillFor(s *State, tableID string) *Bill {
	if tableID == "" {
		return nil
	}
	for _, b := range s.Bills {
		if b.Status == "open" && b.TableID == tableID {
			return b
		}
	}
	return nil
}

// BillOpen: mở đơn cho bàn (đã có đơn mở thì trả lại đơn đó). tableID rỗng = đơn mang về mới.
func (db *DB) BillOpen(tableID string, guests int, u *User) (*Bill, error) {
	var out *Bill
	err := db.Do(func(s *State, t *Tx) error {
		if b := openBillFor(s, tableID); b != nil {
			if guests > 0 && b.Guests == 0 {
				c := b.clone()
				c.Guests = guests
				s.Bills[c.ID] = c
				t.put("bill", c.ID, c)
				b = c
			}
			out = b
			return nil
		}
		tn, an, err := tableCtx(s, tableID)
		if err != nil {
			return err
		}
		b := &Bill{ID: newID(), Code: s.nextCode("B", 6), TableID: tableID, TableName: tn, AreaName: an, Guests: guests, Opened: nowMs(), Staff: u.Name, Status: "open", Lines: []BillLine{}}
		b.logf(u, "Mở đơn %s", tn)
		s.Bills[b.ID] = b
		t.put("bill", b.ID, b)
		t.put("counters", "", s.Counters)
		out = b
		return nil
	})
	return out, err
}

type BillOp struct {
	Op     string  `json:"op"` // add | qty | note | price
	PID    string  `json:"pid"`
	Line   string  `json:"line"`
	Qty    float64 `json:"qty"`
	Price  float64 `json:"price"`
	Note   string  `json:"note"`
	Reason string  `json:"reason"`
}

type BillEdit struct {
	Ops    []BillOp `json:"ops"`
	Guests *int     `json:"guests"`
	Note   *string  `json:"note"`
	CustID *string  `json:"custId"`
	Sync   string   `json:"sync"` // mã đồng bộ ngoại tuyến: áp dụng đúng một lần
}

func cancelJob(b *Bill, l *BillLine, q float64) ticketJob {
	return ticketJob{BillID: b.ID, Station: l.Station, Kind: "cancel", Table: b.TableName, Area: b.AreaName, Staff: l.Staff, Guests: b.Guests, Time: nowMs(), Lines: []ticketLine{{Name: l.Name, Unit: l.Unit, Note: l.Note, Qty: q}}}
}

// BillEdit: thêm/sửa/bớt món. Món đã gửi mà bớt thì phải có lý do và sinh phiếu hủy tới trạm.
func (db *DB) BillEdit(id string, in BillEdit, u *User) (*Bill, []ticketJob, error) {
	var out *Bill
	var jobs []ticketJob
	err := db.Do(func(s *State, t *Tx) error {
		old := s.Bills[id]
		if old == nil || old.Status != "open" {
			return uerr("Đơn này đã đóng hoặc không còn")
		}
		b := old.clone()
		if in.Sync != "" {
			for _, x := range b.Syncs {
				if x == in.Sync {
					out = old
					return nil
				}
			}
			b.Syncs = append(b.Syncs, in.Sync)
		}
		for _, op := range in.Ops {
			switch op.Op {
			case "add":
				p := s.Products[op.PID]
				if p == nil || p.Hidden {
					return uerr("Món không còn trong thực đơn")
				}
				if op.Qty <= 0 {
					return uerr("Số lượng phải lớn hơn 0")
				}
				if p.offToday() {
					return uerr("Món \"%s\" hôm nay chưa bán", p.Name)
				}
				if p.Daily && !p.NoTrack {
					if left := qrLeft(s, p, qrCommitted(s)); left < op.Qty-1e-9 {
						if left <= 0 {
							return uerr("Món \"%s\" hôm nay đã hết", p.Name)
						}
						return uerr("Món \"%s\" hôm nay chỉ còn %s", p.Name, fq(left))
					}
				}
				price := p.Price
				if p.Weighed || u.editPrice(&s.Settings) {
					if op.Price > 0 {
						price = op.Price
					}
				}
				if p.Weighed && !p.Daily && op.Price <= 0 {
					return uerr("Món \"%s\" tính theo thời giá: nhập giá trước khi gọi", p.Name)
				}
				price = r0(price)
				note := strings.TrimSpace(op.Note)
				merged := false
				for i := range b.Lines {
					l := &b.Lines[i]
					if l.PID == p.ID && l.Note == note && l.Price == price && l.Sent == 0 {
						l.Qty = r3(l.Qty + op.Qty)
						merged = true
						break
					}
				}
				if !merged {
					b.Lines = append(b.Lines, BillLine{ID: newID(), PID: p.ID, Name: p.Name, Unit: p.Unit, Qty: r3(op.Qty), Price: price, Note: note, Station: p.Station, Instant: p.Instant, Staff: u.Name, Time: nowMs()})
				}
				b.logf(u, "Gọi %s × %s", p.Name, fq(op.Qty))
			case "qty":
				l := b.line(op.Line)
				if l == nil {
					return uerr("Không tìm thấy món trong đơn")
				}
				nq := r3(op.Qty)
				if nq < 0 {
					nq = 0
				}
				if nq == l.Qty {
					continue
				}
				if nq > l.Qty {
					if l.Sent > 0 { // gọi thêm món đã gửi: tách dòng mới để bếp thấy phần thêm
						b.Lines = append(b.Lines, BillLine{ID: newID(), PID: l.PID, Name: l.Name, Unit: l.Unit, Qty: r3(nq - l.Qty), Price: l.Price, Note: l.Note, Station: l.Station, Instant: l.Instant, Staff: u.Name, Time: nowMs()})
						b.logf(u, "Gọi thêm %s × %s", l.Name, fq(nq-l.Qty))
						continue
					}
					b.logf(u, "Tăng %s %s → %s", l.Name, fq(l.Qty), fq(nq))
					l.Qty = nq
					continue
				}
				if nq < l.Sent-1e-9 { // bớt phần đã gửi: cần lý do + phiếu hủy
					if strings.TrimSpace(op.Reason) == "" {
						return uerr("Món \"%s\" đã gửi xuống bếp/bar, nhập lý do khi hủy hoặc trả món", l.Name)
					}
					q := r3(l.Sent - nq)
					jobs = append(jobs, cancelJob(b, l, q))
					l.Cancelled = r3(l.Cancelled + q)
					l.Sent = nq
					if l.Ready > nq {
						l.Ready = nq
					}
					b.logf(u, "Hủy/trả %s × %s (%s)", l.Name, fq(q), strings.TrimSpace(op.Reason))
				} else {
					b.logf(u, "Bớt %s %s → %s", l.Name, fq(l.Qty), fq(nq))
				}
				l.Qty = nq
			case "note":
				l := b.line(op.Line)
				if l == nil {
					return uerr("Không tìm thấy món trong đơn")
				}
				n := strings.TrimSpace(op.Note)
				if n == l.Note {
					continue
				}
				if l.Sent > 0 {
					return uerr("Món \"%s\" đã gửi xuống bếp/bar. Hủy món rồi gọi lại nếu cần đổi ghi chú", l.Name)
				}
				l.Note = n
			case "price":
				l := b.line(op.Line)
				if l == nil {
					return uerr("Không tìm thấy món trong đơn")
				}
				p := s.Products[l.PID]
				if !(u.editPrice(&s.Settings) || (p != nil && p.Weighed)) {
					return uerr("Tài khoản này không được sửa giá")
				}
				if op.Price < 0 {
					return uerr("Giá không hợp lệ")
				}
				b.logf(u, "Đổi giá %s %s → %s", l.Name, money(l.Price), money(op.Price))
				l.Price = r0(op.Price)
			default:
				return uerr("Thao tác không hợp lệ")
			}
		}
		kept := b.Lines[:0]
		for _, l := range b.Lines {
			if l.Qty > 1e-9 {
				kept = append(kept, l)
			}
		}
		b.Lines = kept
		if in.Guests != nil && *in.Guests >= 0 {
			b.Guests = *in.Guests
		}
		if in.Note != nil {
			b.Note = strings.TrimSpace(*in.Note)
		}
		if in.CustID != nil {
			if *in.CustID != "" && s.Customers[*in.CustID] == nil {
				return uerr("Không tìm thấy khách hàng")
			}
			b.CustID = *in.CustID
		}
		if s.Settings.AutoSend {
			js, err := sendLines(b, u)
			if err != nil {
				return err
			}
			jobs = append(jobs, js...)
		}
		s.Bills[b.ID] = b
		t.put("bill", b.ID, b)
		out = b
		return nil
	})
	if err != nil {
		jobs = nil
	}
	return out, jobs, err
}

// sendLines: gom các món chưa gửi theo trạm, đánh dấu đã gửi.
func sendLines(b *Bill, u *User) ([]ticketJob, error) {
	by := map[string]*ticketJob{}
	var order []string
	n := 0
	for i := range b.Lines {
		l := &b.Lines[i]
		q := r3(l.Qty - l.Sent)
		if q <= 1e-9 {
			continue
		}
		n++
		l.Sent = l.Qty
		l.SentAt = nowMs()
		if l.Station == "" {
			if l.Instant {
				l.Ready = l.Sent
			}
			continue
		}
		j := by[l.Station]
		if j == nil {
			j = &ticketJob{BillID: b.ID, Station: l.Station, Kind: "new", Table: b.TableName, Area: b.AreaName, Staff: u.Name, Guests: b.Guests, Time: nowMs()}
			by[l.Station] = j
			order = append(order, l.Station)
		}
		j.Lines = append(j.Lines, ticketLine{Name: l.Name, Unit: l.Unit, Note: l.Note, Qty: q})
	}
	if n == 0 {
		return nil, uerr("Không có món mới cần gửi")
	}
	b.logf(u, "Gửi %d món xuống bếp/bar", n)
	var jobs []ticketJob
	for _, st := range order {
		jobs = append(jobs, *by[st])
	}
	return jobs, nil
}

// BillSend: gửi các món chưa gửi xuống bếp/bar.
func (db *DB) BillSend(id string, u *User) (*Bill, []ticketJob, error) {
	var out *Bill
	var jobs []ticketJob
	err := db.Do(func(s *State, t *Tx) error {
		old := s.Bills[id]
		if old == nil || old.Status != "open" {
			return uerr("Đơn này đã đóng hoặc không còn")
		}
		b := old.clone()
		js, err := sendLines(b, u)
		if err != nil {
			return err
		}
		jobs = js
		s.Bills[b.ID] = b
		t.put("bill", b.ID, b)
		out = b
		return nil
	})
	return out, jobs, err
}

// BillReady: bếp/bar đánh dấu món đã làm xong (undo = đánh dấu lại là đang làm).
func (db *DB) BillReady(id string, lines []string, undo bool, u *User) (*Bill, error) {
	var out *Bill
	err := db.Do(func(s *State, t *Tx) error {
		old := s.Bills[id]
		if old == nil || old.Status != "open" {
			return uerr("Đơn này đã đóng hoặc không còn")
		}
		b := old.clone()
		n := 0
		for _, lid := range lines {
			l := b.line(lid)
			if l == nil {
				continue
			}
			if undo {
				l.Ready = 0
			} else {
				l.Ready = l.Sent
			}
			n++
		}
		if n == 0 {
			return uerr("Không tìm thấy món")
		}
		s.Bills[b.ID] = b
		t.put("bill", b.ID, b)
		out = b
		return nil
	})
	return out, err
}

// BillReprint: in lại toàn bộ món còn hiệu lực của một trạm (khi in lỗi hoặc mất phiếu).
func (db *DB) BillReprint(id, station string, u *User) ([]ticketJob, error) {
	var jobs []ticketJob
	err := db.Read2(func(s *State) error {
		b := s.Bills[id]
		if b == nil {
			return uerr("Không tìm thấy đơn")
		}
		j := ticketJob{BillID: b.ID, Station: station, Kind: "reprint", Table: b.TableName, Area: b.AreaName, Staff: u.Name, Guests: b.Guests, Time: nowMs()}
		for _, l := range b.Lines {
			if l.Station == station && l.Sent > 1e-9 {
				j.Lines = append(j.Lines, ticketLine{Name: l.Name, Unit: l.Unit, Note: l.Note, Qty: l.Sent})
			}
		}
		if len(j.Lines) == 0 {
			return uerr("Trạm này chưa có món nào đã gửi")
		}
		jobs = []ticketJob{j}
		return nil
	})
	return jobs, err
}

func (db *DB) Read2(fn func(s *State) error) error {
	db.mu.Lock()
	defer db.mu.Unlock()
	return fn(db.S)
}

// BillMove: chuyển sang bàn khác; bàn đích đang có đơn thì gộp vào đơn đó.
func (db *DB) BillMove(id, tableID string, u *User) (*Bill, error) {
	var out *Bill
	err := db.Do(func(s *State, t *Tx) error {
		src := s.Bills[id]
		if src == nil || src.Status != "open" {
			return uerr("Đơn này đã đóng hoặc không còn")
		}
		if tableID == src.TableID {
			return uerr("Đơn đang ở bàn này rồi")
		}
		tn, an, err := tableCtx(s, tableID)
		if err != nil {
			return err
		}
		if tableID == "" {
			return uerr("Chọn bàn để chuyển")
		}
		if dst := openBillFor(s, tableID); dst != nil {
			d := dst.clone()
			d.Lines = append(d.Lines, src.Lines...)
			if d.CustID == "" {
				d.CustID = src.CustID
			}
			d.Guests += src.Guests
			d.logf(u, "Gộp đơn %s (%s) vào bàn này", src.Code, src.TableName)
			sc := src.clone()
			sc.Status, sc.MergedTo, sc.Closed = "merged", d.ID, nowMs()
			sc.logf(u, "Gộp sang %s", tn)
			s.Bills[d.ID], s.Bills[sc.ID] = d, sc
			t.put("bill", d.ID, d)
			t.put("bill", sc.ID, sc)
			out = d
			return nil
		}
		c := src.clone()
		c.logf(u, "Chuyển từ %s sang %s", src.TableName, tn)
		c.TableID, c.TableName, c.AreaName = tableID, tn, an
		s.Bills[c.ID] = c
		t.put("bill", c.ID, c)
		out = c
		return nil
	})
	return out, err
}

// BillCancel: hủy cả đơn chưa thanh toán. Món đã gửi thì sinh phiếu hủy.
func (db *DB) BillCancel(id, reason string, u *User) (*Bill, []ticketJob, error) {
	var out *Bill
	var jobs []ticketJob
	err := db.Do(func(s *State, t *Tx) error {
		old := s.Bills[id]
		if old == nil || old.Status != "open" {
			return uerr("Đơn này đã đóng hoặc không còn")
		}
		b := old.clone()
		sent := false
		for i := range b.Lines {
			l := &b.Lines[i]
			if l.Sent > 1e-9 {
				sent = true
				if l.Station != "" {
					jobs = append(jobs, cancelJob(b, l, l.Sent))
				}
			}
		}
		if sent {
			if !u.can("manage") {
				return uerr("Đơn đã gửi món xuống bếp/bar. Chỉ quản lý được hủy cả đơn; hoặc hủy từng món kèm lý do")
			}
			if strings.TrimSpace(reason) == "" {
				return uerr("Nhập lý do hủy đơn")
			}
		}
		b.Status, b.Closed = "void", nowMs()
		b.logf(u, "Hủy đơn (%s)", strings.TrimSpace(reason))
		s.Bills[b.ID] = b
		t.put("bill", b.ID, b)
		out = b
		return nil
	})
	if err != nil {
		jobs = nil
	}
	return out, jobs, err
}

type BillPayLine struct {
	Line string  `json:"line"`
	Qty  float64 `json:"qty"`
}

type BillPay struct {
	CID      string        `json:"cid"`
	Lines    []BillPayLine `json:"lines"` // rỗng = trả toàn bộ đơn
	Disc     float64       `json:"disc"`
	Method   string        `json:"method"` // cash | bank | debt | mix
	Given    float64       `json:"given"`
	BankPart float64       `json:"bankPart"`
	CustID   string        `json:"custId"`
	Note     string        `json:"note"`
	Points   int           `json:"points"`
}

// BillPay: thu tiền các dòng được chọn (tách bill) hoặc cả đơn; tạo hóa đơn bán, trừ kho, ghi nợ/tích điểm như bán thường.
func (db *DB) BillPay(id string, in BillPay, u *User) (*Invoice, *Bill, error) {
	var inv *Invoice
	var out *Bill
	err := db.Do(func(s *State, t *Tx) error {
		old := s.Bills[id]
		if old == nil {
			return uerr("Không tìm thấy đơn")
		}
		if in.CID != "" {
			if ex, ok := s.Invoices[in.CID]; ok && ex.BillID == id {
				inv, out = ex, old
				return nil
			} // gửi lại do mạng chập chờn
		}
		if old.Status != "open" {
			return uerr("Đơn này đã đóng hoặc không còn")
		}
		b := old.clone()
		sel := in.Lines
		if len(sel) == 0 {
			for _, l := range b.Lines {
				sel = append(sel, BillPayLine{Line: l.ID, Qty: l.Qty})
			}
		}
		req := SaleReq{CID: in.CID, Disc: in.Disc, Method: in.Method, Given: in.Given, BankPart: in.BankPart, CustID: in.CustID, Note: in.Note, Points: in.Points, KeepPrice: true, Table: b.TableName, BillID: b.ID}
		if req.CustID == "" {
			req.CustID = b.CustID
		}
		if strings.TrimSpace(req.Note) == "" {
			req.Note = b.Note
		}
		picked := map[string]float64{}
		for _, sl := range sel {
			l := b.line(sl.Line)
			if l == nil {
				return uerr("Không tìm thấy món cần thanh toán")
			}
			q := r3(sl.Qty)
			if q <= 0 {
				continue
			}
			if q > l.Qty-picked[l.ID]+1e-9 {
				return uerr("Số lượng \"%s\" vượt quá số lượng đang gọi", l.Name)
			}
			picked[l.ID] += q
			req.Lines = append(req.Lines, Line{PID: l.PID, Name: l.Name, Unit: l.Unit, Ratio: 1, Qty: q, Price: l.Price, Note: l.Note})
		}
		if len(req.Lines) == 0 {
			return uerr("Chưa chọn món nào để thanh toán")
		}
		made, err := createInvoiceTx(s, t, req, u)
		if err != nil {
			return err
		}
		made.Table, made.BillID = b.TableName, b.ID
		t.put("invoice", made.ID, made)
		kept := b.Lines[:0]
		for _, l := range b.Lines {
			if q := picked[l.ID]; q > 0 {
				l.Qty = r3(l.Qty - q)
				if l.Sent > l.Qty {
					l.Sent = l.Qty
				}
				if l.Ready > l.Sent {
					l.Ready = l.Sent
				}
			}
			if l.Qty > 1e-9 {
				kept = append(kept, l)
			}
		}
		b.Lines = kept
		b.InvIDs = append(b.InvIDs, made.ID)
		b.logf(u, "Thanh toán %s (%s)", money(made.Total), made.Code)
		if len(b.Lines) == 0 {
			b.Status, b.Closed = "closed", nowMs()
		}
		s.Bills[b.ID] = b
		t.put("bill", b.ID, b)
		inv, out = made, b
		return nil
	})
	return inv, out, err
}

// markUnprinted: ghi nhận trạm in lỗi / in lại thành công.
func (db *DB) markUnprinted(billID, station string, failed bool) {
	_ = db.Do(func(s *State, t *Tx) error {
		old := s.Bills[billID]
		if old == nil {
			return nil
		}
		has := false
		for _, x := range old.Unprinted {
			if x == station {
				has = true
			}
		}
		if has == failed {
			return nil
		}
		b := old.clone()
		if failed {
			b.Unprinted = append(b.Unprinted, station)
		} else {
			k := b.Unprinted[:0]
			for _, x := range b.Unprinted {
				if x != station {
					k = append(k, x)
				}
			}
			b.Unprinted = k
		}
		s.Bills[b.ID] = b
		t.put("bill", b.ID, b)
		return nil
	})
}

// ---------- sơ đồ bàn: khu & bàn ----------

func (db *DB) SaveArea(a Area) (*Area, error) {
	a.Name = strings.TrimSpace(a.Name)
	if a.Name == "" {
		return nil, uerr("Nhập tên khu")
	}
	var out *Area
	err := db.Do(func(s *State, t *Tx) error {
		for _, x := range s.Areas {
			if x.ID != a.ID && strings.EqualFold(x.Name, a.Name) {
				return uerr("Đã có khu tên \"%s\"", a.Name)
			}
		}
		if a.ID == "" {
			a.ID = newID()
		}
		c := a
		s.Areas[c.ID] = &c
		t.put("area", c.ID, &c)
		for _, tb := range s.Tables { // đổi tên khu: cập nhật đơn đang mở cho khớp
			if tb.AreaID != c.ID {
				continue
			}
			if b := openBillFor(s, tb.ID); b != nil && b.AreaName != c.Name {
				n := b.clone()
				n.AreaName = c.Name
				s.Bills[n.ID] = n
				t.put("bill", n.ID, n)
			}
		}
		out = &c
		return nil
	})
	return out, err
}

func (db *DB) DeleteArea(id string) error {
	return db.Do(func(s *State, t *Tx) error {
		if s.Areas[id] == nil {
			return nil
		}
		for _, tb := range s.Tables {
			if tb.AreaID == id {
				return uerr("Khu còn bàn. Xóa hoặc chuyển hết bàn trước")
			}
		}
		delete(s.Areas, id)
		t.del("area", id)
		return nil
	})
}

func (db *DB) SaveTable(tb Table) (*Table, error) {
	tb.Name = strings.TrimSpace(tb.Name)
	if tb.Name == "" {
		return nil, uerr("Nhập tên bàn")
	}
	var out *Table
	err := db.Do(func(s *State, t *Tx) error {
		if s.Areas[tb.AreaID] == nil {
			return uerr("Chọn khu cho bàn")
		}
		for _, x := range s.Tables {
			if x.ID != tb.ID && x.AreaID == tb.AreaID && strings.EqualFold(x.Name, tb.Name) {
				return uerr("Khu này đã có bàn tên \"%s\"", tb.Name)
			}
		}
		if tb.ID == "" {
			tb.ID = newID()
		}
		c := tb
		if old := s.Tables[c.ID]; old != nil {
			c.QR = old.QR
		}
		if c.QR == "" {
			c.QR = randHex(8)
		}
		s.Tables[c.ID] = &c
		t.put("table", c.ID, &c)
		if b := openBillFor(s, c.ID); b != nil { // đổi tên/khu bàn: đơn đang mở theo kịp
			n := b.clone()
			n.TableName, n.AreaName = c.Name, s.Areas[c.AreaID].Name
			s.Bills[n.ID] = n
			t.put("bill", n.ID, n)
		}
		out = &c
		return nil
	})
	return out, err
}

func (db *DB) DeleteTable(id string) error {
	return db.Do(func(s *State, t *Tx) error {
		if s.Tables[id] == nil {
			return nil
		}
		if openBillFor(s, id) != nil {
			return uerr("Bàn đang có khách, thanh toán hoặc chuyển bàn trước khi xóa")
		}
		delete(s.Tables, id)
		t.del("table", id)
		return nil
	})
}

// SaveStations: danh sách trạm chế biến + máy in + tự gửi món.
func (db *DB) SaveStations(list []Station, autoSend bool) error {
	seen := map[string]bool{}
	out := make([]Station, 0, len(list))
	for _, st := range list {
		st.Name = strings.TrimSpace(st.Name)
		if st.Name == "" {
			return uerr("Nhập tên cho mọi trạm")
		}
		if st.ID == "" {
			st.ID = newID()
		}
		if seen[st.ID] {
			return uerr("Trùng mã trạm")
		}
		seen[st.ID] = true
		if st.Paper != "58" {
			st.Paper = "80"
		}
		out = append(out, st)
	}
	return db.Do(func(s *State, t *Tx) error {
		s.Settings.Stations, s.Settings.AutoSend = out, autoSend
		t.put("settings", "", s.Settings)
		return nil
	})
}

// ---------- API ----------

type dineView struct {
	Areas   []*Area  `json:"areas"`
	Tables  []*Table `json:"tables"`
	Bills   []*Bill  `json:"bills"`
	Resvs   []*Resv  `json:"resvs"`
	Version int64    `json:"version"`
}

func (s *Server) dineSnapshot() dineView {
	v := dineView{Areas: []*Area{}, Tables: []*Table{}, Bills: []*Bill{}, Resvs: []*Resv{}}
	s.db.Read(func(st *State) {
		for _, a := range st.Areas {
			v.Areas = append(v.Areas, a)
		}
		for _, t := range st.Tables {
			v.Tables = append(v.Tables, t)
		}
		for _, b := range st.Bills {
			if b.Status == "open" {
				v.Bills = append(v.Bills, b)
			}
		}
		for _, r := range st.Resvs {
			if r.Status == "booked" {
				v.Resvs = append(v.Resvs, r)
			}
		}
	})
	sort.Slice(v.Areas, func(i, j int) bool {
		a, b := v.Areas[i], v.Areas[j]
		if a.Order != b.Order {
			return a.Order < b.Order
		}
		return a.Name < b.Name
	})
	sort.Slice(v.Tables, func(i, j int) bool {
		a, b := v.Tables[i], v.Tables[j]
		if a.Order != b.Order {
			return a.Order < b.Order
		}
		return naturalLess(a.Name, b.Name)
	})
	sort.Slice(v.Resvs, func(i, j int) bool { return v.Resvs[i].Time < v.Resvs[j].Time })
	sort.Slice(v.Bills, func(i, j int) bool { return v.Bills[i].Opened < v.Bills[j].Opened })
	v.Version = s.db.Version
	return v
}

// naturalLess: "Bàn 2" đứng trước "Bàn 10".
func naturalLess(a, b string) bool {
	ai, bi := 0, 0
	for ai < len(a) && bi < len(b) {
		ca, cb := a[ai], b[bi]
		if ca >= '0' && ca <= '9' && cb >= '0' && cb <= '9' {
			ae, be := ai, bi
			for ae < len(a) && a[ae] >= '0' && a[ae] <= '9' {
				ae++
			}
			for be < len(b) && b[be] >= '0' && b[be] <= '9' {
				be++
			}
			na, nb := strings.TrimLeft(a[ai:ae], "0"), strings.TrimLeft(b[bi:be], "0")
			if len(na) != len(nb) {
				return len(na) < len(nb)
			}
			if na != nb {
				return na < nb
			}
			ai, bi = ae, be
			continue
		}
		if ca != cb {
			return ca < cb
		}
		ai++
		bi++
	}
	return len(a)-ai < len(b)-bi
}

// printJobs in phiếu ở nền: lỗi → đánh dấu trạm chưa nhận phiếu để nhân viên bấm in lại.
func (s *Server) printJobs(jobs []ticketJob) {
	for _, j := range jobs {
		j := j
		go func() {
			var set Settings
			s.db.Read(func(st *State) { set = st.Settings })
			st := stationOf(&set, j.Station)
			if st == nil || st.Printer == "" {
				return
			} // trạm không có máy in: xem trên màn hình
			paper := st.Paper
			if paper != "58" {
				paper = "80"
			}
			prn.mu.Lock()
			t0 := time.Now()
			err := rawPrint(ticketHTML(j, st), paper, st.Printer, set.PrintFeed/3, true, false)
			prn.mu.Unlock()
			if err != nil {
				say(fmt.Sprintf("In phiếu %s (%s) lỗi: %v", st.Name, j.Table, err))
				s.db.markUnprinted(j.BillID, j.Station, true)
				return
			}
			say(fmt.Sprintf("In phiếu %s (%s) xong trong %.1fs", st.Name, j.Table, time.Since(t0).Seconds()))
			if j.Kind != "cancel" {
				s.db.markUnprinted(j.BillID, j.Station, false)
			}
		}()
	}
}

func (s *Server) dineRoutes(m *http.ServeMux) {
	m.HandleFunc("GET /api/dine", s.auth("", func(w http.ResponseWriter, r *http.Request, u *User) { writeJSON(w, s.dineSnapshot()) }))
	m.HandleFunc("POST /api/stations", s.auth("manage", func(w http.ResponseWriter, r *http.Request, u *User) {
		var in struct {
			Stations []Station `json:"stations"`
			AutoSend bool      `json:"autoSend"`
		}
		if err := readJSON(r, &in); err != nil {
			failErr(w, err)
			return
		}
		if err := s.db.SaveStations(in.Stations, in.AutoSend); err != nil {
			failErr(w, err)
			return
		}
		writeJSON(w, map[string]bool{"ok": true})
	}))
	m.HandleFunc("POST /api/areas", s.auth("manage", func(w http.ResponseWriter, r *http.Request, u *User) {
		var a Area
		if err := readJSON(r, &a); err != nil {
			failErr(w, err)
			return
		}
		o, err := s.db.SaveArea(a)
		if err != nil {
			failErr(w, err)
			return
		}
		writeJSON(w, o)
	}))
	m.HandleFunc("DELETE /api/areas/{id}", s.auth("manage", func(w http.ResponseWriter, r *http.Request, u *User) {
		if err := s.db.DeleteArea(r.PathValue("id")); err != nil {
			failErr(w, err)
			return
		}
		writeJSON(w, map[string]bool{"ok": true})
	}))
	m.HandleFunc("POST /api/tables", s.auth("manage", func(w http.ResponseWriter, r *http.Request, u *User) {
		var tb Table
		if err := readJSON(r, &tb); err != nil {
			failErr(w, err)
			return
		}
		o, err := s.db.SaveTable(tb)
		if err != nil {
			failErr(w, err)
			return
		}
		writeJSON(w, o)
	}))
	m.HandleFunc("POST /api/tables/bulk", s.auth("manage", func(w http.ResponseWriter, r *http.Request, u *User) {
		var in struct {
			AreaID string `json:"areaId"`
			Prefix string `json:"prefix"`
			From   int    `json:"from"`
			Count  int    `json:"count"`
			Seats  int    `json:"seats"`
		}
		if err := readJSON(r, &in); err != nil {
			failErr(w, err)
			return
		}
		if in.Count <= 0 || in.Count > 100 {
			failErr(w, uerr("Số bàn tạo mỗi lần từ 1 đến 100"))
			return
		}
		if in.From <= 0 {
			in.From = 1
		}
		pre := strings.TrimSpace(in.Prefix)
		if pre == "" {
			pre = "Bàn"
		}
		for i := 0; i < in.Count; i++ {
			if _, err := s.db.SaveTable(Table{AreaID: in.AreaID, Name: fmt.Sprintf("%s %d", pre, in.From+i), Seats: in.Seats, Order: in.From + i}); err != nil {
				failErr(w, err)
				return
			}
		}
		writeJSON(w, s.dineSnapshot())
	}))
	m.HandleFunc("DELETE /api/tables/{id}", s.auth("manage", func(w http.ResponseWriter, r *http.Request, u *User) {
		if err := s.db.DeleteTable(r.PathValue("id")); err != nil {
			failErr(w, err)
			return
		}
		writeJSON(w, map[string]bool{"ok": true})
	}))
	m.HandleFunc("POST /api/bills/open", s.auth("sell", func(w http.ResponseWriter, r *http.Request, u *User) {
		var in struct {
			TableID string `json:"tableId"`
			Guests  int    `json:"guests"`
		}
		if err := readJSON(r, &in); err != nil {
			failErr(w, err)
			return
		}
		b, err := s.db.BillOpen(in.TableID, in.Guests, u)
		if err != nil {
			failErr(w, err)
			return
		}
		writeJSON(w, b)
	}))
	m.HandleFunc("POST /api/bills/{id}/edit", s.auth("sell", func(w http.ResponseWriter, r *http.Request, u *User) {
		var in BillEdit
		if err := readJSON(r, &in); err != nil {
			failErr(w, err)
			return
		}
		b, jobs, err := s.db.BillEdit(r.PathValue("id"), in, u)
		if err != nil {
			failErr(w, err)
			return
		}
		s.printJobs(jobs)
		writeJSON(w, b)
	}))
	m.HandleFunc("POST /api/bills/sync", s.auth("sell", func(w http.ResponseWriter, r *http.Request, u *User) {
		var in DineSync
		if err := readJSON(r, &in); err != nil {
			failErr(w, err)
			return
		}
		b, inv, jobs, err := s.db.DineSync(in, u)
		if err != nil {
			failErr(w, err)
			return
		}
		s.printJobs(jobs)
		writeJSON(w, map[string]any{"bill": b, "invoice": inv})
	}))
	m.HandleFunc("POST /api/bills/{id}/ready", s.auth("sell", func(w http.ResponseWriter, r *http.Request, u *User) {
		var in struct {
			Lines []string `json:"lines"`
			Undo  bool     `json:"undo"`
		}
		if err := readJSON(r, &in); err != nil {
			failErr(w, err)
			return
		}
		b, err := s.db.BillReady(r.PathValue("id"), in.Lines, in.Undo, u)
		if err != nil {
			failErr(w, err)
			return
		}
		writeJSON(w, b)
	}))
	m.HandleFunc("POST /api/bills/{id}/send", s.auth("sell", func(w http.ResponseWriter, r *http.Request, u *User) {
		b, jobs, err := s.db.BillSend(r.PathValue("id"), u)
		if err != nil {
			failErr(w, err)
			return
		}
		s.printJobs(jobs)
		writeJSON(w, b)
	}))
	m.HandleFunc("POST /api/bills/{id}/reprint", s.auth("sell", func(w http.ResponseWriter, r *http.Request, u *User) {
		var in struct {
			Station string `json:"station"`
		}
		if err := readJSON(r, &in); err != nil {
			failErr(w, err)
			return
		}
		jobs, err := s.db.BillReprint(r.PathValue("id"), in.Station, u)
		if err != nil {
			failErr(w, err)
			return
		}
		s.printJobs(jobs)
		writeJSON(w, map[string]bool{"ok": true})
	}))
	m.HandleFunc("POST /api/bills/{id}/move", s.auth("sell", func(w http.ResponseWriter, r *http.Request, u *User) {
		var in struct {
			TableID string `json:"tableId"`
		}
		if err := readJSON(r, &in); err != nil {
			failErr(w, err)
			return
		}
		b, err := s.db.BillMove(r.PathValue("id"), in.TableID, u)
		if err != nil {
			failErr(w, err)
			return
		}
		writeJSON(w, b)
	}))
	m.HandleFunc("POST /api/bills/{id}/cancel", s.auth("sell", func(w http.ResponseWriter, r *http.Request, u *User) {
		var in struct {
			Reason string `json:"reason"`
		}
		if err := readJSON(r, &in); err != nil {
			failErr(w, err)
			return
		}
		b, jobs, err := s.db.BillCancel(r.PathValue("id"), in.Reason, u)
		if err != nil {
			failErr(w, err)
			return
		}
		s.printJobs(jobs)
		writeJSON(w, b)
	}))
	m.HandleFunc("POST /api/bills/{id}/pay", s.auth("sell", func(w http.ResponseWriter, r *http.Request, u *User) {
		var in BillPay
		if err := readJSON(r, &in); err != nil {
			failErr(w, err)
			return
		}
		inv, b, err := s.db.BillPay(r.PathValue("id"), in, u)
		if err != nil {
			failErr(w, err)
			return
		}
		raw, _ := json.Marshal(map[string]any{"invoice": inv, "bill": b})
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Write(raw)
	}))
}

// DineSync: áp dụng một đợt gọi món / thanh toán làm ngoại tuyến trên điện thoại. Gửi lại nhiều lần vẫn chỉ áp dụng một lần.
type DineSync struct {
	CID     string   `json:"cid"`
	TableID string   `json:"tableId"`
	Guests  int      `json:"guests"`
	Note    string   `json:"note"`
	CustID  string   `json:"custId"`
	Lines   []BillOp `json:"lines"` // chỉ thao tác add
	Send    bool     `json:"send"`
	Pay     *BillPay `json:"pay"`
}

func (db *DB) DineSync(in DineSync, u *User) (*Bill, *Invoice, []ticketJob, error) {
	if in.CID == "" {
		return nil, nil, nil, uerr("Thiếu mã đồng bộ")
	}
	var bill *Bill
	db.Read2(func(s *State) error {
		for _, b := range s.Bills {
			for _, x := range b.Syncs {
				if x == in.CID {
					bill = b
				}
			}
		}
		return nil
	})
	var jobs []ticketJob
	if bill == nil {
		b, err := db.BillOpen(in.TableID, in.Guests, u)
		if err != nil {
			return nil, nil, nil, err
		}
		bill = b
	}
	ed := BillEdit{Sync: in.CID}
	for _, l := range in.Lines {
		l.Op = "add"
		ed.Ops = append(ed.Ops, l)
	}
	if in.Guests > 0 {
		g := in.Guests
		ed.Guests = &g
	}
	if in.Note != "" {
		n := in.Note
		ed.Note = &n
	}
	if in.CustID != "" {
		c := in.CustID
		ed.CustID = &c
	}
	var err error
	if bill.Status == "open" {
		b, js, e := db.BillEdit(bill.ID, ed, u)
		if e != nil {
			return nil, nil, nil, e
		}
		bill, jobs = b, append(jobs, js...)
		if in.Send {
			if b2, js2, e := db.BillSend(bill.ID, u); e == nil {
				bill, jobs = b2, append(jobs, js2...)
			}
		}
	}
	var inv *Invoice
	if in.Pay != nil {
		p := *in.Pay
		p.CID = in.CID + "-pay"
		p.Lines = nil
		inv, bill, err = db.BillPay(bill.ID, p, u)
		if err != nil {
			return nil, nil, nil, err
		}
	}
	return bill, inv, jobs, nil
}
