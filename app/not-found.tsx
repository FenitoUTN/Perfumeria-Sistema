import Link from "next/link";

export default function MissingPage() {
  return (
    <main className="content">
      <h1>Página no disponible</h1>
      <Link className="button" href="/">
        Volver al inicio
      </Link>
    </main>
  );
}
