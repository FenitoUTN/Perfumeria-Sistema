import { today } from "./format";

export type Report = {
  sold: number;
  collected: number;
  margin: number;
  late_total: number;
  sales: {
    number: number;
    sold_on: string;
    customer: string;
    total: number;
    margin: number;
  }[];
  payments: {
    number: number;
    paid_on: string;
    customer: string;
    amount: number;
    kind: "deposit" | "payment";
    voided_at: string | null;
    void_reason: string | null;
  }[];
  overdue: {
    number: number;
    customer: string;
    zone: string;
    next_due: string;
    balance: number;
    overdue_amount: number;
  }[];
  perfumes: { perfume: string; units: number; gross: number }[];
};

export function reportPeriod(from?: unknown, through?: unknown) {
  const date = today();
  const valid = (value: unknown): value is string => {
    if (
      typeof value !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      value.startsWith("0000")
    )
      return false;
    const parsed = new Date(`${value}T00:00:00Z`);
    return (
      !Number.isNaN(parsed.valueOf()) &&
      parsed.toISOString().slice(0, 10) === value
    );
  };
  const start = from ?? `${date.slice(0, 7)}-01`;
  const end = through ?? date;
  return valid(start) && valid(end) && start <= end && end <= date
    ? { start, end }
    : null;
}
