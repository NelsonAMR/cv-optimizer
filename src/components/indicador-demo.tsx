import { FlaskConical } from "lucide-react";

/**
 * Indicación visible de que los resultados mostrados provienen de la
 * demostración con datos ficticios y no del CV del usuario (constitution.md:
 * nunca presentar algo parcial o ajeno como si fuera real).
 */
export function IndicadorDemo() {
  return (
    <div
      role="note"
      className="flex items-start gap-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3"
    >
      <FlaskConical className="mt-0.5 size-4 shrink-0 text-warning-text" aria-hidden="true" />
      <p className="text-sm leading-relaxed text-foreground">
        <strong className="font-semibold">Demostración con datos ficticios.</strong> Estos resultados
        no provienen de tu CV: son un ejemplo predefinido para explorar la interfaz.
      </p>
    </div>
  );
}