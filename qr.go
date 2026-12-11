package main

// Khách tự gọi món tại bàn bằng mã QR (trong wifi của quán). Đơn khách gửi nằm ở trạng thái "chờ xác nhận";
// thu ngân bấm xác nhận thì món mới vào đơn của bàn và in phiếu xuống bếp/bar.

import (
	"net"
	"net/http"
	"sort"
	"strings"
	"sync"
	"time"
)

type QLine struct {
	PID  string  `json:"pid"`
	Name string  `json:"name"`
	Unit string  `json:"unit"`
	Qty  float64 `json:"qty"`
	Note string  `json:"note,omitempty"`
}

type QReq struct {
	ID        string  `json:"id"`
	TableID   string  `json:"tableId"`
	TableName string  `json:"tableName"`
	AreaName  string  `json:"areaName"`
	Lines     []QLine `json:"lines"`
	Time      int64   `json:"time"`
	Status    string  `json:"status"` // pending | accepted | rejected
	More      bool    `json:"more"`   // bàn đã có đơn mở: đây là gọi thêm
	By        string  `json:"by,omitempty"`
	Reason    string  `json:"reason,omitempty"`
	Kind      string  `json:"kind,omitempty"` // "" = gọi món | "pay" = khách yêu cầu tính tiền
	Total     float64 `json:"total,omitempty"` // tạm tính lúc yêu cầu tính tiền
}

var qrRate = struct {
	sync.Mutex
	m map[string]time.Time
}{m: map[string]time.Time{}}

// qrNeed cộng dồn lượng tồn kho mà một món chiếm (món công thức tính theo thành phần).
func qrNeed(s *State, need map[string]float64, pid string, q float64) {
	p := s.Products[pid]
	if p == nil {
		return
	}
	if p.IsCombo && len(p.Items) > 0 {
		for _, it := range p.Items {
			need[it.PID] += it.Qty * q
		}
		return
	}
	need[pid] += q
}

// qrLeft: số phần còn có thể gọi (đã trừ món đang nằm trên các đơn mở và các yêu cầu chờ). -1 = không giới hạn.
func qrLeft(s *State, p *Product, need map[string]float64) float64 {
	if p.NoTrack && !(p.IsCombo && len(p.Items) > 0) {
		return -1
	}
	if p.IsCombo && len(p.Items) > 0 {
		best := -1.0
		for _, it := range p.Items {
			c := s.Products[it.PID]
			if c == nil || it.Qty <= 0 {
				return 0
			}
			n := float64(int((c.Stock - need[it.PID] + 1e-9) / it.Qty))
			if n < 0 {
				n = 0
			}
			if best < 0 || n < best {
				best = n
			}
		}
		if best < 0 {
			return 0
		}
		return best
	}
	n := float64(int((p.Stock-need[p.ID])*1000)) / 1000
	if n < 0 {
		n = 0
	}
	return n
}

func qrCommitted(s *State) map[string]float64 {
	need := map[string]float64{}
	for _, b := range s.Bills {
		if b.Status != "open" {
			continue
		}
		for _, l := range b.Lines {
			qrNeed(s, need, l.PID, l.Qty)
		}
	}
	for _, r := range s.QReqs {
		if r.Status == "pending" {
			for _, l := range r.Lines {
				qrNeed(s, need, l.PID, l.Qty)
			}
		}
	}
	return need
}

// qrCampaigns: các chiến dịch đang diễn ra hôm nay (đang bật và trong khoảng ngày).
func qrCampaigns(s *State, now time.Time) []Campaign {
	var out []Campaign
	for _, c := range s.Settings.Campaigns {
		p := Promo{Active: c.Active, From: c.From, To: c.To}
		if promoOn(&p, now) {
			out = append(out, c)
		}
	}
	return out
}

// qrSale: giá sau giảm của một món theo các chiến dịch đang chạy (lấy mức giảm cao nhất, giống lúc tính tiền).
func qrSale(p *Product, camps []Campaign) (price float64, name string) {
	best := 0.0
	for _, c := range camps {
		for _, l := range c.Lines {
			if l.Scope == "product" && l.Target != p.ID {
				continue
			}
			if l.Scope == "group" && (p.Group == "" || norm(p.Group) != norm(l.Target)) {
				continue
			}
			if l.Scope != "product" && l.Scope != "group" {
				continue
			}
			d := l.Value
			if l.Kind == "pct" {
				d = p.Price * l.Value / 100
			}
			if d > best {
				best, name = d, c.Name
			}
		}
	}
	if best <= 0 {
		return 0, ""
	}
	if best > p.Price {
		best = p.Price
	}
	return r0(p.Price - best), name
}

func qrCampText(s *State, c Campaign) []string {
	var out []string
	for _, l := range c.Lines {
		what := l.Target
		if l.Scope == "product" {
			if p := s.Products[l.Target]; p != nil {
				what = p.Name
			}
		}
		v := fq(l.Value) + "đ"
		if l.Kind == "pct" {
			v = fq(l.Value) + "%"
		}
		out = append(out, "Giảm "+v+" "+what)
	}
	return out
}

func qrTableByToken(s *State, tok string) *Table {
	if len(tok) < 8 {
		return nil
	}
	for _, t := range s.Tables {
		if t.QR == tok {
			return t
		}
	}
	return nil
}

func qrPending(s *State) []*QReq {
	out := []*QReq{}
	for _, r := range s.QReqs {
		if r.Status == "pending" {
			out = append(out, r)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Time < out[j].Time })
	return out
}

func (db *DB) QRSetup(on bool, wifiName, wifiPass string) error {
	return db.Do(func(s *State, t *Tx) error {
		s.Settings.QROn = on
		s.Settings.WifiName, s.Settings.WifiPass = strings.TrimSpace(wifiName), strings.TrimSpace(wifiPass)
		t.put("settings", "", s.Settings)
		for _, tb := range s.Tables {
			if tb.QR == "" {
				c := *tb
				c.QR = randHex(8)
				s.Tables[c.ID] = &c
				t.put("table", c.ID, &c)
			}
		}
		return nil
	})
}

type qrIn struct {
	Lines []struct {
		PID  string  `json:"pid"`
		Qty  float64 `json:"qty"`
		Note string  `json:"note"`
	} `json:"lines"`
}

func (db *DB) QROrder(tok string, in qrIn) (*QReq, error) {
	var out *QReq
	err := db.Do(func(s *State, t *Tx) error {
		if !s.Settings.QROn {
			return uerr("Quán chưa mở tính năng gọi món bằng mã QR")
		}
		tb := qrTableByToken(s, tok)
		if tb == nil {
			return uerr("Mã QR không hợp lệ. Hãy nhờ nhân viên hỗ trợ")
		}
		if len(in.Lines) == 0 || len(in.Lines) > 40 {
			return uerr("Chưa chọn món nào")
		}
		pend := 0
		now := nowMs()
		for id, r := range s.QReqs {
			if r.Status != "pending" && now-r.Time > 24*3600*1000 {
				delete(s.QReqs, id)
				t.del("qreq", id)
			} else if r.Status == "pending" && r.TableID == tb.ID && r.Kind == "" {
				pend++
			}
		}
		if pend >= 4 {
			return uerr("Bàn đang có nhiều yêu cầu chờ xác nhận. Vui lòng đợi nhân viên")
		}
		need := qrCommitted(s)
		req := &QReq{ID: newID(), TableID: tb.ID, TableName: tb.Name, Time: now, Status: "pending"}
		if a := s.Areas[tb.AreaID]; a != nil {
			req.AreaName = a.Name
		}
		req.More = openBillFor(s, tb.ID) != nil
		add := map[string]float64{}
		for _, l := range in.Lines {
			p := s.Products[l.PID]
			if p == nil || p.Hidden || p.offToday() || p.Ingredient || (p.Weighed && !p.Daily) || p.Price <= 0 {
				return uerr("Có món không còn trên thực đơn, hãy tải lại trang")
			}
			if l.Qty < 1 || l.Qty > 50 || l.Qty != float64(int(l.Qty)) {
				return uerr("Số lượng không hợp lệ")
			}
			qrNeed(s, add, p.ID, l.Qty)
			note := strings.TrimSpace(l.Note)
			if len([]rune(note)) > 80 {
				note = string([]rune(note)[:80])
			}
			req.Lines = append(req.Lines, QLine{PID: p.ID, Name: p.Name, Unit: p.Unit, Qty: l.Qty, Note: note})
		}
		for _, l := range req.Lines {
			p := s.Products[l.PID]
			left := qrLeft(s, p, need)
			if left >= 0 {
				same := 0.0
				for _, x := range req.Lines {
					if x.PID == l.PID {
						same += x.Qty
					}
				}
				if same > left {
					if left <= 0 {
						return uerr("%s đã hết", p.Name)
					}
					return uerr("%s chỉ còn %s phần", p.Name, fq(left))
				}
			}
		}
		s.QReqs[req.ID] = req
		t.put("qreq", req.ID, req)
		out = req
		return nil
	})
	return out, err
}

// QRPay: khách (đã xác nhận trên điện thoại) yêu cầu tính tiền. Mỗi bàn chỉ có một yêu cầu chờ; gửi lại thì trả yêu cầu đang chờ.
func (db *DB) QRPay(tok string) (*QReq, bool, error) {
	var out *QReq
	fresh := false
	err := db.Do(func(s *State, t *Tx) error {
		if !s.Settings.QROn {
			return uerr("Quán chưa mở tính năng gọi món bằng mã QR")
		}
		tb := qrTableByToken(s, tok)
		if tb == nil {
			return uerr("Mã QR không hợp lệ. Hãy nhờ nhân viên hỗ trợ")
		}
		b := openBillFor(s, tb.ID)
		total := 0.0
		if b != nil {
			for _, l := range b.Lines {
				total += l.Qty * l.Price
			}
		}
		if b == nil || total <= 0 {
			return uerr("Bàn chưa có món nào để tính tiền")
		}
		for _, r := range s.QReqs {
			if r.Status == "pending" && r.Kind == "pay" && r.TableID == tb.ID {
				out = r
				return nil
			}
		}
		req := &QReq{ID: newID(), TableID: tb.ID, TableName: tb.Name, Time: nowMs(), Status: "pending", Kind: "pay", More: true, Lines: []QLine{}, Total: total}
		if a := s.Areas[tb.AreaID]; a != nil {
			req.AreaName = a.Name
		}
		s.QReqs[req.ID] = req
		t.put("qreq", req.ID, req)
		out, fresh = req, true
		return nil
	})
	return out, fresh, err
}

// QRDecide: thu ngân xác nhận (đưa món vào đơn, gửi bếp/bar) hoặc từ chối yêu cầu của khách.
func (db *DB) QRDecide(id string, accept bool, reason string, u *User) ([]ticketJob, error) {
	var req *QReq
	err := db.Do(func(s *State, t *Tx) error {
		r := s.QReqs[id]
		if r == nil || r.Status != "pending" {
			return uerr("Yêu cầu này đã được xử lý")
		}
		c := *r
		c.Status, c.By = "rejected", u.Name
		if accept {
			c.Status = "accepted"
		} else {
			c.Reason = strings.TrimSpace(reason)
		}
		s.QReqs[id] = &c
		t.put("qreq", id, &c)
		req = &c
		return nil
	})
	if err != nil {
		return nil, err
	}
	if !accept || req.Kind == "pay" {
		return nil, nil
	}
	undo := func() {
		db.Do(func(s *State, t *Tx) error {
			c := *req
			c.Status, c.By = "pending", ""
			s.QReqs[id] = &c
			t.put("qreq", id, &c)
			return nil
		})
	}
	b, err := db.BillOpen(req.TableID, 0, u)
	if err != nil {
		undo()
		return nil, err
	}
	ops := []BillOp{}
	for _, l := range req.Lines {
		ops = append(ops, BillOp{Op: "add", PID: l.PID, Qty: l.Qty, Note: l.Note})
	}
	if _, _, err = db.BillEdit(b.ID, BillEdit{Ops: ops, Sync: "qr-" + id}, u); err != nil {
		undo()
		return nil, err
	}
	_, jobs, err := db.BillSend(b.ID, u)
	return jobs, err
}

func qrClientIP(r *http.Request) string {
	h, _, _ := net.SplitHostPort(r.RemoteAddr)
	return h
}

func (s *Server) qrRoutes(m *http.ServeMux) {
	m.HandleFunc("GET /o/{token}", func(w http.ResponseWriter, r *http.Request) {
		b, err := webFS.ReadFile("web/order.html")
		if err != nil {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.Write(b)
	})
	m.HandleFunc("GET /api/qr/{token}", func(w http.ResponseWriter, r *http.Request) {
		type item struct {
			ID    string  `json:"id"`
			Name  string  `json:"name"`
			Unit  string  `json:"unit"`
			Price float64 `json:"price"`
			Group string  `json:"group"`
			Left  float64 `json:"left"`
			Sale  float64 `json:"sale,omitempty"`
			Today bool    `json:"today,omitempty"` // món bán theo ngày: chỉ có hôm nay
		}
		type camp struct {
			Name  string   `json:"name"`
			From  string   `json:"from"`
			To    string   `json:"to"`
			Lines []string `json:"lines"`
		}
		type bl struct {
			Name   string  `json:"name"`
			Qty    float64 `json:"qty"`
			Note   string  `json:"note,omitempty"`
			Price  float64 `json:"price"`
			Status string  `json:"status"`
		}
		out := struct {
			Shop    string  `json:"shop"`
			Table   string  `json:"table"`
			On      bool    `json:"on"`
			Menu    []item  `json:"menu"`
			Camps   []camp  `json:"camps"`
			Bill    []bl    `json:"bill"`
			Pending []*QReq `json:"pending"`
			Recent  []*QReq `json:"recent"`
			Promo   bool    `json:"promo"`
			Pay     string  `json:"pay,omitempty"` // yêu cầu tính tiền của bàn: pending | ack
		}{Menu: []item{}, Camps: []camp{}, Bill: []bl{}, Pending: []*QReq{}, Recent: []*QReq{}}
		ok := false
		s.db.Read(func(st *State) {
			tb := qrTableByToken(st, r.PathValue("token"))
			if tb == nil {
				return
			}
			ok = true
			out.Shop, out.Table, out.On, out.Promo = st.Settings.ShopName, tb.Name, st.Settings.QROn, !st.Settings.QRNoPromo
			if !out.On {
				return
			}
			need := qrCommitted(st)
			camps := qrCampaigns(st, time.Now())
			for _, c := range camps {
				out.Camps = append(out.Camps, camp{c.Name, c.From, c.To, qrCampText(st, c)})
			}
			for _, p := range st.Products {
				if p.Hidden || p.offToday() || p.Ingredient || (p.Weighed && !p.Daily) || p.Price <= 0 {
					continue
				}
				sale, _ := qrSale(p, camps)
				out.Menu = append(out.Menu, item{p.ID, p.Name, p.Unit, p.Price, p.Group, qrLeft(st, p, need), sale, p.Daily})
			}
			sort.Slice(out.Menu, func(i, j int) bool {
				a, b := out.Menu[i], out.Menu[j]
				if a.Group != b.Group {
					return a.Group < b.Group
				}
				return a.Name < b.Name
			})
			if b := openBillFor(st, tb.ID); b != nil {
				for _, l := range b.Lines {
					if l.Qty <= 0 {
						continue
					}
					status := "Đã nhận đơn – chờ ra món"
					if l.Sent < l.Qty {
						status = "Đã nhận đơn"
					} else if l.Ready >= l.Sent {
						status = "Đã ra món"
					}
					out.Bill = append(out.Bill, bl{l.Name, l.Qty, l.Note, l.Price, status})
				}
			}
			now := nowMs()
			for _, q := range st.QReqs {
				if q.TableID != tb.ID {
					continue
				}
				if q.Kind == "pay" {
					if q.Status == "pending" {
						out.Pay = "pending"
					} else if out.Pay == "" && q.Status == "accepted" && now-q.Time < 20*60*1000 {
						out.Pay = "ack"
					}
				} else if q.Status == "pending" {
					out.Pending = append(out.Pending, q)
				} else if now-q.Time < 30*60*1000 && q.Status == "rejected" {
					out.Recent = append(out.Recent, q)
				}
			}
		})
		if !ok {
			fail(w, 404, "Mã QR không hợp lệ")
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, out)
	})
	m.HandleFunc("POST /api/qr/{token}/order", func(w http.ResponseWriter, r *http.Request) {
		ip := qrClientIP(r)
		qrRate.Lock()
		if t, ok := qrRate.m[ip]; ok && time.Since(t) < 4*time.Second {
			qrRate.Unlock()
			fail(w, 429, "Bạn thao tác quá nhanh, vui lòng thử lại sau vài giây")
			return
		}
		qrRate.m[ip] = time.Now()
		if len(qrRate.m) > 2000 {
			qrRate.m = map[string]time.Time{}
		}
		qrRate.Unlock()
		var in qrIn
		if err := readJSON(r, &in); err != nil {
			failErr(w, err)
			return
		}
		q, err := s.db.QROrder(r.PathValue("token"), in)
		if err != nil {
			failErr(w, err)
			return
		}
		go qrNotify(q)
		writeJSON(w, q)
	})
	m.HandleFunc("POST /api/qr/{token}/pay", func(w http.ResponseWriter, r *http.Request) {
		ip := "pay|" + qrClientIP(r)
		qrRate.Lock()
		if t, ok := qrRate.m[ip]; ok && time.Since(t) < 4*time.Second {
			qrRate.Unlock()
			fail(w, 429, "Bạn thao tác quá nhanh, vui lòng thử lại sau vài giây")
			return
		}
		qrRate.m[ip] = time.Now()
		qrRate.Unlock()
		q, fresh, err := s.db.QRPay(r.PathValue("token"))
		if err != nil {
			failErr(w, err)
			return
		}
		if fresh {
			go qrNotify(q)
		}
		writeJSON(w, map[string]bool{"ok": true})
	})
	m.HandleFunc("GET /api/qreq", s.auth("sell", func(w http.ResponseWriter, r *http.Request, u *User) {
		var out []*QReq
		s.db.Read(func(st *State) { out = qrPending(st) })
		writeJSON(w, out)
	}))
	m.HandleFunc("POST /api/qreq/{id}/accept", s.auth("sell", func(w http.ResponseWriter, r *http.Request, u *User) {
		jobs, err := s.db.QRDecide(r.PathValue("id"), true, "", u)
		if err != nil {
			failErr(w, err)
			return
		}
		s.printJobs(jobs)
		writeJSON(w, map[string]bool{"ok": true})
	}))
	m.HandleFunc("POST /api/qreq/{id}/reject", s.auth("sell", func(w http.ResponseWriter, r *http.Request, u *User) {
		var in struct {
			Reason string `json:"reason"`
		}
		readJSON(r, &in)
		if _, err := s.db.QRDecide(r.PathValue("id"), false, in.Reason, u); err != nil {
			failErr(w, err)
			return
		}
		writeJSON(w, map[string]bool{"ok": true})
	}))
	m.HandleFunc("GET /api/qr/links", s.auth("manage", func(w http.ResponseWriter, r *http.Request, u *User) {
		type row struct {
			ID, Name, Area, Token string
		}
		out := struct {
			On       bool     `json:"on"`
			WifiName string   `json:"wifiName"`
			WifiPass string   `json:"wifiPass"`
			NoPromo  bool     `json:"noPromo"`
			Bases    []string `json:"bases"`
			Tables   []row    `json:"tables"`
		}{Bases: lanAddrs(s.port), Tables: []row{}}
		s.db.Read(func(st *State) {
			out.On, out.WifiName, out.WifiPass, out.NoPromo = st.Settings.QROn, st.Settings.WifiName, st.Settings.WifiPass, st.Settings.QRNoPromo
			for _, t := range st.Tables {
				a := ""
				if x := st.Areas[t.AreaID]; x != nil {
					a = x.Name
				}
				out.Tables = append(out.Tables, row{t.ID, t.Name, a, t.QR})
			}
		})
		sort.Slice(out.Tables, func(i, j int) bool {
			a, b := out.Tables[i], out.Tables[j]
			if a.Area != b.Area {
				return a.Area < b.Area
			}
			return naturalLess(a.Name, b.Name)
		})
		writeJSON(w, out)
	}))
	m.HandleFunc("POST /api/qr/setup", s.auth("manage", func(w http.ResponseWriter, r *http.Request, u *User) {
		var in struct {
			On       bool   `json:"on"`
			WifiName string `json:"wifiName"`
			WifiPass string `json:"wifiPass"`
			NoPromo  *bool  `json:"noPromo"`
		}
		if err := readJSON(r, &in); err != nil {
			failErr(w, err)
			return
		}
		if err := s.db.QRSetup(in.On, in.WifiName, in.WifiPass); err != nil {
			failErr(w, err)
			return
		}
		if in.NoPromo != nil {
			s.db.Do(func(st *State, t *Tx) error {
				st.Settings.QRNoPromo = *in.NoPromo
				t.put("settings", "", st.Settings)
				return nil
			})
		}
		writeJSON(w, map[string]bool{"ok": true})
	}))
}
