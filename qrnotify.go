package main

import "time"

var qrNotifyLast time.Time

// qrNotify: khách vừa gọi món qua QR. Máy tính chủ báo ngay bằng thông báo nổi và tiếng chuông,
// không phụ thuộc cửa sổ phần mềm đang mở hay đang thu nhỏ.
func qrNotify(q *QReq) {
	if q == nil { return }
	if time.Since(qrNotifyLast) < 3*time.Second { return }
	qrNotifyLast = time.Now()
	what := "gọi món"
	if q.More { what = "gọi thêm món" }
	trayAlert(q.TableName+" "+what, "Khách gọi qua QR, chờ xác nhận")
	beepAlert()
}
