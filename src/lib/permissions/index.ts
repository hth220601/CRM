export const DATA_SCOPES = ["own", "team", "organization"] as const;

export type DataScope = (typeof DATA_SCOPES)[number];
export type PermissionInput = Iterable<string>;

export interface AuthorizationContext {
  readonly organizationId: string;
  readonly userId: string;
  readonly teamIds?: Iterable<string>;
  readonly permissions: PermissionInput;
  readonly dataScope: DataScope;
}

export interface ScopedRecord {
  readonly organizationId: string;
  readonly ownerId?: string | null;
  readonly teamId?: string | null;
}

const SCOPE_RANK: Readonly<Record<DataScope, number>> = Object.freeze({
  own: 0,
  team: 1,
  organization: 2,
});

const PERMISSION_PATTERN = /^(?:\*|[a-z0-9]+(?:[._:-][a-z0-9]+)*(?:\.\*)?)$/;

export function normalizePermission(permission: string): string {
  const normalized = permission.trim().toLowerCase();
  if (!PERMISSION_PATTERN.test(normalized)) {
    throw new TypeError(`Invalid permission identifier: ${permission}`);
  }
  return normalized;
}

export function createPermissionSet(permissions: PermissionInput): ReadonlySet<string> {
  return new Set(Array.from(permissions, normalizePermission));
}

function grantMatches(grant: string, required: string): boolean {
  if (grant === "*" || grant === required) return true;
  if (!grant.endsWith(".*")) return false;
  return required.startsWith(grant.slice(0, -1));
}

export function hasPermission(
  permissions: PermissionInput,
  requiredPermission: string,
): boolean {
  const required = normalizePermission(requiredPermission);
  for (const permission of permissions) {
    if (grantMatches(normalizePermission(permission), required)) return true;
  }
  return false;
}

export function hasEveryPermission(
  permissions: PermissionInput,
  requiredPermissions: readonly string[],
): boolean {
  const grants = createPermissionSet(permissions);
  return requiredPermissions.every((permission) => hasPermission(grants, permission));
}

export function hasAnyPermission(
  permissions: PermissionInput,
  requiredPermissions: readonly string[],
): boolean {
  const grants = createPermissionSet(permissions);
  return requiredPermissions.some((permission) => hasPermission(grants, permission));
}

export function isScopeAtLeast(actual: DataScope, required: DataScope): boolean {
  return SCOPE_RANK[actual] >= SCOPE_RANK[required];
}

export function mostPermissiveScope(scopes: readonly DataScope[]): DataScope {
  if (scopes.length === 0) return "own";
  return scopes.reduce((selected, candidate) =>
    SCOPE_RANK[candidate] > SCOPE_RANK[selected] ? candidate : selected,
  );
}

export function isRecordWithinScope(
  context: Pick<
    AuthorizationContext,
    "organizationId" | "userId" | "teamIds" | "dataScope"
  >,
  record: ScopedRecord,
): boolean {
  if (context.organizationId !== record.organizationId) return false;

  if (context.dataScope === "organization") return true;
  if (record.ownerId === context.userId) return true;
  if (context.dataScope === "own") return false;
  if (!record.teamId) return false;

  return new Set(context.teamIds ?? []).has(record.teamId);
}

export function canAccessRecord(
  context: AuthorizationContext,
  requiredPermission: string,
  record: ScopedRecord,
): boolean {
  return (
    hasPermission(context.permissions, requiredPermission) &&
    isRecordWithinScope(context, record)
  );
}
