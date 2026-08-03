import { BrandMark } from "@/src/components/brand-mark";

export default function RegistrationCompletionLoading() {
  return (
    <main className="grid min-h-screen place-items-center bg-app px-5 py-10">
      <div className="w-full max-w-lg rounded-3xl border border-border bg-surface p-8 text-center shadow-card">
        <div className="flex justify-center">
          <BrandMark />
        </div>
        <div className="mx-auto mt-8 size-10 animate-spin rounded-full border-4 border-primary/20 border-t-primary" />
        <h1 className="mt-6 text-2xl font-semibold">Đang hoàn tất Workspace</h1>
        <p className="mt-3 text-sm leading-6 text-muted">
          BioCRM đang tạo hồ sơ, quyền Owner và cấu hình mặc định. Bạn có thể giữ nguyên trang này.
        </p>
      </div>
    </main>
  );
}
