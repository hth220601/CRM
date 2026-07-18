import type { Metadata } from "next";
import { BrandMark } from "@/src/components/brand-mark";
import { AcceptInvitationForm } from "@/src/components/invitations/accept-invitation-form";

export const metadata: Metadata = {
  title: "Chấp nhận lời mời",
};

export default async function InvitationPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  return (
    <main className="grid min-h-screen place-items-center bg-app px-5 py-10">
      <div className="w-full max-w-lg rounded-3xl border border-border bg-surface p-7 shadow-card sm:p-10">
        <BrandMark />
        <p className="mt-10 text-xs font-bold uppercase tracking-[0.18em] text-primary">
          Lời mời workspace
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-[-0.035em]">
          Cùng làm việc trên BioCRM
        </h1>
        <p className="mt-3 text-sm leading-6 text-muted">
          Chấp nhận lời mời để truy cập khách hàng và quy trình được cấp cho vai
          trò của bạn.
        </p>
        <AcceptInvitationForm token={token} />
      </div>
    </main>
  );
}
