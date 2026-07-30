# Tra cứu mã số thuế khách hàng

## Nguyên tắc

BioCRM không scraping website bên thứ ba. Dữ liệu chỉ được lấy qua provider có quyền
sử dụng hợp pháp và được gọi từ server; API key không xuất hiện trong trình duyệt.
Nếu provider chưa cấu hình, lỗi hoặc hết thời gian chờ, người dùng vẫn có thể nhập
khách hàng thủ công.

## Cấu hình

Các biến môi trường tùy chọn:

```dotenv
TAX_LOOKUP_PROVIDER=disabled
TAX_LOOKUP_API_URL=
TAX_LOOKUP_API_KEY=
TAX_LOOKUP_TIMEOUT_MS=5000
TAX_LOOKUP_CACHE_SECONDS=604800
```

- `disabled`: chế độ mặc định, không gọi dịch vụ ngoài.
- `http_json`: gọi endpoint JSON. URL có thể chứa `{taxCode}`; nếu không, BioCRM thêm
  query parameter `taxCode`. API key được gửi dưới dạng Bearer token.
- Payload được hỗ trợ theo các tên trường phổ biến như `name`, `company_name`,
  `tax_code`, `address`, `phone`, `email`; có thể nằm trực tiếp hoặc trong `data`.

## Hành vi trên form

- Tra cứu chạy sau 500 ms khi MST hợp lệ, khi rời ô hoặc khi bấm **Tra cứu**.
- BioCRM chỉ tự điền ô còn trống, không âm thầm ghi đè dữ liệu người dùng.
- Exact duplicate trong cùng workspace được cảnh báo và có liên kết mở hồ sơ hiện có.
- Kết quả không tìm thấy hoặc provider không khả dụng không khóa thao tác lưu.

## Bảo mật và vận hành

- Người dùng cần permission `customer.tax_lookup.use`.
- Cache được cô lập bằng `organization_id` và RLS.
- Endpoint có rate limit; provider có timeout; phản hồi thô và API key không được ghi
  vào audit log.
- Hồ sơ lưu provider, trạng thái, reference ID, thời điểm và các trường đã tự điền để
  truy vết.
- Khi thay provider, nên thử trên môi trường staging, xác nhận mapping JSON và điều
  khoản xử lý dữ liệu trước khi bật production.
