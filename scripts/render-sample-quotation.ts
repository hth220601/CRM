import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { SAMPLE_QUOTATION } from "@/src/server/pdf/sample-quotation";
import { renderQuotationPdf } from "@/src/server/pdf/quotation";

const outputDirectory = path.join(process.cwd(), "output", "pdf");
const outputPath = path.join(outputDirectory, "bao-gia-mau.pdf");
const stressOutputPath = path.join(outputDirectory, "bao-gia-mau-nhieu-dong.pdf");

await mkdir(outputDirectory, { recursive: true });
await writeFile(outputPath, await renderQuotationPdf(SAMPLE_QUOTATION));
const stressQuotation = structuredClone(SAMPLE_QUOTATION);
if (stressQuotation.currentVersion) {
  const sourceItems = stressQuotation.currentVersion.items;
  stressQuotation.currentVersion.items = Array.from(
    { length: 32 },
    (_, index) => ({
      ...sourceItems[index % sourceItems.length],
      id: `50000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      lineNumber: index + 1,
      name: `${sourceItems[index % sourceItems.length].name} - cấu hình ${index + 1}`,
    }),
  );
}
await writeFile(
  stressOutputPath,
  await renderQuotationPdf(stressQuotation),
);

console.log(outputPath);
console.log(stressOutputPath);
