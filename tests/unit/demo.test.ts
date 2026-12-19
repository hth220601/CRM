import { describe, expect, it } from "vitest";
import { boardSchema, examples, normalize, report } from "../../app/demo/model";

describe("BioCRM demo", () => {
  it("counts weighted pipeline separately from closed revenue", () => {
    const data = examples().slice(0, 2);
    data[1].stage = 3;
    expect(report(data)).toEqual({
      open: 85000000,
      won: 46000000,
      forecast: 17000000,
      count: 1,
    });
  });
  it("matches unaccented Vietnamese queries", () => {
    expect(normalize(" Đàm phán ")).toBe("dam phan");
  });
  it("rejects corrupted local records", () => {
    const data = examples();
    expect(boardSchema.safeParse(data).success).toBe(true);
    data[0].stage = 7;
    expect(boardSchema.safeParse(data).success).toBe(false);
  });
});
