function isoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function resolveTargetPeriod(
  periodType: "month" | "quarter" | "year",
  periodKey: string,
) {
  if (periodType === "month") {
    const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(periodKey);
    if (!match) throw new Error("Kỳ tháng phải theo định dạng YYYY-MM.");
    const year = Number(match[1]);
    const month = Number(match[2]);
    return {
      start: isoDate(new Date(Date.UTC(year, month - 1, 1))),
      end: isoDate(new Date(Date.UTC(year, month, 0))),
    };
  }
  if (periodType === "quarter") {
    const match = /^(\d{4})-Q([1-4])$/.exec(periodKey.toUpperCase());
    if (!match) throw new Error("Kỳ quý phải theo định dạng YYYY-Q1.");
    const year = Number(match[1]);
    const startMonth = (Number(match[2]) - 1) * 3;
    return {
      start: isoDate(new Date(Date.UTC(year, startMonth, 1))),
      end: isoDate(new Date(Date.UTC(year, startMonth + 3, 0))),
    };
  }
  const match = /^(\d{4})$/.exec(periodKey);
  if (!match) throw new Error("Kỳ năm phải theo định dạng YYYY.");
  const year = Number(match[1]);
  return { start: `${year}-01-01`, end: `${year}-12-31` };
}
