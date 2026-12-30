import { Field, Form, Submit } from "../../ui";
import { savePerfume } from "./actions";

export type Perfume = {
  id: string;
  name: string;
  brand: string;
  size_ml: number;
  price: number;
  stock: number;
};
export function PerfumeForm({
  perfume,
  cost,
}: {
  perfume?: Perfume;
  cost?: number;
}) {
  return (
    <Form action={savePerfume.bind(null, perfume?.id ?? null)}>
      <div className="field-pair">
        <Field
          label="Nombre"
          name="name"
          value={perfume?.name}
          maxLength={100}
        />
        <Field
          label="Marca"
          name="brand"
          value={perfume?.brand}
          maxLength={100}
        />
      </div>
      <div className="field-pair">
        <Field
          label="Tamaño (ml)"
          name="size"
          type="number"
          min={1}
          max={10000}
          value={perfume?.size_ml}
        />
        <Field
          label="Precio (₡)"
          name="price"
          type="number"
          min={1}
          max={100000000}
          value={perfume?.price}
        />
        <Field
          label="Costo (₡)"
          name="cost"
          type="number"
          min={0}
          max={100000000}
          value={cost}
        />
        <Field
          label={perfume ? "Nuevo conteo (opcional)" : "Existencias iniciales"}
          name="stock"
          type="number"
          min={0}
          max={100000}
          value={perfume ? undefined : 0}
          required={!perfume}
        />
      </div>
      <Submit>Guardar perfume</Submit>
    </Form>
  );
}
