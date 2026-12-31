package main

// In phiếu không cần trình duyệt: tự vẽ chữ (bảng chữ bitmap DejaVu Sans Mono có đủ dấu tiếng Việt, xem fontdata.go)
// thành bitmap đen trắng đúng bề rộng máy in rồi gửi ESC/POS. Nhanh (vài chục mili giây), đúng dấu, không phụ thuộc Edge/Chrome.

import (
	"encoding/base64"
	"sync"
)

var (
	glyphOnce  sync.Once
	glyphIdx   map[rune]int
	glyphRegBy []byte
	glyphBldBy []byte
)

const glyphBytes = glyphH * 2

func glyphInit() {
	glyphOnce.Do(func() {
		glyphIdx = map[rune]int{}
		for i, r := range []rune(glyphRunes) {
			glyphIdx[r] = i
		}
		glyphRegBy, _ = base64.StdEncoding.DecodeString(glyphRegular)
		glyphBldBy, _ = base64.StdEncoding.DecodeString(glyphBold)
	})
}

// nativeCols: bề rộng vùng in (điểm) và số ký tự thường mỗi dòng; chừa lề hai bên để không bị cắt chữ.
func nativeCols(paper string) (dots, cols int) {
	switch paper {
	case "L50": // tem 50 mm (203 dpi)
		return 400, 30
	case "L40":
		return 320, 24
	}
	if paper == "58" {
		return 384, 28
	}
	return 576, 42
}

// nativeRender vẽ các dòng thành bitmap 1 bit rộng `dots` điểm.
func nativeRender(rows []prow, paper string) (bits [][]byte, dots int) {
	glyphInit()
	dots, cols := nativeCols(paper)
	stride := (dots + 7) / 8
	ml := (dots - cols*glyphW) / 2
	for _, r := range rows {
		sx, sy := 1, 1
		switch r.Size {
		case 1:
			sy = 2
		case 2:
			sx, sy = 2, 2
		}
		rs := []rune(r.Text)
		h := glyphH*sy + 2*sy
		base := len(bits)
		for i := 0; i < h; i++ {
			bits = append(bits, make([]byte, stride))
		}
		x0 := ml
		if r.Center {
			x0 = (dots - len(rs)*glyphW*sx) / 2
		}
		if x0 < 0 {
			x0 = 0
		}
		src := glyphRegBy
		if r.Bold {
			src = glyphBldBy
		}
		for ci, ch := range rs {
			if ch == ' ' {
				continue
			}
			gi, ok := glyphIdx[ch]
			if !ok {
				gi = glyphIdx['?']
			}
			g := src[gi*glyphBytes : (gi+1)*glyphBytes]
			for gy := 0; gy < glyphH; gy++ {
				v := uint16(g[gy*2])<<8 | uint16(g[gy*2+1])
				if v == 0 {
					continue
				}
				for gx := 0; gx < glyphW; gx++ {
					if v&(0x8000>>uint(gx)) == 0 {
						continue
					}
					for dy := 0; dy < sy; dy++ {
						row := bits[base+gy*sy+dy]
						for dx := 0; dx < sx; dx++ {
							x := x0 + (ci*glyphW+gx)*sx + dx
							if x < dots {
								row[x/8] |= 0x80 >> uint(x%8)
							}
						}
					}
				}
			}
		}
	}
	// bỏ phần trắng phía dưới
	for len(bits) > 0 {
		blank := true
		for _, b := range bits[len(bits)-1] {
			if b != 0 {
				blank = false
				break
			}
		}
		if !blank {
			break
		}
		bits = bits[:len(bits)-1]
	}
	return bits, dots
}
