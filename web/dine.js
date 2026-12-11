/* Digital FnB — sơ đồ bàn, gọi món, gửi bếp/bar, tách bill, thanh toán; cài đặt khu / bàn / trạm in */
"use strict";
S.dine = { areas: [], tables: [], bills: [], loaded: false };
S.dArea = store.get("dArea", ""); S.dBill = ""; S.dQ = ""; S.dGroup = ""; S.dTab = "menu"; S.dSig = "";
const dBillOf = id => String(id).startsWith("off:") ? offView(String(id).slice(4)) : S.dine.bills.find(b => b.id === id);
const dTableBill = tid => { if (S.offline && S.offT[tid] && offHas(S.offT[tid])) return offView(tid); return S.dine.bills.find(b => b.tableId === tid); };
const dTotal = b => Math.round((b.lines || []).reduce((a, l) => a + l.qty * l.price, 0));
const dUnsent = b => (b.lines || []).reduce((a, l) => a + Math.max(0, r3(l.qty - l.sent)), 0);
const dMins = t => Math.max(0, Math.floor((Date.now() - t) / 60000));
const dAgo = t => { const m = dMins(t); return m < 60 ? m + "p" : Math.floor(m / 60) + "g" + pad(m % 60); };
const stName = id => ((S.settings.stations || []).find(x => x.id === id) || {}).name || "";

async function dineLoad(force) {
  if (S.offline) {
    if (APP && !S.dine.loaded) { await offTLoad(); try { const c = await kvGet("dine:" + srvBase()); if (c && c.d) { S.dine = Object.assign(c.d, { loaded: true }); return true; } } catch (e) {} }
    return false;
  }
  const v = await api("GET", "/api/dine");
  if (APP) { try { kvSet("dine:" + srvBase(), { d: v, at: Date.now() }); } catch (e) {} }
  const sig = JSON.stringify(v);
  if (!force && sig === S.dSig) return false;
  S.dSig = sig; S.dine = Object.assign(v, { loaded: true });
  if (S.dBill && !dBillOf(S.dBill)) S.dBill = ""; // đơn đã đóng ở máy khác
  return true;
}
async function dineRefresh(force) {
  try { if (await dineLoad(force) && !sheetOpen()) { if (S.view === "dine") VIEWS.dine(true); else if (S.view === "kds") VIEWS.kds(true); else if (S.view === "resv") VIEWS.resv(true); } } catch (e) { if (!e.net) toast(e.message, true); }
}
setInterval(() => { if ((S.view === "dine" || S.view === "kds" || S.view === "resv") && S.me && !document.hidden && !sheetOpen()) dineRefresh(); }, 3000);

VIEWS.dine = function (soft) {
  if (S.offline && !APP) { $("#main").innerHTML = `<div class="page"><div class="card">Đang mất kết nối với máy chủ. Kết nối lại rồi thử.</div></div>`; return; }
  if (!S.dine.loaded) { $("#main").innerHTML = `<div class="page"><div class="muted">Đang tải…</div></div>`; dineRefresh(true); return; }
  if (S.dBill) return dOrder(soft); dMap();
  if (!soft) dineRefresh(true);
};

/* ---------- sơ đồ bàn ---------- */
function dMap() {
  const D = S.dine, areas = D.areas;
  if (S.dArea && !areas.some(a => a.id === S.dArea)) S.dArea = "";
  const tbl = D.tables.filter(t => !S.dArea || t.areaId === S.dArea);
  const take = D.bills.filter(b => !b.tableId).concat(S.offline ? Object.values(S.offT).filter(o => !o.tableId && offHas(o)).map(o => offView(o.key)) : []);
  const busy = D.tables.filter(t => dTableBill(t.id)).length;
  const now = Date.now();
  const rvOf = tid => (D.resvs || []).filter(r => r.tableId === tid && r.time > now - 3600000 && r.time < now + 3 * 3600000).sort((a, b) => a.time - b.time)[0];
  const tile = t => {
    const b = dTableBill(t.id), ar = areas.find(a => a.id === t.areaId), rv = !b && rvOf(t.id);
    const warn = b && (b.unprinted || []).length, qq = (S.qreqs || []).some(x => x.tableId === t.id);
    return `<button class="tbl ${b ? "busy" : ""} ${qq ? "qring" : ""}" data-act="dOpenTable" data-id="${esc(t.id)}"><b>${esc(t.name)}</b>
      ${b ? `<span class="num">${money(dTotal(b))}</span><span class="ps">${b.guests ? b.guests + " khách · " : ""}${dAgo(b.opened)}${dUnsent(b) ? ` · <b style="color:var(--amber)">${fq(dUnsent(b))} chưa gửi</b>` : ""}</span>${warn ? `<span class="pill red">Chưa in phiếu</span>` : ""}${qq ? `<span class="pill red">🔔 Khách gọi món</span>` : ""}`
        : rv ? `<span class="pill amber">Đặt ${hm(rv.time)}</span><span class="ps">${esc(rv.name)}${rv.guests ? " · " + rv.guests + " khách" : ""}</span>` : `<span class="ps">Trống${t.seats ? " · " + t.seats + " chỗ" : ""}</span>`}${!S.dArea && ar ? `<span class="ps" style="opacity:.6">${esc(ar.name)}</span>` : ""}</button>`;
  };
  $("#main").innerHTML = `<div class="page" style="max-width:none">
    <div class="row" style="margin-bottom:10px"><h1 style="margin:0" class="grow">Sơ đồ bàn <small class="muted" style="font-size:14px;font-weight:500">${busy}/${D.tables.length} bàn có khách</small></h1>
      ${S.settings.qrOn ? qrSpkBtn() : ""}${can("stock") ? `<button class="btn" data-act="dDaily">Món hôm nay</button>` : ""}<button class="btn pri" data-act="dTake">+ Đơn mang về</button></div>
    <div class="chips" style="margin-bottom:12px"><button class="chip" aria-pressed="${!S.dArea}" data-act="dArea" data-id="">Tất cả</button>${areas.map(a => `<button class="chip" aria-pressed="${S.dArea === a.id}" data-act="dArea" data-id="${esc(a.id)}">${esc(a.name)}<span class="c">${D.tables.filter(t => t.areaId === a.id && dTableBill(t.id)).length}/${D.tables.filter(t => t.areaId === a.id).length}</span></button>`).join("")}</div>
    ${take.length ? `<div class="lbl" style="margin:6px 0">Mang về</div><div class="tbls">${take.map(b => `<button class="tbl busy" data-act="dOpenBill" data-id="${esc(b.id)}"><b>${esc(b.code)}</b><span class="num">${money(dTotal(b))}</span><span class="ps">${dAgo(b.opened)}${dUnsent(b) ? " · " + fq(dUnsent(b)) + " chưa gửi" : ""}</span></button>`).join("")}</div>` : ""}
    ${tbl.length ? `<div class="tbls">${tbl.map(tile).join("")}</div>` : `<div class="card" style="text-align:center">Chưa có bàn nào. ${can("manage") ? `<button class="btn pri" data-act="go" data-v="dinecfg">Thiết lập khu & bàn</button>` : "Nhờ quản lý thiết lập khu và bàn."}</div>`}</div>`;
}
ACT.dArea = b => { S.dArea = b.dataset.id; store.set("dArea", S.dArea); dMap(); };
async function dOpen(tableId) {
  if (S.offline && APP) return offOpen(tableId);
  let b;
  try { b = await api("POST", "/api/bills/open", { tableId }); }
  catch (e) { if (APP && e.net) { setOffline(true); return offOpen(tableId); } toast(e.message, true); return; }
  await dineLoad(true); S.dBill = b.id; S.dTab = "menu"; S.dQ = ""; render();
}
ACT.dOpenTable = b => {
  const id = b.dataset.id, now = Date.now();
  const rv = !dTableBill(id) && (S.dine.resvs || []).filter(r => r.tableId === id && r.time > now - 3600000 && r.time < now + 3 * 3600000).sort((a, c) => a.time - c.time)[0];
  if (!rv) return dOpen(id);
  openSheet(`<div class="sheet-h"><h2>Bàn đã được đặt</h2><button class="x" data-act="close" aria-label="Đóng">×</button></div>
    <p style="margin:0"><b>${esc(rv.name)}</b>${rv.phone ? " · " + esc(rv.phone) : ""} · ${rv.guests || "?"} khách · ${hm(rv.time)}${rv.note ? "<br>" + esc(rv.note) : ""}</p>
    <div class="stack"><button class="btn pri" data-act="rvSeat" data-id="${esc(rv.id)}">Khách đã đến, mở bàn</button><button class="btn" data-act="dOpenForce" data-id="${esc(id)}">Mở bàn cho khách khác</button><button class="btn" data-act="close">Đóng</button></div>`);
};
ACT.dOpenForce = b => { closeSheet(); dOpen(b.dataset.id); };
ACT.dTake = () => dOpen("");
ACT.dOpenBill = b => { S.dBill = b.dataset.id; S.dTab = "menu"; render(); };
ACT.dBack = () => { S.dBill = ""; dineRefresh(true); render(); };

/* ---------- màn gọi món ---------- */
function textHit(p, q) { const n = vnLower(q); return vnLower(p.name).includes(n) || vnLower(p.alias || "").includes(n); }
function vnLower(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d"); }
function dOrder(soft) {
  const b = dBillOf(S.dBill); if (!b) { S.dBill = ""; return dMap(); }
  const keepQ = soft && document.activeElement && document.activeElement.id === "dQ";
  const groups = [...new Set([...S.products.values()].filter(p => !p.hidden && !p.ingredient && !dayOff(p)).map(p => p.group || "Khác"))].sort();
  const items = [...S.products.values()].filter(p => !p.hidden && !p.ingredient && !dayOff(p) && (!S.dGroup || (p.group || "Khác") === S.dGroup) && (!S.dQ.trim() || textHit(p, S.dQ) || prodMatch(p, S.dQ)));
  const un = b.lines.filter(l => l.qty - l.sent > 1e-9).length, tot = dTotal(b);
  const waitN = String(b.id).startsWith("off:") ? 0 : b.lines.filter(l => !l.station && !l.queued && l.sent >= l.qty && l.qty > 0 && (l.ready || 0) < l.sent).length;
  const lines = b.lines.map(l => `<div class="dl ${l.sent >= l.qty ? "sent" : ""}"><div class="grow" data-act="dLine" data-id="${esc(l.id)}"><b>${esc(l.name)}</b>${l.note ? `<div class="ps">→ ${esc(l.note)}</div>` : ""}
      <div class="ps">${money(l.price)}/${esc(l.unit || "")}${l.queued ? ` · <span style="color:var(--amber)">đã lưu, chờ có mạng để gửi bếp/bar</span>` : l.sent >= l.qty ? (l.station && l.ready >= l.sent ? ` · <b style="color:var(--green-text)">✓ ${esc(stName(l.station))} đã làm xong</b>` : (l.ready >= l.sent ? ` · <b style="color:var(--green-text)">✓ đã ra món</b>` : l.station ? ` · <span style="color:var(--green-text)">đã gửi ${esc(stName(l.station))}, đang làm</span>` : ` · <span style="color:var(--amber)">chờ ra món</span> <button class="btn sm pri" data-act="dReady" data-id="${esc(l.id)}">Ra món</button>`)) : l.sent > 0 ? ` · gửi ${fq(l.sent)}/${fq(l.qty)}` : l.station ? ` · <span style="color:var(--amber)">chưa gửi</span>` : ""}</div></div>
      <div class="qty"><button class="btn sm" data-act="dQty" data-id="${esc(l.id)}" data-d="-1" aria-label="Bớt">−</button><b class="num" data-act="dLine" data-id="${esc(l.id)}">${fq(l.qty)}</b><button class="btn sm" data-act="dQty" data-id="${esc(l.id)}" data-d="1" aria-label="Thêm">+</button></div>
      <div class="num r" style="width:84px">${fmt(l.qty * l.price)}</div></div>`).join("") || `<div class="muted" style="padding:20px;text-align:center">Chưa gọi món nào. Chạm món bên trái để thêm.</div>`;
  $("#main").innerHTML = `<div class="dine dtab-${S.dTab}">
    <section class="dmenu"><div class="shelf-top"><button class="btn" data-act="dBack">← Sơ đồ</button>${can("stock") ? `<button class="btn" data-act="dDaily">Món hôm nay</button>` : ""}<div class="search grow">${icon("search")}<input id="dQ" class="in" type="search" autocomplete="off" placeholder="Tìm món" value="${esc(S.dQ)}"></div></div>
      <div class="chips" style="margin:8px 0"><button class="chip" aria-pressed="${!S.dGroup}" data-act="dGroup" data-g="">Tất cả</button>${groups.map(g => `<button class="chip" aria-pressed="${S.dGroup === g}" data-act="dGroup" data-g="${esc(g)}">${esc(g)}</button>`).join("")}</div>
      <div class="dgrid">${items.map(p => `<button class="dm" data-act="dAdd" data-id="${esc(p.id)}"><b>${esc(p.name)}</b><span class="ps">${p.weighed && !p.daily ? "theo thời giá" : money(p.price)}${p.unit ? "/" + esc(p.unit) : ""}${p.daily && !p.noTrack ? ` · còn ${fq(p.stock)}` : ""}</span></button>`).join("") || '<div class="muted">Không có món phù hợp</div>'}</div></section>
    <aside class="dbill"><div class="dhead"><div class="grow"><b style="font-size:18px">${esc(b.tableName)}</b> <span class="ps">${esc(b.areaName || "")} · ${esc(b.code)} · ${dAgo(b.opened)}</span></div>
      <button class="btn sm" data-act="dGuests">${b.guests || 0} khách</button><button class="btn sm" data-act="dMore">⋯</button></div>
      ${(b.unprinted || []).length ? `<div class="warnbar">Phiếu ${(b.unprinted || []).map(stName).join(", ")} chưa in được. <button class="btn sm" data-act="dReprintAll">In lại</button></div>` : ""}
      ${waitN ? `<div class="warnbar" style="display:flex;align-items:center;gap:8px"><span class="grow">${waitN} món chờ ra</span><button class="btn sm pri" data-act="dReady" data-id="">Ra hết</button></div>` : ""}<div class="dlines">${lines}</div>
      <div class="dfoot"><div class="row"><span class="grow">Tạm tính</span><b class="num" style="font-size:20px">${money(tot)}</b></div>
        <div class="dacts"><button class="btn" data-act="dPre" ${tot ? "" : "disabled"}>${icon("print")}<span>Tạm tính</span></button>
        <button class="btn ${un ? "pri" : ""}" data-act="dSend" ${un ? "" : "disabled"}><span>Gửi bếp/bar${un ? `<small>${un} món mới</small>` : ""}</span></button>
        <button class="btn pri" data-act="dPay" ${tot ? "" : "disabled"}><span>Thanh toán</span></button></div></div></aside>
    <div class="dswitch"><button data-act="dTabSet" data-t="menu" aria-pressed="${S.dTab === "menu"}">Thực đơn</button><button data-act="dTabSet" data-t="bill" aria-pressed="${S.dTab === "bill"}">Đơn ${b.lines.length ? "(" + b.lines.length + ")" : ""} · ${money(tot)}</button></div></div>`;
  if (keepQ) { const e = $("#dQ"); e.focus(); e.setSelectionRange(e.value.length, e.value.length); }
}
document.addEventListener("input", e => { if (e.target.id === "dQ") { S.dQ = e.target.value; clearTimeout(dOrder._t); dOrder._t = setTimeout(() => { if (S.dBill) dOrder(true); }, 120); } });
ACT.dGroup = b => { S.dGroup = b.dataset.g; dOrder(); };
ACT.dTabSet = b => { S.dTab = b.dataset.t; dOrder(); };

async function dEdit(ops, extra) {
  if (String(S.dBill).startsWith("off:")) { try { offEdit(ops, extra); if (S.view === "dine") VIEWS.dine(true); return true; } catch (e) { toast(e.message, true); return false; } }
  let b;
  try { b = await api("POST", `/api/bills/${S.dBill}/edit`, Object.assign({ ops: ops || [] }, extra || {})); }
  catch (e) {
    if (APP && e.net) { const cur = dBillOf(S.dBill); setOffline(true); await offOpen(cur ? cur.tableId : ""); return dEdit(ops, extra); }
    toast(e.message, true); return null;
  }
  if (b) { await dineLoad(true); if (S.view === "dine") VIEWS.dine(true); }
  return b;
}
S.dy = { q: "", g: "", sel: {}, vals: {}, lib: false, add: false, hid: false };
function dyRow(p) { const v = S.dy.vals[p.id] || {}; return { p: v.p ?? (p.price ? fmt(p.price) : ""), q: v.q ?? "" }; }
function dDailySheet() {
  const all = [...S.products.values()].filter(p => p.daily && !p.hidden).sort((a, b) => a.name.localeCompare(b.name, "vi"));
  const on = all.filter(p => !dayOff(p)), rest = all.filter(p => dayOff(p) && !p.dayHide), hid = all.filter(p => dayOff(p) && p.dayHide);
  const D = S.dy, nsel = Object.keys(D.sel).filter(id => D.sel[id]).length;
  const onRow = p => `<div class="dyr" data-id="${esc(p.id)}"><div class="dyn"><b>${esc(p.name)}</b><span class="ps">còn ${fq(p.stock)} ${esc(p.unit || "")}</span></div>
    <input class="in sm num dy-p" inputmode="numeric" value="${fmt(p.price)}" aria-label="Giá"><input class="in sm num dy-q" inputmode="decimal" value="${fq(p.stock)}" aria-label="Số lượng">
    <button class="btn sm pri" data-act="dDailyOn" data-id="${esc(p.id)}">Lưu</button><button class="btn sm" data-act="dDailyOff" data-id="${esc(p.id)}">Ngừng</button></div>`;
  openSheet(`<div class="sheet-h"><h2>Món hôm nay</h2><button class="x" data-act="close" aria-label="Đóng">×</button></div>
    <div class="stack"><div class="ps">Món chỉ hiện trên màn hình gọi món và QR khi được bật. Hết số lượng là tự khóa, món tự tắt lúc 3 giờ sáng hôm sau.</div>
    <div class="lbl">Đang bán hôm nay (${on.length}) <span class="ps">· giá · số lượng</span></div>
    ${on.map(onRow).join("") || `<div class="muted" style="padding:4px 0">Chưa bật món nào hôm nay.</div>`}
    <button type="button" class="btn" data-act="dyTog" data-k="lib">${D.lib ? "▾" : "▸"} Thực đơn đặc sản (${rest.length} món)</button>
    <div id="dyLib" ${D.lib ? "" : "hidden"}></div>
    <button type="button" class="btn" data-act="dyTog" data-k="add">${D.add ? "▾" : "▸"} + Thêm món mới</button>
    <div id="dyAdd" class="card stack" style="margin:0" ${D.add ? "" : "hidden"}>
      <div class="grid2"><div class="field"><label>Tên món</label><input class="in dn-n" placeholder="vd Dê tái chanh"></div>
      <div class="field"><label>Đơn vị</label><input class="in dn-u" value="đĩa" list="dlUnit"></div></div>
      <div class="grid2"><div class="field"><label>Nhóm món</label><input class="in dn-g" list="dlDyGroup" placeholder="vd Món đặc biệt"><datalist id="dlDyGroup">${[...new Set([...S.products.values()].map(p => p.group).filter(Boolean))].map(g => `<option value="${esc(g)}">`).join("")}</datalist></div>
      <div class="field"><label>Chế biến ở</label><select class="in dn-s"><option value="">Không in</option>${(S.settings.stations || []).map(t => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join("")}</select></div></div>
      <div class="grid2"><div class="field"><label>Giá hôm nay (đ)</label><input class="in num dn-p" inputmode="numeric"></div>
      <div class="field"><label>Số lượng có hôm nay</label><input class="in num dn-q" inputmode="decimal"></div></div>
      <div class="row"><span class="grow"></span><button type="button" class="btn pri" data-act="dDailyAdd">Thêm và bán hôm nay</button></div></div>
    ${hid.length ? `<button type="button" class="btn ghost sm" data-act="dyTog" data-k="hid">${D.hid ? "▾" : "▸"} Món đã ẩn (${hid.length})</button><div ${D.hid ? "" : "hidden"} class="stack" style="gap:4px">${hid.map(p => `<div class="row"><span class="grow">${esc(p.name)}</span><button class="btn sm" data-act="dyHide" data-id="${esc(p.id)}" data-h="0">Hiện lại</button></div>`).join("")}</div>` : ""}
    </div>`, { wide: true });
  dyLibDraw();
}
function dyLibDraw() {
  const el = $("#dyLib"); if (!el) return;
  const D = S.dy, q = vnLower(D.q);
  const rest = [...S.products.values()].filter(p => p.daily && !p.hidden && dayOff(p) && !p.dayHide).sort((a, b) => a.name.localeCompare(b.name, "vi"));
  const groups = [...new Set(rest.map(p => p.group || "Khác"))].sort();
  const list = rest.filter(p => (!D.g || (p.group || "Khác") === D.g) && (!q || vnLower(p.name).includes(q)));
  const nsel = list.concat(rest.filter(p => !list.includes(p))).filter(p => D.sel[p.id]).length;
  el.innerHTML = `<div class="stack" style="gap:6px"><div class="search">${icon("search")}<input class="in" data-in="dyq" type="search" autocomplete="off" placeholder="Tìm món đặc sản" value="${esc(D.q)}"></div>
    ${groups.length > 1 ? `<div class="chips"><button class="chip" aria-pressed="${!D.g}" data-act="dyGroup" data-g="">Tất cả</button>${groups.map(g => `<button class="chip" aria-pressed="${D.g === g}" data-act="dyGroup" data-g="${esc(g)}">${esc(g)}</button>`).join("")}</div>` : ""}
    <div style="max-height:38vh;overflow:auto" class="stack">${list.map(p => { const sel = !!D.sel[p.id], v = dyRow(p);
      return `<div class="dyl" data-id="${esc(p.id)}"><div class="row"><label class="check grow"><input type="checkbox" data-in="dysel" data-id="${esc(p.id)}" ${sel ? "checked" : ""}> <b>${esc(p.name)}</b> <span class="ps">giá lần trước ${p.price ? fmt(p.price) : "chưa có"}</span></label><button class="btn sm ghost" data-act="dyHide" data-id="${esc(p.id)}" data-h="1" title="Ẩn khỏi danh mục">Ẩn</button></div>
      ${sel ? `<div class="grid2" style="margin:4px 0 6px 26px"><input class="in sm num" data-in="dyv" data-id="${esc(p.id)}" data-f="p" inputmode="numeric" placeholder="Giá hôm nay" value="${esc(v.p)}"><input class="in sm num" data-in="dyv" data-id="${esc(p.id)}" data-f="q" inputmode="decimal" placeholder="Số lượng" value="${esc(v.q)}"></div>` : ""}</div>`; }).join("") || `<div class="muted">${rest.length ? "Không có món phù hợp." : "Chưa có món đặc sản nào trong danh mục. Thêm món mới bên dưới."}</div>`}</div>
    <button class="btn pri" data-act="dyGo" ${nsel ? "" : "disabled"}>Bán hôm nay${nsel ? " (" + nsel + " món)" : ""}</button></div>`;
}
ON_INPUT.dyq = el => { S.dy.q = el.value; dyLibDraw(); const e = document.querySelector('[data-in="dyq"]'); if (e) { e.focus(); e.setSelectionRange(e.value.length, e.value.length); } };
ON_CHANGE.dysel = el => { S.dy.sel[el.dataset.id] = el.checked; dyLibDraw(); };
ON_INPUT.dyv = el => { const v = S.dy.vals[el.dataset.id] = S.dy.vals[el.dataset.id] || {}; v[el.dataset.f] = el.value; };
ACT.dyGroup = b => { S.dy.g = b.dataset.g; dyLibDraw(); };
ACT.dyTog = b => { S.dy[b.dataset.k] = !S.dy[b.dataset.k]; dDailySheet(); };
ACT.dyHide = async b => { const r = await run(() => api("POST", "/api/daily", { id: b.dataset.id, hide: b.dataset.h === "1" })); if (r) { await refresh(true); dDailySheet(); } };
ACT.dyGo = async () => {
  const ids = Object.keys(S.dy.sel).filter(id => S.dy.sel[id] && S.products.get(id)); let ok = 0;
  for (const id of ids) {
    const p = S.products.get(id), v = dyRow(p), price = parseMoney(v.p), qty = parseQty(v.q);
    if (!(price > 0) || !(qty > 0)) { toast(`Nhập giá và số lượng cho "${p.name}"`, true); break; }
    const r = await run(() => api("POST", "/api/daily", { id, on: true, price, qty })); if (!r) break;
    delete S.dy.sel[id]; delete S.dy.vals[id]; ok++;
  }
  if (ok) { toast(`Đã bật ${ok} món hôm nay`); await refresh(true); if (S.view === "dine") VIEWS.dine(true); }
  dDailySheet();
};
ACT.dDaily = () => dDailySheet();
async function dDailyDo(el, on) {
  const card = el.closest(".dyr"), id = el.dataset.id;
  const r = await run(() => api("POST", "/api/daily", { id, on, price: parseMoney(card.querySelector(".dy-p").value), qty: parseQty(card.querySelector(".dy-q").value) }), on ? "Đã bật món hôm nay" : "Đã ngừng bán");
  if (r) { await refresh(true); dDailySheet(); if (S.view === "dine") VIEWS.dine(true); }
}
ACT.dDailyAdd = async el => {
  const c = el.closest("#dyAdd"), v = k => c.querySelector(".dn-" + k).value.trim();
  if (!v("n")) return toast("Nhập tên món", true);
  const body = { name: v("n"), unit: v("u") || "đĩa", group: v("g"), station: v("s"), price: parseMoney(v("p")), cost: 0, units: [], items: [], daily: true };
  if (!body.price) return toast("Nhập giá bán hôm nay", true);
  if (!(parseQty(v("q")) > 0)) return toast("Nhập số lượng có hôm nay", true);
  const p = await run(() => api("POST", "/api/products", body));
  if (!p) return;
  const r = await run(() => api("POST", "/api/daily", { id: p.id, on: true, price: body.price, qty: parseQty(v("q")) }), "Đã thêm " + body.name + " vào món hôm nay");
  await refresh(true); dDailySheet(); if (S.view === "dine") VIEWS.dine(true);
};
ACT.dDailyOn = el => dDailyDo(el, true);
ACT.dDailyOff = el => dDailyDo(el, false);
ACT.dAdd = el => {
  const p = S.products.get(el.dataset.id); if (!p) return;
  if (p.weighed && !p.daily) return dWeighSheet(p);
  dEdit([{ op: "add", pid: p.id, qty: 1 }]);
};
function dWeighSheet(p) {
  openSheet(`<div class="sheet-h"><h2>${esc(p.name)}</h2><button class="x" data-act="close" aria-label="Đóng">×</button></div>
    <form id="dwForm" class="stack"><div class="grid2"><div class="field"><label for="dw-q">Số lượng (${esc(p.unit || "")})</label><input id="dw-q" class="in num" inputmode="decimal" value="1"></div>
    <div class="field"><label for="dw-p">Giá hôm nay (đ/${esc(p.unit || "")})</label><input id="dw-p" class="in num" inputmode="numeric" value="${p.price ? fmt(p.price) : ""}"></div></div>
    <div class="field"><label for="dw-n">Ghi chú cho bếp</label><input id="dw-n" class="in" placeholder="vd hấp sả, ít cay"></div>
    <div class="row"><span class="grow"></span><button type="button" class="btn" data-act="close">Hủy</button><button class="btn pri">Thêm vào đơn</button></div></form>`, { focus: "#dw-q" });
  $("#dwForm").onsubmit = async e => {
    e.preventDefault();
    const qty = parseQty($("#dw-q").value), price = parseMoney($("#dw-p").value);
    if (!(qty > 0)) return toast("Nhập số lượng", true); if (!(price > 0)) return toast("Nhập giá hôm nay", true);
    if (await dEdit([{ op: "add", pid: p.id, qty, price, note: $("#dw-n").value }])) closeSheet();
  };
}
ACT.dQty = el => {
  const b = dBillOf(S.dBill), l = b && b.lines.find(x => x.id === el.dataset.id); if (!l) return;
  const nq = r3(l.qty + (+el.dataset.d)); if (nq < 0) return;
  if (nq < l.sent) return dReasonSheet(l, nq);
  dEdit([{ op: "qty", line: l.id, qty: nq }]);
};
function dReasonSheet(l, nq) {
  openSheet(`<div class="sheet-h"><h2>Hủy / trả món</h2><button class="x" data-act="close" aria-label="Đóng">×</button></div>
    <p style="margin:0"><b>${esc(l.name)}</b> đã gửi xuống ${esc(stName(l.station) || "bếp/bar")}. Giảm từ ${fq(l.qty)} còn ${fq(nq)}; bếp sẽ nhận phiếu HỦY MÓN.</p>
    <form id="drForm" class="stack"><div class="chips">${["Khách đổi ý", "Món ra chậm", "Bếp hết món", "Làm sai món", "Khách trả lại"].map(t => `<button type="button" class="chip" data-act="dReasonPick" data-t="${t}">${t}</button>`).join("")}</div>
    <div class="field"><label for="dr-r">Lý do *</label><input id="dr-r" class="in" required></div>
    <div class="row"><span class="grow"></span><button type="button" class="btn" data-act="close">Không hủy</button><button class="btn danger">Hủy món</button></div></form>`, { focus: "#dr-r" });
  $("#drForm").onsubmit = async e => { e.preventDefault(); if (await dEdit([{ op: "qty", line: l.id, qty: nq, reason: $("#dr-r").value }])) closeSheet(); };
}
ACT.dReasonPick = b => { $("#dr-r").value = b.dataset.t; };
ACT.dLine = el => {
  const b = dBillOf(S.dBill), l = b && b.lines.find(x => x.id === el.dataset.id); if (!l) return;
  const p = S.products.get(l.pid), pr = (p && p.weighed) || canEditPrice();
  openSheet(`<div class="sheet-h"><h2>${esc(l.name)}</h2><button class="x" data-act="close" aria-label="Đóng">×</button></div>
    <form id="dlForm" class="stack"><div class="grid2"><div class="field"><label for="dl-q">Số lượng (${esc(l.unit || "")})</label><input id="dl-q" class="in num" inputmode="decimal" value="${fq(l.qty)}"></div>
    <div class="field"><label for="dl-p">Giá</label><input id="dl-p" class="in num" inputmode="numeric" value="${fmt(l.price)}" ${pr ? "" : "disabled"}></div></div>
    <div class="field"><label for="dl-n">Ghi chú cho bếp</label><input id="dl-n" class="in" value="${esc(l.note || "")}" ${l.sent ? "disabled" : ""} placeholder="vd không hành, ít đá"></div>
    ${l.sent ? `<div class="ps">Món đã gửi nên không sửa được ghi chú. Muốn đổi: giảm số lượng (kèm lý do) rồi gọi lại.</div>` : ""}
    <div class="row"><button type="button" class="btn danger" data-act="dLineDel" data-id="${esc(l.id)}">Xóa món</button><span class="grow"></span><button type="button" class="btn" data-act="close">Đóng</button><button class="btn pri">Lưu</button></div></form>`);
  $("#dlForm").onsubmit = async e => {
    e.preventDefault();
    const nq = parseQty($("#dl-q").value), np = parseMoney($("#dl-p").value), ops = [];
    if (nq < l.sent) { closeSheet(); return dReasonSheet(l, nq); }
    if (pr && np !== l.price) ops.push({ op: "price", line: l.id, price: np });
    if (!l.sent && $("#dl-n").value.trim() !== (l.note || "")) ops.push({ op: "note", line: l.id, note: $("#dl-n").value });
    if (nq !== l.qty) ops.push({ op: "qty", line: l.id, qty: nq });
    if (!ops.length || await dEdit(ops)) closeSheet();
  };
};
ACT.dLineDel = el => {
  const b = dBillOf(S.dBill), l = b && b.lines.find(x => x.id === el.dataset.id); if (!l) return;
  closeSheet(); if (l.sent > 0) return dReasonSheet(l, 0); dEdit([{ op: "qty", line: l.id, qty: 0 }]);
};
ACT.dReady = async el => {
  const b = dBillOf(S.dBill); if (!b || String(b.id).startsWith("off:")) return;
  const id = el.dataset.id;
  const ids = id ? [id] : b.lines.filter(l => !l.station && l.sent >= l.qty && l.qty > 0 && (l.ready || 0) < l.sent).map(l => l.id);
  if (!ids.length) return;
  const r = await run(() => api("POST", `/api/bills/${b.id}/ready`, { lines: ids }));
  if (r) { await dineLoad(true); VIEWS.dine(true); }
};
ACT.dSend = async () => {
  if (String(S.dBill).startsWith("off:")) return offSend();
  const b = await run(() => api("POST", `/api/bills/${S.dBill}/send`, {}), "Đã gửi xuống bếp/bar");
  if (b) { await dineLoad(true); VIEWS.dine(true); }
};
ACT.dReprintAll = async () => {
  const b = dBillOf(S.dBill); if (!b) return;
  for (const st of b.unprinted || []) await run(() => api("POST", `/api/bills/${b.id}/reprint`, { station: st }), "Đang in lại phiếu " + stName(st));
  setTimeout(() => dineRefresh(true), 4000);
};
ACT.dGuests = () => {
  const b = dBillOf(S.dBill);
  openSheet(`<div class="sheet-h"><h2>Số khách</h2><button class="x" data-act="close" aria-label="Đóng">×</button></div><form id="dgForm" class="stack"><input id="dg-n" class="in num" inputmode="numeric" value="${b.guests || ""}"><div class="row"><span class="grow"></span><button class="btn pri">Lưu</button></div></form>`, { focus: "#dg-n" });
  $("#dgForm").onsubmit = async e => { e.preventDefault(); if (await dEdit([], { guests: Math.max(0, Math.floor(parseQty($("#dg-n").value))) })) closeSheet(); };
};
ACT.dPre = () => {
  const b = dBillOf(S.dBill); if (!b) return;
  const st = S.settings;
  printHtml(`<div class="${st.paper === "58" ? "rc p58" : "rc"}"><div class="c shop">${esc(st.shopName || "")}</div><div class="c big">TẠM TÍNH</div><div class="c big">${esc(b.tableName)}</div><div class="c">${esc(b.code)} · ${dt(Date.now())}</div><hr>
    <table>${b.lines.map(l => `<tr><td colspan="3">${esc(l.name)}</td></tr><tr><td>${fq(l.qty)} ${esc(l.unit || "")} x ${fmt(l.price)}</td><td></td><td class="r">${fmt(l.qty * l.price)}</td></tr>`).join("")}</table><hr>
    <table><tr><td class="big">TỔNG</td><td class="r big">${fmt(dTotal(b))}</td></tr></table><hr><div class="c">Phiếu tạm tính, chưa phải hóa đơn</div></div>`);
};

/* ---------- chuyển / gộp / hủy ---------- */
ACT.dMore = () => {
  const b = dBillOf(S.dBill);
  openSheet(`<div class="sheet-h"><h2>${esc(b.tableName)}</h2><button class="x" data-act="close" aria-label="Đóng">×</button></div><div class="stack">
    ${b.tableId && !b._off ? `<button class="btn" data-act="dMove">Chuyển / gộp sang bàn khác</button>` : ""}
    <button class="btn" data-act="dNote">Ghi chú đơn${b.note ? ": " + esc(b.note) : ""}</button>
    <button class="btn" data-act="dCust">Khách hàng${b.custId && S.customers.get(b.custId) ? ": " + esc(S.customers.get(b.custId).name) : ""}</button>
    ${b._off ? "" : (S.settings.stations || []).filter(t => b.lines.some(l => l.station === t.id && l.sent)).map(t => `<button class="btn" data-act="dReprint" data-st="${esc(t.id)}">${icon("print")} In lại phiếu ${esc(t.name)}</button>`).join("")}
    <details><summary class="btn">Lịch sử đơn</summary><div class="ps" style="padding:8px">${(b.log || []).slice().reverse().map(x => `${new Date(x.time).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })} · ${esc(x.staff)}: ${esc(x.text)}`).join("<br>")}</div></details>
    ${b._off ? `<div class="ps">Đang ngoại tuyến: chuyển bàn, in lại phiếu, hủy đơn cần có mạng.</div>` : `<button class="btn danger" data-act="dCancel">Hủy đơn</button>`}</div>`);
};
ACT.dReprint = async el => { closeSheet(); await run(() => api("POST", `/api/bills/${S.dBill}/reprint`, { station: el.dataset.st }), "Đang in lại phiếu"); };
ACT.dNote = () => {
  const b = dBillOf(S.dBill);
  openSheet(`<div class="sheet-h"><h2>Ghi chú đơn</h2><button class="x" data-act="close" aria-label="Đóng">×</button></div><form id="dnForm" class="stack"><input id="dn-t" class="in" value="${esc(b.note || "")}"><div class="row"><span class="grow"></span><button class="btn pri">Lưu</button></div></form>`, { focus: "#dn-t" });
  $("#dnForm").onsubmit = async e => { e.preventDefault(); if (await dEdit([], { note: $("#dn-t").value })) closeSheet(); };
};
ACT.dCust = () => {
  const b = dBillOf(S.dBill), cs = [...S.customers.values()].sort((a, c) => a.name.localeCompare(c.name, "vi"));
  openSheet(`<div class="sheet-h"><h2>Khách hàng</h2><button class="x" data-act="close" aria-label="Đóng">×</button></div><form id="dcForm" class="stack"><select id="dc-c" class="in"><option value="">Khách lẻ</option>${cs.map(c => `<option value="${esc(c.id)}" ${b.custId === c.id ? "selected" : ""}>${esc(c.name)}${c.phone ? " · " + esc(c.phone) : ""}</option>`).join("")}</select><div class="row"><span class="grow"></span><button class="btn pri">Lưu</button></div></form>`);
  $("#dcForm").onsubmit = async e => { e.preventDefault(); if (await dEdit([], { custId: $("#dc-c").value })) closeSheet(); };
};
ACT.dMove = () => {
  const b = dBillOf(S.dBill), D = S.dine;
  openSheet(`<div class="sheet-h"><h2>Chuyển ${esc(b.tableName)} sang…</h2><button class="x" data-act="close" aria-label="Đóng">×</button></div>
    <div class="ps" style="margin-bottom:8px">Bàn đang có khách sẽ được gộp đơn.</div>
    ${D.areas.map(a => `<div class="lbl">${esc(a.name)}</div><div class="tbls">${D.tables.filter(t => t.areaId === a.id && t.id !== b.tableId).map(t => { const o = dTableBill(t.id); return `<button class="tbl ${o ? "busy" : ""}" data-act="dMoveTo" data-id="${esc(t.id)}"><b>${esc(t.name)}</b><span class="ps">${o ? "Gộp · " + money(dTotal(o)) : "Trống"}</span></button>`; }).join("")}</div>`).join("")}`, { wide: true });
};
ACT.dMoveTo = async el => {
  const b = await run(() => api("POST", `/api/bills/${S.dBill}/move`, { tableId: el.dataset.id }), "Đã chuyển bàn");
  if (b) { closeSheet(); await dineLoad(true); S.dBill = b.id; render(); }
};
ACT.dCancel = () => {
  const b = dBillOf(S.dBill), sent = b.lines.some(l => l.sent > 0);
  openSheet(`<div class="sheet-h"><h2>Hủy đơn ${esc(b.tableName)}</h2><button class="x" data-act="close" aria-label="Đóng">×</button></div>
    <form id="dcnForm" class="stack"><p style="margin:0">${sent ? "Đơn đã có món gửi xuống bếp/bar, bếp sẽ nhận phiếu hủy. Chỉ quản lý được hủy cả đơn." : "Đơn chưa gửi món nào, hủy là xóa luôn."}</p>
    <div class="field"><label for="dcn-r">Lý do ${sent ? "*" : ""}</label><input id="dcn-r" class="in" ${sent ? "required" : ""}></div>
    <div class="row"><span class="grow"></span><button type="button" class="btn" data-act="close">Không</button><button class="btn danger">Hủy đơn</button></div></form>`, { focus: "#dcn-r" });
  $("#dcnForm").onsubmit = async e => { e.preventDefault(); const r = await run(() => api("POST", `/api/bills/${S.dBill}/cancel`, { reason: $("#dcn-r").value }), "Đã hủy đơn"); if (r) { closeSheet(); S.dBill = ""; await dineLoad(true); render(); } };
};

/* ---------- thanh toán / tách bill ---------- */
S.dPay = null;
ACT.dPay = () => {
  const b = dBillOf(S.dBill); if (!b) return;
  S.dPay = { cid: uid(), sel: Object.fromEntries(b.lines.map(l => [l.id, l.qty])), method: "cash", given: "", bank: "", disc: "", cust: b.custId || "" };
  dPaySheet();
};
function dPayCalc() {
  const b = dBillOf(S.dBill), P = S.dPay;
  const sub = Math.round(b.lines.reduce((a, l) => a + (P.sel[l.id] || 0) * l.price, 0));
  const disc = Math.min(parseMoney(P.disc), sub), total = sub - disc;
  return { sub, disc, total, all: b.lines.every(l => (P.sel[l.id] || 0) === l.qty) };
}
/* Mã QR chuyển khoản cho khách quét. Có cổng thanh toán (SePay/payOS): mã gắn nội dung riêng, tiền về là máy tự nhận biết
   và (nếu bật "Tiền về là tự hoàn tất hóa đơn") tự thu, đóng bill, in hóa đơn. Không có cổng: mã VietQR tĩnh, thu tay. */
function dpAmount() { const P = S.dPay, c = dPayCalc(); return P.method === "bank" ? c.total : P.method === "mix" ? parseMoney(P.bank) : 0; }
async function dpEnsurePay() {
  const P = S.dPay; if (!P || P.payBusy) return; P.payBusy = true;
  const a = dpAmount(), bid = S.dBill;
  try {
    const r = await api("POST", "/api/pay/start", { amount: a });
    if (S.dPay === P && S.dBill === bid && dpAmount() === r.amount) P.pay = { code: r.code, amount: r.amount, qr: r.qr || "", provider: r.provider, status: "pending" };
  } catch (e) { toast(e.message, true); P.pay = { amount: a, status: "error" }; }
  finally { P.payBusy = false; if (S.dPay === P && document.getElementById("dpQR")) dPaySheet(); }
}
function dpQrHtml() {
  const b = dBillOf(S.dBill), P = S.dPay, c = dPayCalc(), st = S.settings;
  if (P.method !== "bank" && P.method !== "mix") return "";
  const a = dpAmount();
  if (!st.payProvider && (!st.acct || !st.bankBin)) return `<div class="ps" id="dpQR">Chưa khai ngân hàng và số tài khoản ở Cài đặt nên chưa có mã QR. Vẫn ghi nhận được.</div>`;
  if (!(a > 0) || a > c.total) return `<div class="ps" id="dpQR">${P.method === "mix" ? "Nhập phần chuyển khoản để hiện mã QR." : ""}</div>`;
  let qr, status;
  if (st.payProvider) {
    const p = P.pay;
    if (!p || p.amount !== a || p.status === "expired" || (p.status === "error" && p.amount !== a)) { dpEnsurePay(); return `<div class="ps" id="dpQR">Đang tạo mã QR cho ${money(a)}…</div>`; }
    if (p.status === "error") return `<div class="ps" id="dpQR" style="color:var(--red)">Không tạo được mã QR, kiểm tra cổng thanh toán ở Cài đặt.</div>`;
    qr = p.provider === "payos" ? p.qr : vietqr(a, p.code);
    status = p.status === "paid" ? `<div class="change" style="width:100%"><span>Đã nhận ${money(p.amount)}</span><span>✓</span></div>` : `<div class="ps"><span class="pill amber">Đang chờ tiền về…</span> nội dung <b class="num">${esc(p.code)}</b></div>`;
  } else {
    qr = vietqr(a, b.tableName);
    status = `<div class="ps" style="text-align:center">Số tiền và nội dung đã điền sẵn. Chỉ bấm Thu khi tiền đã về tài khoản.</div>`;
  }
  return `<div id="dpQR" style="display:grid;place-items:center;gap:6px"><div style="width:240px;background:#fff;padding:8px;border-radius:10px">${qrSvg(qr)}</div><b class="num" style="font-size:20px">${money(a)}</b><div class="ps" style="text-align:center">${esc(st.bankName || "")} · ${esc(st.acct || "")} · ${esc(st.holder || "")}</div>${status}</div>`;
}
setInterval(async () => {
  const P = S.dPay;
  if (!S.me || S.view !== "dine" || !S.dBill || !P || !P.pay || P.pay.status !== "pending" || P.pay.amount !== dpAmount() || !document.getElementById("dpQR") || P.going) return;
  try {
    const r = await api("GET", "/api/pay/status?code=" + encodeURIComponent(P.pay.code));
    if (S.dPay !== P || r.status === P.pay.status) return;
    P.pay.status = r.status;
    if (r.status === "paid") {
      toast(`Đã nhận ${money(r.amount)} chuyển khoản`); ding();
      if (S.settings.autoBankDone && P.method === "bank") { P.going = true; dPaySheet(); return ACT.dPayGo(); }
    }
    dPaySheet();
  } catch (e) {}
}, 3000);
function dPaySheet() {
  const b = dBillOf(S.dBill), P = S.dPay, c = dPayCalc();
  const cs = [...S.customers.values()].sort((a, d) => a.name.localeCompare(d.name, "vi"));
  const given = parseMoney(P.given), bank = parseMoney(P.bank);
  const need = P.method === "mix" ? Math.max(0, c.total - bank) : c.total;
  openSheet(`<div class="sheet-h"><h2>Thanh toán ${esc(b.tableName)}</h2><button class="x" data-act="close" aria-label="Đóng">×</button></div>
    <div class="stack"><div class="row"><b class="grow">Chọn món thanh toán đợt này</b><button class="btn sm" data-act="dPayAll">${c.all ? "Bỏ chọn hết" : "Chọn hết"}</button></div>
    <div class="dpl">${b.lines.map(l => { const q = P.sel[l.id] || 0; return `<div class="row"><label class="check grow"><input type="checkbox" data-in="dpc" data-id="${esc(l.id)}" ${q > 0 ? "checked" : ""}> ${esc(l.name)} <span class="ps">${money(l.price)}</span></label>
      <div class="qty"><button class="btn sm" data-act="dPayQ" data-id="${esc(l.id)}" data-d="-1">−</button><b class="num" style="min-width:34px;text-align:center">${fq(q)}/${fq(l.qty)}</b><button class="btn sm" data-act="dPayQ" data-id="${esc(l.id)}" data-d="1">+</button></div><span class="num r" style="width:84px">${fmt(q * l.price)}</span></div>`; }).join("")}</div>
    <div class="grid2"><div class="field"><label for="dp-disc">Giảm giá (đ)</label><input id="dp-disc" class="in num" inputmode="numeric" data-in="dpf" data-f="disc" value="${esc(P.disc)}"></div>
    <div class="field"><label>Phải thu</label><div class="num" style="font-size:26px;font-weight:700">${money(c.total)}</div></div></div>
    <div class="chips">${[["cash", "Tiền mặt"], ["bank", "Chuyển khoản"], ["mix", "Tiền mặt + CK"], ["debt", "Ghi nợ"]].map(([k, t]) => `<button class="chip" aria-pressed="${P.method === k}" data-act="dPayM" data-m="${k}">${t}</button>`).join("")}</div>
    ${P.method === "mix" ? `<div class="field"><label for="dp-bank">Phần chuyển khoản (đ)</label><input id="dp-bank" class="in num" inputmode="numeric" data-in="dpf" data-f="bank" value="${esc(P.bank)}"></div>` : ""}
    ${P.method === "cash" || P.method === "mix" ? `<div class="field"><label for="dp-given">Khách đưa tiền mặt (đ) — cần ${money(need)}</label><input id="dp-given" class="in num" inputmode="numeric" data-in="dpf" data-f="given" value="${esc(P.given)}" placeholder="${fmt(need)}"><div class="ps" id="dpChange">${given > need ? "Thối lại " + money(given - need) : ""}</div></div>` : ""}
    ${dpQrHtml()}
    ${P.method === "debt" || P.cust ? `<div class="field"><label for="dp-cust">Khách hàng${P.method === "debt" ? " *" : ""}</label><select id="dp-cust" class="in" data-in="dpf" data-f="cust"><option value="">Khách lẻ</option>${cs.map(x => `<option value="${esc(x.id)}" ${P.cust === x.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></div>` : `<button class="btn sm" data-act="dPayCust">+ Gắn khách hàng</button>`}
    <div class="row"><span class="grow"></span><button class="btn" data-act="close">Đóng</button><button class="btn pri" data-act="dPayGo" ${c.total > 0 ? "" : "disabled"}>${c.all ? "Thu " : "Tách bill, thu "}${money(c.total)}</button></div></div>`, { wide: true });
}
ON_INPUT.dpf = el => { S.dPay[el.dataset.f] = el.value; if (el.dataset.f === "given" || el.dataset.f === "bank") { const c = dPayCalc(), need = S.dPay.method === "mix" ? Math.max(0, c.total - parseMoney(S.dPay.bank)) : c.total, g = parseMoney(S.dPay.given); const e = $("#dpChange"); if (e) e.textContent = g > need ? "Thối lại " + money(g - need) : ""; }
  if (el.dataset.f === "bank") { const P = S.dPay; clearTimeout(P.qt); P.qt = setTimeout(() => { const q = $("#dpQR"); if (q && S.dPay === P) q.outerHTML = dpQrHtml() || `<div id="dpQR"></div>`; }, 500); } };
ON_CHANGE.dpf = el => { if (el.dataset.f === "disc") { S.dPay.disc = el.value; dPaySheet(); } };
ON_CHANGE.dpc = el => { const b = dBillOf(S.dBill), l = b.lines.find(x => x.id === el.dataset.id); S.dPay.sel[l.id] = el.checked ? l.qty : 0; dPaySheet(); };
ACT.dPayQ = el => { const b = dBillOf(S.dBill), l = b.lines.find(x => x.id === el.dataset.id); S.dPay.sel[l.id] = Math.min(l.qty, Math.max(0, r3((S.dPay.sel[l.id] || 0) + (+el.dataset.d)))); dPaySheet(); };
ACT.dPayAll = () => { const b = dBillOf(S.dBill), all = dPayCalc().all; b.lines.forEach(l => S.dPay.sel[l.id] = all ? 0 : l.qty); dPaySheet(); };
ACT.dPayM = el => { S.dPay.method = el.dataset.m; if (el.dataset.m === "debt" && !S.dPay.cust) S.dPay.cust = ""; dPaySheet(); };
ACT.dPayCust = () => { S.dPay.cust = S.dPay.cust || ""; S.dPay.showCust = true; const b = dBillOf(S.dBill); S.dPay.cust = b.custId || "_"; dPaySheet(); };
ACT.dPayGo = async () => {
  const b = dBillOf(S.dBill), P = S.dPay, c = dPayCalc();
  const lines = b.lines.filter(l => (P.sel[l.id] || 0) > 0).map(l => ({ line: l.id, qty: P.sel[l.id] }));
  if (!lines.length) return toast("Chưa chọn món nào", true);
  const cust = P.cust === "_" ? "" : P.cust;
  if (b._off && !c.all) return toast("Đang ngoại tuyến: tách bill cần có mạng. Hãy thu cả bàn hoặc đợi có mạng", true);
  if (P.method === "debt" && !cust) return toast("Chọn khách hàng để ghi nợ", true);
  const need = P.method === "mix" ? c.total - parseMoney(P.bank) : c.total;
  if (P.method === "mix" && (parseMoney(P.bank) <= 0 || parseMoney(P.bank) > c.total)) return toast("Nhập phần chuyển khoản nhỏ hơn tổng", true);
  const body = { cid: P.cid, lines: c.all ? [] : lines, disc: c.disc, method: P.method, given: P.method === "cash" || P.method === "mix" ? (parseMoney(P.given) || need) : 0, bankPart: P.method === "mix" ? parseMoney(P.bank) : 0, custId: cust };
  if (b._off) return offPay(b, body);
  const r = await run(() => api("POST", `/api/bills/${b.id}/pay`, body));
  if (!r) return;
  closeSheet(); S.lastSale = r.invoice; await dineLoad(true);
  if (r.bill.status !== "open") S.dBill = "";
  toast("Đã thu " + money(r.invoice.total) + (r.bill.status === "open" ? " · còn " + money(dTotal(r.bill)) : ""));
  try { printHtml(receiptHtml(r.invoice)); } catch (e) {}
  render();
};

/* ---------- cài đặt khu, bàn, trạm in ---------- */
VIEWS.dinecfg = async function () {
  $("#main").innerHTML = `<div class="page"><h1>Khu, bàn & trạm in</h1><div id="dcfg" class="stack"><div class="muted">Đang tải…</div></div></div>`;
  try { await dineLoad(true); } catch (e) { return toast(e.message, true); }
  const D = S.dine, st = S.settings.stations || [];
  $("#dcfg").innerHTML = `<div class="card stack"><div class="row"><h2 class="grow" style="margin:0">Khu / tầng</h2><button class="btn sm pri" data-act="dcArea">+ Thêm khu</button></div>
    ${D.areas.map(a => { const ts = D.tables.filter(t => t.areaId === a.id); return `<div class="card stack" style="margin:0"><div class="row"><b class="grow">${esc(a.name)} <span class="ps">${ts.length} bàn</span></b><button class="btn sm" data-act="dcArea" data-id="${esc(a.id)}">Đổi tên</button><button class="btn sm" data-act="dcBulk" data-id="${esc(a.id)}">+ Thêm nhiều bàn</button><button class="btn sm danger" data-act="dcAreaDel" data-id="${esc(a.id)}" data-confirm="Bấm lần nữa để xóa">Xóa khu</button></div>
      <div class="chips" style="flex-wrap:wrap">${ts.map(t => `<span class="chip">${esc(t.name)}${t.seats ? `<span class="c">${t.seats}</span>` : ""} <button class="x" style="width:auto;padding:0 4px" data-act="dcTbl" data-id="${esc(t.id)}" aria-label="Sửa">✎</button><button class="x" style="width:auto;padding:0 4px" data-act="dcTblDel" data-id="${esc(t.id)}" aria-label="Xóa">×</button></span>`).join("") || '<span class="ps">Chưa có bàn</span>'}</div></div>`; }).join("") || '<div class="ps">Thêm khu đầu tiên, ví dụ "Tầng 1", "Sân vườn", "Phòng VIP".</div>'}</div>
    <div class="card stack"><h2 style="margin:0">Trạm chế biến & máy in phiếu</h2><div class="ps">Mỗi món chọn một trạm (trong form Hàng hóa). Khi gửi món, phiếu tự in ra máy in của trạm đó. Không chọn máy in thì trạm không in.</div>
      <div id="stList" class="stack">${st.map((t, i) => dcStRow(t, i)).join("")}</div>
      <div class="row"><button class="btn sm" data-act="dcStAdd">+ Thêm trạm (vd Quầy bia, Nướng)</button><span class="grow"></span></div>
      <label class="check"><input type="checkbox" id="dc-auto" ${S.settings.autoSend ? "checked" : ""}> Tự gửi món xuống bếp/bar ngay khi gọi (không cần bấm Gửi)</label>
      <div class="row"><span class="grow"></span><button class="btn pri" data-act="dcStSave">Lưu trạm in</button></div></div>`;
  $("#dcfg").insertAdjacentHTML("beforeend", await qrCfgHtml());
  const r = await api("GET", "/api/printers").catch(() => null);
  window._prn = r && r.supported ? r.printers : null;
  document.querySelectorAll("#stList select[data-f=printer]").forEach(sel => { const cur = sel.dataset.cur; sel.innerHTML = dcPrnOpts(cur); });
};
const dcPrnOpts = cur => `<option value="">Không in</option>` + (window._prn || []).map(n => `<option value="${esc(n)}" ${n === cur ? "selected" : ""}>${esc(n)}</option>`).join("") + (cur && !(window._prn || []).includes(cur) ? `<option value="${esc(cur)}" selected>${esc(cur)}</option>` : "");
const dcStRow = (t, i) => `<div class="grid3" style="grid-template-columns:1fr 1.4fr 90px 30px;align-items:end" data-st="${esc(t.id || "")}"><div class="field"><label>Tên trạm</label><input class="in sm" data-f="name" value="${esc(t.name)}"></div>
  <div class="field"><label>Máy in</label><select class="in sm" data-f="printer" data-cur="${esc(t.printer || "")}">${dcPrnOpts(t.printer || "")}</select></div>
  <div class="field"><label>Khổ</label><select class="in sm" data-f="paper"><option value="80" ${t.paper !== "58" ? "selected" : ""}>80mm</option><option value="58" ${t.paper === "58" ? "selected" : ""}>58mm</option></select></div>
  <button class="x" data-act="dcStDel" aria-label="Bỏ">×</button></div>`;
const dcStRead = () => [...document.querySelectorAll("#stList [data-st]")].map(r => ({ id: r.dataset.st, name: r.querySelector("[data-f=name]").value, printer: r.querySelector("[data-f=printer]").value, paper: r.querySelector("[data-f=paper]").value }));
ACT.dcStAdd = () => { $("#stList").insertAdjacentHTML("beforeend", dcStRow({ id: "", name: "", paper: "80" })); };
ACT.dcStDel = el => el.closest("[data-st]").remove();
ACT.dcStSave = async () => {
  if (await run(() => api("POST", "/api/stations", { stations: dcStRead(), autoSend: $("#dc-auto").checked }), "Đã lưu trạm in")) await refresh(true);
};
ACT.dcArea = el => {
  const a = el.dataset.id && S.dine.areas.find(x => x.id === el.dataset.id);
  openSheet(`<div class="sheet-h"><h2>${a ? "Đổi tên khu" : "Khu mới"}</h2><button class="x" data-act="close" aria-label="Đóng">×</button></div><form id="daForm" class="stack"><input id="da-n" class="in" required placeholder="vd Tầng 1, Sân vườn" value="${esc(a ? a.name : "")}"><div class="row"><span class="grow"></span><button class="btn pri">Lưu</button></div></form>`, { focus: "#da-n" });
  $("#daForm").onsubmit = async e => { e.preventDefault(); if (await run(() => api("POST", "/api/areas", { id: a ? a.id : "", name: $("#da-n").value, order: a ? a.order : S.dine.areas.length + 1 }))) { closeSheet(); VIEWS.dinecfg(); } };
};
ACT.dcAreaDel = async el => { if (await run(() => api("DELETE", "/api/areas/" + el.dataset.id), "Đã xóa khu")) VIEWS.dinecfg(); };
ACT.dcBulk = el => {
  openSheet(`<div class="sheet-h"><h2>Thêm nhiều bàn</h2><button class="x" data-act="close" aria-label="Đóng">×</button></div><form id="dbForm" class="stack"><div class="grid2"><div class="field"><label>Tiền tố</label><input id="db-p" class="in" value="Bàn"></div><div class="field"><label>Bắt đầu từ số</label><input id="db-f" class="in num" inputmode="numeric" value="1"></div><div class="field"><label>Số lượng bàn</label><input id="db-c" class="in num" inputmode="numeric" value="10"></div><div class="field"><label>Số chỗ mỗi bàn</label><input id="db-s" class="in num" inputmode="numeric" value="4"></div></div><div class="row"><span class="grow"></span><button class="btn pri">Tạo bàn</button></div></form>`);
  $("#dbForm").onsubmit = async e => { e.preventDefault(); if (await run(() => api("POST", "/api/tables/bulk", { areaId: el.dataset.id, prefix: $("#db-p").value, from: +$("#db-f").value, count: +$("#db-c").value, seats: +$("#db-s").value }), "Đã tạo bàn")) { closeSheet(); VIEWS.dinecfg(); } };
};
ACT.dcTbl = el => {
  const t = S.dine.tables.find(x => x.id === el.dataset.id); if (!t) return;
  openSheet(`<div class="sheet-h"><h2>Sửa bàn</h2><button class="x" data-act="close" aria-label="Đóng">×</button></div><form id="dtForm" class="stack"><div class="grid2"><div class="field"><label>Tên bàn</label><input id="dt-n" class="in" required value="${esc(t.name)}"></div><div class="field"><label>Số chỗ</label><input id="dt-s" class="in num" inputmode="numeric" value="${t.seats || ""}"></div></div>
    <div class="field"><label>Khu</label><select id="dt-a" class="in">${S.dine.areas.map(a => `<option value="${esc(a.id)}" ${a.id === t.areaId ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</select></div><div class="row"><span class="grow"></span><button class="btn pri">Lưu</button></div></form>`);
  $("#dtForm").onsubmit = async e => { e.preventDefault(); if (await run(() => api("POST", "/api/tables", Object.assign({}, t, { name: $("#dt-n").value, seats: +$("#dt-s").value || 0, areaId: $("#dt-a").value })))) { closeSheet(); VIEWS.dinecfg(); } };
};
ACT.dcTblDel = async el => { if (await run(() => api("DELETE", "/api/tables/" + el.dataset.id), "Đã xóa bàn")) VIEWS.dinecfg(); };

/* ---------- màn hình bếp / bar ---------- */
S.kStation = store.get("kStation", ""); S.kPrev = -1;
function kBeep() { try { const c = new (window.AudioContext || window.webkitAudioContext)(), o = c.createOscillator(), g = c.createGain(); o.connect(g); g.connect(c.destination); o.frequency.value = 880; g.gain.value = 0.15; o.start(); o.stop(c.currentTime + 0.25); } catch (e) {} }
VIEWS.kds = function (soft) {
  if (S.offline) { $("#main").innerHTML = `<div class="page"><div class="card">Đang mất kết nối với máy chủ.</div></div>`; return; }
  if (!S.dine.loaded) { $("#main").innerHTML = `<div class="page"><div class="muted">Đang tải…</div></div>`; dineRefresh(true); return; }
  const sts = S.settings.stations || [];
  const now = Date.now();
  const tickets = [];
  for (const b of S.dine.bills) {
    const ls = b.lines.filter(l => l.station && l.sent - (l.ready || 0) > 1e-9 && (!S.kStation || l.station === S.kStation));
    if (ls.length) tickets.push({ b, ls, t: Math.min(...ls.map(l => l.sentAt || b.opened)) });
  }
  tickets.sort((a, c) => a.t - c.t);
  const pend = tickets.reduce((a, t) => a + t.ls.length, 0);
  if (soft && S.kPrev >= 0 && pend > S.kPrev) kBeep();
  S.kPrev = pend;
  const cnt = id => S.dine.bills.reduce((a, b) => a + b.lines.filter(l => l.station === id && l.sent - (l.ready || 0) > 1e-9).length, 0);
  $("#main").innerHTML = `<div class="page" style="max-width:none">
    <div class="row" style="margin-bottom:10px"><h1 style="margin:0" class="grow">Bếp / Bar <small class="muted" style="font-size:14px;font-weight:500">${pend} món đang chờ</small></h1></div>
    <div class="chips" style="margin-bottom:12px"><button class="chip" aria-pressed="${!S.kStation}" data-act="kStation" data-id="">Tất cả<span class="c">${sts.reduce((a, t) => a + cnt(t.id), 0)}</span></button>${sts.map(t => `<button class="chip" aria-pressed="${S.kStation === t.id}" data-act="kStation" data-id="${esc(t.id)}">${esc(t.name)}<span class="c">${cnt(t.id)}</span></button>`).join("")}</div>
    ${tickets.length ? `<div class="ktix">${tickets.map(({ b, ls, t }) => { const m = Math.floor((now - t) / 60000), cls = m >= 25 ? "late" : m >= 15 ? "warn" : "";
      return `<div class="kt ${cls}"><div class="row"><b class="grow" style="font-size:18px">${esc(b.tableName)}</b><span class="pill ${m >= 25 ? "red" : m >= 15 ? "amber" : "green"}">${m} phút</span></div>
        <div class="ps">${esc(b.areaName || "")}${b.guests ? " · " + b.guests + " khách" : ""} · ${esc(b.code)}</div>
        ${ls.map(l => `<div class="kl"><div class="grow"><b>${fq(l.sent - (l.ready || 0))} × ${esc(l.name)}</b>${l.note ? `<div class="ps" style="color:var(--amber)">→ ${esc(l.note)}</div>` : ""}${S.kStation ? "" : `<div class="ps">${esc(stName(l.station))}</div>`}</div><button class="btn sm pri" data-act="kDone" data-bill="${esc(b.id)}" data-line="${esc(l.id)}">Xong</button></div>`).join("")}
        ${ls.length > 1 ? `<button class="btn grow" data-act="kDoneAll" data-bill="${esc(b.id)}" data-lines="${esc(ls.map(l => l.id).join(","))}">Xong cả phiếu</button>` : ""}</div>`; }).join("")}</div>`
    : `<div class="card" style="text-align:center">Không có món nào đang chờ. Món gọi và gửi từ sơ đồ bàn sẽ hiện ở đây.</div>`}</div>`;
};
ACT.kStation = b => { S.kStation = b.dataset.id; store.set("kStation", S.kStation); VIEWS.kds(); };
async function kReady(bill, lines) { const r = await run(() => api("POST", `/api/bills/${bill}/ready`, { lines })); if (r) { await dineLoad(true); VIEWS.kds(true); } }
ACT.kDone = b => kReady(b.dataset.bill, [b.dataset.line]);
ACT.kDoneAll = b => kReady(b.dataset.bill, b.dataset.lines.split(","));

/* ---------- đặt bàn ---------- */
S.rvDay = dkey(); S.rv = [];
async function rvLoad() { try { S.rv = await api("GET", "/api/resv"); } catch (e) { if (!e.net) toast(e.message, true); } }
VIEWS.resv = async function (soft) {
  if (S.offline) { $("#main").innerHTML = `<div class="page"><div class="card">Đang mất kết nối với máy chủ.</div></div>`; return; }
  if (!soft || !S.dine.loaded) { try { await dineLoad(true); } catch (e) {} }
  await rvLoad();
  const day = r => dkey(new Date(r.time));
  const list = S.rv.filter(r => day(r) === S.rvDay);
  const upcoming = S.rv.filter(r => r.status === "booked" && day(r) !== S.rvDay).length;
  const st = { booked: ["amber", "Chờ khách"], seated: ["green", "Đã nhận bàn"], cancelled: ["mute", "Đã hủy"], noshow: ["red", "Không đến"] };
  $("#main").innerHTML = `<div class="page"><div class="head"><h1>Đặt bàn</h1><span class="grow"></span><button class="btn pri" data-act="rvEdit">+ Đặt bàn</button></div>
    <div class="row" style="margin-bottom:10px"><button class="btn sm" data-act="rvDay" data-d="-1">‹</button><input id="rvDate" type="date" class="in" style="width:auto" value="${S.rvDay}"><button class="btn sm" data-act="rvDay" data-d="1">›</button><button class="btn sm" data-act="rvDay" data-d="0">Hôm nay</button>${upcoming ? `<span class="ps">${upcoming} lượt đặt ở ngày khác</span>` : ""}</div>
    ${list.length ? `<div class="stack">${list.map(r => { const s = st[r.status] || ["mute", r.status]; return `<div class="card row" style="align-items:center;gap:12px"><b class="num" style="font-size:20px;min-width:58px">${hm(r.time)}</b>
      <div class="grow"><b>${esc(r.name)}</b>${r.phone ? ` <a href="tel:${esc(r.phone)}" style="margin-left:10px">${esc(r.phone)}</a>` : ""}<div class="ps">${r.guests ? r.guests + " khách · " : ""}${r.tableName ? "Bàn " + esc(r.tableName) : "Chưa chọn bàn"}${r.note ? " · " + esc(r.note) : ""}</div></div>
      <span class="pill ${s[0]}">${s[1]}</span>
      ${r.status === "booked" ? `<button class="btn sm pri" data-act="rvSeat" data-id="${esc(r.id)}">Đã đến</button><button class="btn sm" data-act="rvEdit" data-id="${esc(r.id)}">Sửa</button><button class="btn sm" data-act="rvClose" data-id="${esc(r.id)}" data-s="noshow" data-confirm="Không đến?">Không đến</button><button class="btn sm danger" data-act="rvClose" data-id="${esc(r.id)}" data-s="cancelled" data-confirm="Bấm lần nữa để hủy">Hủy</button>` : ""}</div>`; }).join("")}</div>` : `<div class="card" style="text-align:center">Chưa có lượt đặt bàn nào trong ngày này.</div>`}</div>`;
};
ON_CHANGE.rvDate = el => { if (el.value) { S.rvDay = el.value; VIEWS.resv(); } };
ACT.rvDay = b => { const d = +b.dataset.d; if (!d) S.rvDay = dkey(); else { const t = new Date(S.rvDay + "T12:00:00"); t.setDate(t.getDate() + d); S.rvDay = dkey(t); } VIEWS.resv(); };
ACT.rvEdit = b => {
  const r = (b && b.dataset && b.dataset.id) ? S.rv.find(x => x.id === b.dataset.id) : null;
  const t0 = r ? new Date(r.time) : new Date(S.rvDay + "T19:00:00");
  openSheet(`<div class="sheet-h"><h2>${r ? "Sửa lượt đặt" : "Đặt bàn mới"}</h2><button class="x" data-act="close" aria-label="Đóng">×</button></div>
    <form id="rvForm" class="stack"><div class="grid2"><div class="field"><label for="rv-n">Tên khách *</label><input id="rv-n" class="in" required value="${esc(r ? r.name : "")}"></div>
    <div class="field"><label for="rv-p">Số điện thoại</label><input id="rv-p" class="in num" inputmode="tel" value="${esc(r ? r.phone : "")}"></div>
    <div class="field"><label for="rv-d">Ngày</label><input id="rv-d" type="date" class="in" required value="${dkey(t0)}"></div>
    <div class="field"><label for="rv-t">Giờ đến</label><input id="rv-t" type="time" class="in" required value="${pad(t0.getHours())}:${pad(t0.getMinutes())}"></div>
    <div class="field"><label for="rv-g">Số khách</label><input id="rv-g" class="in num" inputmode="numeric" value="${r && r.guests ? r.guests : ""}"></div>
    <div class="field"><label for="rv-b">Bàn giữ chỗ</label><select id="rv-b" class="in"><option value="">Chưa chọn bàn</option>${S.dine.areas.map(a => `<optgroup label="${esc(a.name)}">${S.dine.tables.filter(t => t.areaId === a.id).map(t => `<option value="${esc(t.id)}" ${r && r.tableId === t.id ? "selected" : ""}>${esc(t.name)}${t.seats ? " (" + t.seats + " chỗ)" : ""}</option>`).join("")}</optgroup>`).join("")}</select></div></div>
    <div class="field"><label for="rv-o">Ghi chú</label><input id="rv-o" class="in" value="${esc(r ? r.note || "" : "")}" placeholder="vd sinh nhật, cần ghế trẻ em"></div>
    <div class="row"><span class="grow"></span><button type="button" class="btn" data-act="close">Đóng</button><button class="btn pri">Lưu</button></div></form>`, { focus: "#rv-n" });
  $("#rvForm").onsubmit = async e => {
    e.preventDefault();
    const time = new Date($("#rv-d").value + "T" + $("#rv-t").value + ":00").getTime();
    const o = await run(() => api("POST", "/api/resv", { id: r ? r.id : "", name: $("#rv-n").value, phone: $("#rv-p").value, guests: Math.floor(parseQty($("#rv-g").value)), time, tableId: $("#rv-b").value, note: $("#rv-o").value }), "Đã lưu lượt đặt bàn");
    if (o) { closeSheet(); S.rvDay = dkey(new Date(o.time)); await dineLoad(true); if (S.view === "resv") VIEWS.resv(); else if (S.view === "dine") VIEWS.dine(true); }
  };
};
ACT.rvClose = async b => { if (await run(() => api("POST", `/api/resv/${b.dataset.id}/close`, { status: b.dataset.s }), "Đã cập nhật")) { await dineLoad(true); VIEWS.resv(true); } };
ACT.rvSeat = async b => {
  let rv = S.rv.find(x => x.id === b.dataset.id) || (S.dine.resvs || []).find(x => x.id === b.dataset.id);
  if (!rv) return;
  let tid = rv.tableId;
  if (!tid) {
    const free = S.dine.tables.filter(t => !dTableBill(t.id));
    return openSheet(`<div class="sheet-h"><h2>Xếp ${esc(rv.name)} vào bàn</h2><button class="x" data-act="close" aria-label="Đóng">×</button></div>
      <div class="tbls">${free.map(t => `<button class="tbl" data-act="rvSeatAt" data-id="${esc(rv.id)}" data-t="${esc(t.id)}"><b>${esc(t.name)}</b><span class="ps">${t.seats ? t.seats + " chỗ" : "Trống"}</span></button>`).join("") || '<div class="muted">Không còn bàn trống</div>'}</div>`, { wide: true });
  }
  return rvSeatGo(rv.id, tid);
};
ACT.rvSeatAt = b => rvSeatGo(b.dataset.id, b.dataset.t);
async function rvSeatGo(id, tid) {
  const o = await run(() => api("POST", `/api/resv/${id}/seat`, { tableId: tid }), "Đã mở bàn cho khách");
  if (o) { closeSheet(); await dineLoad(true); S.dBill = o.id; S.dTab = "menu"; go("dine"); }
}

/* ---------- gọi món & thanh toán ngoại tuyến (app Android) ----------
   Món gọi lúc mất mạng được lưu trên máy theo từng bàn; "Gửi bếp/bar" hoặc "Thanh toán" đưa vào hàng chờ,
   khi có mạng máy chủ áp dụng đúng một lần (mã đồng bộ chống trùng), in phiếu bếp/bar và ghi hóa đơn. */
S.offT = {}; let offTKey = "";
async function offTLoad() { const k = "offt:" + srvBase(); if (offTKey === k) return; offTKey = k; try { S.offT = (await kvGet(k)) || {}; } catch (e) { S.offT = {}; } }
const offTSave = () => { try { kvSet("offt:" + srvBase(), S.offT); } catch (e) {} };
if (APP) offTLoad();
const offHas = ov => !!(ov && ((ov.add || []).length || (ov.queued || []).length));
function offView(key) {
  const ov = S.offT[key]; if (!ov) return null;
  const base = ov.tableId ? S.dine.bills.find(b => b.tableId === ov.tableId) : null;
  const lines = (base ? base.lines : []).concat((ov.queued || []).map(l => ({ ...l, sent: l.qty, ready: 0, queued: true })), (ov.add || []).map(l => ({ ...l, sent: 0, ready: 0 })));
  return { id: "off:" + key, _off: true, code: "Chờ đẩy", tableId: ov.tableId, tableName: ov.tableName, areaName: ov.areaName, guests: ov.guests != null ? ov.guests : base ? base.guests : 0, opened: ov.at, note: ov.note != null ? ov.note : base ? base.note || "" : "", custId: ov.custId != null ? ov.custId : base ? base.custId || "" : "", lines, unprinted: [], log: [], status: "open" };
}
async function offOpen(tableId) {
  await offTLoad();
  const key = tableId || "T" + Date.now().toString(36);
  if (!S.offT[key]) {
    const tb = tableId ? S.dine.tables.find(t => t.id === tableId) : null, ar = tb ? S.dine.areas.find(a => a.id === tb.areaId) : null;
    S.offT[key] = { key, tableId: tableId || "", tableName: tb ? tb.name : "Mang về", areaName: ar ? ar.name : "", add: [], queued: [], at: Date.now() };
    offTSave();
  }
  S.dBill = "off:" + key; S.dTab = "menu"; S.dQ = ""; render();
}
function offEdit(ops, extra) {
  const key = String(S.dBill).slice(4), ov = S.offT[key]; if (!ov) throw new Error("Không tìm thấy đơn trên máy");
  for (const op of ops || []) {
    if (op.op === "add") {
      const p = S.products.get(op.pid); if (!p) throw new Error("Món không còn trong thực đơn");
      const price = (p.weighed || canEditPrice()) && op.price > 0 ? op.price : p.price, note = String(op.note || "").trim();
      const ex = ov.add.find(l => l.pid === p.id && l.note === note && l.price === price);
      if (ex) ex.qty = r3(ex.qty + op.qty);
      else ov.add.push({ id: "d" + uid(), pid: p.id, name: p.name, unit: p.unit, qty: r3(op.qty), price, note, station: p.station || "", staff: S.me ? S.me.name : "", time: Date.now() });
      continue;
    }
    const view = offView(key), l = view.lines.find(x => x.id === op.line); if (!l) continue;
    const dr = ov.add.find(x => x.id === op.line);
    if (op.op === "qty") {
      const nq = r3(op.qty);
      if (dr) { dr.qty = nq; if (nq <= 0) ov.add = ov.add.filter(x => x !== dr); }
      else if (nq > l.qty) ov.add.push({ id: "d" + uid(), pid: l.pid, name: l.name, unit: l.unit, qty: r3(nq - l.qty), price: l.price, note: l.note || "", station: l.station || "", staff: S.me ? S.me.name : "", time: Date.now() });
      else if (nq < l.qty) throw new Error("Món đã lưu hoặc đã gửi. Cần có mạng để giảm hoặc hủy món");
    } else if (op.op === "note" || op.op === "price") {
      if (!dr) throw new Error("Món đã lưu hoặc đã gửi. Cần có mạng để sửa");
      if (op.op === "note") dr.note = String(op.note || "").trim(); else dr.price = Math.round(op.price);
    }
  }
  if (extra) { if (extra.guests != null) ov.guests = extra.guests; if (extra.note != null) ov.note = extra.note; if (extra.custId != null) ov.custId = extra.custId; }
  offTSave();
}
async function offQueue(ov, o) {
  const lines = ov.add.map(l => ({ pid: l.pid, qty: l.qty, price: l.price, note: l.note }));
  const cid = "o" + uid(), time = Date.now();
  const total = ov.add.reduce((a, l) => a + l.qty * l.price, 0);
  const dine = { cid, tableId: ov.tableId, guests: ov.guests || 0, note: ov.note || "", custId: ov.custId || "", lines, send: !!o.send, pay: o.pay || null };
  await obPut({ cid, kind: "dine", srv: srvBase(), at: time, dine, inv: { code: (o.pay ? "Thu " : "Gọi ") + ov.tableName, time, total: o.total || total, lines: ov.add.map(l => ({ name: l.name, qty: l.qty })) }, local: null });
  offBar();
}
async function offSend() {
  const key = String(S.dBill).slice(4), ov = S.offT[key];
  if (!ov || !ov.add.length) return toast("Không có món mới cần gửi", true);
  await offQueue(ov, { send: true });
  ov.queued = (ov.queued || []).concat(ov.add); ov.add = []; offTSave();
  toast("Đã lưu. Món sẽ gửi xuống bếp/bar ngay khi có mạng");
  VIEWS.dine(true);
}
async function offPay(b, body) {
  const key = b.id.slice(4), ov = S.offT[key]; if (!ov) return;
  const tot = dPayCalc().total;
  await offQueue(ov, { send: false, pay: body, total: tot });
  delete S.offT[key]; offTSave();
  if (ov.tableId) S.dine.bills = S.dine.bills.filter(x => x.tableId !== ov.tableId);
  closeSheet(); S.dBill = ""; toast("Đã lưu thanh toán " + money(tot) + ". Hóa đơn sẽ được ghi và in khi có mạng"); render();
}
/* Có mạng trở lại: các đơn gọi dở trên máy cũng được đưa vào hàng chờ rồi đẩy lên */
async function offDineCommit() {
  await offTLoad();
  let n = 0;
  for (const key of Object.keys(S.offT)) {
    const ov = S.offT[key];
    if (ov.add && ov.add.length) { await offQueue(ov, { send: false }); n++; }
    delete S.offT[key];
  }
  offTSave();
  if (String(S.dBill).startsWith("off:")) { S.dBill = ""; try { render(); } catch (e) {} }
  return n;
}
