import type { Metadata } from "next";
import "./styles.css";

export const metadata: Metadata = {
  title: { default: "Perfumería · Cobros", template: "%s · Perfumería" },
  description: "Tarjetas y cobros de la perfumería",
  robots: { index: false, follow: false },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es-CR">
      <body>{children}</body>
    </html>
  );
}
