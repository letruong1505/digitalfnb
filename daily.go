package main

import (
	"net/http"
	"time"
)

// Ngày kinh doanh của món bán theo ngày chốt lúc 3 giờ sáng hôm sau: quán mở qua nửa đêm vẫn bán tiếp món đã bật.
const dayCutHour = 3

func bizDay() string { return time.Now().Add(-dayCutHour * time.Hour).Format("2006-01-02") }

// Món bán theo ngày: món thỉnh thoảng mới có. Mặc định ẩn; chủ quán bật cho đúng ngày hôm nay,
// nhập giá theo thời giá và số lượng có. Sang ngày mới món tự tắt, hết số lượng thì khóa.

func (p *Product) offToday() bool { return p.Daily && p.DayOn != bizDay() }

type DailyReq struct {
	ID    string  `json:"id"`
	On    bool    `json:"on"`
	Price float64 `json:"price"`
	Qty   float64 `json:"qty"`
	Hide  *bool   `json:"hide,omitempty"` // ẩn / hiện lại món khỏi danh mục đặc sản
}

func (db *DB) SetDaily(req DailyReq, u *User) (*Product, error) {
	var out *Product
	err := db.Do(func(s *State, t *Tx) error {
		old := s.Products[req.ID]
		if old == nil || !old.Daily {
			return uerr("Món này chưa đánh dấu là món bán theo ngày")
		}
		p := *old
		if req.Hide != nil {
			p.DayHide = *req.Hide
			if p.DayHide {
				p.DayOn = ""
			}
			p.Updated = nowMs()
			s.Products[p.ID] = &p
			t.put("product", p.ID, &p)
			out = &p
			return nil
		}
		p.DayHide = false
		if !req.On {
			p.DayOn = ""
		} else {
			if req.Price <= 0 {
				return uerr("Nhập giá bán hôm nay")
			}
			if req.Qty <= 0 {
				return uerr("Nhập số lượng có hôm nay")
			}
			p.Price = r0(req.Price)
			p.DayOn = bizDay()
			p.NoTrack = false
			p.Weighed = false // giá đã do chủ quán đặt cho hôm nay, khách quét QR cũng gọi được
			if q := r3(req.Qty); q != p.Stock {
				c := &Count{ID: newID(), Time: nowMs(), Kind: "count", Staff: u.Name, Note: "Món hôm nay: số lượng có"}
				c.Lines = []CountLine{{PID: p.ID, Name: p.Name, Unit: p.Unit, Before: p.Stock, After: q, Cost: p.Cost}}
				p.Stock = q
				c.Code = s.nextCode("KK", 6)
				s.Counts[c.ID] = c
				t.put("count", c.ID, c)
				t.put("counters", "", s.Counters)
			}
			reconcileLots(&p)
		}
		p.Updated = nowMs()
		s.Products[p.ID] = &p
		t.put("product", p.ID, &p)
		out = &p
		return nil
	})
	return out, err
}

func (s *Server) dailyRoutes(m *http.ServeMux) {
	m.HandleFunc("POST /api/daily", s.auth("stock", func(w http.ResponseWriter, r *http.Request, u *User) {
		var req DailyReq
		if err := readJSON(r, &req); err != nil { failErr(w, err); return }
		p, err := s.db.SetDaily(req, u)
		if err != nil { failErr(w, err); return }
		writeJSON(w, p)
	}))
}
