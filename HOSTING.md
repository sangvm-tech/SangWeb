# Triển khai SANG LAB OS trên một môi trường riêng

## Cấu hình

- Cấu hình mẫu trong `.openai/hosting.json` dùng các liên kết D1 `DB` và R2 `BUCKET`. Thay mã dự án mẫu bằng mã của môi trường riêng trong bước đóng gói bảo mật.
- Dùng miền của bạn để thay các địa chỉ `workspace.example.invalid` và `store.example.invalid`. Đặt tệp QR cho đường dẫn HTTPS `/app` của bạn tại `web/install-code.svg` nếu muốn dùng tính năng quét. Bản công khai dùng hình nhận diện mẫu.
- Các giá trị `unconfigured` trong `worker/agency-auth.js` và `worker/index.js` vô hiệu hóa đối chiếu định danh. Chỉ cung cấp giá trị xác minh tương ứng với chủ sở hữu và dịch vụ của môi trường mới trong bước triển khai riêng. Không lưu khóa, mật khẩu hay mã truy cập trong Git hoặc các tệp phục vụ trình duyệt.
- Đảm bảo lớp xác thực phía trước Worker kiểm soát các tiêu đề danh tính. Không cho phép người dùng tự khai báo các tiêu đề này. Giữ nguyên kiểm tra quyền trên máy chủ cho mọi đường dẫn nội bộ.

## Xây dựng và dữ liệu

Chạy `npm test` và bộ kiểm thử Python trong README. Bản triển khai dùng Worker tạo bởi `npm run build`, cấu hình riêng và các tệp SQL trong `drizzle/` theo thứ tự. Sao lưu trước khi áp dụng di chuyển dữ liệu.

D1 lưu tài khoản, lịch sử giao việc và phân quyền. R2 lưu tệp và bản đồng bộ của không gian AI. Cần sao lưu riêng cả hai. Bản lưu mã nguồn không phục hồi được dữ liệu người dùng.

## Số phiên bản

Từ v23, áp dụng thêm `drizzle/0006_site_releases.sql` trên D1. Khi đóng gói cho Sites, truyền số bản đã lưu gần nhất từ `get_site.latest_version_number` qua biến `SITES_LATEST_VERSION` cho `npm run build`. Biến này giúp tính cả các bản đã lưu nhưng chưa phát hành. Nếu bỏ qua, hệ thống đếm các bản dựng khác nhau đã phục vụ từ khi bắt đầu đánh số tự động.

Lần đầu mở một trang hoặc gọi `/version.json`, máy chủ gán số cho mã bản dựng và lưu vào bảng `site_releases`. Tải lại trang hoặc dùng lại cùng gói triển khai sẽ giữ số cũ. Sau khi phát hành, kiểm tra `/version.json` và nhãn phiên bản trong mục **Quản lý**.

## Điện thoại

Trang cài, tệp manifest, biểu tượng và service worker cần truy cập được qua HTTPS trước đăng nhập. Điểm vào ứng dụng là `/?live=1&source=app`. Ứng dụng dùng chung quyền của web. Service worker chỉ hiển thị trang báo mất mạng nếu tải trang thất bại, không lưu bản sao dữ liệu nội bộ để dùng ngoại tuyến.

## Xử lý AI

Bản triển khai cần máy xử lý riêng chạy `python3 -m agency.hosted` với `SANG_HOME` trỏ đến một thư mục riêng có tên kết thúc bằng `-hosted17`. Dùng lời nhắc nhập kín cho thông tin dịch vụ. Không dùng chung thư mục với bản thử nghiệm. Đối chiếu bản đồng bộ khi khởi động lại. Tiến trình `python3 -m agency.engineering` phụ trách hàng đợi yêu cầu kỹ thuật.

Các tác vụ AI và media cần mô hình cục bộ và công cụ phù hợp, có thể gồm FFmpeg, Tesseract và OpenSCAD. Máy xử lý phải hoạt động để tiếp nhận tác vụ mới. Đăng mã lên GitHub không tự động triển khai dịch vụ.
