import { redirect } from "next/navigation";

import { LoginForm } from "@/components/auth/login-form";
import { AppMark } from "@/components/brand/app-mark";
import { readSessionCookie } from "@/lib/auth/cookies";

export const metadata = { title: "Iniciar sesión" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ expired?: string }>;
}) {
  const [session, query] = await Promise.all([
    readSessionCookie(),
    searchParams,
  ]);
  if (session) {
    redirect("/");
  }

  return (
    <main className="login-page" id="main-content">
      <div className="login-page__ambient" aria-hidden="true" />
      <section className="login-shell" aria-labelledby="login-title">
        <div className="login-intro">
          <AppMark />
          <p className="eyebrow">UCASAL Student</p>
          <h1 id="login-title">
            Todo tu campus,
            <br />
            <span>sin todo el caos.</span>
          </h1>
          <p>Una forma más directa de entrar a tus materias desde el iPhone.</p>
        </div>
        <LoginForm sessionExpired={query.expired === "1"} />
        <p className="login-campus">Campus Economía y Administración</p>
      </section>
    </main>
  );
}
