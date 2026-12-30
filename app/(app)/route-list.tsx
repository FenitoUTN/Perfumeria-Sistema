import Link from "next/link";
import { cardNumber, dateLabel, money, stateLabel } from "@/lib/format";
import type { Stop } from "@/lib/cards";

export function RouteList({ stops }: { stops: Stop[] }) {
  const zones = Map.groupBy(stops, (stop) => stop.zone);
  return (
    <div className="route-list">
      {Array.from(zones, ([zone, rows]) => (
        <section key={zone} className="zone">
          <h3>{zone}</h3>
          <ul className="ledger-list">
            {rows.map((stop) => (
              <li key={stop.id}>
                <Link className="ledger-row" href={`/ventas/${stop.id}`}>
                  <span>
                    <strong>{stop.name}</strong>
                    <small>
                      Tarjeta {cardNumber(stop.number)} ·{" "}
                      {dateLabel(stop.next_due)}
                    </small>
                    {stop.address && <small>{stop.address}</small>}
                  </span>
                  <span>
                    <strong>{money(stop.due_amount)}</strong>
                    <small className={`state ${stop.status}`}>
                      {stateLabel[stop.status]}
                    </small>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
