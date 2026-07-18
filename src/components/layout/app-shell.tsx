"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dialog, DropdownMenu } from "radix-ui";
import {
  Bell,
  Check,
  ChevronsUpDown,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  UserRound,
  X,
} from "lucide-react";
import {
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { BrandMark } from "@/src/components/brand-mark";
import { createBrowserSupabaseClient } from "@/src/lib/supabase/client";
import { cn } from "@/src/lib/utils";
import type {
  ActiveTenantContext,
  OrganizationMembershipOption,
} from "@/src/lib/tenant/context";
import type { ShellNotification } from "@/src/server/queries/dashboard";
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
  switchOrganizationAction,
} from "@/app/(dashboard)/app/actions";
import { signOutAction } from "@/src/server/actions/auth";
import { APP_NAVIGATION, QUICK_CREATE_ITEMS } from "./navigation";

interface AppShellProps {
  children: ReactNode;
  context: ActiveTenantContext;
  organizations: OrganizationMembershipOption[];
  notifications: ShellNotification[];
  notificationsUnavailable?: boolean;
  primaryColor?: string;
}

const menuContentClass =
  "z-50 min-w-56 overflow-hidden rounded-2xl border border-border bg-surface p-1.5 text-foreground shadow-xl shadow-ink/10 outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out data-[state=open]:fade-in";

const menuItemClass =
  "flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm outline-none transition-colors focus:bg-primary-soft focus:text-primary-strong data-[highlighted]:bg-primary-soft data-[highlighted]:text-primary-strong";

function initials(value: string) {
  return value
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((part) => part[0]?.toLocaleUpperCase("vi"))
    .join("");
}

function OrganizationAvatar({
  name,
  logoPath,
  compact = false,
}: {
  name: string;
  logoPath?: string | null;
  compact?: boolean;
}) {
  const publicUrl = logoPath
    ? createBrowserSupabaseClient()?.storage
        .from("tenant-branding")
        .getPublicUrl(logoPath).data.publicUrl
    : null;
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center rounded-xl bg-gradient-to-br from-primary/14 to-violet/14 bg-cover bg-center bg-no-repeat font-bold text-primary-strong",
        compact ? "size-8 text-[11px]" : "size-9 text-xs",
      )}
      style={publicUrl ? { backgroundImage: `url("${publicUrl}")` } : undefined}
      aria-hidden="true"
    >
      {publicUrl ? null : initials(name) || "BC"}
    </span>
  );
}

function OrganizationSwitcher({
  context,
  organizations,
  collapsed,
}: {
  context: ActiveTenantContext;
  organizations: OrganizationMembershipOption[];
  collapsed?: boolean;
}) {
  const pathname = usePathname();

  if (organizations.length === 1 && collapsed) {
    return (
      <div
        className="grid h-11 w-11 place-items-center rounded-xl border border-border bg-surface"
        title={context.organizationName}
      >
        <OrganizationAvatar
          name={context.organizationName}
          logoPath={context.organizationLogoPath}
          compact
        />
      </div>
    );
  }

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className={cn(
            "flex min-h-12 w-full items-center rounded-2xl border border-border bg-surface text-left shadow-xs outline-none transition hover:border-primary/30 hover:bg-primary-soft/30 focus-visible:ring-3 focus-visible:ring-primary/20",
            collapsed ? "justify-center px-1" : "gap-3 px-2.5",
          )}
          aria-label="Chuyển doanh nghiệp"
        >
          <OrganizationAvatar
            name={context.organizationName}
            logoPath={context.organizationLogoPath}
            compact={collapsed}
          />
          {!collapsed ? (
            <>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">
                  {context.organizationName}
                </span>
                <span className="block truncate text-xs text-muted">
                  {context.roleName}
                </span>
              </span>
              {organizations.length > 1 ? (
                <ChevronsUpDown
                  className="size-4 shrink-0 text-muted"
                  aria-hidden="true"
                />
              ) : null}
            </>
          ) : null}
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className={cn(menuContentClass, "w-72")}
          align="start"
          sideOffset={8}
        >
          <DropdownMenu.Label className="px-3 pb-2 pt-1 text-xs font-semibold uppercase tracking-[0.12em] text-muted">
            Không gian làm việc
          </DropdownMenu.Label>
          {organizations.map((organization) => (
            <form action={switchOrganizationAction} key={organization.membershipId}>
              <input
                type="hidden"
                name="organizationId"
                value={organization.organizationId}
              />
              <input type="hidden" name="returnTo" value={pathname} />
              <DropdownMenu.Item asChild>
                <button
                  type="submit"
                  className={menuItemClass}
                  disabled={
                    organization.organizationId === context.organizationId
                  }
                >
                  <OrganizationAvatar
                    name={organization.organizationName}
                    logoPath={organization.organizationLogoPath}
                    compact
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">
                      {organization.organizationName}
                    </span>
                    <span className="block truncate text-xs text-muted">
                      {organization.roleName}
                    </span>
                  </span>
                  {organization.organizationId === context.organizationId ? (
                    <Check
                      className="size-4 shrink-0 text-primary"
                      aria-label="Đang sử dụng"
                    />
                  ) : null}
                </button>
              </DropdownMenu.Item>
            </form>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function NavigationLinks({
  permissions,
  collapsed,
  onNavigate,
}: {
  permissions: string[];
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const permissionSet = useMemo(() => new Set(permissions), [permissions]);
  const availableItems = APP_NAVIGATION.filter(
    (item) =>
      !item.permissions ||
      item.permissions.some((permission) => permissionSet.has(permission)),
  );

  return (
    <nav aria-label="Điều hướng chính" className="flex flex-1 flex-col gap-1">
      {availableItems.map((item) => {
        const itemPath = item.href.split("?")[0];
        const isActive = item.href.includes("?")
          ? false
          : itemPath === "/app"
            ? pathname === "/app"
            : pathname === itemPath || pathname.startsWith(`${itemPath}/`);
        const Icon = item.icon;

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            title={collapsed ? item.label : undefined}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "group flex min-h-10 items-center rounded-xl text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-primary/20",
              collapsed ? "justify-center px-2" : "gap-3 px-3",
              isActive
                ? "bg-primary-soft text-primary-strong"
                : "text-muted-strong hover:bg-ink/4 hover:text-foreground",
            )}
          >
            <Icon
              className={cn(
                "size-[18px] shrink-0",
                isActive
                  ? "text-primary"
                  : "text-muted group-hover:text-foreground",
              )}
              aria-hidden="true"
            />
            {!collapsed ? <span className="truncate">{item.label}</span> : null}
            {collapsed ? <span className="sr-only">{item.label}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}

function QuickCreateMenu({ permissions }: { permissions: string[] }) {
  const permissionSet = useMemo(() => new Set(permissions), [permissions]);
  const items = QUICK_CREATE_ITEMS.filter((item) =>
    permissionSet.has(item.permission),
  );

  if (items.length === 0) return null;

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-primary px-3.5 text-sm font-semibold text-white shadow-sm shadow-primary/20 outline-none transition hover:bg-primary-strong focus-visible:ring-3 focus-visible:ring-primary/25 sm:px-4"
        >
          <Plus className="size-4" aria-hidden="true" />
          <span className="hidden sm:inline">Tạo mới</span>
          <span className="sr-only sm:hidden">Tạo mới</span>
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className={cn(menuContentClass, "w-72")}
          align="end"
          sideOffset={8}
        >
          <DropdownMenu.Label className="px-3 pb-2 pt-1 text-xs font-semibold uppercase tracking-[0.12em] text-muted">
            Tạo nhanh
          </DropdownMenu.Label>
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <DropdownMenu.Item asChild key={item.href}>
                <Link href={item.href} className={menuItemClass}>
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <span>
                    <span className="block font-semibold">{item.label}</span>
                    <span className="block text-xs text-muted">
                      {item.description}
                    </span>
                  </span>
                </Link>
              </DropdownMenu.Item>
            );
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function NotificationMenu({
  notifications,
  unavailable,
}: {
  notifications: ShellNotification[];
  unavailable?: boolean;
}) {
  const unreadCount = notifications.filter(
    (notification) => !notification.readAt,
  ).length;

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="relative grid size-10 place-items-center rounded-xl text-muted-strong outline-none transition hover:bg-ink/5 hover:text-foreground focus-visible:ring-3 focus-visible:ring-primary/20"
          aria-label={
            unreadCount > 0
              ? `Thông báo, ${unreadCount} chưa đọc`
              : "Thông báo"
          }
        >
          <Bell className="size-[19px]" aria-hidden="true" />
          {unreadCount > 0 ? (
            <span className="absolute right-1.5 top-1.5 grid min-w-4 place-items-center rounded-full bg-danger px-1 text-[9px] font-bold leading-4 text-white">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          ) : null}
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className={cn(menuContentClass, "w-[min(24rem,calc(100vw-2rem))]")}
          align="end"
          sideOffset={8}
        >
          <div className="flex items-center justify-between px-3 py-2">
            <DropdownMenu.Label className="font-semibold">
              Thông báo
            </DropdownMenu.Label>
            {unreadCount > 0 ? (
              <form action={markAllNotificationsReadAction}>
                <DropdownMenu.Item asChild>
                  <button
                    type="submit"
                    className="rounded-lg px-2 py-1 text-xs font-semibold text-primary-strong outline-none hover:bg-primary-soft focus:bg-primary-soft"
                  >
                    Đánh dấu đã đọc
                  </button>
                </DropdownMenu.Item>
              </form>
            ) : null}
          </div>
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          {unavailable ? (
            <p className="px-3 py-5 text-center text-sm text-danger-strong">
              Chưa thể tải thông báo. Vui lòng thử lại sau.
            </p>
          ) : notifications.length === 0 ? (
            <div className="px-4 py-7 text-center">
              <span className="mx-auto mb-3 grid size-10 place-items-center rounded-full bg-primary-soft text-primary">
                <Bell className="size-4" aria-hidden="true" />
              </span>
              <p className="text-sm font-semibold">Bạn đã xem hết</p>
              <p className="mt-1 text-xs text-muted">
                Thông báo mới sẽ xuất hiện tại đây.
              </p>
            </div>
          ) : (
            <div className="max-h-96 overflow-y-auto">
              {notifications.map((notification) => {
                const content = (
                  <>
                    <span
                      className={cn(
                        "mt-1.5 size-2 shrink-0 rounded-full",
                        notification.readAt ? "bg-border" : "bg-primary",
                      )}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">
                        {notification.title}
                      </span>
                      {notification.body ? (
                        <span className="mt-0.5 line-clamp-2 block text-xs leading-5 text-muted">
                          {notification.body}
                        </span>
                      ) : null}
                      <time
                        dateTime={notification.createdAt}
                        className="mt-1 block text-[11px] text-muted"
                      >
                        {new Intl.DateTimeFormat("vi-VN", {
                          dateStyle: "short",
                          timeStyle: "short",
                        }).format(new Date(notification.createdAt))}
                      </time>
                    </span>
                  </>
                );

                return (
                  <form
                    action={markNotificationReadAction}
                    key={notification.id}
                  >
                    <input
                      type="hidden"
                      name="notificationId"
                      value={notification.id}
                    />
                    <input
                      type="hidden"
                      name="returnTo"
                      value={notification.href ?? "/app"}
                    />
                    <DropdownMenu.Item asChild>
                      <button
                        type="submit"
                        className={cn(menuItemClass, "items-start")}
                      >
                        {content}
                      </button>
                    </DropdownMenu.Item>
                  </form>
                );
              })}
            </div>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function UserMenu({ context }: { context: ActiveTenantContext }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="flex min-h-10 items-center gap-2 rounded-xl px-1.5 text-left outline-none transition hover:bg-ink/5 focus-visible:ring-3 focus-visible:ring-primary/20 sm:pr-2.5"
          aria-label="Mở menu tài khoản"
        >
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-primary to-violet text-xs font-bold text-white">
            {initials(context.displayName) || (
              <UserRound className="size-4" aria-hidden="true" />
            )}
          </span>
          <span className="hidden max-w-32 sm:block">
            <span className="block truncate text-xs font-semibold">
              {context.displayName}
            </span>
            <span className="block truncate text-[11px] text-muted">
              {context.roleName}
            </span>
          </span>
          <ChevronsUpDown
            className="hidden size-3.5 text-muted sm:block"
            aria-hidden="true"
          />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className={cn(menuContentClass, "w-64")}
          align="end"
          sideOffset={8}
        >
          <div className="px-3 py-2">
            <p className="truncate text-sm font-semibold">
              {context.displayName}
            </p>
            <p className="mt-0.5 truncate text-xs text-muted">{context.email}</p>
          </div>
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          <DropdownMenu.Item asChild>
            <Link href="/app/cai-dat-ca-nhan" className={menuItemClass}>
              <UserRound className="size-4 text-muted" aria-hidden="true" />
              Hồ sơ cá nhân
            </Link>
          </DropdownMenu.Item>
          <form action={signOutAction}>
            <DropdownMenu.Item asChild>
              <button type="submit" className={menuItemClass}>
                <LogOut className="size-4 text-muted" aria-hidden="true" />
                Đăng xuất
              </button>
            </DropdownMenu.Item>
          </form>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function DesktopSidebar({
  context,
  organizations,
  collapsed,
  onToggle,
}: {
  context: ActiveTenantContext;
  organizations: OrganizationMembershipOption[];
  collapsed: boolean;
  onToggle: () => void;
}) {
  return (
    <aside
      className={cn(
        "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-border bg-surface px-3 py-4 transition-[width] duration-200 md:flex",
        collapsed ? "w-[76px]" : "w-[268px]",
      )}
    >
      <div
        className={cn(
          "mb-4 flex h-11 items-center",
          collapsed ? "justify-center" : "justify-between px-1",
        )}
      >
        <Link href="/app" aria-label="BioCRM - Tổng quan">
          <BrandMark compact={collapsed} />
        </Link>
        {!collapsed ? (
          <button
            type="button"
            onClick={onToggle}
            className="grid size-9 place-items-center rounded-xl text-muted outline-none transition hover:bg-ink/5 hover:text-foreground focus-visible:ring-3 focus-visible:ring-primary/20"
            aria-label="Thu gọn thanh điều hướng"
          >
            <PanelLeftClose className="size-[18px]" aria-hidden="true" />
          </button>
        ) : null}
      </div>
      <div className={cn("mb-4", collapsed && "flex justify-center")}>
        <OrganizationSwitcher
          context={context}
          organizations={organizations}
          collapsed={collapsed}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden pb-3">
        <NavigationLinks
          permissions={context.permissions}
          collapsed={collapsed}
        />
      </div>
      {collapsed ? (
        <button
          type="button"
          onClick={onToggle}
          className="mt-2 grid min-h-10 w-full place-items-center rounded-xl text-muted outline-none transition hover:bg-ink/5 hover:text-foreground focus-visible:ring-3 focus-visible:ring-primary/20"
          aria-label="Mở rộng thanh điều hướng"
        >
          <PanelLeftOpen className="size-[18px]" aria-hidden="true" />
        </button>
      ) : (
        <div className="mt-2 rounded-2xl bg-gradient-to-br from-primary-soft to-sky/8 p-3.5">
          <p className="text-xs font-semibold text-foreground">
            Dữ liệu được bảo vệ
          </p>
          <p className="mt-1 text-[11px] leading-4 text-muted">
            Bạn đang xem theo phạm vi {context.roleName.toLocaleLowerCase("vi")}.
          </p>
        </div>
      )}
    </aside>
  );
}

function MobileNavigation({
  context,
  organizations,
}: {
  context: ActiveTenantContext;
  organizations: OrganizationMembershipOption[];
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          className="grid size-10 shrink-0 place-items-center rounded-xl text-muted-strong outline-none transition hover:bg-ink/5 hover:text-foreground focus-visible:ring-3 focus-visible:ring-primary/20 md:hidden"
          aria-label="Mở điều hướng"
        >
          <Menu className="size-5" aria-hidden="true" />
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-ink/35 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out data-[state=open]:fade-in" />
        <Dialog.Content className="fixed inset-y-0 left-0 z-50 flex w-[min(88vw,320px)] flex-col border-r border-border bg-surface p-4 shadow-2xl outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left">
          <div className="mb-5 flex h-11 items-center justify-between">
            <Dialog.Title asChild>
              <Link href="/app" onClick={() => setOpen(false)}>
                <BrandMark />
              </Link>
            </Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                className="grid size-10 place-items-center rounded-xl text-muted outline-none transition hover:bg-ink/5 hover:text-foreground focus-visible:ring-3 focus-visible:ring-primary/20"
                aria-label="Đóng điều hướng"
              >
                <X className="size-5" aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>
          <div className="mb-4">
            <OrganizationSwitcher
              context={context}
              organizations={organizations}
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto pb-4">
            <NavigationLinks
              permissions={context.permissions}
              onNavigate={() => setOpen(false)}
            />
          </div>
          <div className="border-t border-border pt-4">
            <p className="truncate text-sm font-semibold">
              {context.displayName}
            </p>
            <p className="truncate text-xs text-muted">{context.email}</p>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function AppShell({
  children,
  context,
  organizations,
  notifications,
  notificationsUnavailable,
  primaryColor,
}: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const brandStyle =
    primaryColor && /^#[0-9a-f]{6}$/i.test(primaryColor)
      ? ({
          "--primary": primaryColor,
          "--primary-strong": `color-mix(in srgb, ${primaryColor} 78%, #000)`,
          "--primary-soft": `color-mix(in srgb, ${primaryColor} 12%, #fff)`,
        } as CSSProperties)
      : undefined;

  return (
    <div className="flex min-h-dvh bg-app" style={brandStyle}>
      <a
        href="#main-content"
        className="fixed left-3 top-3 z-[100] -translate-y-20 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white focus:translate-y-0"
      >
        Chuyển đến nội dung chính
      </a>
      <DesktopSidebar
        context={context}
        organizations={organizations}
        collapsed={collapsed}
        onToggle={() => setCollapsed((value) => !value)}
      />
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-40 flex h-16 items-center gap-2 border-b border-border/80 bg-surface/95 px-3 backdrop-blur supports-[backdrop-filter]:bg-surface/85 sm:gap-3 sm:px-5 lg:px-7">
          <MobileNavigation
            context={context}
            organizations={organizations}
          />
          <form
            action="/app/tim-kiem"
            method="get"
            role="search"
            className="relative min-w-0 max-w-xl flex-1"
          >
            <label htmlFor="global-search" className="sr-only">
              Tìm kiếm toàn hệ thống
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-[18px] -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <input
              id="global-search"
              name="q"
              type="search"
              required
              minLength={2}
              placeholder="Tìm khách hàng, liên hệ, cơ hội..."
              className="h-10 w-full rounded-xl border border-transparent bg-ink/4 pl-10 pr-16 text-sm text-foreground outline-none transition placeholder:text-muted/75 hover:bg-ink/5 focus:border-primary/35 focus:bg-surface focus:ring-3 focus:ring-primary/12"
            />
            <button
              type="submit"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-xs font-semibold text-muted outline-none hover:bg-surface hover:text-primary-strong focus-visible:ring-2 focus-visible:ring-primary/20"
            >
              Tìm
            </button>
          </form>
          <QuickCreateMenu permissions={context.permissions} />
          <NotificationMenu
            notifications={notifications}
            unavailable={notificationsUnavailable}
          />
          <UserMenu context={context} />
        </header>
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1600px] p-4 outline-none sm:p-5 lg:p-7"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
