"use client";

import { useActionState } from "react";
import { BellRing, Save, UserRound } from "lucide-react";
import { Button } from "@/src/components/ui/button";
import {
  updatePersonalSettingsAction,
  type ProfileActionState,
} from "@/src/server/actions/profile";
import type { PersonalSettingsData } from "@/src/server/queries/profile";

const initialState: ProfileActionState = { ok: true, data: {} };

export function PersonalSettingsForm({
  data,
}: {
  data: PersonalSettingsData;
}) {
  const [state, action, pending] = useActionState(
    updatePersonalSettingsAction,
    initialState,
  );

  return (
    <form action={action} className="space-y-5">
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-card">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-primary-soft text-primary">
            <UserRound className="size-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-semibold">Hồ sơ cá nhân</h2>
            <p className="text-xs text-muted">
              Tên hiển thị và múi giờ dùng trong mọi workspace.
            </p>
          </div>
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1.5 text-sm font-medium">
            Tên hiển thị
            <input
              name="displayName"
              required
              minLength={2}
              maxLength={120}
              defaultValue={data.displayName}
              className="min-h-11 rounded-xl border border-border bg-surface px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-primary/20"
            />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Múi giờ cá nhân
            <select
              name="timezone"
              defaultValue={data.timezone}
              className="min-h-11 rounded-xl border border-border bg-surface px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-primary/20"
            >
              <option value="Asia/Ho_Chi_Minh">Asia/Ho_Chi_Minh</option>
              <option value="Asia/Bangkok">Asia/Bangkok</option>
              <option value="Asia/Singapore">Asia/Singapore</option>
              <option value="Asia/Tokyo">Asia/Tokyo</option>
              <option value="Europe/London">Europe/London</option>
              <option value="America/New_York">America/New_York</option>
              <option value="UTC">UTC</option>
            </select>
          </label>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-surface p-5 shadow-card">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-sky/10 text-sky-strong">
            <BellRing className="size-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-semibold">Tùy chọn thông báo</h2>
            <p className="text-xs text-muted">
              Lưu riêng theo người dùng và workspace hiện tại.
            </p>
          </div>
        </div>
        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[620px] text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs uppercase tracking-wide text-muted">
                <th className="pb-3 pr-4 font-semibold">Sự kiện</th>
                <th className="w-24 pb-3 text-center font-semibold">Trong app</th>
                <th className="w-24 pb-3 text-center font-semibold">Email</th>
              </tr>
            </thead>
            <tbody>
              {data.preferences.map((preference) => (
                <tr key={preference.key} className="border-b border-border/70">
                  <td className="py-3 pr-4">
                    <p className="font-medium">{preference.label}</p>
                    <p className="mt-0.5 text-xs leading-5 text-muted">
                      {preference.description}
                    </p>
                  </td>
                  <td className="py-3 text-center">
                    <input
                      type="checkbox"
                      name={`in_app_${preference.key}`}
                      defaultChecked={preference.inAppEnabled}
                      className="size-4 accent-primary"
                      aria-label={`Thông báo trong app: ${preference.label}`}
                    />
                  </td>
                  <td className="py-3 text-center">
                    <input
                      type="checkbox"
                      name={`email_${preference.key}`}
                      defaultChecked={preference.emailEnabled}
                      className="size-4 accent-primary"
                      aria-label={`Thông báo email: ${preference.label}`}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {!state.ok ? (
        <p className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger-strong">
          {state.error}
        </p>
      ) : state.message ? (
        <p className="rounded-xl bg-mint/15 px-3 py-2 text-sm text-success-strong">
          {state.message}
        </p>
      ) : null}
      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          <Save aria-hidden="true" />
          {pending ? "Đang lưu…" : "Lưu cài đặt"}
        </Button>
      </div>
    </form>
  );
}
