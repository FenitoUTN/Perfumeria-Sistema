"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="content">
      <h1>No se pudo cargar la pantalla</h1>
      <p className="intro">Intenta de nuevo en unos segundos.</p>
      <button className="button" onClick={reset}>
        Volver a intentar
      </button>
    </main>
  );
}
