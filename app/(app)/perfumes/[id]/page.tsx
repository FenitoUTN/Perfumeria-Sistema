import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAccount } from "@/lib/auth";
import { money } from "@/lib/format";
import { PerfumeForm, type Perfume } from "../perfume-form";

export default async function PerfumePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ guardado?: string }>;
}) {
  const { id } = await params;
  const { guardado } = await searchParams;
  const { db, profile } = await requireAccount();
  const { data, error } = await db
    .from("perfumes")
    .select("*")
    .eq("id", id)
    .maybeSingle<Perfume>();
  if (error && error.code !== "22P02")
    throw new Error("No se pudo cargar el perfume.");
  if (!data) notFound();
  const cost =
    profile.role === "admin"
      ? await db
          .from("perfume_costs")
          .select("cost")
          .eq("perfume_id", id)
          .single()
      : null;
  return (
    <>
      <Link className="back" href="/perfumes">
        ‹ Perfumes
      </Link>
      <h1>{data.name}</h1>
      {guardado === "1" && (
        <p className="notice" role="status">
          Perfume guardado.
        </p>
      )}
      <dl className="facts">
        <div>
          <dt>Marca</dt>
          <dd>{data.brand}</dd>
        </div>
        <div>
          <dt>Tamaño</dt>
          <dd>{data.size_ml} ml</dd>
        </div>
        <div>
          <dt>Precio</dt>
          <dd>{money(data.price)}</dd>
        </div>
        <div>
          <dt>Existencias</dt>
          <dd>{data.stock}</dd>
        </div>
        {cost?.data && (
          <div>
            <dt>Costo</dt>
            <dd>{money(cost.data.cost)}</dd>
          </div>
        )}
      </dl>
      {cost?.error && (
        <p className="error" role="alert">
          No se pudo cargar el costo.
        </p>
      )}
      {cost?.data && (
        <details className="disclosures">
          <summary>Editar perfume</summary>
          <PerfumeForm perfume={data} cost={cost.data.cost} />
        </details>
      )}
    </>
  );
}
