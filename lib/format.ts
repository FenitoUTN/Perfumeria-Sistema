export const money = (value: number) =>
  `₡${String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
export const dateLabel = (iso: string) =>
  iso.slice(0, 10).split("-").reverse().join("/");
export const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Costa_Rica" }).format(
    new Date(),
  );
export const cardNumber = (number: number) => String(number).padStart(3, "0");
export const frequency = {
  weekly: "Semanal",
  fortnightly: "Quincenal",
  monthly: "Mensual",
} as const;
export const stateLabel = {
  current: "Al día",
  overdue: "Atrasado",
  paid: "Cancelado",
} as const;
