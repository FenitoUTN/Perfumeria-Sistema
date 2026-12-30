import { money, dateLabel } from "./format";

export type CardState = "current" | "overdue" | "paid";
export type Card = {
  id: string;
  number: number;
  customer_id: string;
  sold_on: string;
  first_due: string;
  cadence: "weekly" | "fortnightly" | "monthly";
  installment: number;
  total: number;
  deposit: number;
  balance: number;
  next_due: string | null;
  business_day: string;
  overdue_amount: number;
  due_amount: number;
  status: CardState;
  suggested: number;
  imported: boolean;
};
export type Payment = {
  id: string;
  paid_on: string;
  recorded_at: string;
  kind: "deposit" | "payment" | "opening";
  amount: number;
  voided_at: string | null;
  void_reason: string | null;
  balance_after: number;
};
export type Stop = {
  id: string;
  number: number;
  name: string;
  zone: string;
  address?: string;
  next_due: string;
  due_amount: number;
  status: CardState;
};
export type Summary = {
  outstanding: number;
  late_customers: number;
  route_count: number;
  today_count: number;
  paid_today: number;
  paid_month: number;
  preview: Stop[];
};

export const weekdays = (date: string) =>
  new Intl.DateTimeFormat("es-CR", {
    weekday: "long",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));

export function whatsapp(phone: string, message: string) {
  const digits = phone.replace(/\D/g, "");
  const number = digits.length === 8 ? `506${digits}` : digits;
  return `https://wa.me/${number}?${new URLSearchParams({ text: message })}`;
}

export function receipt(card: Card, payment: Payment) {
  const label = payment.kind === "deposit" ? "Prima" : "Abono";
  return `Perfumería · Comprobante de pago\nTarjeta N.º ${card.number}\nFecha: ${dateLabel(payment.paid_on)}\n${label}: ${money(payment.amount)}\nSaldo después del pago: ${money(payment.balance_after)}. Gracias por tu pago.`;
}
