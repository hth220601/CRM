import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { BrandMark } from "@/src/components/brand-mark";

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-app px-5 py-10 sm:px-8">
      <article className="mx-auto max-w-3xl rounded-3xl bg-surface p-6 shadow-card sm:p-10">
        <BrandMark />
        <Link
          href="/dang-ky"
          className="mt-10 inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline"
        >
          <ArrowLeft className="size-4" /> Quay lại đăng ký
        </Link>
        <h1 className="mt-8 text-3xl font-semibold tracking-tight">
          Điều khoản sử dụng
        </h1>
        <div className="mt-6 space-y-5 text-sm leading-7 text-muted">
          <p>
            BioCRM là phần mềm quản lý quan hệ khách hàng dành cho tổ chức. Người
            dùng có trách nhiệm bảo vệ tài khoản, chỉ nhập dữ liệu mà tổ chức có
            quyền xử lý và tuân thủ chính sách nội bộ của doanh nghiệp.
          </p>
          <p>
            Quản trị viên workspace quyết định quyền truy cập, thời gian lưu dữ
            liệu và việc sử dụng các tính năng tích hợp. Các hành động quan trọng
            có thể được ghi vào nhật ký kiểm toán.
          </p>
          <p>
            Điều khoản thương mại chính thức, SLA và phụ lục xử lý dữ liệu sẽ
            được cấu hình cho từng hợp đồng triển khai.
          </p>
        </div>
      </article>
    </main>
  );
}

