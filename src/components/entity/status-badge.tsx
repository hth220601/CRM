import { Badge } from "@/src/components/ui/badge";

const statusLabels: Record<string, string> = {
  active: "Đang hoạt động",
  inactive: "Ngừng hoạt động",
  prospect: "Tiềm năng",
  customer: "Khách hàng",
  planned: "Đã lên lịch",
  in_progress: "Đang thực hiện",
  completed: "Hoàn thành",
  cancelled: "Đã hủy",
  open: "Đang mở",
  won: "Thắng",
  lost: "Thua",
  draft: "Bản nháp",
  pending_approval: "Chờ duyệt",
  approved: "Đã duyệt",
  rejected: "Từ chối",
  sent: "Đã gửi",
  viewed: "Đã xem",
  accepted: "Đã chấp nhận",
  expired: "Hết hạn",
  confirmed: "Đã xác nhận",
  processing: "Đang xử lý",
  partially_delivered: "Giao một phần",
  delivered: "Đã giao",
  unpaid: "Chưa thanh toán",
  partially_paid: "Thanh toán một phần",
  paid: "Đã thanh toán",
  overdue: "Quá hạn",
  posted: "Đã ghi nhận",
  reversed: "Đã đảo",
  discontinued: "Ngừng kinh doanh",
};

const statusTones: Record<
  string,
  "neutral" | "primary" | "success" | "warning" | "danger" | "sky"
> = {
  active: "success",
  completed: "success",
  won: "success",
  approved: "success",
  accepted: "success",
  delivered: "success",
  paid: "success",
  posted: "success",
  pending_approval: "warning",
  partially_delivered: "warning",
  partially_paid: "warning",
  overdue: "danger",
  rejected: "danger",
  lost: "danger",
  cancelled: "danger",
  expired: "danger",
  in_progress: "sky",
  processing: "sky",
  sent: "sky",
  viewed: "sky",
  draft: "neutral",
  planned: "primary",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge tone={statusTones[status] ?? "neutral"}>
      {statusLabels[status] ?? status}
    </Badge>
  );
}

