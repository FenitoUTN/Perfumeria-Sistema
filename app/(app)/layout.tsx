import Link from "next/link";
import { requireAccount } from "@/lib/auth";
import { signOut } from "../ingreso/actions";

export const dynamic = "force-dynamic";

export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { profile } = await requireAccount();
  return (
    <>
      <header className="masthead no-print">
        <div className="masthead-inner">
          <Link className="brand" href="/">
            <span aria-hidden="true" className="brand-mark">
              ✦
            </span>
            Perfumería
          </Link>
          <form action={signOut}>
            <button className="quiet" aria-label="Cerrar sesión">
              Salir
            </button>
          </form>
        </div>
      </header>
      <nav className="navigation no-print" aria-label="Navegación principal">
        <Link href="/">Inicio</Link>
        <Link href="/clientes">Clientes</Link>
        <Link href="/ventas">Ventas</Link>
        <Link href="/perfumes">Perfumes</Link>
        {profile.role === "admin" && <Link href="/reportes">Reportes</Link>}
      </nav>
      <main className="content">{children}</main>
    </>
  );
}
