import {
  BarChart3,
  Check,
  ShieldCheck,
  Sparkles,
  UsersRound,
} from "lucide-react";
import { BrandMark } from "@/src/components/brand-mark";

const capabilities = [
  {
    icon: UsersRound,
    title: "Khách hàng 360°",
    description: "Một hồ sơ thống nhất cho mọi tương tác và giao dịch.",
  },
  {
    icon: BarChart3,
    title: "Pipeline có thể hành động",
    description: "Dự báo, mục tiêu và công nợ luôn ở cùng một nơi.",
  },
  {
    icon: ShieldCheck,
    title: "Bảo mật theo doanh nghiệp",
    description: "Phân quyền ba lớp và cô lập dữ liệu giữa các workspace.",
  },
];

export function AuthShell({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <main className="relative min-h-screen overflow-hidden bg-app">
      <a
        href="#auth-content"
        className="sr-only z-50 rounded-lg bg-surface px-4 py-2 font-semibold text-foreground shadow-lg focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Bỏ qua tới biểu mẫu xác thực
      </a>
      <div
        className="pointer-events-none absolute -left-36 -top-48 size-[440px] rounded-full bg-primary/10 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-56 -right-24 size-[520px] rounded-full bg-mint/12 blur-3xl"
        aria-hidden="true"
      />

      <div className="relative mx-auto grid min-h-screen max-w-[1480px] lg:grid-cols-[minmax(0,1.02fr)_minmax(480px,.98fr)]">
        <section className="hidden p-5 lg:block xl:p-8">
          <div className="relative flex h-full min-h-[calc(100vh-64px)] flex-col overflow-hidden rounded-[30px] bg-ink px-10 py-9 text-white shadow-2xl shadow-ink/15 xl:px-14 xl:py-12">
            <div
              className="absolute -right-28 -top-20 size-96 rounded-full bg-primary/35 blur-3xl"
              aria-hidden="true"
            />
            <div
              className="absolute -bottom-20 -left-24 size-80 rounded-full bg-sky/20 blur-3xl"
              aria-hidden="true"
            />
            <BrandMark className="relative [&_*]:text-white" />

            <div className="relative my-auto max-w-xl py-16">
              <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/8 px-3.5 py-2 text-xs font-semibold text-white/80 backdrop-blur">
                <Sparkles className="size-3.5 text-mint" aria-hidden="true" />
                CRM B2B dành cho đội ngũ tăng trưởng hiện đại
              </div>
              <h2 className="text-balance text-[clamp(2.5rem,4.2vw,4.9rem)] font-semibold leading-[1.03] tracking-[-0.055em]">
                Biến mọi mối quan hệ thành
                <span className="block bg-gradient-to-r from-[#9eabff] via-[#a7e5ff] to-[#8ce1c5] bg-clip-text text-transparent">
                  tăng trưởng bền vững.
                </span>
              </h2>
              <p className="mt-6 max-w-lg text-base leading-7 text-white/62">
                BioCRM kết nối kinh doanh, báo giá, đơn hàng, thu hồi công nợ và
                chăm sóc khách hàng trong một không gian làm việc rõ ràng.
              </p>
            </div>

            <div className="relative grid gap-3 xl:grid-cols-3">
              {capabilities.map(({ icon: Icon, title: itemTitle, description: itemDescription }) => (
                <div
                  key={itemTitle}
                  className="rounded-2xl border border-white/10 bg-white/[0.065] p-4 backdrop-blur"
                >
                  <span className="mb-4 grid size-9 place-items-center rounded-xl bg-white/10 text-mint">
                    <Icon className="size-4.5" aria-hidden="true" />
                  </span>
                  <p className="text-sm font-semibold">{itemTitle}</p>
                  <p className="mt-1.5 text-xs leading-5 text-white/55">
                    {itemDescription}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section
          id="auth-content"
          tabIndex={-1}
          className="flex min-h-screen items-center justify-center px-5 py-10 outline-none sm:px-8 lg:px-12 xl:px-20"
        >
          <div className="w-full max-w-[460px]">
            <BrandMark className="mb-12 lg:hidden" />
            <div className="mb-8">
              <p className="mb-3 text-xs font-bold uppercase tracking-[0.19em] text-primary">
                {eyebrow}
              </p>
              <h1 className="text-balance text-3xl font-semibold leading-tight tracking-[-0.035em] text-foreground sm:text-[2.35rem]">
                {title}
              </h1>
              <p className="mt-3 max-w-md text-sm leading-6 text-muted">
                {description}
              </p>
            </div>

            {children}

            <div className="mt-10 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border/70 pt-6 text-xs text-muted">
              <span className="inline-flex items-center gap-1.5">
                <Check className="size-3.5 text-success" aria-hidden="true" />
                Dữ liệu được cô lập theo workspace
              </span>
              <span>vi-VN · VND</span>
              <span>© 2026 BioCRM</span>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
