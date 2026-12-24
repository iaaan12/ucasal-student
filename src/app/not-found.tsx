import { ArrowLeft } from "lucide-react";
import Link from "next/link";

export default function NotFound() {
  return (
    <main className="not-found" id="main-content">
      <p className="eyebrow">404</p>
      <h1>No encontramos esa pantalla</h1>
      <p>Puede que el contenido haya cambiado de lugar.</p>
      <Link href="/">
        <ArrowLeft size={18} aria-hidden="true" /> Volver al inicio
      </Link>
    </main>
  );
}
