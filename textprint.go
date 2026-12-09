package main

// Phương án dự phòng khi không dựng được ảnh phiếu (Edge/Chrome ẩn lỗi): in chữ ESC/POS không dấu.
// Phiếu vẫn ra đủ nội dung (tên hàng, số lượng, tiền), chỉ mất dấu tiếng Việt.

import (
	"bytes"
	"html"
	"regexp"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"
)

var (
	reSvg   = regexp.MustCompile(`(?is)<\s*(svg|img)\b.*?(</\s*svg\s*>|>)`)
	reHr    = regexp.MustCompile(`(?i)<\s*hr\b[^>]*>`)
	reBr    = regexp.MustCompile(`(?i)<\s*br\s*/?>|</\s*(div|p|h[1-6]|tr|li)\s*>`)
	reCell  = regexp.MustCompile(`(?i)</\s*(td|th)\s*>`)
	reTags  = regexp.MustCompile(`(?s)<[^>]*>`)
	reSpace = regexp.MustCompile(`[ \t\r\f\v\x{00a0}]+`)
)

// vnASCII bỏ dấu tiếng Việt.
func vnASCII(s string) string {
	var b strings.Builder
	for _, r := range s {
		switch r {
		case 'đ': b.WriteRune('d'); continue
		case 'Đ': b.WriteRune('D'); continue
		case '×': b.WriteRune('x'); continue
		case '₫': b.WriteString("d"); continue
		case '·', '•': b.WriteRune('-'); continue
		case '−', '–', '—': b.WriteRune('-'); continue
		}
		if r < 128 { b.WriteRune(r); continue }
		b.WriteRune(stripMark(r))
	}
	return b.String()
}

var vnFrom = []rune("àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹ")
var vnTo = []rune("aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyy")

func stripMark(r rune) rune {
	l := unicode.ToLower(r)
	for i, f := range vnFrom {
		if f == l {
			if l != r { return unicode.ToUpper(vnTo[i]) }
			return vnTo[i]
		}
	}
	return '?'
}

func wrapText(s string, cols int) []string {
	var out []string
	for utf8.RuneCountInString(s) > cols {
		cut := cols
		if i := strings.LastIndex(s[:cols], " "); i > cols/3 { cut = i }
		out = append(out, strings.TrimRight(s[:cut], " "))
		s = strings.TrimLeft(s[cut:], " ")
	}
	return append(out, s)
}

// ---- dòng có kiểu: căn giữa, đậm, cỡ chữ ----

type prow struct {
	Text   string
	Center bool
	Bold   bool
	Size   int // 0 thường · 1 cao gấp đôi · 2 cao và rộng gấp đôi
	Hr     bool
}

type pstyle struct {
	center, bold bool
	size         int
}

var (
	reTok   = regexp.MustCompile(`(?is)<(/?)([a-z][a-z0-9]*)([^>]*)>`)
	reClass = regexp.MustCompile(`(?is)class\s*=\s*"([^"]*)"`)
	reStyle = regexp.MustCompile(`(?is)style\s*=\s*"([^"]*)"`)
	reFont  = regexp.MustCompile(`(?i)font-size\s*:\s*([0-9.]+)px`)
	reBold  = regexp.MustCompile(`(?i)font-weight\s*:\s*(bold|[6-9]00)`)
)

func tagStyle(tag, attrs string, in pstyle) pstyle {
	st := in
	if tag == "b" || tag == "strong" || tag == "h1" || tag == "h2" || tag == "h3" {
		st.bold = true
	}
	if m := reClass.FindStringSubmatch(attrs); m != nil {
		for _, c := range strings.Fields(m[1]) {
			switch c {
			case "c":
				st.center = true
			case "shop":
				st.bold, st.size = true, 2
			case "big":
				st.bold = true
				if st.size < 1 {
					st.size = 1
				}
			}
		}
	}
	if m := reStyle.FindStringSubmatch(attrs); m != nil {
		sty := strings.ToLower(m[1])
		if strings.Contains(strings.ReplaceAll(sty, " ", ""), "text-align:center") {
			st.center = true
		}
		if reBold.MatchString(sty) {
			st.bold = true
		}
		if f := reFont.FindStringSubmatch(sty); f != nil {
			px, _ := strconv.ParseFloat(f[1], 64)
			switch {
			case px >= 16:
				st.size = 2
			default:
				st.size = 0
			}
		}
	}
	return st
}

type pcell struct {
	text string
	st   pstyle
}

// htmlToRows đổi HTML phiếu thành các dòng chữ kèm kiểu (đậm, giữa, cỡ chữ), rộng tối đa `cols` ký tự thường.
func htmlToRows(body string, cols int, keepAccents bool) []prow {
	var out []prow
	var cells []pcell
	var cur pcell
	hasCur := false
	flushCell := func() {
		t := html.UnescapeString(cur.text)
		if !keepAccents {
			t = vnASCII(t)
		}
		t = strings.TrimSpace(reSpace.ReplaceAllString(t, " "))
		if t != "" {
			cells = append(cells, pcell{t, cur.st})
		}
		cur, hasCur = pcell{}, false
	}
	flushRow := func() {
		flushCell()
		defer func() { cells = nil }()
		if len(cells) == 0 {
			return
		}
		rs := pstyle{center: cells[0].st.center}
		for _, c := range cells {
			rs.bold = rs.bold || c.st.bold
			if c.st.size > rs.size {
				rs.size = c.st.size
			}
		}
		n := utf8.RuneCountInString
		if rs.size == 1 { // chữ "to": nếu vừa nửa bề rộng thì in gấp đôi cả chiều ngang lẫn chiều cao cho cân đối, không thì chỉ cao gấp đôi
			fit := 0
			for i, c := range cells {
				fit += n(c.text)
				if i > 0 {
					fit++
				}
			}
			if fit <= cols/2 {
				rs.size = 2
			}
		}
		w := cols
		if rs.size == 2 {
			w = cols / 2
		}
		if len(cells) == 1 {
			for _, l := range wrapText(cells[0].text, w) {
				out = append(out, prow{Text: l, Center: rs.center, Bold: rs.bold, Size: rs.size})
			}
			return
		}
		texts := []string{}
		for _, c := range cells {
			texts = append(texts, c.text)
		}
		left, right := strings.Join(texts[:len(texts)-1], " "), texts[len(texts)-1]
		if n(left)+n(right)+1 <= w {
			out = append(out, prow{Text: left + strings.Repeat(" ", w-n(left)-n(right)) + right, Bold: rs.bold, Size: rs.size})
		} else {
			for _, l := range wrapText(left, w) {
				out = append(out, prow{Text: l, Bold: rs.bold, Size: rs.size})
			}
			out = append(out, prow{Text: strings.Repeat(" ", max(0, w-n(right))) + right, Bold: rs.bold, Size: rs.size})
		}
	}
	body = reSvg.ReplaceAllString(body, "")
	var stack []pstyle
	top := func() pstyle {
		if len(stack) == 0 {
			return pstyle{}
		}
		return stack[len(stack)-1]
	}
	pos := 0
	addText := func(t string) {
		if strings.TrimSpace(t) == "" && !hasCur {
			return
		}
		if !hasCur {
			cur.st, hasCur = top(), true
		} else if cur.text == "" {
			cur.st = top()
		}
		cur.text += t
	}
	for _, m := range reTok.FindAllStringSubmatchIndex(body, -1) {
		addText(body[pos:m[0]])
		pos = m[1]
		closing := body[m[2]:m[3]] == "/"
		tag := strings.ToLower(body[m[4]:m[5]])
		attrs := body[m[6]:m[7]]
		switch tag {
		case "br":
			flushRow()
			continue
		case "hr":
			flushRow()
			out = append(out, prow{Text: strings.Repeat("-", cols), Hr: true})
			continue
		}
		block := tag == "div" || tag == "p" || tag == "tr" || tag == "li" || strings.HasPrefix(tag, "h") && len(tag) == 2
		cell := tag == "td" || tag == "th"
		if closing {
			if block {
				flushRow()
			} else if cell {
				flushCell()
			}
			if len(stack) > 0 {
				stack = stack[:len(stack)-1]
			}
			continue
		}
		if block {
			flushRow()
		} else if cell {
			flushCell()
		}
		if strings.HasSuffix(strings.TrimSpace(attrs), "/") {
			continue
		}
		stack = append(stack, tagStyle(tag, attrs, top()))
	}
	addText(body[pos:])
	flushRow()
	return out
}

// htmlToLines: chỉ lấy chữ (dùng khi không cần kiểu).
func htmlToLines(body string, cols int) []string {
	var o []string
	for _, r := range htmlToRows(body, cols, false) {
		o = append(o, r.Text)
	}
	return o
}

// textCols: số ký tự thường mỗi dòng, lề trái và bề rộng vùng in (điểm) — chừa lề hai bên để chữ không bị cắt và nằm giữa giấy.
func textCols(paper string) (cols, margin, width int) {
	if paper == "58" {
		return 30, 12, 360
	}
	return 44, 24, 528
}

func escposRows(rows []prow, paper string, feed int, cut, drawer bool) []byte {
	_, margin, width := textCols(paper)
	var o bytes.Buffer
	o.Write([]byte{0x1B, 0x40}) // ESC @
	o.Write([]byte{0x1D, 0x4C, byte(margin), byte(margin >> 8)})
	o.Write([]byte{0x1D, 0x57, byte(width), byte(width >> 8)})
	for _, r := range rows {
		al, bd, sz := byte(0), byte(0), byte(0)
		if r.Center {
			al = 1
		}
		if r.Bold {
			bd = 1
		}
		switch r.Size {
		case 1:
			sz = 0x01
		case 2:
			sz = 0x11
		}
		o.Write([]byte{0x1B, 0x61, al, 0x1B, 0x45, bd, 0x1D, 0x21, sz})
		o.WriteString(r.Text)
		o.WriteByte('\n')
	}
	o.Write([]byte{0x1B, 0x61, 0, 0x1B, 0x45, 0, 0x1D, 0x21, 0})
	if feed < 0 {
		feed = 0
	}
	if feed > 30 {
		feed = 30
	}
	o.Write([]byte{0x1B, 0x64, byte(feed)})
	if cut {
		o.Write([]byte{0x1D, 0x56, 0x42, 0x00})
	}
	if drawer {
		o.Write([]byte{0x1B, 0x70, 0x00, 0x19, 0xFA})
	}
	return o.Bytes()
}
