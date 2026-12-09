#!/usr/bin/env python3
"""Vẽ biểu tượng Digital FnB (dao nĩa + ly bia) và xuất mọi kích thước: Windows (.ico, icon.png), web, Android. Chạy từ thư mục gốc dự án."""
import math, os
from PIL import Image, ImageDraw
S = 4  # siêu lấy mẫu
N = 1000
GREEN, GREEN2 = (15, 138, 90), (9, 88, 58)
AMBER, AMBER_L, FOAM, WHITE = (245, 166, 35), (255, 214, 130), (255, 255, 255), (255, 255, 255)

def layer(): return Image.new("RGBA", (N * S, N * S), (0, 0, 0, 0))
def rr(d, box, r, fill): d.rounded_rectangle([v * S for v in box], r * S, fill=fill)
def el(d, box, fill=None, outline=None, w=0): d.ellipse([v * S for v in box], fill=fill, outline=outline, width=w * S)

def rot(im, ang, pivot):
    return im.rotate(ang, resample=Image.BICUBIC, center=(pivot[0] * S, pivot[1] * S))

def fork():
    im = layer(); d = ImageDraw.Draw(im); cx = 500
    for dx in (-48, -16, 16, 48):  # 4 răng
        pass
    for x in (-62, -21, 21, 62):
        rr(d, (cx + x - 15, 90, cx + x + 15, 330), 15, WHITE)
    rr(d, (cx - 82, 290, cx + 82, 380), 45, WHITE)           # thân nĩa
    d.polygon([(a * S, b * S) for a, b in [(cx - 50, 350), (cx + 50, 350), (cx + 28, 470), (cx - 28, 470)]], fill=WHITE)
    rr(d, (cx - 28, 440, cx + 28, 800), 28, WHITE)           # cán
    return im

def knife():
    im = layer(); d = ImageDraw.Draw(im); cx = 500
    d.polygon([(a * S, b * S) for a, b in [(cx - 46, 100), (cx + 8, 90), (cx + 66, 170), (cx + 78, 300), (cx + 56, 450), (cx - 46, 450)]], fill=WHITE)
    el(d, (cx - 46, 80, cx + 22, 150), fill=WHITE)
    rr(d, (cx - 40, 430, cx + 50, 480), 10, WHITE)
    rr(d, (cx - 32, 460, cx + 42, 800), 30, WHITE)
    return im

def mug():
    im = layer(); d = ImageDraw.Draw(im)
    # quai cầm
    el(d, (610, 600, 790, 810), outline=AMBER, w=40)
    # thân ly
    rr(d, (320, 530, 660, 900), 50, AMBER)
    for x in (375, 457, 539):
        rr(d, (x, 590, x + 32, 850), 16, AMBER_L)
    # bọt
    for cx, cy, r in [(350, 535, 58), (425, 505, 72), (510, 498, 76), (590, 520, 66), (640, 548, 42)]:
        el(d, (cx - r, cy - r, cx + r, cy + r), fill=FOAM)
    rr(d, (320, 525, 660, 570), 20, FOAM)
    return im

def glyph(scale=1.0, dy=0):
    g = layer()
    g.alpha_composite(rot(fork(), 28, (500, 520)))
    g.alpha_composite(rot(knife(), -28, (500, 520)))
    g.alpha_composite(mug())
    g = g.resize((N, N), Image.LANCZOS)
    if scale != 1.0 or dy:
        s = int(N * scale); g2 = g.resize((s, s), Image.LANCZOS); out = Image.new("RGBA", (N, N), (0, 0, 0, 0)); out.alpha_composite(g2, ((N - s) // 2, (N - s) // 2 + dy)); return out
    return g

def background(round_=False):
    bg = Image.new("RGBA", (N, N), GREEN)
    px = bg.load()
    for y in range(N):
        t = y / N
        c = tuple(int(GREEN[i] * (1 - t) + GREEN2[i] * t) for i in range(3)) + (255,)
        for x in range(N): px[x, y] = c
    m = Image.new("L", (N * 2, N * 2), 0); md = ImageDraw.Draw(m)
    if round_: md.ellipse((0, 0, N * 2 - 1, N * 2 - 1), fill=255)
    else: md.rounded_rectangle((0, 0, N * 2 - 1, N * 2 - 1), 440, fill=255)
    bg.putalpha(m.resize((N, N), Image.LANCZOS))
    return bg

def full(round_=False):
    im = background(round_); im.alpha_composite(glyph(0.92 if not round_ else 0.8, 10)); return im

if __name__ == "__main__":
    icon = full()
    icon.save("installer/icon.png"); icon.save("web/icon.png")
    icon.save("installer/digitalfnb.ico", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    rnd = full(True)
    for d, s in [("mdpi", 48), ("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)]:
        base = f"android/icons/res/mipmap-{d}/"
        icon.resize((s, s), Image.LANCZOS).save(base + "ic_launcher.png")
        rnd.resize((s, s), Image.LANCZOS).save(base + "ic_launcher_round.png")
        fs = s * 108 // 48  # lớp nền trước 108dp, vùng an toàn 66dp ở giữa
        fg = Image.new("RGBA", (N, N), (0, 0, 0, 0)); g = glyph(0.58, 10); fg.alpha_composite(g)
        fg.resize((fs, fs), Image.LANCZOS).save(base + "ds_foreground.png")
    print("ok")
