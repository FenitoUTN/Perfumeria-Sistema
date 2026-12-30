import { redirect } from "next/navigation";
import { account } from "@/lib/auth";
import { configured } from "@/lib/supabase";
import { Field, Form, Submit } from "../ui";
import { signIn } from "./actions";

export const dynamic = "force-dynamic";

export default async function Login() {
  if (await account()) redirect("/");
  return (
    <main className="login">
      <div className="login-brand">
        <span aria-hidden="true" className="brand-mark">
          ✦
        </span>
        <p>Perfumería</p>
      </div>
      <div className="login-body">
        <h1>Iniciar sesión</h1>
        {!configured() && (
          <div className="fields intro">
            <p className="muted">
              Explora la aplicación con datos de ejemplo y sin iniciar sesión.
            </p>
            <a className="button" href="/demo.html">
              Abrir demo
            </a>
          </div>
        )}
        <Form action={signIn}>
          <Field label="Correo electrónico" name="email" type="email" />
          <Field label="Contraseña" name="password" type="password" />
          <Submit>Ingresar</Submit>
        </Form>
      </div>
    </main>
  );
}
