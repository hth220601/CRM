"use client";

import { useActionState, useState } from "react";
import { FileSpreadsheet, Upload } from "lucide-react";
import { SubmitButton } from "@/src/components/auth/submit-button";
import { Alert } from "@/src/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/src/components/ui/card";
import { uploadProductImportAction, type ProductImportActionState } from "@/src/server/actions/product-import";

const initial: ProductImportActionState = { ok: false, error: "" };

export function ProductImportUpload() {
  const [state, action] = useActionState(uploadProductImportAction, initial);
  const [file, setFile] = useState<File | null>(null);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Tải tệp sản phẩm</CardTitle>
        <CardDescription>
          Tối đa 20 MB và 10.000 dòng. Tệp được kiểm tra định dạng, chữ ký và công thức trước khi staging.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!state.ok && state.error ? <Alert tone="danger" className="mb-4">{state.error}</Alert> : null}
        <form action={action} className="space-y-4">
          <label className="grid min-h-44 cursor-pointer place-items-center rounded-2xl border-2 border-dashed border-border p-6 text-center hover:border-primary/40 hover:bg-primary/[0.025]">
            <span>
              <FileSpreadsheet className="mx-auto size-9 text-primary" />
              <span className="mt-3 block font-semibold">{file?.name ?? "Kéo thả hoặc chọn Excel / CSV"}</span>
              <span className="mt-1 block text-sm text-muted">
                {file ? `${(file.size / 1024).toFixed(1)} KB · ${file.type || "Không rõ MIME"}` : ".xlsx hoặc .csv"}
              </span>
            </span>
            <input
              type="file"
              name="file"
              required
              accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              onChange={(event) => setFile(event.currentTarget.files?.[0] ?? null)}
              className="mt-4 block max-w-full text-sm"
            />
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <a href="/api/products/import/template" className="inline-flex min-h-10 items-center rounded-xl border px-4 text-sm font-semibold hover:border-primary/35">
              Tải file mẫu
            </a>
            <SubmitButton pendingLabel="Đang đọc workbook...">
              <Upload className="size-4" />
              Tải lên và xem trước
            </SubmitButton>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
