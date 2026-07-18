import type { ActiveTenantContext } from "@/src/lib/tenant/context";
import { isFeatureEnabled } from "@/src/lib/entitlements";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";

export const CUSTOM_FIELD_ENTITY_TYPES = [
  "customer",
  "contact",
  "opportunity",
  "product",
  "quotation",
  "order",
] as const;

export const CUSTOM_FIELD_DATA_TYPES = [
  "text",
  "long_text",
  "number",
  "currency",
  "percentage",
  "date",
  "datetime",
  "checkbox",
  "single_select",
  "multi_select",
  "url",
  "email",
  "phone",
] as const;

export type CustomFieldEntityType =
  (typeof CUSTOM_FIELD_ENTITY_TYPES)[number];
export type CustomFieldDataType = (typeof CUSTOM_FIELD_DATA_TYPES)[number];

export interface CustomFieldDefinition {
  id: string;
  entityType: CustomFieldEntityType;
  internalKey: string;
  label: string;
  dataType: CustomFieldDataType;
  isRequired: boolean;
  options: string[];
  displayOrder: number;
  isActive: boolean;
}

export interface EntityCustomField extends CustomFieldDefinition {
  value: string | string[] | boolean | null;
}

function optionsFrom(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function mapDefinition(row: Record<string, unknown>): CustomFieldDefinition {
  return {
    id: row.id as string,
    entityType: row.entity_type as CustomFieldEntityType,
    internalKey: row.internal_key as string,
    label: row.label as string,
    dataType: row.data_type as CustomFieldDataType,
    isRequired: Boolean(row.is_required),
    options: optionsFrom(row.options),
    displayOrder: Number(row.display_order ?? 0),
    isActive: Boolean(row.is_active),
  };
}

export async function getCustomFieldDefinitions(
  context: ActiveTenantContext,
): Promise<CustomFieldDefinition[]> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");
  if (
    !(await isFeatureEnabled(
      supabase,
      context.organizationId,
      "custom_fields",
    ))
  ) {
    return [];
  }
  const { data, error } = await supabase
    .from("custom_field_definitions")
    .select(
      "id, entity_type, internal_key, label, data_type, is_required, options, display_order, is_active",
    )
    .eq("organization_id", context.organizationId)
    .is("deleted_at", null)
    .order("entity_type")
    .order("display_order")
    .order("label");
  if (error) {
    throw new Error(`Không thể tải trường tùy chỉnh: ${error.message}`);
  }
  return (data ?? []).map((row) =>
    mapDefinition(row as Record<string, unknown>),
  );
}

export async function getEntityCustomFields(
  context: ActiveTenantContext,
  entityType: CustomFieldEntityType,
  entityId: string,
): Promise<EntityCustomField[]> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");
  if (
    !(await isFeatureEnabled(
      supabase,
      context.organizationId,
      "custom_fields",
    ))
  ) {
    return [];
  }
  const { data: definitions, error: definitionError } = await supabase
    .from("custom_field_definitions")
    .select(
      "id, entity_type, internal_key, label, data_type, is_required, options, display_order, is_active",
    )
    .eq("organization_id", context.organizationId)
    .eq("entity_type", entityType)
    .eq("is_active", true)
    .is("deleted_at", null)
    .order("display_order")
    .order("label");
  if (definitionError) {
    throw new Error(
      `Không thể tải cấu hình trường tùy chỉnh: ${definitionError.message}`,
    );
  }
  const definitionRows = (definitions ?? []) as Record<string, unknown>[];
  if (definitionRows.length === 0) return [];
  const { data: values, error: valuesError } = await supabase
    .from("custom_field_values")
    .select(
      "definition_id, text_value, number_value, boolean_value, date_value, datetime_value, json_value",
    )
    .eq("organization_id", context.organizationId)
    .eq("entity_id", entityId)
    .in(
      "definition_id",
      definitionRows.map((row) => row.id as string),
    );
  if (valuesError) {
    throw new Error(
      `Không thể tải giá trị trường tùy chỉnh: ${valuesError.message}`,
    );
  }
  const valueByDefinition = new Map(
    ((values ?? []) as Record<string, unknown>[]).map((row) => [
      row.definition_id as string,
      row,
    ]),
  );

  return definitionRows.map((row) => {
    const definition = mapDefinition(row);
    const stored = valueByDefinition.get(definition.id);
    let value: EntityCustomField["value"] = null;
    if (stored) {
      if (definition.dataType === "checkbox") {
        value =
          typeof stored.boolean_value === "boolean"
            ? stored.boolean_value
            : false;
      } else if (definition.dataType === "multi_select") {
        value = optionsFrom(stored.json_value);
      } else if (
        definition.dataType === "number" ||
        definition.dataType === "currency" ||
        definition.dataType === "percentage"
      ) {
        value =
          stored.number_value === null ||
          stored.number_value === undefined
            ? null
            : String(stored.number_value);
      } else if (definition.dataType === "date") {
        value = (stored.date_value as string | null) ?? null;
      } else if (definition.dataType === "datetime") {
        const raw = (stored.datetime_value as string | null) ?? null;
        value = raw ? raw.slice(0, 16) : null;
      } else {
        value = (stored.text_value as string | null) ?? null;
      }
    }
    return { ...definition, value };
  });
}
