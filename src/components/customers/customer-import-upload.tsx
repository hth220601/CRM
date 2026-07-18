"use client";

import Link from "next/link";
import { useActionState } from "react";
import { FileSpreadsheet, Upload } from "lucide-react";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { Alert } from "@/src/components/ui/alert";
import { buttonVariants } from "@/src/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/src/components/ui/card";
import {
  uploadCustomerImportAction,
  type CustomerImportActionState,
} from "@/src/server/actions/customers";

const initialState: CustomerImportActionState = { ok: false, error: "" };

export function CustomerImportUpload() {
  const [state, action] = useActionState(
    uploadCustomerImportAction,
    initialState,
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>Tải tệp dữ liệu</CardTitle>
        <CardDescription>
          Tối đa 10.000 dòng. Công thức spreadsheet bị từ chối; tệp chỉ được
          ghi vào vùng staging cho đến khi bạn xác nhận commit.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!state.ok && state.error ? (
          <Alert tone="danger" className="mb-4">
            {state.error}
          </Alert>
        ) : null}
        <form action={action} className="space-y-4">
          <label className="grid min-h-44 cursor-pointer place-items-center rounded-2xl border-2 border-dashed border-border p-6 text-center transition hover:border-primary/40 hover:bg-primary/[0.025]">
            <span>
              <FileSpreadsheet className="mx-auto size-9 text-primary" />
              <span className="mt-3 block font-semibold">
                Chọn tệp Excel hoặc CSV
              </span>
              <span className="mt-1 block text-sm text-muted">
                .xlsx hoặc .csv, tối đa 20 MB
              </span>
            </span>
            <input
              type="file"
              name="file"
              required
              accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              className="mt-4 block max-w-full text-sm"
            />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              href="/templates/customer-import-template.xlsx"
              className={buttonVariants({ variant: "outline" })}
            >
              Tải tệp mẫu
            </Link>
            <SubmitButton pendingLabel="Đang đọc và staging...">
              <Upload className="size-4" />
              Tải lên
            </SubmitButton>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
