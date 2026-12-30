"use client";

import {
  createContext,
  startTransition,
  useActionState,
  useContext,
  useState,
  type ReactNode,
} from "react";
import { money } from "@/lib/format";

export type FormResult = { error?: string };
export type Action = (
  previous: FormResult,
  data: FormData,
) => Promise<FormResult>;

const Pending = createContext(false);

export function Submit({
  children,
  danger = false,
}: {
  children: ReactNode;
  danger?: boolean;
}) {
  const pending = useContext(Pending);
  return (
    <button
      className={danger ? "button danger" : "button"}
      type="submit"
      disabled={pending}
    >
      {pending ? "Guardando…" : children}
    </button>
  );
}

export function Form({
  action,
  children,
  className,
}: {
  action: Action;
  children: ReactNode;
  className?: string;
}) {
  const [result, dispatch, pending] = useActionState(action, {});
  return (
    <Pending.Provider value={pending}>
      <form
        action={dispatch}
        className={className ?? "fields"}
        onSubmit={(event) => {
          event.preventDefault();
          if (pending) return;
          const data = new FormData(event.currentTarget);
          startTransition(() => dispatch(data));
        }}
      >
        {children}
        {result.error && (
          <p className="error" role="alert">
            {result.error}
          </p>
        )}
      </form>
    </Pending.Provider>
  );
}

export function Field({
  label,
  name,
  type = "text",
  value,
  maxLength,
  min,
  max,
  required = true,
}: {
  label: string;
  name: string;
  type?: string;
  value?: string | number;
  maxLength?: number;
  min?: string | number;
  max?: string | number;
  required?: boolean;
}) {
  return (
    <label className="field">
      {label}
      <input
        name={name}
        type={type}
        defaultValue={value}
        required={required}
        min={min}
        max={max}
        maxLength={maxLength}
        inputMode={type === "number" ? "numeric" : undefined}
        autoComplete={
          name === "email"
            ? "username"
            : name === "password"
              ? "current-password"
              : undefined
        }
      />
    </label>
  );
}

export function PaymentPanel({
  action,
  balance,
  suggested,
  today,
  earliest,
}: {
  action: Action;
  balance: number;
  suggested: number;
  today: string;
  earliest: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="payment-dock no-print">
      {open ? (
        <section className="payment-panel" aria-label="Registrar abono">
          <div className="section-heading">
            <h2>Registrar abono</h2>
            <button
              className="quiet"
              type="button"
              onClick={() => setOpen(false)}
            >
              Cerrar
            </button>
          </div>
          <Form action={action}>
            <p className="muted">Saldo pendiente {money(balance)}</p>
            <div className="field-pair">
              <Field
                label="Monto en colones"
                name="amount"
                type="number"
                min={1}
                max={balance}
                value={suggested}
              />
              <Field
                label="Fecha del abono"
                name="date"
                type="date"
                min={earliest}
                max={today}
                value={today}
              />
            </div>
            <Submit>Confirmar abono</Submit>
          </Form>
        </section>
      ) : (
        <button type="button" className="button" onClick={() => setOpen(true)}>
          Registrar abono
        </button>
      )}
    </div>
  );
}

export function PrintButton() {
  return (
    <button
      type="button"
      className="button secondary"
      onClick={() => window.print()}
    >
      Imprimir o guardar PDF
    </button>
  );
}
