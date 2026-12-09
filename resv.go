package main

// Đặt bàn trước: khách, số điện thoại, giờ đến, bàn giữ chỗ. Khi khách đến, "nhận bàn" mở đơn cho bàn.

import (
	"net/http"
	"sort"
	"strings"
)

type Resv struct {
	ID        string `json:"id"`
	TableID   string `json:"tableId"`
	TableName string `json:"tableName"`
	Name      string `json:"name"`
	Phone     string `json:"phone"`
	Guests    int    `json:"guests"`
	Time      int64  `json:"time"` // giờ khách đến (ms)
	Note      string `json:"note,omitempty"`
	Status    string `json:"status"` // booked | seated | cancelled | noshow
	BillID    string `json:"billId,omitempty"`
	Staff     string `json:"staff"`
	Created   int64  `json:"created"`
}

const resvHold = 2 * 3600 * 1000 // một lượt đặt giữ bàn 2 giờ

func (db *DB) SaveResv(in Resv, u *User) (*Resv, error) {
	in.Name = strings.TrimSpace(in.Name)
	in.Phone = strings.TrimSpace(in.Phone)
	if in.Name == "" {
		return nil, uerr("Nhập tên khách đặt bàn")
	}
	if in.Time <= 0 {
		return nil, uerr("Chọn ngày giờ khách đến")
	}
	var out *Resv
	err := db.Do(func(s *State, t *Tx) error {
		var old *Resv
		if in.ID != "" {
			old = s.Resvs[in.ID]
			if old == nil {
				return uerr("Không tìm thấy lượt đặt bàn")
			}
			if old.Status != "booked" {
				return uerr("Lượt đặt này đã xong, không sửa được")
			}
		}
		tn := ""
		if in.TableID != "" {
			tb := s.Tables[in.TableID]
			if tb == nil {
				return uerr("Không tìm thấy bàn")
			}
			tn = tb.Name
			for _, o := range s.Resvs {
				if o.Status == "booked" && o.TableID == in.TableID && o.ID != in.ID && in.Time < o.Time+resvHold && o.Time < in.Time+resvHold {
					return uerr("Bàn %s đã được %s đặt lúc gần giờ này", tn, o.Name)
				}
			}
		}
		r := &Resv{ID: in.ID, TableID: in.TableID, TableName: tn, Name: in.Name, Phone: in.Phone, Guests: in.Guests, Time: in.Time, Note: strings.TrimSpace(in.Note), Status: "booked", Staff: u.Name, Created: nowMs()}
		if old != nil {
			r.Created, r.Staff = old.Created, old.Staff
		} else {
			r.ID = newID()
		}
		s.Resvs[r.ID] = r
		t.put("resv", r.ID, r)
		out = r
		return nil
	})
	return out, err
}

// SeatResv: khách đến, mở đơn cho bàn (tableID chọn lúc nhận nếu lúc đặt chưa chọn bàn).
func (db *DB) SeatResv(id, tableID string, u *User) (*Bill, error) {
	var r *Resv
	err := db.Read2(func(s *State) error {
		o := s.Resvs[id]
		if o == nil || o.Status != "booked" {
			return uerr("Lượt đặt này đã xong hoặc không còn")
		}
		c := *o
		r = &c
		return nil
	})
	if err != nil {
		return nil, err
	}
	if tableID == "" {
		tableID = r.TableID
	}
	if tableID == "" {
		return nil, uerr("Chọn bàn cho khách")
	}
	var busy bool
	db.Read(func(s *State) { busy = openBillFor(s, tableID) != nil })
	if busy {
		return nil, uerr("Bàn đang có khách, chọn bàn khác hoặc chuyển khách cũ trước")
	}
	b, err := db.BillOpen(tableID, r.Guests, u)
	if err != nil {
		return nil, err
	}
	err = db.Do(func(s *State, t *Tx) error {
		o := s.Resvs[id]
		if o == nil {
			return nil
		}
		c := *o
		c.Status, c.BillID, c.TableID = "seated", b.ID, tableID
		if tb := s.Tables[tableID]; tb != nil {
			c.TableName = tb.Name
		}
		s.Resvs[id] = &c
		t.put("resv", id, &c)
		return nil
	})
	return b, err
}

func (db *DB) CloseResv(id, status string) error {
	if status != "cancelled" && status != "noshow" {
		return uerr("Trạng thái không hợp lệ")
	}
	return db.Do(func(s *State, t *Tx) error {
		o := s.Resvs[id]
		if o == nil || o.Status != "booked" {
			return uerr("Lượt đặt này đã xong hoặc không còn")
		}
		c := *o
		c.Status = status
		s.Resvs[id] = &c
		t.put("resv", id, &c)
		return nil
	})
}

func (s *Server) resvList() []*Resv {
	out := []*Resv{}
	cut := nowMs() - 24*3600*1000
	s.db.Read(func(st *State) {
		for _, r := range st.Resvs {
			if r.Time >= cut || r.Status == "booked" {
				out = append(out, r)
			}
		}
	})
	sort.Slice(out, func(i, j int) bool { return out[i].Time < out[j].Time })
	return out
}

func (s *Server) resvRoutes(m *http.ServeMux) {
	m.HandleFunc("GET /api/resv", s.auth("sell", func(w http.ResponseWriter, r *http.Request, u *User) { writeJSON(w, s.resvList()) }))
	m.HandleFunc("POST /api/resv", s.auth("sell", func(w http.ResponseWriter, r *http.Request, u *User) {
		var in Resv
		if err := readJSON(r, &in); err != nil {
			failErr(w, err)
			return
		}
		o, err := s.db.SaveResv(in, u)
		if err != nil {
			failErr(w, err)
			return
		}
		writeJSON(w, o)
	}))
	m.HandleFunc("POST /api/resv/{id}/seat", s.auth("sell", func(w http.ResponseWriter, r *http.Request, u *User) {
		var in struct {
			TableID string `json:"tableId"`
		}
		if err := readJSON(r, &in); err != nil {
			failErr(w, err)
			return
		}
		b, err := s.db.SeatResv(r.PathValue("id"), in.TableID, u)
		if err != nil {
			failErr(w, err)
			return
		}
		writeJSON(w, b)
	}))
	m.HandleFunc("POST /api/resv/{id}/close", s.auth("sell", func(w http.ResponseWriter, r *http.Request, u *User) {
		var in struct {
			Status string `json:"status"`
		}
		if err := readJSON(r, &in); err != nil {
			failErr(w, err)
			return
		}
		if err := s.db.CloseResv(r.PathValue("id"), in.Status); err != nil {
			failErr(w, err)
			return
		}
		writeJSON(w, map[string]bool{"ok": true})
	}))
}
