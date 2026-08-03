# Performance baseline — 03/08/2026

Baseline được đo từ production Vercel bằng 5 request không đăng nhập cho mỗi route.
TTFB/total chịu ảnh hưởng vị trí mạng và cold start nên dùng để so sánh tương đối, không
phải SLA.

| Route | Status | TTFB trung bình | Total trung bình | Kích thước HTML |
| --- | ---: | ---: | ---: | ---: |
| `/dang-nhap` | 200 | 588 ms | 615 ms | 46,172 B |
| `/dang-ky` | 200 | 251 ms | 273 ms | 48,897 B |
| `/xac-thuc-email` | 200 | 497 ms | 522 ms | 44,773 B |
| `/app` | 307 | 252 ms | 252 ms | redirect |
| `/app/khach-hang` | 307 | 262 ms | 262 ms | redirect |
| `/app/bao-gia` | 307 | 259 ms | 259 ms | redirect |
| `/app/don-hang` | 307 | 246 ms | 246 ms | redirect |

Bundle route entry thô trước tối ưu:

| Route | JavaScript |
| --- | ---: |
| Đăng nhập | 101.3 KiB |
| Dashboard | 1,114.7 KiB |
| Danh sách khách hàng | 758.3 KiB |
| Chi tiết khách hàng | 742.9 KiB |
| Báo cáo | 1,132.2 KiB |
| Import sản phẩm | 739.6 KiB |

Chưa đo trang đã đăng nhập với dữ liệu thật vì không có tenant staging/test được phép
ghi. Không dùng tài khoản người dùng production cho benchmark tự động.
