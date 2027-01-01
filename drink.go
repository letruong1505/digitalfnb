package main

// Quán đồ uống (cà phê, trà sữa, nước ép, mang đi):
//   - Nhóm tùy chọn cho món: size (cộng tiền, nhân định lượng công thức), đường, đá, topping (cộng tiền, trừ thêm nguyên liệu).
//   - Quầy order: khách gọi và trả tiền ở quầy, nhận số thứ tự; phiếu pha chế xuống quầy bar.
//   - Màn hình pha chế: tích từng ly, xong thì gọi số; màn hình gọi số cho khách (đọc to "Mời số … nhận đồ").
//   - Tem dán ly: mỗi ly một tem (số thứ tự, tên món, size, đường, đá, topping, ghi chú).

import (
	"fmt"
	"net/http"
	"sort"
	"strings"
	"time"
)

type OptItem struct {
	Name  string      `json:"name"`
	Price float64     `json:"price"`           // cộng thêm vào giá món (có thể âm, vd size nhỏ)
	Scale float64     `json:"scale,omitempty"` // nhân định lượng công thức của món (size L = 1,3); 0 hoặc 1 = giữ nguyên
	Use   []ComboItem `json:"use,omitempty"`   // nguyên liệu dùng thêm cho 1 ly (topping)
	Def   bool        `json:"def,omitempty"`   // chọn sẵn
}

type OptGroup struct {
	ID    string    `json:"id"`
	Name  string    `json:"name"`
	Multi bool      `json:"multi,omitempty"` // chọn được nhiều (topping)
	Items []OptItem `json:"items"`
}

type OptPick struct {
	G string `json:"g"` // mã nhóm
	N string `json:"n"` // tên lựa chọn
}

type CupLine struct {
	ID    string      `json:"id"`
	PID   string      `json:"pid"`
	Name  string      `json:"name"`
	Opts  string      `json:"opts,omitempty"`
	Note  string      `json:"note,omitempty"`
	Qty   float64     `json:"qty"`
	Price float64     `json:"price"`
	Mix   []ComboItem `json:"mix,omitempty"`
	Done  float64     `json:"done"` // số ly đã pha xong
}

// CupOrder: một lượt gọi ở quầy, có số thứ tự trong ngày.
type CupOrder struct {
	ID      string    `json:"id"`
	No      int       `json:"no"`
	Day     string    `json:"day"`
	Mode    string    `json:"mode"`          // go = mang đi · here = tại chỗ
	Tag     string    `json:"tag,omitempty"` // tên khách / số thẻ rung / số bàn
	Lines   []CupLine `json:"lines"`
	Total   float64   `json:"total"`
	Paid    bool      `json:"paid"`
	InvID   string    `json:"invId,omitempty"`
	InvCode string    `json:"invCode,omitempty"`
	CustID  string    `json:"custId,omitempty"`
	Status  string    `json:"status"` // making | ready | done | void
	Staff   string    `json:"staff"`
	Created int64     `json:"created"`
	ReadyAt int64     `json:"readyAt,omitempty"`
	DoneAt  int64     `json:"doneAt,omitempty"`
}

func (c *CupOrder) clone() *CupOrder {
	x := *c
	x.Lines = append([]CupLine(nil), c.Lines...)
	return &x
}

func (c *CupOrder) cups() (total, done float64) {
	for _, l := range c.Lines {
		total += l.Qty
		done += l.Done
	}
	return r3(total), r3(done)
}

// defaultOptGroups: bộ tùy chọn mẫu khi chủ quán bật chế độ đồ uống lần đầu (sửa lại được).
func defaultOptGroups() []OptGroup {
	return []OptGroup{
		{ID: "size", Name: "Size", Items: []OptItem{{Name: "M", Def: true}, {Name: "L", Price: 10000, Scale: 1.3}}},
		{ID: "duong", Name: "Đường", Items: []OptItem{{Name: "100% đường", Def: true}, {Name: "70% đường"}, {Name: "50% đường"}, {Name: "30% đường"}, {Name: "Không đường"}}},
		{ID: "da", Name: "Đá", Items: []OptItem{{Name: "100% đá", Def: true}, {Name: "Ít đá"}, {Name: "Không đá"}, {Name: "Đá riêng"}, {Name: "Nóng"}}},
		{ID: "topping", Name: "Topping", Multi: true, Items: []OptItem{{Name: "Trân châu đen", Price: 5000}, {Name: "Trân châu trắng", Price: 5000}, {Name: "Thạch trái cây", Price: 5000}, {Name: "Pudding trứng", Price: 8000}, {Name: "Kem cheese", Price: 10000}}},
	}
}

// setupDrink: khách chọn "Coffee / Đồ uống" ở màn hình bắt đầu dùng.
func setupDrink(st *Settings) {
	st.ShopKind = "drink"
	if len(st.OptGroups) == 0 {
		st.OptGroups = defaultOptGroups()
	}
	st.Stations = []Station{{ID: "bar", Name: "Quầy pha chế", Paper: "80"}, {ID: "bep", Name: "Bếp (đồ ăn nhẹ)", Paper: "80"}}
	st.LabelSize, st.LabelLang, st.CallVoice = "50x30", "tspl", true
	if st.DisplayKey == "" {
		st.DisplayKey = randHex(6)
	}
}

func optGroupOf(set *Settings, id string) *OptGroup {
	for i := range set.OptGroups {
		if set.OptGroups[i].ID == id {
			return &set.OptGroups[i]
		}
	}
	return nil
}

// resolveOpts kiểm tra lựa chọn của khách với nhóm tùy chọn của món; trả về tiền cộng thêm,
// dòng chữ hiển thị/in tem và nguyên liệu cộng/trừ thêm cho 1 ly.
func resolveOpts(s *State, p *Product, picks []OptPick) (delta float64, label string, mix []ComboItem, err error) {
	byG := map[string][]string{}
	for _, pk := range picks {
		byG[pk.G] = append(byG[pk.G], strings.TrimSpace(pk.N))
	}
	allowed := map[string]bool{}
	for _, gid := range p.Opts {
		allowed[gid] = true
	}
	for g := range byG {
		if !allowed[g] {
			return 0, "", nil, uerr("Món \"%s\" không có tùy chọn này", p.Name)
		}
	}
	add := map[string]float64{}
	order := []string{}
	put := func(pid string, q float64) {
		if _, ok := add[pid]; !ok {
			order = append(order, pid)
		}
		add[pid] += q
	}
	parts := []string{}
	for _, gid := range p.Opts {
		g := optGroupOf(&s.Settings, gid)
		if g == nil {
			continue // nhóm đã bị xóa: bỏ qua
		}
		names := byG[gid]
		if len(names) == 0 && !g.Multi {
			for _, it := range g.Items {
				if it.Def {
					names = []string{it.Name}
					break
				}
			}
		}
		if !g.Multi && len(names) > 1 {
			return 0, "", nil, uerr("%s: chỉ chọn một", g.Name)
		}
		seen := map[string]bool{}
		got := []string{}
		for _, n := range names {
			if seen[n] {
				continue
			}
			seen[n] = true
			var it *OptItem
			for i := range g.Items {
				if g.Items[i].Name == n {
					it = &g.Items[i]
				}
			}
			if it == nil {
				return 0, "", nil, uerr("%s: không có lựa chọn \"%s\"", g.Name, n)
			}
			delta += it.Price
			if it.Scale > 0 && it.Scale != 1 && p.IsCombo {
				for _, ri := range p.Items {
					put(ri.PID, ri.Qty*(it.Scale-1))
				}
			}
			for _, u := range it.Use {
				if s.Products[u.PID] == nil || u.Qty <= 0 {
					continue
				}
				put(u.PID, u.Qty)
			}
			got = append(got, it.Name)
		}
		if len(got) > 0 {
			if g.Multi {
				parts = append(parts, "+ "+strings.Join(got, ", "))
			} else {
				parts = append(parts, got...)
			}
		}
	}
	for _, pid := range order {
		if q := r3(add[pid]); q != 0 {
			mix = append(mix, ComboItem{PID: pid, Qty: q})
		}
	}
	return r0(delta), strings.Join(parts, " · "), mix, nil
}

// ---------- quầy order ----------

type CounterLine struct {
	PID  string    `json:"pid"`
	Qty  float64   `json:"qty"`
	Opts []OptPick `json:"opts"`
	Note string    `json:"note"`
}

type CounterReq struct {
	CID      string        `json:"cid"`
	Lines    []CounterLine `json:"lines"`
	Mode     string        `json:"mode"` // go | here
	Tag      string        `json:"tag"`
	PayLater bool          `json:"payLater"`
	Disc     float64       `json:"disc"`
	Method   string        `json:"method"`
	Given    float64       `json:"given"`
	BankPart float64       `json:"bankPart"`
	CustID   string        `json:"custId"`
	Note     string        `json:"note"`
	Points   int           `json:"points"`
}

func cupLinesFrom(s *State, in []CounterLine) ([]CupLine, error) {
	out := []CupLine{}
	for _, l := range in {
		if l.Qty <= 0 {
			continue
		}
		p := s.Products[l.PID]
		if p == nil || p.Hidden || p.Ingredient {
			return nil, uerr("Món không còn trong thực đơn")
		}
		if p.offToday() {
			return nil, uerr("Món \"%s\" hôm nay chưa bán", p.Name)
		}
		delta, label, mix, err := resolveOpts(s, p, l.Opts)
		if err != nil {
			return nil, err
		}
		cl := CupLine{ID: newID(), PID: p.ID, Name: p.Name, Opts: label, Note: strings.TrimSpace(l.Note), Qty: r3(l.Qty), Price: r0(p.Price + delta), Mix: mix}
		if p.Instant {
			cl.Done = cl.Qty // nước đóng chai: đưa ngay, khỏi pha
		}
		out = append(out, cl)
	}
	if len(out) == 0 {
		return nil, uerr("Chưa chọn món nào")
	}
	return out, nil
}

func cupSaleReq(c *CupOrder, in CounterReq) SaleReq {
	req := SaleReq{CID: in.CID, Disc: in.Disc, Method: in.Method, Given: in.Given, BankPart: in.BankPart, CustID: in.CustID, Note: in.Note, Points: in.Points, KeepPrice: true, KeepMix: true}
	for _, l := range c.Lines {
		req.Lines = append(req.Lines, Line{PID: l.PID, Name: l.Name, Ratio: 1, Qty: l.Qty, Price: l.Price, Note: l.Note, Opts: l.Opts, Mix: l.Mix})
	}
	label := fmt.Sprintf("Số %d · %s", c.No, cupModeName(c.Mode))
	if strings.TrimSpace(req.Note) == "" {
		req.Note = label
	} else {
		req.Note = label + " · " + strings.TrimSpace(req.Note)
	}
	return req
}

func cupModeName(m string) string {
	if m == "here" {
		return "Tại chỗ"
	}
	return "Mang đi"
}

// CounterSale: khách gọi ở quầy. Trả tiền ngay (mặc định) hoặc gửi pha chế trước, thu sau.
func (db *DB) CounterSale(in CounterReq, u *User) (*Invoice, *CupOrder, error) {
	var inv *Invoice
	var out *CupOrder
	err := db.Do(func(s *State, t *Tx) error {
		if in.CID != "" {
			if c, ok := s.Cups[in.CID]; ok { // gửi lại do mạng chập chờn
				out = c
				if c.InvID != "" {
					inv = s.Invoices[c.InvID]
				}
				return nil
			}
		}
		if in.PayLater && !s.Settings.CupPayLater {
			return uerr("Quán đang để thu tiền trước khi pha. Bật \"Gửi pha chế trước, thu tiền sau\" trong Cài đặt → Quán đồ uống")
		}
		lines, err := cupLinesFrom(s, in.Lines)
		if err != nil {
			return err
		}
		day := today()
		key := "cup:" + day
		s.Counters[key]++
		c := &CupOrder{ID: in.CID, No: s.Counters[key], Day: day, Mode: in.Mode, Tag: strings.TrimSpace(in.Tag), Lines: lines, CustID: in.CustID, Status: "making", Staff: u.Name, Created: nowMs()}
		if c.ID == "" {
			c.ID = newID()
		}
		if c.Mode != "here" {
			c.Mode = "go"
		}
		for _, l := range lines {
			c.Total += l.Qty * l.Price
		}
		c.Total = r0(c.Total)
		if tot, done := c.cups(); done >= tot {
			c.Status, c.ReadyAt = "ready", nowMs()
		}
		if !in.PayLater {
			made, err := createInvoiceTx(s, t, cupSaleReq(c, in), u)
			if err != nil {
				s.Counters[key]--
				return err
			}
			c.Paid, c.InvID, c.InvCode, c.Total = true, made.ID, made.Code, made.Total
			inv = made
		}
		s.Cups[c.ID] = c
		t.put("cup", c.ID, c)
		t.put("counters", "", s.Counters)
		out = c
		return nil
	})
	return inv, out, err
}

// CupPay: thu tiền lượt gọi đã gửi pha chế trước.
func (db *DB) CupPay(id string, in CounterReq, u *User) (*Invoice, *CupOrder, error) {
	var inv *Invoice
	var out *CupOrder
	err := db.Do(func(s *State, t *Tx) error {
		old := s.Cups[id]
		if old == nil || old.Status == "void" {
			return uerr("Không tìm thấy lượt gọi")
		}
		if old.Paid {
			out = old
			inv = s.Invoices[old.InvID]
			return nil
		}
		c := old.clone()
		if in.CustID == "" {
			in.CustID = c.CustID
		}
		made, err := createInvoiceTx(s, t, cupSaleReq(c, in), u)
		if err != nil {
			return err
		}
		c.Paid, c.InvID, c.InvCode, c.Total = true, made.ID, made.Code, made.Total
		s.Cups[c.ID] = c
		t.put("cup", c.ID, c)
		inv, out = made, c
		return nil
	})
	return inv, out, err
}

// CupMove: pha chế tích ly / báo xong (gọi số) / khách đã nhận / làm lại / hủy.
func (db *DB) CupMove(id, op, line string, u *User) (*CupOrder, error) {
	var out *CupOrder
	err := db.Do(func(s *State, t *Tx) error {
		old := s.Cups[id]
		if old == nil || old.Status == "void" {
			return uerr("Không tìm thấy lượt gọi")
		}
		c := old.clone()
		now := nowMs()
		switch op {
		case "tick":
			found := false
			for i := range c.Lines {
				l := &c.Lines[i]
				if l.ID == line {
					found = true
					if l.Done >= l.Qty {
						l.Done = 0
					} else {
						l.Done = l.Qty
					}
				}
			}
			if !found {
				return uerr("Không tìm thấy ly trong phiếu")
			}
			if tot, done := c.cups(); done >= tot && c.Status == "making" {
				c.Status, c.ReadyAt = "ready", now
			} else if done < tot && c.Status == "ready" {
				c.Status, c.ReadyAt = "making", 0
			}
		case "ready":
			for i := range c.Lines {
				c.Lines[i].Done = c.Lines[i].Qty
			}
			c.Status, c.ReadyAt = "ready", now
		case "recall": // gọi lại số đang chờ nhận
			if c.Status != "ready" {
				return uerr("Phiếu chưa pha xong")
			}
			c.ReadyAt = now
		case "done":
			if !c.Paid {
				return uerr("Số %d chưa thu tiền. Thu tiền trước khi giao đồ", c.No)
			}
			for i := range c.Lines {
				c.Lines[i].Done = c.Lines[i].Qty
			}
			if c.ReadyAt == 0 {
				c.ReadyAt = now
			}
			c.Status, c.DoneAt = "done", now
		case "back":
			c.Status, c.DoneAt, c.ReadyAt = "making", 0, 0
			for i := range c.Lines {
				c.Lines[i].Done = 0
			}
		case "void":
			if c.Paid {
				if !u.can("manage") {
					return uerr("Số %d đã thu tiền: cần quản lý hủy hóa đơn %s", c.No, c.InvCode)
				}
				if err := voidInvoiceTx(s, t, c.InvID, u); err != nil {
					return err
				}
			}
			c.Status, c.DoneAt = "void", now
		default:
			return uerr("Thao tác không hợp lệ")
		}
		s.Cups[c.ID] = c
		t.put("cup", c.ID, c)
		out = c
		return nil
	})
	return out, err
}

type cupView struct {
	Cups    []*CupOrder `json:"cups"`
	Version int64       `json:"version"`
}

// cupList: phiếu hôm nay còn đang pha / chờ nhận, và các phiếu vừa giao trong 20 phút (để làm lại nếu bấm nhầm).
func (s *Server) cupList() cupView {
	v := cupView{Cups: []*CupOrder{}}
	cut := nowMs() - 20*60*1000
	day := today()
	s.db.Read(func(st *State) {
		for _, c := range st.Cups {
			if c.Status == "void" {
				continue
			}
			if c.Status == "done" && c.DoneAt < cut {
				continue
			}
			if c.Day != day && c.Status == "done" {
				continue
			}
			v.Cups = append(v.Cups, c)
		}
		v.Version = s.db.Version
	})
	sort.Slice(v.Cups, func(i, j int) bool { return v.Cups[i].Created < v.Cups[j].Created })
	return v
}

// ---------- tem dán ly ----------

func labelPaper(size string) string {
	if size == "40x30" {
		return "L40"
	}
	return "L50"
}

func cutRunes(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n-1]) + "…"
}

// labelRows: nội dung một tem (tối đa 8 dòng chữ thường trên tem cao 30 mm).
func labelRows(c *CupOrder, l CupLine, idx, total int, size string) []prow {
	_, cols := nativeCols(labelPaper(size))
	rows := []prow{}
	head := fmt.Sprintf("#%d %s", c.No, strings.ToUpper(cupModeName(c.Mode)))
	tm := time.UnixMilli(c.Created).Format("15:04")
	if gap := cols - len([]rune(head)) - len(tm); gap > 0 {
		head += strings.Repeat(" ", gap) + tm
	}
	rows = append(rows, prow{Text: head, Bold: true})
	name := []rune(l.Name)
	if len(name) <= cols/2 {
		rows = append(rows, prow{Text: l.Name, Bold: true, Size: 2})
	} else {
		for i, w := range wrapText(l.Name, cols) {
			if i < 2 {
				rows = append(rows, prow{Text: w, Bold: true})
			}
		}
	}
	for i, w := range wrapText(l.Opts, cols) {
		if i < 2 {
			rows = append(rows, prow{Text: w})
		}
	}
	if l.Note != "" {
		rows = append(rows, prow{Text: cutRunes("→ "+l.Note, cols)})
	}
	foot := fmt.Sprintf("%d/%d", idx, total)
	if c.Tag != "" {
		foot += " · " + c.Tag
	}
	price := money(l.Price)
	if gap := cols - len([]rune(foot)) - len([]rune(price)); gap > 0 {
		foot += strings.Repeat(" ", gap) + price
	}
	rows = append(rows, prow{Text: cutRunes(foot, cols)})
	return rows
}

// labelData: lệnh in một tem theo ngôn ngữ máy in tem.
func labelData(rows []prow, size, lang string) []byte {
	paper := labelPaper(size)
	bits, dots := nativeRender(rows, paper)
	maxH := 30 * 8 // 30 mm ở 203 dpi
	if len(bits) > maxH-8 {
		bits = bits[:maxH-8]
	}
	if lang == "escpos" {
		return escposBitmap(bits, dots, 2, false, false)
	}
	w := 50
	if paper == "L40" {
		w = 40
	}
	stride := (dots + 7) / 8
	var b strings.Builder
	fmt.Fprintf(&b, "SIZE %d mm,30 mm\r\nGAP 2 mm,0 mm\r\nDIRECTION 1\r\nCLS\r\nBITMAP 0,8,%d,%d,0,", w, stride, len(bits))
	data := []byte(b.String())
	for _, r := range bits {
		for _, x := range r {
			data = append(data, ^x) // TSPL: bit 0 là điểm đen
		}
	}
	data = append(data, []byte("\r\nPRINT 1,1\r\n")...)
	return data
}

// printLabels in tem cho từng ly (bỏ ly nước đóng chai đưa ngay). only != "" chỉ in dòng đó.
func (s *Server) printLabels(c *CupOrder, only string) error {
	var set Settings
	s.db.Read(func(st *State) { set = st.Settings })
	if set.LabelPrinter == "" {
		return uerr("Chưa chọn máy in tem (Cài đặt → Quán đồ uống)")
	}
	list := []CupLine{}
	for _, l := range c.Lines {
		if only != "" && l.ID != only {
			continue
		}
		var p *Product
		s.db.Read(func(st *State) { p = st.Products[l.PID] })
		if p != nil && p.Instant && only == "" {
			continue
		}
		n := int(l.Qty + 0.5)
		if n < 1 {
			n = 1
		}
		for i := 0; i < n; i++ {
			list = append(list, l)
		}
	}
	var data []byte
	for i, l := range list {
		data = append(data, labelData(labelRows(c, l, i+1, len(list), set.LabelSize), set.LabelSize, set.LabelLang)...)
	}
	if len(data) == 0 {
		return nil
	}
	prn.mu.Lock()
	defer prn.mu.Unlock()
	return sendRaw(set.LabelPrinter, data)
}

// cupTicket: phiếu pha chế in ở trạm bar (nếu món có trạm in) — dùng chung khuôn phiếu bếp/bar.
func cupJobs(s *State, c *CupOrder) []ticketJob {
	by := map[string]*ticketJob{}
	order := []string{}
	for _, l := range c.Lines {
		p := s.Products[l.PID]
		if p == nil || p.Station == "" || l.Done >= l.Qty {
			continue
		}
		j := by[p.Station]
		if j == nil {
			title := fmt.Sprintf("Số %d", c.No)
			if c.Tag != "" {
				title += " · " + c.Tag
			}
			j = &ticketJob{Station: p.Station, Kind: "new", Table: title, Area: cupModeName(c.Mode), Staff: c.Staff, Time: c.Created}
			by[p.Station] = j
			order = append(order, p.Station)
		}
		name := l.Name
		note := strings.TrimSpace(strings.Trim(l.Opts+" · "+l.Note, " ·"))
		j.Lines = append(j.Lines, ticketLine{Name: name, Qty: l.Qty, Note: note})
	}
	out := []ticketJob{}
	for _, k := range order {
		out = append(out, *by[k])
	}
	return out
}

func (s *Server) afterCupSale(c *CupOrder) {
	var jobs []ticketJob
	var labelOn bool
	s.db.Read(func(st *State) { jobs = cupJobs(st, c); labelOn = st.Settings.LabelOn && st.Settings.LabelPrinter != "" })
	if len(jobs) > 0 {
		s.printJobs(jobs)
	}
	if labelOn {
		go func() {
			if err := s.printLabels(c, ""); err != nil {
				say("In tem ly số " + itoa(int64(c.No)) + " lỗi: " + err.Error())
			}
		}()
	}
}

// ---------- cài đặt quán đồ uống ----------

type DrinkSettings struct {
	ShopKind     string     `json:"shopKind"`
	OptGroups    []OptGroup `json:"optGroups"`
	CupPayLater  bool       `json:"cupPayLater"`
	LabelOn      bool       `json:"labelOn"`
	LabelPrinter string     `json:"labelPrinter"`
	LabelSize    string     `json:"labelSize"`
	LabelLang    string     `json:"labelLang"`
	CallVoice    bool       `json:"callVoice"`
}

func (db *DB) SaveDrinkSettings(in DrinkSettings) error {
	return db.Do(func(s *State, t *Tx) error {
		if in.ShopKind != "drink" {
			in.ShopKind = ""
		}
		if in.LabelSize != "40x30" {
			in.LabelSize = "50x30"
		}
		if in.LabelLang != "escpos" {
			in.LabelLang = "tspl"
		}
		groups := []OptGroup{}
		ids := map[string]bool{}
		for _, g := range in.OptGroups {
			g.Name = strings.TrimSpace(g.Name)
			if g.Name == "" {
				continue
			}
			if g.ID == "" || ids[g.ID] {
				g.ID = "g" + newID()[:10]
			}
			ids[g.ID] = true
			items := []OptItem{}
			names := map[string]bool{}
			def := false
			for _, it := range g.Items {
				it.Name = strings.TrimSpace(it.Name)
				if it.Name == "" || names[strings.ToLower(it.Name)] {
					continue
				}
				names[strings.ToLower(it.Name)] = true
				it.Price = r0(it.Price)
				if it.Scale < 0 || it.Scale > 5 {
					return uerr("%s / %s: định lượng phải từ 0 đến 5 lần", g.Name, it.Name)
				}
				if g.Multi || def {
					it.Def = false
				}
				if it.Def {
					def = true
				}
				use := []ComboItem{}
				for _, x := range it.Use {
					if q := s.Products[x.PID]; q != nil && !q.IsCombo && x.Qty > 0 {
						use = append(use, ComboItem{PID: x.PID, Qty: r3(x.Qty)})
					}
				}
				it.Use = use
				items = append(items, it)
			}
			if len(items) == 0 {
				return uerr("Nhóm \"%s\" chưa có lựa chọn nào", g.Name)
			}
			g.Items = items
			groups = append(groups, g)
		}
		if in.ShopKind == "drink" && len(groups) == 0 && len(s.Settings.OptGroups) == 0 {
			groups = defaultOptGroups()
		}
		st := &s.Settings
		st.ShopKind, st.OptGroups, st.CupPayLater, st.LabelOn, st.LabelPrinter, st.LabelSize, st.LabelLang, st.CallVoice = in.ShopKind, groups, in.CupPayLater, in.LabelOn, strings.TrimSpace(in.LabelPrinter), in.LabelSize, in.LabelLang, in.CallVoice
		if st.DisplayKey == "" {
			st.DisplayKey = randHex(6)
		}
		t.put("settings", "", s.Settings)
		return nil
	})
}

func (s *Server) drinkRoutes(m *http.ServeMux) {
	m.HandleFunc("POST /api/drink/settings", s.auth("admin", func(w http.ResponseWriter, r *http.Request, u *User) {
		var in DrinkSettings
		if err := readJSON(r, &in); err != nil {
			failErr(w, err)
			return
		}
		if err := s.db.SaveDrinkSettings(in); err != nil {
			failErr(w, err)
			return
		}
		writeJSON(w, map[string]bool{"ok": true})
	}))
	m.HandleFunc("POST /api/counter", s.auth("sell", func(w http.ResponseWriter, r *http.Request, u *User) {
		var in CounterReq
		if err := readJSON(r, &in); err != nil {
			failErr(w, err)
			return
		}
		inv, c, err := s.db.CounterSale(in, u)
		if err != nil {
			failErr(w, err)
			return
		}
		s.afterCupSale(c)
		writeJSON(w, map[string]any{"invoice": inv, "cup": c})
	}))
	m.HandleFunc("GET /api/cups", s.auth("sell", func(w http.ResponseWriter, r *http.Request, u *User) { writeJSON(w, s.cupList()) }))
	m.HandleFunc("POST /api/cups/{id}/pay", s.auth("sell", func(w http.ResponseWriter, r *http.Request, u *User) {
		var in CounterReq
		if err := readJSON(r, &in); err != nil {
			failErr(w, err)
			return
		}
		inv, c, err := s.db.CupPay(r.PathValue("id"), in, u)
		if err != nil {
			failErr(w, err)
			return
		}
		writeJSON(w, map[string]any{"invoice": inv, "cup": c})
	}))
	m.HandleFunc("POST /api/cups/{id}/{op}", s.auth("sell", func(w http.ResponseWriter, r *http.Request, u *User) {
		var in struct {
			Line string `json:"line"`
		}
		_ = readJSON(r, &in)
		op := r.PathValue("op")
		if op == "labels" {
			var c *CupOrder
			s.db.Read(func(st *State) { c = st.Cups[r.PathValue("id")] })
			if c == nil {
				fail(w, 404, "Không tìm thấy lượt gọi")
				return
			}
			if err := s.printLabels(c, in.Line); err != nil {
				failErr(w, err)
				return
			}
			writeJSON(w, map[string]bool{"ok": true})
			return
		}
		c, err := s.db.CupMove(r.PathValue("id"), op, in.Line, u)
		if err != nil {
			failErr(w, err)
			return
		}
		writeJSON(w, c)
	}))
	// Màn hình gọi số cho khách: không cần đăng nhập, dùng mã màn hình khách.
	m.HandleFunc("GET /api/cups/board", func(w http.ResponseWriter, r *http.Request) {
		k := r.URL.Query().Get("k")
		ok, shop, voice := false, "", false
		s.db.Read(func(st *State) {
			ok = k != "" && k == st.Settings.DisplayKey
			shop, voice = st.Settings.ShopName, st.Settings.CallVoice
		})
		if !ok {
			fail(w, 403, "Đường dẫn màn hình gọi số không đúng. Mở lại từ màn hình Pha chế")
			return
		}
		type item struct {
			No  int    `json:"no"`
			Tag string `json:"tag,omitempty"`
			At  int64  `json:"at"`
		}
		making, ready := []item{}, []item{}
		for _, c := range s.cupList().Cups {
			switch c.Status {
			case "making":
				making = append(making, item{No: c.No, At: c.Created})
			case "ready":
				ready = append(ready, item{No: c.No, Tag: c.Tag, At: c.ReadyAt})
			}
		}
		sort.Slice(ready, func(i, j int) bool { return ready[i].At > ready[j].At })
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, map[string]any{"shop": shop, "voice": voice, "making": making, "ready": ready})
	})
}
