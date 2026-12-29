import { AnilloScore } from "@/components/anillo-score.tsx";
import { BarraRequisitos } from "@/components/barra-requisitos.tsx";
import type { Requisito } from "@/modules/analyzer/schemas.ts";

/**
 * Resumen de compatibilidad con la vacante. El puntaje es una estimación
 * calculada por el analyzer a partir de los requisitos; nunca un puntaje ATS
 * oficial ni una promesa de empleo.
 */
export function ResumenPuntaje({
  score,
  requirements,
}: {
  score: number | null;
  requirements: readonly Requisito[];
}) {
  return (
    <div className="rounded-2xl bg-card p-6 ring-1 ring-foreground/10">
      {score === null ? (
        <p className="text-muted-foreground">
          No se detectaron requisitos, así que no hay puntaje.
        </p>
      ) : (
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
          <AnilloScore score={score} />
          <div className="flex flex-col gap-3">
            <h3 className="font-heading text-xl font-semibold tracking-tight">
              Compatibilidad con la vacante
            </h3>
            <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
              Estimación a partir de los requisitos detectados; no es un puntaje ATS oficial ni una
              promesa de empleo.
            </p>
            <BarraRequisitos requirements={requirements} />
          </div>
        </div>
      )}
    </div>
  );
}