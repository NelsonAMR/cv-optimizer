import Link from "next/link";

/**
 * Marca compartida por las dos pantallas. Sin cuentas ni historial: solo la
 * identidad del producto y el regreso al punto de entrada (docs/product/MVP.md).
 */
export function Cabecera() {
  return (
    <header className="border-b border-border/70">
      <div className="mx-auto flex w-full max-w-3xl items-center gap-3 px-4 py-4">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          aria-label="CV Optimizer — volver al inicio"
        >
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary font-heading text-sm font-bold text-primary-foreground">
            CV
          </span>
          <span className="font-heading text-lg font-semibold tracking-tight text-foreground">
            Optimizer<span className="text-coral" aria-hidden="true">.</span>
          </span>
        </Link>
        <p className="ml-auto hidden text-xs text-muted-foreground sm:block">
          Análisis honesto, sugerencias con evidencia.
        </p>
      </div>
    </header>
  );
}