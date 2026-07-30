import { redirect } from "next/navigation";
import { CustomerForm } from "@/src/components/customers/customer-form";
import { PageHeader } from "@/src/components/entity/page-header";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { createCustomerAction } from "@/src/server/actions/customers";
import { getCustomerFormOptions } from "@/src/server/queries/customers";

export default async function NewCustomerPage() {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect("/dang-nhap?redirectTo=/app/khach-hang/new");
  }
  if (!hasPermission(session.context.permissions, "customers.write")) {
    redirect("/app/khach-hang?error=forbidden");
  }
  const options = await getCustomerFormOptions(session.context);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        eyebrow="Khách hàng"
        title="Thêm khách hàng"
        description="Tạo hồ sơ doanh nghiệp trong workspace hiện tại. Mã khách hàng có thể được cấp tự động."
      />
      <CustomerForm
        action={createCustomerAction}
        options={options}
        canOverrideDuplicate={hasPermission(
          session.context.permissions,
          "customer.duplicate.override",
        )}
      />
    </div>
  );
}
