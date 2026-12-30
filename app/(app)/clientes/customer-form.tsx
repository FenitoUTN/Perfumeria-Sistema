import { Field, Form, Submit } from "../../ui";
import { saveCustomer } from "./actions";

export type Zone = { id: string; name: string };
export type Customer = {
  id: string;
  name: string;
  cedula: string;
  phone: string;
  address: string;
  zone_id: string;
};

export function CustomerForm({
  customer,
  zones,
}: {
  customer?: Customer;
  zones: Zone[];
}) {
  return (
    <Form action={saveCustomer.bind(null, customer?.id ?? null)}>
      <Field
        label="Nombre"
        name="name"
        value={customer?.name}
        maxLength={120}
      />
      <div className="field-pair">
        <Field
          label="Cédula"
          name="cedula"
          value={customer?.cedula}
          maxLength={40}
        />
        <Field
          label="Teléfono"
          name="phone"
          type="tel"
          value={customer?.phone}
          maxLength={30}
        />
      </div>
      <label className="field">
        Zona
        <select name="zone" required defaultValue={customer?.zone_id ?? ""}>
          <option disabled value="">
            Selecciona una zona
          </option>
          {zones.map((zone) => (
            <option key={zone.id} value={zone.id}>
              {zone.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Dirección
        <textarea
          name="address"
          required
          maxLength={400}
          defaultValue={customer?.address}
        />
      </label>
      <Submit>Guardar cliente</Submit>
    </Form>
  );
}
