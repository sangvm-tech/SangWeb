# SANG LAB OS

Mã nguồn web và ứng dụng web cài trên điện thoại (PWA) cho Agency và TinyPop. Bản công khai dùng cấu hình mẫu. Dữ liệu vận hành, tài khoản, mật khẩu, mã xác thực, mô hình AI, lịch sử Git riêng và địa chỉ triển khai thực tế đã được tách khỏi kho này.

## Chức năng

- Bảng giao việc, tài khoản nhân viên và quyền xem theo nhóm hoặc mục con trên từng không gian.
- Văn phòng 3D, phòng họp, chat, quản lý dự án và yêu cầu kỹ thuật.
- Trang cài tại `/app`, hướng dẫn riêng tại `/app?os=ios` và `/app?os=android`. Web và PWA dùng chung máy chủ và cùng bản phát hành.
- Từ v23, web và PWA hiển thị số phiên bản từ máy chủ. Khi có bản mới, ứng dụng đang mở có thể tự tải lại lúc rảnh hoặc chờ người dùng lưu công việc.

## Tải mã theo phiên bản

Trên GitHub, mở **Tags** và chọn thẻ tương ứng, chẳng hạn `v23`. Mỗi thẻ trỏ đến mã nguồn đã lọc của một bản phát hành. Tải gói ZIP ở thẻ để lấy đúng bản đó. Kho mã dùng cấu hình mẫu, vì vậy mã nhận diện bản dựng cục bộ có thể khác bản đang chạy.

## Kiểm thử

Dùng Node.js 24, Python 3.12 và Git. Chạy tại thư mục gốc trong bản sao Git. Một số phép thử tích hợp cần thêm dữ liệu mẫu của cửa hàng.

```sh
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install -r requirements.txt
npm test
python3 -m unittest discover -s tests -v
```

`npm run build` tạo Worker tại `dist/server/index.js`. `npm run dev` là môi trường thử nghiệm cục bộ dùng dữ liệu giả và tài khoản quản lý mô phỏng. Chỉ mở trên máy phát triển. Với bản Python độc lập, chạy `python3 run.py` và thiết lập mật khẩu ban đầu tại máy. Bản độc lập có cơ chế đăng nhập riêng.

## Triển khai riêng

Xem [HOSTING.md](HOSTING.md) về cấu hình Sites, D1, R2 và tiến trình xử lý AI. Bản công khai mặc định vô hiệu hóa xác thực chủ sở hữu và kết nối dịch vụ của môi trường triển khai. Không đưa cấu hình riêng hoặc dữ liệu thật vào Git.

## Mã và tài nguyên bên thứ ba

Xem [giấy phép Three.js](web/THREE-LICENSE.txt) và [giấy phép phông chữ](web/font-license.txt).
