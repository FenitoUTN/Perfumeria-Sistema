"use client";

import { useState } from "react";
import { money, frequency } from "@/lib/format";
import { Field, Form, Submit, type Action } from "../../../ui";
import type { Perfume } from "../../perfumes/perfume-form";

type Row = { key: number; id: string; qty: number; price: number };

export function SaleForm({
  action,
  products,
  customers,
  customer,
  today,
  imported,
}: {
  action: Action;
  products: Perfume[];
  customers: { id: string; name: string; cedula: string }[];
  customer?: string;
  today: string;
  imported: boolean;
}) {
  const [rows, setRows] = useState<Row[]>([
    { key: 0, id: "", qty: 1, price: 0 },
  ]);
  const [deposit, setDeposit] = useState(0);
  const [opening, setOpening] = useState(0);
  const patch = (key: number, update: Partial<Row>) =>
    setRows(rows.map((row) => (row.key === key ? { ...row, ...update } : row)));
  const total = rows.reduce(
    (sum, row) =>
      sum +
      row.qty *
        (imported
          ? row.price
          : (products.find((product) => product.id === row.id)?.price ?? 0)),
    0,
  );

  return (
    <Form action={action}>
      <label className="field">
        Cliente
        <select name="customer" required defaultValue={customer ?? ""}>
          <option disabled value="">
            Selecciona un cliente
          </option>
          {customers.map((person) => (
            <option value={person.id} key={person.id}>
              {person.name} · {person.cedula}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="line-items">
        <legend>Perfumes</legend>
        {rows.map((row) => {
          const product = products.find((item) => item.id === row.id);
          const max = imported ? 1000 : Math.min(product?.stock ?? 1000, 1000);
          return (
            <div className="sale-line" key={row.key}>
              <label className="field">
                Perfume
                <select
                  name="perfume"
                  required
                  value={row.id}
                  onChange={(event) => {
                    const id = event.target.value;
                    const selected = products.find((item) => item.id === id);
                    patch(row.key, {
                      id,
                      price: selected?.price ?? 0,
                      qty: Math.min(
                        row.qty || 1,
                        imported ? 1000 : (selected?.stock ?? 1),
                      ),
                    });
                  }}
                >
                  <option disabled value="">
                    Selecciona un perfume
                  </option>
                  {products.map((item) => (
                    <option
                      key={item.id}
                      value={item.id}
                      disabled={rows.some(
                        (other) =>
                          other.key !== row.key && other.id === item.id,
                      )}
                    >
                      {item.name} · {item.brand} · {item.size_ml} ml ·{" "}
                      {money(item.price)}
                    </option>
                  ))}
                </select>
              </label>
              <div className="field-pair">
                <label className="field">
                  Cantidad
                  <input
                    type="number"
                    name="quantity"
                    inputMode="numeric"
                    min={1}
                    max={max}
                    required
                    value={row.qty || ""}
                    onChange={(event) =>
                      patch(row.key, { qty: Number(event.target.value) })
                    }
                  />
                </label>
                {imported && (
                  <label className="field">
                    Precio original (₡)
                    <input
                      type="number"
                      name="unit_price"
                      inputMode="numeric"
                      min={1}
                      max={100000000}
                      required
                      value={row.price || ""}
                      onChange={(event) =>
                        patch(row.key, { price: Number(event.target.value) })
                      }
                    />
                  </label>
                )}
              </div>
              {rows.length > 1 && (
                <button
                  type="button"
                  className="quiet remove"
                  onClick={() =>
                    setRows(rows.filter((item) => item.key !== row.key))
                  }
                >
                  Quitar perfume
                </button>
              )}
            </div>
          );
        })}
        {rows.length < Math.min(50, products.length) && (
          <button
            type="button"
            className="button secondary"
            onClick={() =>
              setRows([
                ...rows,
                {
                  key: Math.max(...rows.map((row) => row.key)) + 1,
                  id: "",
                  qty: 1,
                  price: 0,
                },
              ])
            }
          >
            Agregar perfume
          </button>
        )}
      </fieldset>
      <div className="field-pair">
        <label className="field">
          Prima (₡)
          <input
            type="number"
            name="deposit"
            inputMode="numeric"
            required
            min={0}
            max={total}
            value={Number.isNaN(deposit) ? "" : deposit}
            onChange={(event) => setDeposit(event.target.valueAsNumber)}
          />
        </label>
        <Field
          label="Fecha de venta"
          type="date"
          name="sold_on"
          value={today}
          max={today}
        />
        {imported && (
          <>
            <label className="field">
              Abonos previos sin la prima (₡)
              <input
                type="number"
                name="opening"
                inputMode="numeric"
                required
                min={0}
                max={Math.max(0, total - (deposit || 0))}
                value={Number.isNaN(opening) ? "" : opening}
                onChange={(event) => setOpening(event.target.valueAsNumber)}
              />
            </label>
            <Field
              label="Fecha de corte"
              type="date"
              name="cutoff"
              value={today}
              max={today}
            />
          </>
        )}
        <Field label="Primer vencimiento" type="date" name="first_due" />
        <Field
          label="Monto de la cuota (₡)"
          type="number"
          name="installment"
          min={1}
          max={100000000}
        />
      </div>
      <label className="field">
        Frecuencia
        <select name="cadence" defaultValue="weekly">
          {Object.entries(frequency).map(([key, title]) => (
            <option key={key} value={key}>
              {title}
            </option>
          ))}
        </select>
      </label>
      <dl className="facts">
        <div>
          <dt>Total</dt>
          <dd>{money(total)}</dd>
        </div>
        <div>
          <dt>Saldo calculado</dt>
          <dd>{money(Math.max(0, total - (deposit || 0) - (opening || 0)))}</dd>
        </div>
      </dl>
      <Submit>{imported ? "Importar tarjeta" : "Emitir tarjeta"}</Submit>
    </Form>
  );
}
