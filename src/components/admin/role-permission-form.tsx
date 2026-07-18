"use client";

import { Save, ShieldCheck } from "lucide-react";
import { useActionState } from "react";
import { AuthMessage } from "@/src/components/auth/auth-message";
import { SubmitButton } from "@/src/components/auth/submit-button";
import {
  updateRolePermissionsAction,
  type AdminActionState,
} from "@/src/server/actions/admin";
import type {
  PermissionAdministrationData,
} from "@/src/server/queries/admin";

const initialState: AdminActionState = { ok: true, data: {} };

const GROUP_LABELS: Record<string, string> = {
  organization: "Doanh nghiệp",
  members: "Thành viên",
  customers: "Khách hàng",
  contacts: "Liên hệ",
  activities: "Hoạt động",
  opportunities: "Cơ hội",
  products: "Hàng hóa",
  quotations: "Báo giá",
  orders: "Đơn hàng",
  payments: "Thanh toán",
  reports: "Báo cáo",
  files: "Tệp",
  settings: "Cấu hình",
  ai: "AI",
};

export function RolePermissionForm({
  role,
  permissions,
}: {
  role: PermissionAdministrationData["roles"][number];
  permissions: PermissionAdministrationData["permissions"];
}) {
  const [state, action] = useActionState(
    updateRolePermissionsAction,
    initialState,
  );
  const selected = new Set(role.permissionKeys);
  const grouped = new Map<string, typeof permissions>();
  for (const permission of permissions) {
    const group = permission.key.split(".")[0];
    grouped.set(group, [...(grouped.get(group) ?? []), permission]);
  }
  const immutableOwner = role.key === "owner";

  return (
    <form
      action={action}
      className="rounded-2xl border border-border bg-surface p-5 shadow-sm"
    >
      <input type="hidden" name="roleId" value={role.id} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-primary-soft text-primary">
            <ShieldCheck className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-semibold">{role.name}</h2>
            <p className="mt-1 text-sm text-muted">
              {role.description ?? role.key}
            </p>
          </div>
        </div>
        <span className="rounded-full bg-ink/5 px-2.5 py-1 text-xs font-semibold text-muted">
          {role.permissionKeys.length} quyền
        </span>
      </div>
      <div className="mt-4">
        <AuthMessage state={state} />
      </div>
      <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {[...grouped.entries()].map(([group, groupPermissions]) => (
          <fieldset
            key={group}
            className="rounded-xl border border-border bg-app/50 p-3"
          >
            <legend className="px-1 text-sm font-semibold">
              {GROUP_LABELS[group] ?? group}
            </legend>
            <div className="mt-2 space-y-2">
              {groupPermissions.map((permission) => (
                <label
                  key={permission.id}
                  className="flex cursor-pointer items-start gap-2.5 rounded-lg p-2 text-sm hover:bg-surface"
                >
                  <input
                    type="checkbox"
                    name="permissionKeys"
                    value={permission.key}
                    defaultChecked={selected.has(permission.key)}
                    disabled={immutableOwner}
                    className="mt-0.5 size-4 rounded border-border accent-primary"
                  />
                  <span>
                    <span className="block font-medium">{permission.name}</span>
                    <span className="mt-0.5 block text-xs text-muted">
                      {permission.key}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      <div className="mt-5 flex items-center justify-between gap-3">
        {immutableOwner ? (
          <p className="text-sm text-muted">
            Vai trò chủ sở hữu luôn giữ toàn quyền để tránh khóa workspace.
          </p>
        ) : (
          <span />
        )}
        <SubmitButton
          pendingLabel="Đang lưu quyền..."
          disabled={immutableOwner}
        >
          <Save className="size-4" />
          Lưu quyền
        </SubmitButton>
      </div>
    </form>
  );
}
