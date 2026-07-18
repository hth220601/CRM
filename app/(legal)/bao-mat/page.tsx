import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { BrandMark } from "@/src/components/brand-mark";

export default function PrivacyPage() {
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
          Chính sách bảo mật
        </h1>
        <div className="mt-6 space-y-5 text-sm leading-7 text-muted">
          <p>
            Dữ liệu nghiệp vụ được phân vùng theo tổ chức. Quyền truy cập được
            kiểm tra tại giao diện, máy chủ và chính sách Row Level Security của
            PostgreSQL.
          </p>
          <p>
            BioCRM không đưa service-role key hoặc khóa bí mật vào trình duyệt.
            Tệp riêng tư dùng đường dẫn có organization và signed URL có thời
            hạn. Đăng nhập, xuất dữ liệu, thay đổi vai trò, hợp nhất và xóa được
            ghi audit.
          </p>
          <p>
            Tích hợp AI mặc định chỉ đưa ra đề xuất, có thể tắt hoàn toàn và
            không được phép đọc dữ liệu ngoài phạm vi của người dùng.
          </p>
        </div>
      </article>
    </main>
  );
}
