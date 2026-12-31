/* Digital FnB — quán đồ uống: quầy order (size, đường, đá, topping), số thứ tự, pha chế & gọi số, tem dán ly */
"use strict";
const isDrink = () => S.settings.shopKind === "drink";
IC.counter = '<path d="M6 8h12l-1.4 12.2a1 1 0 0 1-1 .8H8.4a1 1 0 0 1-1-.8z"/><path d="M5 8h14M9 4l1 4M14 3l-1 5"/>';
IC.bar = '<path d="M7 3h10l-1 7a4 4 0 0 1-8 0z"/><path d="M12 14v6M8 21h8"/>';
IC.drinkcfg = '<path d="M8 6h8l-1 13H9z"/><path d="M7 6h10M10 3h4"/><circle cx="12" cy="12.5" r="1.6"/>';

/* Menu: thêm 3 mục, sắp xếp theo kiểu quán (đồ uống: quầy order và pha chế lên đầu, ẩn Đặt bàn). */
NAV.splice(4, 0, ["counter", "Quầy order", "sell"], ["bar", "Pha chế & gọi số", "sell"]);
NAV.splice(NAV.findIndex(n => n[0] === "settings"), 0, ["drinkcfg", "Quán đồ uống", "admin"]);
const NAV_BASE = NAV.slice();
function navSync() {
  const d = isDrink();
  const first = d ? ["counter", "bar", "dine", "kds"] : ["dine", "kds", "resv"];
  const list = NAV_BASE.filter(n => d ? n[0] !== "resv" : !["counter", "bar"].includes(n[0]));
  list.sort((a, b) => { const ia = first.indexOf(a[0]), ib = first.indexOf(b[0]); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || NAV_BASE.indexOf(a) - NAV_BASE.indexOf(b); });
  NAV.splice(0, NAV.length, ...list);
}
{ const ab = applyBoot; applyBoot = function (b) { ab(b); navSync(); if (isDrink() && !store.get("view", "") && S.view === "dine") S.view = "counter"; }; }

/* ---------- tùy chọn món ---------- */
const optGroupsOf = p => (p && p.opts || []).map(id => (S.settings.optGroups || []).find(g => g.id === id)).filter(Boolean);
function optDefaults(p) {
  const out = [];
  for (const g of optGroupsOf(p)) if (!g.multi) { const d = g.items.find(i => i.def); if (d) out.push({ g: g.id, n: d.name }); }
  return out;
}
function optCalc(p, picks) {
  let delta = 0; const parts = [];
  for (const g of optGroupsOf(p)) {
    let names = picks.filter(x => x.g === g.id).map(x => x.n);
    if (!names.length && !g.multi) { const d = g.items.find(i => i.def); if (d) names = [d.name]; }
    const got = g.items.filter(i => names.includes(i.name));
    got.forEach(i => { delta += i.price || 0; });
    if (got.length) { if (g.multi) parts.push("+ " + got.map(i => i.name).join(", ")); else parts.push(...got.map(i => i.name)); }
  }
  return { delta, label: parts.join(" · "), price: (p.price || 0) + delta };
}
const ctrNew = () => ({ cid: uid(), lines: [], mode: "go", tag: "", method: "cash", given: "", custId: "", disc: "" });
S.ctr = store.get("ctr", null) || ctrNew();
S.ctrQ = ""; S.ctrGroup = ""; S.lastCup = null;
const ctrSave = () => store.set("ctr", S.ctr);
function ctrTotals() {
  const t = S.ctr; let sub = 0, n = 0;
  for (const l of t.lines) { const p = S.products.get(l.pid); if (!p) continue; sub += l.qty * optCalc(p, l.opts).price; n += l.qty; }
  const disc = Math.min(sub, parseMoney(t.disc)); return { sub, disc, total: Math.max(0, sub - disc), n };
}

VIEWS.counter = function () {
  $("#main").innerHTML = `<div class="pos ctr">
    <section class="shelf page" style="max-width:none">
      <div class="shelf-top"><div class="search grow">${icon("search")}<input id="ctrQ" class="in" type="search" autocomplete="off" placeholder="Tìm đồ uống (gõ không dấu: tra sua, cafe…)" value="${esc(S.ctrQ)}"></div>
        <button class="btn only-d" data-act="go" data-v="bar">${icon("bar")} Pha chế <span class="pill amber" id="ctrWait" hidden></span></button></div>
      <div class="chips" id="ctrChips"></div>
      <div class="gridwrap" id="ctrGrid"></div>
    </section>
    <aside class="cart" id="ctrCart" aria-label="Đơn tại quầy"></aside>
    <div class="cartbar" id="ctrBar"></div></div>`;
  ctrTiles(); ctrCart(); cupsLoad();
  const q = $("#ctrQ"); q.addEventListener("input", () => { S.ctrQ = q.value; ctrTiles(); });
};
function ctrTiles() {
  if (S.view !== "counter" || !$("#ctrGrid")) return;
  const all = [...S.products.values()].filter(p => !p.hidden && !p.ingredient && !dayOff(p));
  const gs = [...new Set(all.map(p => p.group).filter(Boolean))].sort((a, b) => a.localeCompare(b, "vi"));
  $("#ctrChips").innerHTML = [`<button class="chip" data-act="ctrGroup" data-v="" aria-pressed="${!S.ctrGroup}">Tất cả</button>`, ...gs.map(g => `<button class="chip" data-act="ctrGroup" data-v="${esc(g)}" aria-pressed="${S.ctrGroup === g}">${esc(g)}</button>`)].join("");
  const items = all.filter(p => (!S.ctrGroup || p.group === S.ctrGroup) && prodMatch(p, S.ctrQ)).sort((a, b) => (S.pop[b.id] || 0) - (S.pop[a.id] || 0) || a.name.localeCompare(b.name, "vi"));
  const inCart = {}; S.ctr.lines.forEach(l => inCart[l.pid] = (inCart[l.pid] || 0) + l.qty);
  $("#ctrGrid").innerHTML = !all.length ? `<div class="empty"><b>Chưa có đồ uống nào</b>Thêm món trong mục Thực đơn, rồi chọn size, đường, đá, topping cho từng món.${can("stock") ? `<div style="margin-top:10px"><button class="btn pri" data-act="go" data-v="menu">Mở Thực đơn</button></div>` : ""}</div>`
    : !items.length ? `<div class="empty"><b>Không tìm thấy “${esc(S.ctrQ)}”</b>Thử gõ ngắn hơn hoặc bỏ dấu.</div>`
    : `<div class="tiles">${items.slice(0, 160).map(p => { const gs2 = optGroupsOf(p); return `<button class="tile" data-act="ctrPick" data-id="${esc(p.id)}" title="${esc(p.name)}">
        ${inCart[p.id] ? `<span class="inq num">${fq(inCart[p.id])}</span>` : ""}${p.img ? `<img class="timg" loading="lazy" alt="" src="${esc(imgUrl(p))}">` : ""}
        <span class="nm">${esc(p.name)}</span><span><span class="tag">${fmt(p.price)}</span></span>
        <span class="st">${gs2.length ? esc(gs2.map(g => g.name).join(" · ")) : p.instant ? "Lấy ngay" : ""}</span></button>`; }).join("")}</div>`;
}
ACT.ctrGroup = b => { S.ctrGroup = b.dataset.v; ctrTiles(); };

/* Bảng chọn size / đường / đá / topping */
ACT.ctrPick = b => {
  const p = S.products.get(b.dataset.id); if (!p) return;
  if (!optGroupsOf(p).length) { ctrAdd({ pid: p.id, qty: 1, opts: [], note: "" }); return; }
  S.pick = { pid: p.id, qty: 1, opts: optDefaults(p), note: "", idx: -1 }; ctrPickSheet();
};
ACT.ctrEdit = b => { const l = S.ctr.lines[+b.dataset.i]; if (!l) return; S.pick = { ...l, opts: l.opts.slice(), idx: +b.dataset.i }; ctrPickSheet(); };
function ctrPickSheet() {
  const k = S.pick, p = S.products.get(k.pid), c = optCalc(p, k.opts);
  const on = (g, n) => k.opts.some(x => x.g === g && x.n === n);
  openSheet(`<div class="sheet-h"><h2>${esc(p.name)} <small class="muted num" style="font-size:15px">${money(p.price)}</small></h2><button class="x" data-act="close" aria-label="Đóng">×</button></div>
    <div class="stack opick">
      ${optGroupsOf(p).map(g => `<div><div class="lbl">${esc(g.name)}${g.multi ? ' <span class="ps">chọn nhiều</span>' : ""}</div><div class="ochips">${g.items.map(i => `<button type="button" class="ochip" data-act="ctrOpt" data-g="${esc(g.id)}" data-n="${esc(i.name)}" aria-pressed="${on(g.id, i.name)}">${esc(i.name)}${i.price ? `<small class="num">${i.price > 0 ? "+" : ""}${fmt(i.price)}</small>` : ""}</button>`).join("")}</div></div>`).join("")}
      <div class="field"><label for="pkNote">Ghi chú cho pha chế</label><input id="pkNote" class="in" value="${esc(k.note)}" placeholder="vd ít ngọt, nhiều sữa, ly riêng"></div>
      <div class="row"><span class="stepper"><button data-act="pkQty" data-d="-1" aria-label="Bớt">−</button><input value="${fq(k.qty)}" readonly aria-label="Số ly"><button data-act="pkQty" data-d="1" aria-label="Thêm">+</button></span><span class="ps grow">${esc(c.label)}</span></div>
      <button class="btn pri lg" data-act="pkOk">${k.idx >= 0 ? "Cập nhật" : "Thêm vào đơn"} · ${money(c.price * k.qty)}</button></div>`);
}
ACT.ctrOpt = b => {
  const k = S.pick, p = S.products.get(k.pid), g = optGroupsOf(p).find(x => x.id === b.dataset.g), n = b.dataset.n;
  const has = k.opts.some(x => x.g === g.id && x.n === n);
  if (g.multi) k.opts = has ? k.opts.filter(x => !(x.g === g.id && x.n === n)) : [...k.opts, { g: g.id, n }];
  else k.opts = [...k.opts.filter(x => x.g !== g.id), { g: g.id, n }];
  k.note = ($("#pkNote") || {}).value ?? k.note; ctrPickSheet();
};
ACT.pkQty = b => { const k = S.pick; k.note = ($("#pkNote") || {}).value ?? k.note; k.qty = Math.max(1, k.qty + +b.dataset.d); ctrPickSheet(); };
ACT.pkOk = () => { const k = S.pick; k.note = ($("#pkNote") || {}).value || ""; const l = { pid: k.pid, qty: k.qty, opts: k.opts, note: k.note.trim() }; if (k.idx >= 0) { S.ctr.lines[k.idx] = l; ctrSave(); ctrTiles(); ctrCart(); } else ctrAdd(l); closeSheet(); };
const optKey = l => l.pid + "|" + l.opts.map(x => x.g + ":" + x.n).sort().join(",") + "|" + l.note;
function ctrAdd(l) {
  const ex = S.ctr.lines.find(x => optKey(x) === optKey(l));
  if (ex) ex.qty += l.qty; else S.ctr.lines.push(l);
  ctrSave(); ctrTiles(); ctrCart();
}

function ctrCart() {
  if (S.view !== "counter" || !$("#ctrCart")) return;
  const t = S.ctr, T = ctrTotals();
  let h = `<div class="ctrhead"><div class="seg" role="group" aria-label="Hình thức"><button data-act="ctrMode" data-v="go" aria-pressed="${t.mode === "go"}">Mang đi</button><button data-act="ctrMode" data-v="here" aria-pressed="${t.mode === "here"}">Tại chỗ</button></div>
    <input id="ctrTag" class="in sm" value="${esc(t.tag)}" placeholder="${t.mode === "here" ? "Số bàn / thẻ rung (không bắt buộc)" : "Tên khách (không bắt buộc)"}" aria-label="Tên khách hoặc số thẻ">
    <span class="nextno" title="Số thứ tự sẽ nhận">Số tiếp theo <b class="num">${S.cupNext || 1}</b></span><button class="x only-m" data-act="closeCart" aria-label="Đóng đơn">×</button></div>`;
  if (!t.lines.length) {
    h += `<div class="lines"><div class="empty" style="margin:16px 0">Bấm vào đồ uống để chọn size, đường, đá, topping.</div></div>`;
    if (S.lastCup) { const c = S.lastCup; h += `<div class="lastsale"><div class="sumrow"><b>Vừa xong: số <span class="num" style="font-size:22px">${c.no}</span> · ${c.mode === "here" ? "Tại chỗ" : "Mang đi"}</b><b class="num">${money(c.total)}</b></div>
      <div class="muted small">${esc(c.lines.map(l => `${l.name}${l.opts ? " (" + l.opts + ")" : ""} ×${fq(l.qty)}`).join(", "))}</div>
      <div class="row">${S.lastInv ? `<button class="btn sm" data-act="ctrPrintInv">${icon("print")} In hóa đơn</button>` : ""}<button class="btn sm" data-act="cupLabels" data-id="${esc(c.id)}">In lại tem ly</button></div></div>`; }
    $("#ctrCart").innerHTML = h; ctrBar(); return;
  }
  h += `<div class="lines">${t.lines.map((l, i) => { const p = S.products.get(l.pid) || { name: "(đã xóa)", price: 0 }, c = optCalc(p, l.opts);
    return `<div class="line"><button class="ln ctrln" data-act="ctrEdit" data-i="${i}">${esc(p.name)}${c.label ? `<small>${esc(c.label)}</small>` : ""}${l.note ? `<small style="color:var(--amber)">→ ${esc(l.note)}</small>` : ""}</button>
      <button class="x" data-act="ctrRm" data-i="${i}" aria-label="Bỏ">×</button>
      <div class="row" style="gap:6px"><span class="stepper"><button data-act="ctrQty" data-i="${i}" data-d="-1" aria-label="Bớt">−</button><input value="${fq(l.qty)}" readonly aria-label="Số ly"><button data-act="ctrQty" data-i="${i}" data-d="1" aria-label="Thêm">+</button></span><span class="ps">× ${fmt(c.price)}</span></div>
      <div class="lt">${fmt(l.qty * c.price)}</div></div>`; }).join("")}</div>`;
  h += `<div class="pay"><div class="sumrow"><span class="muted">${fq(T.n)} ly / món</span><span class="num">${money(T.sub)}</span></div>
    <div class="sumrow"><label for="ctrDisc" class="muted">Giảm giá</label><input id="ctrDisc" class="in sm r num" style="width:130px" inputmode="numeric" placeholder="0" value="${esc(t.disc)}"></div>
    <div class="sumrow"><span class="lbl">Khách cần trả</span><span class="due">${money(T.total)}</span></div>
    <div class="seg" role="group" aria-label="Thanh toán"><button data-act="ctrM" data-v="cash" aria-pressed="${t.method === "cash"}">Tiền mặt</button><button data-act="ctrM" data-v="bank" aria-pressed="${t.method === "bank"}">Chuyển khoản</button></div>`;
  if (t.method === "cash") {
    const sugg = [...new Set([T.total, ...[10000, 20000, 50000, 100000, 200000, 500000].map(u => Math.ceil(T.total / u) * u)])].filter(v => v >= T.total && v > 0).slice(0, 5);
    const g = parseMoney(t.given);
    h += `<div class="sumrow"><label for="ctrGiven" class="muted">Khách đưa</label><input id="ctrGiven" class="in r num" style="width:150px" inputmode="numeric" placeholder="vd 100k" value="${esc(t.given)}"></div>
      <div class="quick">${sugg.map(v => `<button data-act="ctrGiven" data-v="${v}">${fmt(v)}</button>`).join("")}</div>${g > T.total ? `<div class="change"><span>Thối lại</span><span class="num">${money(g - T.total)}</span></div>` : ""}`;
  } else {
    const qr = vietqr(T.total, (S.settings.shopName || "DO UONG") + " SO " + (S.cupNext || 1));
    h += qr ? `<div class="qrbox">${qrSvg(qr)}<div class="grow"><div class="ps">${esc(S.settings.bankName || "")}</div><div class="acct num">${esc(S.settings.acct || "")}</div><div class="small">Khách quét mã, số tiền <b>${money(T.total)}</b> đã điền sẵn.</div></div></div>` : `<div class="banner">Chưa có số tài khoản nhận tiền (Cài đặt → Nhận chuyển khoản).</div>`;
  }
  h += `<button class="btn pri lg" data-act="ctrSell" id="ctrSellBtn">Thu ${money(T.total)} · Gửi pha chế</button>
    ${S.settings.cupPayLater ? `<button class="btn" data-act="ctrSell" data-later="1">Gửi pha chế trước, thu tiền sau</button>` : ""}</div>`;
  $("#ctrCart").innerHTML = h; ctrBar();
  const bind = (id, k) => { const el = $(id); if (el) el.addEventListener("input", () => { S.ctr[k] = el.value; ctrSave(); if (k !== "tag") { clearTimeout(S.ctrT); S.ctrT = setTimeout(() => { ctrCart(); const e2 = $(id); if (e2) { e2.focus(); e2.setSelectionRange(e2.value.length, e2.value.length); } }, 500); } }); };
  bind("#ctrTag", "tag"); bind("#ctrDisc", "disc"); bind("#ctrGiven", "given");
}
function ctrBar() {
  const b = $("#ctrBar"); if (!b) return; const T = ctrTotals();
  b.innerHTML = T.n ? `<button class="btn pri lg grow" data-act="ctrOpenCart">${fq(T.n)} ly · ${money(T.total)} · Xem đơn</button>` : "";
}
ACT.ctrOpenCart = () => document.body.classList.add("cart-open");
ACT.ctrMode = b => { S.ctr.mode = b.dataset.v; ctrSave(); ctrCart(); };
ACT.ctrM = b => { S.ctr.method = b.dataset.v; ctrSave(); ctrCart(); };
ACT.ctrGiven = b => { S.ctr.given = fmt(+b.dataset.v); ctrSave(); ctrCart(); };
ACT.ctrRm = b => { S.ctr.lines.splice(+b.dataset.i, 1); ctrSave(); ctrTiles(); ctrCart(); };
ACT.ctrQty = b => { const l = S.ctr.lines[+b.dataset.i]; l.qty += +b.dataset.d; if (l.qty <= 0) S.ctr.lines.splice(+b.dataset.i, 1); ctrSave(); ctrTiles(); ctrCart(); };
let ctrBusy = false;
ACT.ctrSell = async b => {
  const t = S.ctr, T = ctrTotals(), later = !!b.dataset.later;
  if (!t.lines.length || ctrBusy) return;
  const g = parseMoney(t.given);
  if (!later && t.method === "cash" && g && g < T.total) return toast(`Khách còn thiếu ${money(T.total - g)}`, true);
  ctrBusy = true; b.disabled = true;
  try {
    const r = await api("POST", "/api/counter", { cid: t.cid, mode: t.mode, tag: t.tag, payLater: later, method: t.method, given: g, disc: T.disc, custId: t.custId, lines: t.lines.map(l => ({ pid: l.pid, qty: l.qty, opts: l.opts, note: l.note })) });
    S.lastCup = r.cup; S.lastInv = r.invoice; S.ctr = ctrNew(); ctrSave(); document.body.classList.remove("cart-open");
    cupNumberSheet(r.cup, r.invoice);
    if (r.invoice && S.settings.autoPrint) printHtml(receiptHtml(r.invoice));
    cupsLoad(); ctrTiles(); ctrCart(); refresh(true);
  } catch (e) { toast(e.message, true); }
  finally { ctrBusy = false; const x = $("#ctrSellBtn"); if (x) x.disabled = false; }
};
function cupNumberSheet(c, inv) {
  openSheet(`<div class="cupno"><div class="ps">${c.mode === "here" ? "Tại chỗ" : "Mang đi"}${c.tag ? " · " + esc(c.tag) : ""}</div><div class="big num">${c.no}</div>
    <div>${c.paid ? `Đã thu <b class="num">${money(c.total)}</b>${inv && inv.given > inv.total ? ` · thối <b class="num">${money(inv.given - inv.total)}</b>` : ""}` : `<span class="pill amber">Chưa thu tiền</span> <b class="num">${money(c.total)}</b>`}</div>
    <div class="ps">Báo khách số thứ tự. Phiếu đã chuyển sang màn hình pha chế${S.settings.labelOn && S.settings.labelPrinter ? ", tem ly đang in" : ""}.</div>
    <div class="row" style="justify-content:center">${inv ? `<button class="btn" data-act="ctrPrintInv">${icon("print")} In hóa đơn</button>` : ""}<button class="btn pri" data-act="close">Đơn tiếp theo</button></div></div>`);
}
ACT.ctrPrintInv = () => { if (S.lastInv) printHtml(receiptHtml(S.lastInv)); };

/* ---------- pha chế & gọi số ---------- */
S.cups = []; S.cupSig = ""; S.cupPrev = -1;
async function cupsLoad() {
  if (S.offline) return;
  try {
    const v = await api("GET", "/api/cups"); const sig = JSON.stringify(v.cups);
    const nos = v.cups.filter(c => c.day === S.today || c.day === dkey()).map(c => c.no);
    S.cupNext = (nos.length ? Math.max(...nos) : 0) + 1;
    if (sig === S.cupSig) return; S.cupSig = sig; S.cups = v.cups;
    if (S.view === "bar") VIEWS.bar(true); else if (S.view === "counter") { const w = $("#ctrWait"), n = S.cups.filter(c => c.status === "making").length; if (w) { w.textContent = n; w.hidden = !n; } const ns = $(".nextno b"); if (ns) ns.textContent = S.cupNext; }
  } catch (e) { if (!e.net) toast(e.message, true); }
}
setInterval(() => { if ((S.view === "bar" || S.view === "counter") && S.me && !document.hidden && !sheetOpen()) cupsLoad(); }, 3000);
VIEWS.bar = function (soft) {
  const making = S.cups.filter(c => c.status === "making"), ready = S.cups.filter(c => c.status === "ready").sort((a, b) => b.readyAt - a.readyAt), done = S.cups.filter(c => c.status === "done").sort((a, b) => b.doneAt - a.doneAt);
  if (soft && S.cupPrev >= 0 && making.length > S.cupPrev && typeof kBeep === "function") kBeep();
  S.cupPrev = making.length;
  const now = Date.now();
  const card = c => { const m = Math.floor((now - c.created) / 60000), cls = m >= 12 ? "late" : m >= 7 ? "warn" : "";
    return `<div class="kt cupt ${cls}"><div class="row"><b class="cupn num">#${c.no}</b><span class="pill ${c.mode === "here" ? "blue" : "mute"}">${c.mode === "here" ? "Tại chỗ" : "Mang đi"}</span>${c.paid ? "" : '<span class="pill red">Chưa thu</span>'}<span class="grow"></span><span class="pill ${m >= 12 ? "red" : m >= 7 ? "amber" : "green"}">${m} phút</span></div>
      ${c.tag ? `<div class="ps">${esc(c.tag)}</div>` : ""}
      ${c.lines.map(l => `<button class="kl cupl" data-act="cupTick" data-id="${esc(c.id)}" data-line="${esc(l.id)}" aria-pressed="${l.done >= l.qty}"><span class="ck">${l.done >= l.qty ? "✓" : ""}</span><span class="grow"><b>${fq(l.qty)} × ${esc(l.name)}</b>${l.opts ? `<span class="ops">${esc(l.opts)}</span>` : ""}${l.note ? `<span class="ps" style="color:var(--amber)">→ ${esc(l.note)}</span>` : ""}</span></button>`).join("")}
      <div class="row"><button class="btn sm" data-act="cupLabels" data-id="${esc(c.id)}" title="In lại tem ly">Tem</button><button class="btn pri grow" data-act="cupGo" data-op="ready" data-id="${esc(c.id)}">Xong · gọi số ${c.no}</button></div></div>`; };
  $("#main").innerHTML = `<div class="page" style="max-width:none">
    <div class="row" style="margin-bottom:10px"><h1 style="margin:0" class="grow">Pha chế & gọi số <small class="muted" style="font-size:14px;font-weight:500">${making.length} phiếu đang pha · ${making.reduce((a, c) => a + c.lines.reduce((x, l) => x + l.qty - l.done, 0), 0)} ly</small></h1>
      <button class="btn" data-act="cupBoard">Màn hình gọi số cho khách</button></div>
    <div class="barcols"><div>${making.length ? `<div class="ktix">${making.map(card).join("")}</div>` : `<div class="card" style="text-align:center">Chưa có phiếu nào đang pha. Đơn thu ở Quầy order sẽ hiện ở đây.</div>`}</div>
      <aside class="readycol"><div class="lbl">Mời nhận (${ready.length})</div>
        ${ready.map(c => `<div class="rdy"><b class="num">#${c.no}</b><span class="grow ps">${c.mode === "here" ? "Tại chỗ" : "Mang đi"}${c.tag ? " · " + esc(c.tag) : ""}<br>${esc(c.lines.map(l => l.name + " ×" + fq(l.qty)).join(", "))}</span>
          <span class="stack" style="gap:4px">${c.paid ? `<button class="btn sm pri" data-act="cupGo" data-op="done" data-id="${esc(c.id)}">Đã giao</button>` : `<button class="btn sm pri" data-act="cupPay" data-id="${esc(c.id)}">Thu ${fmt(c.total)}</button>`}<button class="btn sm" data-act="cupGo" data-op="recall" data-id="${esc(c.id)}">Gọi lại</button></span></div>`).join("") || '<div class="ps">Chưa có số nào chờ nhận.</div>'}
        ${done.length ? `<div class="lbl" style="margin-top:12px">Vừa giao</div>${done.slice(0, 6).map(c => `<div class="rdy done"><b class="num">#${c.no}</b><span class="grow ps">${hm(c.doneAt)}</span><button class="btn sm ghost" data-act="cupGo" data-op="back" data-id="${esc(c.id)}">Làm lại</button></div>`).join("")}` : ""}</aside></div></div>`;
  if (!soft) cupsLoad();
};
async function cupGo(id, op, line) { const r = await run(() => api("POST", `/api/cups/${id}/${op}`, { line })); if (r) { S.cupSig = ""; await cupsLoad(); } return r; }
ACT.cupTick = b => cupGo(b.dataset.id, "tick", b.dataset.line);
ACT.cupGo = b => cupGo(b.dataset.id, b.dataset.op);
ACT.cupLabels = b => run(() => api("POST", `/api/cups/${b.dataset.id}/labels`, {}), "Đã gửi lệnh in tem");
ACT.cupBoard = () => window.open(`${APP ? srvBase() : location.origin}/goiso.html?k=${S.settings.displayKey || ""}`, "_blank");
ACT.cupPay = b => {
  const c = S.cups.find(x => x.id === b.dataset.id); if (!c) return;
  openSheet(`<div class="sheet-h"><h2>Thu tiền số ${c.no}</h2><button class="x" data-act="close" aria-label="Đóng">×</button></div>
    <div class="stack"><div class="sumrow"><span class="lbl">Khách cần trả</span><span class="due">${money(c.total)}</span></div>
    <div class="row"><button class="btn pri grow" data-act="cupPayGo" data-id="${esc(c.id)}" data-m="cash">Tiền mặt</button><button class="btn grow" data-act="cupPayGo" data-id="${esc(c.id)}" data-m="bank">Chuyển khoản</button></div></div>`);
};
ACT.cupPayGo = async b => { const r = await run(() => api("POST", `/api/cups/${b.dataset.id}/pay`, { method: b.dataset.m }), "Đã thu tiền"); if (r) { closeSheet(); S.cupSig = ""; cupsLoad(); if (S.settings.autoPrint && r.invoice) printHtml(receiptHtml(r.invoice)); } };

/* ---------- cài đặt quán đồ uống ---------- */
VIEWS.drinkcfg = function () {
  const st = S.settings;
  S.dc = S.dc || { shopKind: st.shopKind || "", optGroups: JSON.parse(JSON.stringify(st.optGroups || [])), cupPayLater: !!st.cupPayLater, labelOn: !!st.labelOn, labelPrinter: st.labelPrinter || "", labelSize: st.labelSize || "50x30", labelLang: st.labelLang || "tspl", callVoice: st.callVoice !== false && (st.callVoice || !st.shopKind) };
  dcRender();
};
function dcRender() {
  const d = S.dc, ings = [...S.products.values()].filter(p => p.ingredient || (!p.isCombo && !p.hidden)).sort((a, b) => a.name.localeCompare(b.name, "vi"));
  $("#main").innerHTML = `<div class="page"><h1>Quán đồ uống</h1>
    <div class="card stack"><h2>Kiểu quán</h2>
      <div class="seg" role="group"><button data-act="dcKind" data-v="" aria-pressed="${!d.shopKind}">Nhà hàng / quán nhậu</button><button data-act="dcKind" data-v="drink" aria-pressed="${d.shopKind === "drink"}">Quán đồ uống (cà phê, trà sữa, nước ép)</button></div>
      <div class="ps">${d.shopKind === "drink" ? "Màn hình chính là Quầy order: khách gọi và trả tiền ở quầy, nhận số thứ tự, quầy bar pha theo phiếu rồi gọi số. Sơ đồ bàn vẫn dùng được nếu quán có phục vụ tại bàn." : "Màn hình chính là Sơ đồ bàn: gọi món theo bàn, gửi bếp/bar, thanh toán khi khách về."}</div>
      <label class="check"><input type="checkbox" data-dc="cupPayLater" ${d.cupPayLater ? "checked" : ""}> Cho phép gửi pha chế trước, thu tiền sau (khách ngồi lại, trả khi về)</label>
      <label class="check"><input type="checkbox" data-dc="callVoice" ${d.callVoice ? "checked" : ""}> Màn hình gọi số đọc to "Mời số … nhận đồ"</label></div>
    <div class="card stack" style="margin-top:14px"><div class="row"><h2 class="grow" style="margin:0">Tùy chọn cho đồ uống</h2><button class="btn sm" data-act="dcGroupAdd">+ Thêm nhóm</button></div>
      <div class="ps">Mỗi nhóm là một hàng nút khi gọi món. Gán nhóm cho từng món trong Thực đơn. Size lớn có thể cộng tiền và tăng định lượng công thức (vd 1,3 lần); topping có thể trừ thêm nguyên liệu trong kho.</div>
      ${d.optGroups.map((g, gi) => `<fieldset class="card stack dcg"><div class="row"><input class="in" data-dcg="${gi}" data-f="name" value="${esc(g.name)}" placeholder="Tên nhóm (vd Size)" style="max-width:240px"><label class="check"><input type="checkbox" data-dcm="${gi}" ${g.multi ? "checked" : ""}> Chọn nhiều (topping)</label><span class="grow"></span><button class="btn sm danger" data-act="dcGroupRm" data-i="${gi}">Xóa nhóm</button></div>
        <div class="dcitems"><div class="dchead"><span>Lựa chọn</span><span>Cộng tiền</span><span>Định lượng ×</span><span>Nguyên liệu thêm / ly</span><span>${g.multi ? "" : "Mặc định"}</span><span></span></div>
        ${g.items.map((it, ii) => `<div class="dcrow"><input class="in sm" data-dci="${gi}:${ii}" data-f="name" value="${esc(it.name)}"><input class="in sm r num" data-dci="${gi}:${ii}" data-f="price" inputmode="numeric" value="${it.price ? fmt(it.price) : ""}" placeholder="0">
          <input class="in sm r num" data-dci="${gi}:${ii}" data-f="scale" inputmode="decimal" value="${it.scale ? String(it.scale).replace(".", ",") : ""}" placeholder="—">
          <span class="row" style="gap:4px"><select class="in sm" data-dcu="${gi}:${ii}" data-f="pid"><option value="">—</option>${ings.map(p => `<option value="${esc(p.id)}" ${(it.use || [])[0] && it.use[0].pid === p.id ? "selected" : ""}>${esc(p.name)} (${esc(p.unit)})</option>`).join("")}</select><input class="in sm r num" style="width:64px" data-dcu="${gi}:${ii}" data-f="qty" inputmode="decimal" value="${(it.use || [])[0] ? fq(it.use[0].qty) : ""}" placeholder="SL"></span>
          <span>${g.multi ? "" : `<input type="radio" name="dcdef${gi}" data-dcd="${gi}:${ii}" ${it.def ? "checked" : ""} aria-label="Mặc định">`}</span><button class="x" data-act="dcItemRm" data-i="${gi}:${ii}" aria-label="Bỏ">×</button></div>`).join("")}</div>
        <div><button class="btn sm" data-act="dcItemAdd" data-i="${gi}">+ Thêm lựa chọn</button></div></fieldset>`).join("") || `<div class="empty">Chưa có nhóm nào. Chọn kiểu Quán đồ uống rồi bấm Lưu để có sẵn Size, Đường, Đá, Topping mẫu.</div>`}</div>
    <div class="card stack" style="margin-top:14px"><h2>Tem dán ly</h2>
      <label class="check"><input type="checkbox" data-dc="labelOn" ${d.labelOn ? "checked" : ""}> Tự in tem cho từng ly khi khách thanh toán ở quầy</label>
      <div class="grid3"><div class="field"><label for="dcPrn">Máy in tem</label><select id="dcPrn" class="in" data-dcs="labelPrinter"><option value="">Chưa chọn</option>${d.labelPrinter ? `<option selected>${esc(d.labelPrinter)}</option>` : ""}</select><span class="hint" id="dcPrnHint"></span></div>
        <div class="field"><label for="dcSize">Khổ tem</label><select id="dcSize" class="in" data-dcs="labelSize"><option value="50x30" ${d.labelSize === "50x30" ? "selected" : ""}>50 × 30 mm</option><option value="40x30" ${d.labelSize === "40x30" ? "selected" : ""}>40 × 30 mm</option></select></div>
        <div class="field"><label for="dcLang">Loại máy</label><select id="dcLang" class="in" data-dcs="labelLang"><option value="tspl" ${d.labelLang === "tspl" ? "selected" : ""}>Máy in tem (Xprinter, Gprinter… lệnh TSPL)</option><option value="escpos" ${d.labelLang === "escpos" ? "selected" : ""}>Máy in nhiệt có chế độ tem (ESC/POS)</option></select></div></div>
      <div class="tempv">${labelPreview(d.labelSize)}</div><div class="ps">Mẫu tem: số thứ tự, mang đi / tại chỗ, giờ, tên món, size · đường · đá, topping, ghi chú, ly thứ mấy và giá.</div></div>
    <div class="row" style="margin-top:14px"><span class="grow"></span><button class="btn pri lg" data-act="dcSave">Lưu cài đặt quán đồ uống</button></div></div>`;
  dcPrinters();
}
function labelPreview(size) {
  const w = size === "40x30" ? 160 : 200;
  return `<div class="tem" style="width:${w}px"><div class="tr"><b>#25 MANG ĐI</b><b>14:32</b></div><div class="tn">Trà sữa trân châu</div><div>L · 50% đường · Ít đá</div><div>+ Trân châu đen, Pudding</div><div>→ ít ngọt</div><div class="tr"><span>1/2 · Chị Hoa</span><span>58.000đ</span></div></div>`;
}
async function dcPrinters() {
  const sel = $("#dcPrn"); if (!sel) return;
  const r = await api("GET", "/api/printers").catch(() => null);
  if (!r || !r.supported) { const h = $("#dcPrnHint"); if (h) h.textContent = "Chọn máy in tem khi mở phần mềm trên máy tính Windows có cắm máy in."; return; }
  sel.innerHTML = `<option value="">Chưa chọn</option>` + (r.printers || r.names || []).map(n => `<option ${n === S.dc.labelPrinter ? "selected" : ""}>${esc(n)}</option>`).join("");
}
document.addEventListener("change", e => {
  const el = e.target, d = S.dc; if (!d || S.view !== "drinkcfg") return;
  if (el.dataset.dc) d[el.dataset.dc] = el.checked;
  else if (el.dataset.dcs) { d[el.dataset.dcs] = el.value; if (el.dataset.dcs === "labelSize") dcRender(); }
  else if (el.dataset.dcm) { d.optGroups[+el.dataset.dcm].multi = el.checked; dcRender(); }
  else if (el.dataset.dcd) { const [gi, ii] = el.dataset.dcd.split(":").map(Number); d.optGroups[gi].items.forEach((x, k) => x.def = k === ii); }
  else if (el.dataset.dcu) { const [gi, ii] = el.dataset.dcu.split(":").map(Number), it = d.optGroups[gi].items[ii], u = (it.use && it.use[0]) || { pid: "", qty: 0 };
    if (el.dataset.f === "pid") u.pid = el.value; else u.qty = parseQty(el.value); it.use = u.pid ? [u] : []; }
});
document.addEventListener("input", e => {
  const el = e.target, d = S.dc; if (!d || S.view !== "drinkcfg") return;
  if (el.dataset.dcg) d.optGroups[+el.dataset.dcg].name = el.value;
  else if (el.dataset.dci) { const [gi, ii] = el.dataset.dci.split(":").map(Number), it = d.optGroups[gi].items[ii]; it[el.dataset.f] = el.dataset.f === "name" ? el.value : el.dataset.f === "price" ? parseMoney(el.value) : parseQty(el.value); }
});
ACT.dcKind = b => { S.dc.shopKind = b.dataset.v; dcRender(); };
ACT.dcGroupAdd = () => { S.dc.optGroups.push({ id: "", name: "", multi: false, items: [{ name: "", price: 0 }] }); dcRender(); };
ACT.dcGroupRm = b => { S.dc.optGroups.splice(+b.dataset.i, 1); dcRender(); };
ACT.dcItemAdd = b => { S.dc.optGroups[+b.dataset.i].items.push({ name: "", price: 0 }); dcRender(); };
ACT.dcItemRm = b => { const [gi, ii] = b.dataset.i.split(":").map(Number); S.dc.optGroups[gi].items.splice(ii, 1); dcRender(); };
ACT.dcSave = async () => {
  if (await run(() => api("POST", "/api/drink/settings", S.dc), "Đã lưu cài đặt quán đồ uống")) { S.dc = null; await refresh(true); renderShell(); }
};

/* ---------- gán tùy chọn cho món trong Thực đơn ---------- */
function pfOptsHtml(f) {
  const gs = S.settings.optGroups || [];
  if (!gs.length || f.ingredient) return "";
  const on = new Set(f.opts || []);
  return `<fieldset class="card stack" style="margin:0"><legend class="lbl" style="padding:0 6px">Tùy chọn khi gọi món (quán đồ uống)</legend>
    <div class="row" style="flex-wrap:wrap">${gs.map(g => `<label class="check"><input type="checkbox" data-in="pfo" data-g="${esc(g.id)}" ${on.has(g.id) ? "checked" : ""}> ${esc(g.name)} <span class="ps">(${esc(g.items.map(i => i.name).slice(0, 4).join(", "))}${g.items.length > 4 ? "…" : ""})</span></label>`).join("")}</div>
    <div class="ps">Size lớn cộng tiền và tăng định lượng công thức theo cài đặt ở mục Quán đồ uống.</div></fieldset>`;
}
ON_CHANGE.pfo = el => { const s = new Set(S.pf.opts || []); if (el.checked) s.add(el.dataset.g); else s.delete(el.dataset.g); S.pf.opts = (S.settings.optGroups || []).map(g => g.id).filter(id => s.has(id)); };
