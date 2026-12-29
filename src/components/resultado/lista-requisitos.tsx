import { Check, Minus, X } from "lucide-react";
import type { Requisito } from "@/modules/analyzer/schemas.ts";

/** Icono, texto y clases por estado. El color nunca es el único indicador. */
const ETIQUETA = {
  matched: { texto: "Cumple", Icono: Check, clase: "bg-success/15 text-success-text" },
  partial: { texto: "Parcial", Icono: Minus, clase: "bg-warning/15 text-warning-text" },
  missing: { texto: "Falta", Icono: X, clase: "bg-destructive/15 text-danger-text" },
} as const;

/** Requisitos detectados con su estado y la evidencia textual que los respalda. */
export function ListaRequisitos({ requirements }: { requirements: readonly Requisito[] }) {
  if (requirements.length === 0) {
    return <p className="text-muted-foreground">No se detectaron requisitos en la vacante.</p>;
  }
  return (
    <ul className="flex flex-col gap-3">
      {requirements.map((requisito, indice) => {
        const estado = ETIQUETA[requisito.status];
        const Icono = estado.Icono;
        return (
          <li
            key={`${requisito.description}-${indice}`}
            className="flex flex-col gap-2 rounded-xl border border-border/70 bg-card p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <span className="text-sm font-medium leading-relaxed text-foreground">
                {requisito.description}
              </span>
              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${estado.clase}`}
              >
                <Icono className="size-3" aria-hidden="true" />
                {estado.texto}
              </span>
            </div>
            {requisito.evidence !== null && (
              <blockquote className="break-words [overflow-wrap:anywhere] rounded-lg border-l-2 border-lime bg-lime/15 px-3 py-2 text-sm leading-relaxed text-foreground">
                «{requisito.evidence}»
              </blockquote>
            )}
          </li>
        );
      })}
    </ul>
  );
}