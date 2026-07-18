# Thông báo license bên thứ ba

Cập nhật từ metadata package đã cài và `package.json` ngày 18/07/2026. Đây là
danh sách dependency trực tiếp, không phải bản sao toàn bộ license text hay tư
vấn pháp lý. Bản phân phối phải giữ notice/license theo yêu cầu của từng package
và kiểm tra cả dependency bắc cầu trong `package-lock.json`.

Repository hiện không có tệp `LICENSE` cho mã BioCRM. Danh sách dưới đây không
cấp license cho mã nguồn BioCRM; chủ sở hữu cần quyết định license trước khi
phân phối ra ngoài tổ chức.

## Runtime dependencies

| Package | Version | License |
| --- | ---: | --- |
| `@date-fns/tz` | 1.5.0 | MIT |
| `@hookform/resolvers` | 5.4.0 | MIT |
| `@react-pdf/renderer` | 4.5.1 | MIT |
| `@supabase/ssr` | 0.12.3 | MIT |
| `@supabase/supabase-js` | 2.110.7 | MIT |
| `@tanstack/react-table` | 8.21.3 | MIT |
| `class-variance-authority` | 0.7.1 | Apache-2.0 |
| `clsx` | 2.1.1 | MIT |
| `date-fns` | 4.4.0 | MIT |
| `exceljs` | 4.4.0 | MIT |
| `lucide-react` | 1.25.0 | ISC |
| `next` | 16.2.10 | MIT |
| `next-intl` | 4.13.2 | MIT |
| `radix-ui` | 1.6.2 | MIT |
| `react` | 19.2.7 | MIT |
| `react-dom` | 19.2.7 | MIT |
| `react-hook-form` | 7.81.0 | MIT |
| `react-is` | 19.2.7 | MIT |
| `recharts` | 3.9.2 | MIT |
| `sanitize-html` | 2.17.6 | MIT |
| `tailwind-merge` | 3.6.0 | MIT |
| `tw-animate-css` | 1.4.0 | MIT |
| `zod` | 4.4.3 | MIT |

`package.json` override: `exceljs` dùng `uuid` 11.1.1 ở dependency tree; license
phải được kiểm tra trong SBOM/transitive report khi phát hành.

## Development dependencies

| Package | Version | License |
| --- | ---: | --- |
| `@cloudflare/vite-plugin` | 1.45.1 | MIT |
| `@playwright/test` | 1.61.1 | Apache-2.0 |
| `@tailwindcss/postcss` | 4.3.3 | MIT |
| `@testing-library/dom` | 10.4.1 | MIT |
| `@testing-library/jest-dom` | 6.9.1 | MIT |
| `@testing-library/react` | 16.3.2 | MIT |
| `@testing-library/user-event` | 14.6.1 | MIT |
| `@types/node` | 24.13.3 | MIT |
| `@types/react` | 19.2.17 | MIT |
| `@types/react-dom` | 19.2.3 | MIT |
| `@types/sanitize-html` | 2.16.1 | MIT |
| `@vitejs/plugin-react` | 6.0.3 | MIT |
| `@vitejs/plugin-rsc` | 0.5.26 | MIT |
| `@vitest/coverage-v8` | 4.1.10 | MIT |
| `eslint` | 9.39.5 | MIT |
| `eslint-config-next` | 16.2.10 | MIT |
| `jsdom` | 29.1.1 | MIT |
| `postcss` | 8.5.19 | MIT |
| `react-server-dom-webpack` | 19.2.7 | MIT |
| `tailwindcss` | 4.3.3 | MIT |
| `tsx` | 4.20.6 | MIT |
| `typescript` | 6.0.3 | Apache-2.0 |
| `vinext` | 0.0.50 | MIT |
| `vite` | 8.1.5 | MIT |
| `vite-tsconfig-paths` | 6.1.1 | MIT |
| `vitest` | 4.1.10 | MIT |
| `wrangler` | 4.112.0 | MIT OR Apache-2.0 |

## Tài sản và dịch vụ

- `public/favicon.svg` và template XLSX trong repository cần được chủ sở hữu xác
  nhận quyền sử dụng trước phân phối.
- Supabase, Vercel, OpenAI, Stripe và dịch vụ email là dịch vụ ngoài; điều khoản
  dịch vụ/DPA của chúng không được thay thế bởi license package.
- Font giao diện dùng system font stack; repository không nhúng Google Font.

## Quy trình release

Trước mỗi release:

1. tạo SBOM/license report từ lockfile của commit phát hành;
2. review package mới/nâng version và dependency bắc cầu;
3. lưu bản license text/NOTICE bắt buộc trong artifact;
4. kiểm tra copyleft/source-offer obligations nếu xuất hiện;
5. xác nhận quyền với icon, ảnh, template và dữ liệu mẫu;
6. cập nhật tài liệu này cùng changelog.
