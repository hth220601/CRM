import { z } from "zod";

export const stages = [
  {
    name: "Tiếp cận",
    color: "#6885f6",
    chance: 0.2,
    next: "Xác nhận nhu cầu và ngân sách",
  },
  {
    name: "Báo giá",
    color: "#9766df",
    chance: 0.5,
    next: "Gọi xác nhận khách đã nhận báo giá",
  },
  {
    name: "Đàm phán",
    color: "#df8b21",
    chance: 0.8,
    next: "Chốt điều khoản và ngày giao hàng",
  },
  {
    name: "Đã thắng",
    color: "#0ca77d",
    chance: 1,
    next: "Bàn giao cho bộ phận triển khai",
  },
];

export const dealSchema = z.object({
  id: z.string().min(1),
  product: z.string().trim().min(1).max(90),
  company: z.string().trim().min(1).max(90),
  owner: z.string().trim().min(1).max(50),
  amount: z.number().int().positive().max(999999999999),
  stage: z.number().int().min(0).max(3),
  due: z.iso.date(),
  note: z.string().max(500),
});
export type Deal = z.infer<typeof dealSchema>;
export const boardSchema = z.array(dealSchema);

export function dateKey(offset = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

export function examples(): Deal[] {
  const rows: [string, string, number, number, number][] = [
    ["Máy ly tâm lạnh", "Phòng khám An Khang", 85, 0, 0],
    ["Bộ kit tách chiết DNA", "Viện Sinh học Á Châu", 46, 0, 3],
    ["Tủ an toàn sinh học", "Dược phẩm Minh Châu", 145, 0, 6],
    ["Hệ thống Real-time PCR", "Trung tâm Gen Việt", 420, 1, -1],
    ["Máy đọc đĩa ELISA", "Bệnh viện Hòa An", 185, 1, 4],
    ["Gói hóa chất xét nghiệm", "Lab Đông Dương", 62, 1, 5],
    ["Kính hiển vi huỳnh quang", "Viện Nghiên cứu Nam Việt", 320, 2, 0],
    ["Hệ thống lọc nước", "BioLab Sài Gòn", 118, 2, 2],
    ["Máy phân tích huyết học", "Bệnh viện An Phúc", 270, 3, -2],
    ["Bộ pipet điện tử", "Trung tâm Y khoa Việt", 54, 3, -4],
  ];
  return rows.map(([product, company, amount, stage, offset], i) => ({
    id: "bio-" + i,
    company,
    product,
    amount: amount * 1000000,
    stage,
    due: dateKey(offset),
    owner: ["Minh Anh", "Quang Huy", "Thu Hà"][i % 3],
    note: "",
  }));
}

export const sum = (items: Deal[]) => items.reduce((a, b) => a + b.amount, 0);
export function report(items: Deal[]) {
  const open = items.filter((d) => d.stage !== 3);
  const won = items.filter((d) => d.stage === 3);
  return {
    open: sum(open),
    won: sum(won),
    count: won.length,
    forecast: Math.round(
      open.reduce((a, d) => a + d.amount * stages[d.stage].chance, 0),
    ),
  };
}

export function normalize(value: string) {
  return value
    .toLocaleLowerCase("vi")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .trim();
}
