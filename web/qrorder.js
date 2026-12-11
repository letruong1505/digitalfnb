/* ---------- khách gọi món bằng QR: báo cho thu ngân, xác nhận / từ chối, in mã QR bàn ---------- */
S.qreqs = []; S.spk = store.get("speaker", false);
let qrSeen = new Set(), qrCnt = {}, qrLastSay = 0, qrAC = null;
const qrAudio = () => { try { qrAC = qrAC || new (window.AudioContext || window.webkitAudioContext)(); if (qrAC.state === "suspended") qrAC.resume(); } catch (e) {} };
document.addEventListener("pointerdown", () => { if (S.spk) qrAudio(); }, { passive: true });
function qrDing() {
  qrAudio(); if (!qrAC) return;
  [[880, 0], [660, 0.28]].forEach(([f, d]) => { try { const o = qrAC.createOscillator(), g = qrAC.createGain(); o.connect(g); g.connect(qrAC.destination); o.frequency.value = f; g.gain.setValueAtTime(0.25, qrAC.currentTime + d); g.gain.exponentialRampToValueAtTime(0.001, qrAC.currentTime + d + 0.25); o.start(qrAC.currentTime + d); o.stop(qrAC.currentTime + d + 0.26); } catch (e) {} });
}
function qrSay(txt) {
  qrDing();
  if (!("speechSynthesis" in window)) return;
  setTimeout(() => { try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(txt); u.lang = "vi-VN"; u.rate = 0.95; speechSynthesis.speak(u); } catch (e) {} }, 650);
}
const qrWhat = r => r.kind === "pay" ? "cần thanh toán" : r.more ? "gọi thêm món" : "gọi món";
const qrText = list => list.length === 1 ? (list[0].kind === "pay" ? `${list[0].tableName} cần thanh toán` : `${list[0].tableName} ${qrWhat(list[0])}, chờ xác nhận`) : list.every(x => x.kind === "pay") ? `Có ${list.length} bàn cần thanh toán` : `Có ${list.length} bàn gọi, chờ xử lý`;
/* Điện thoại: dịch vụ nền của ứng dụng Android hỏi máy chủ khi tắt màn hình, có khách gọi thì báo bằng thông báo hệ thống kèm chuông và rung */
let qrWatchKey = "";
function qrWatchSync() {
  if (!APP || !window.DSUpdater || !window.DSUpdater.watch) return;
  const tk = store.get("tok", ""), ok = !!(S.me && !S.offline && can("sell") && tk), key = ok ? srvBase() + "|" + tk : "";
  if (key === qrWatchKey) return; qrWatchKey = key;
  try { if (ok) window.DSUpdater.watch(srvBase(), tk); else window.DSUpdater.unwatch(); } catch (e) {}
}
document.addEventListener("visibilitychange", () => { try { if (window.DSUpdater && window.DSUpdater.visible) window.DSUpdater.visible(!document.hidden); } catch (e) {} });
try { if (window.DSUpdater && window.DSUpdater.visible) window.DSUpdater.visible(!document.hidden); } catch (e) {}
/* Trình duyệt (Windows): nhấp nháy tiêu đề và thông báo hệ thống khi cửa sổ đang ẩn */
const qrTitle0 = document.title; let qrFlashT = null;
function qrFlash(on) {
  clearInterval(qrFlashT); qrFlashT = null;
  if (!on) { document.title = qrTitle0; return; }
  let k = 0; qrFlashT = setInterval(() => { document.title = (k++ % 2 ? "" : "🔔 Khách gọi món · ") + qrTitle0; }, 900);
}
async function qrPoll() {
  qrWatchSync();
  if (!S.me || S.offline || !can("sell")) return;
  let r; try { r = await api("GET", "/api/qreq", undefined, { timeout: 5000 }); } catch (e) { return; }
  const ids = r.map(x => x.id).join(","), changed = ids !== (S.qreqs || []).map(x => x.id).join(",");
  const fresh = r.filter(x => !qrSeen.has(x.id));
  S.qreqs = r; fresh.forEach(x => qrSeen.add(x.id));
  qrBanner();
  if (!APP) {
    qrFlash(r.length > 0 && document.hidden);
    if (fresh.length && document.hidden && "Notification" in window && Notification.permission === "granted") { try { new Notification(qrText(fresh), { body: fresh[0].kind === "pay" ? "Khách yêu cầu tính tiền qua QR" : "Khách gọi món qua QR, chờ xác nhận", tag: "qr" }); } catch (e) {} }
  }
  if (S.spk) { // mỗi yêu cầu chỉ báo tối đa 3 lần (cách nhau 20 giây), sau đó chỉ còn thanh đỏ trên màn hình
    const due = r.filter(x => (qrCnt[x.id] || 0) < 3 && (!qrCnt[x.id] || Date.now() - qrLastSay > 20000));
    if (due.length) { due.forEach(x => qrCnt[x.id] = (qrCnt[x.id] || 0) + 1); qrLastSay = Date.now(); qrSay(qrText(due)); }
  }
  if (changed) {
    if (S.view === "dine" && !S.dBill && !sheetOpen()) VIEWS.dine(true);
    if (document.getElementById("qrSheet")) { if (r.length) qrOpen(true); else closeSheet(); }
  }
}
setInterval(qrPoll, 3000);
function qrBanner() {
  let el = document.getElementById("qrBan");
  if (!S.qreqs.length) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement("button"); el.id = "qrBan"; el.className = "qrban"; el.dataset.act = "qrOpen"; document.body.appendChild(el); }
  const f = S.qreqs[0], n = S.qreqs.length;
  el.innerHTML = `<b>🔔 ${esc(f.tableName)} ${qrWhat(f)}</b>${f.kind === "pay" ? "" : " · chờ xác nhận"}${n > 1 ? ` · +${n - 1} bàn khác` : ""}<span>Bấm để xem</span>`;
}
function qrOpen(soft) {
  if (!S.qreqs.length) return closeSheet();
  const ago = t => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 1 ? "vừa xong" : m + " phút trước"; };
  openSheet(`<div id="qrSheet"><div class="sheet-h"><h2>Khách gọi món qua QR</h2><button class="x" data-act="close" aria-label="Đóng">×</button></div><div class="stack">${S.qreqs.map(r => r.kind === "pay" ? `<div class="card stack" style="margin:0"><div class="row"><b class="grow">💰 ${esc(r.tableName)}${r.areaName ? ` <span class="ps">${esc(r.areaName)}</span>` : ""} cần thanh toán</b><span class="ps">${ago(r.time)}</span></div>
    <div class="row"><span class="grow">Tạm tính lúc khách bấm</span><b class="num">${money(r.total || 0)}</b></div>
    <div class="row"><button class="btn" data-act="qrAccept" data-id="${esc(r.id)}">Đã biết</button><span class="grow"></span><button class="btn pri" data-act="qrPayOpen" data-id="${esc(r.id)}">Mở đơn để thanh toán</button></div></div>` : `<div class="card stack" style="margin:0"><div class="row"><b class="grow">${esc(r.tableName)}${r.areaName ? ` <span class="ps">${esc(r.areaName)}</span>` : ""} · ${r.more ? "gọi thêm" : "gọi món"}</b><span class="ps">${ago(r.time)}</span></div>
    ${r.lines.map(l => `<div class="row"><span class="grow"><b>${esc(l.name)}</b> ×${fq(l.qty)}${l.note ? `<br><span class="ps">${esc(l.note)}</span>` : ""}</span></div>`).join("")}
    <input class="in sm" id="qrr-${esc(r.id)}" placeholder="Lý do từ chối (không bắt buộc), vd Hết món">
    <div class="row"><button class="btn danger" data-act="qrReject" data-id="${esc(r.id)}">Từ chối</button><span class="grow"></span><button class="btn pri" data-act="qrAccept" data-id="${esc(r.id)}">Xác nhận &amp; gửi bếp/bar</button></div></div>`).join("")}</div></div>`);
}
ACT.qrOpen = () => qrOpen();
ACT.qrAccept = async b => {
  const pr = (S.qreqs.find(x => x.id === b.dataset.id) || {}).kind === "pay";
  if (await run(() => api("POST", `/api/qreq/${b.dataset.id}/accept`), pr ? "Đã báo cho khách biết nhân viên đang đến" : "Đã xác nhận, phiếu đã gửi xuống bếp/bar")) { closeSheet(); await qrPoll(); if (S.view === "dine" || S.view === "kds") { await dineLoad(true); render(); } }
};
ACT.qrPayOpen = async b => {
  const r = S.qreqs.find(x => x.id === b.dataset.id); if (!r) return;
  if (!(await run(() => api("POST", `/api/qreq/${r.id}/accept`)))) return;
  closeSheet(); await qrPoll(); await dineLoad(true);
  const bill = S.dine.bills.find(x => x.tableId === r.tableId);
  S.dBill = bill ? bill.id : ""; S.dTab = "bill"; go("dine");
};
ACT.qrReject = async b => {
  const el = document.getElementById("qrr-" + b.dataset.id);
  if (await run(() => api("POST", `/api/qreq/${b.dataset.id}/reject`, { reason: el ? el.value : "" }), "Đã từ chối")) { closeSheet(); await qrPoll(); }
};
ACT.qrSpk = () => {
  S.spk = !S.spk; store.set("speaker", S.spk);
  if (S.spk && !APP && "Notification" in window && Notification.permission === "default") { try { Notification.requestPermission(); } catch (e) {} }
  if (S.spk) { qrAudio(); qrSay("Đã bật loa báo khách gọi món"); }
  toast(S.spk ? "Máy này sẽ đọc loa khi khách gọi món" : "Đã tắt loa báo trên máy này");
  if (S.view === "dine" && !S.dBill) VIEWS.dine(true); if (S.view === "dinecfg") VIEWS.dinecfg();
};
const qrSpkBtn = () => `<button class="btn" data-act="qrSpk" title="Đọc to khi khách gọi món">${S.spk ? "🔊 Loa báo: Bật" : "🔇 Loa báo: Tắt"}</button>`;

/* cấu hình + in mã QR (trong Khu, bàn & trạm in) */
async function qrCfgHtml() {
  let L; try { L = await api("GET", "/api/qr/links"); } catch (e) { return ""; }
  S.qrL = L; if (!S.qrBase || !L.bases.includes(S.qrBase)) S.qrBase = L.bases[0] || "";
  return `<div class="card stack"><h2 style="margin:0">Khách gọi món bằng mã QR</h2>
    <div class="ps">Mỗi bàn một mã QR dán lên bàn. Khách quét bằng camera điện thoại (phải dùng wifi của quán), chọn món rồi gửi. Thu ngân nghe loa báo và bấm xác nhận thì món mới xuống bếp/bar. Khách thấy số phần còn lại của từng món.</div>
    <label class="check"><input type="checkbox" id="qr-on" data-act="qrToggle" ${L.on ? "checked" : ""}> Cho phép khách gọi món bằng QR</label>
    ${L.on ? `<div class="grid2"><div class="field"><label>Tên wifi (in lên mã QR bàn)</label><input id="qr-wn" class="in" value="${esc(L.wifiName || "")}" placeholder="vd Quan Nhau Hai"></div><div class="field"><label>Mật khẩu wifi</label><input id="qr-wp" class="in" value="${esc(L.wifiPass || "")}" placeholder="để trống nếu wifi không đặt mật khẩu"></div></div>
    <div class="row"><span class="grow"></span><button class="btn" data-act="qrWifiSave">Lưu wifi</button></div>
    ${L.bases.length ? `<div class="field"><label>Địa chỉ máy tính trong wifi (QR sẽ trỏ tới đây)</label><select id="qr-base" class="in">${L.bases.map(b => `<option ${b === S.qrBase ? "selected" : ""}>${esc(b)}</option>`).join("")}</select></div>` : `<div class="ps" style="color:var(--red)">Máy tính chưa kết nối wifi/LAN nên chưa tạo được mã QR.</div>`}
    <label class="check"><input type="checkbox" data-act="qrPromo" ${L.noPromo ? "" : "checked"}> Hiện dòng giới thiệu phần mềm Nam Linh (số Zalo/ĐT) ở cuối trang gọi món của khách</label>
    <div class="row">${qrSpkBtn()}<span class="grow"></span><button class="btn pri" data-act="qrPrint" ${L.bases.length ? "" : "disabled"}>In mã QR các bàn</button></div>
    <div class="ps">Bật "Loa báo" trên máy đặt ở quầy thu ngân (máy tính hoặc điện thoại). Trình duyệt cần được chạm vào màn hình một lần sau khi mở phần mềm thì loa mới kêu.</div>` : ""}</div>`;
}
ACT.qrToggle = async el => { if (await run(() => api("POST", "/api/qr/setup", { on: el.checked, wifiName: S.settings.wifiName || "", wifiPass: S.settings.wifiPass || "" }), el.checked ? "Đã bật gọi món bằng QR" : "Đã tắt")) { await refresh(true); VIEWS.dinecfg(); } else el.checked = !el.checked; };
ACT.qrPromo = async el => { if (await run(() => api("POST", "/api/qr/setup", { on: true, wifiName: S.settings.wifiName || "", wifiPass: S.settings.wifiPass || "", noPromo: !el.checked }), el.checked ? "Đã bật dòng giới thiệu" : "Đã tắt dòng giới thiệu")) { await refresh(true); } else el.checked = !el.checked; };
ACT.qrWifiSave = async () => { if (await run(() => api("POST", "/api/qr/setup", { on: true, wifiName: $("#qr-wn").value, wifiPass: $("#qr-wp").value }), "Đã lưu wifi")) { await refresh(true); VIEWS.dinecfg(); } };
ON_CHANGE["qr-base"] = el => { S.qrBase = el.value; };
ACT.qrPrint = () => {
  const L = S.qrL, base = S.qrBase; if (!L || !base) return;
  const shop = esc(S.settings.shopName || "");
  const cell = t => `<div style="break-inside:avoid;border:1px dashed #999;border-radius:10px;padding:10px;text-align:center;width:48%;display:inline-block;margin:0 0.8% 10px;vertical-align:top;color:#000"><div style="font:700 13px sans-serif">${shop}</div><div style="font:800 26px sans-serif;margin:2px 0">${esc(t.Name)}</div><div style="width:170px;margin:0 auto;background:#fff">${qrSvg(base + "/o/" + t.Token)}</div><div style="font:600 14px sans-serif;margin-top:4px">Quét mã để gọi món</div>${L.wifiName ? `<div style="font:600 13px sans-serif;margin-top:4px">Wifi: <b>${esc(L.wifiName)}</b>${L.wifiPass ? ` · Mật khẩu: <b>${esc(L.wifiPass)}</b>` : ""}</div>` : `<div style="font:11px sans-serif;color:#555">Dùng wifi của quán</div>`}</div>`;
  printHtml(`<div style="font-family:sans-serif">${L.tables.map(cell).join("")}</div>`, "A4");
};
