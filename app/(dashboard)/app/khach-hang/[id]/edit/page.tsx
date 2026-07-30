import { notFound, redirect } from "next/navigation";
import { CustomerForm } from "@/src/components/customers/customer-form";
import { PageHeader } from "@/src/components/entity/page-header";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { updateCustomerAction } from "@/src/server/actions/customers";
import {
  getCustomerDetail,
  getCustomerFormOptions,
} from "@/src/server/queries/customers";

export default async function EditCustomerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect(`/dang-nhap?redirectTo=/app/khach-hang/${id}/edit`);
  }
  if (!hasPermission(session.context.permissions, "customers.write")) {
    redirect(`/app/khach-hang/${id}?error=forbidden`);
  }
  const [customer, options] = await Promise.all([
    getCustomerDetail(session.context, id),
    getCustomerFormOptions(session.context),
  ]);
  if (!customer || customer.deletedAt) notFound();

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        eyebrow={customer.code}
        title={`Chỉnh sửa ${customer.name}`}
        description="Thay đổi phân công và trạng thái sẽ được lưu vào lịch sử khách hàng."
      />
      <CustomerForm
        action={updateCustomerAction.bind(null, id)}
        options={options}
        customer={customer}
        canOverrideDuplicate={false}
      />
    </div>
  );
}
