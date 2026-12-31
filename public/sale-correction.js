export function saleCorrectionVersion(items, dues) {
  return JSON.stringify([
    items.map(({ name, price, qty }) => [name, price, qty]),
    dues.map(({ id, date, amount, paid, locked }) => [id, date, amount, paid, Boolean(locked)])
  ]);
}

export function correctedSchedule(dues, difference, today) {
  if (!difference) return { updates: [] };

  const unpaid = dues.filter(due => due.paid < due.amount);
  if (difference > 0) {
    const last = unpaid.at(-1);
    if (last) return { updates: [{ ...last, amount: last.amount + difference }] };

    const lastDate = dues.at(-1)?.date ?? today;
    return { updates: [], addition: { date: lastDate > today ? lastDate : today, amount: difference } };
  }

  const updates = [];
  let reduction = -difference;
  for (const due of unpaid.reverse()) {
    // A linked installment with only canceled payments must retain a positive amount.
    const minimum = Math.max(due.paid, due.locked ? 1 : 0);
    const decrease = Math.min(reduction, due.amount - minimum);
    if (decrease) updates.push({ ...due, amount: due.amount - decrease });
    reduction -= decrease;
    if (!reduction) break;
  }
  return reduction ? null : { updates: updates.reverse() };
}
