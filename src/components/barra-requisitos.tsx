import { Check, Minus, X } from "lucide-react";
import type { Requisito } from "@/modules/analyzer/schemas.ts";

const SEGMENTOS = [
  { estado: "matched", etiqueta: "Cumplen", icono: Check, clase: "bg-success", iconoClase: "text-success-text" },
  { estado: "partial", etiqueta: "Parciales", icono: Minus, clase: "bg-warning", iconoClase: "text-warning-text" },
  { estado: "missing", etiqueta: "Faltan", icono: X, clase: "bg-destructive", iconoClase: "text-danger-text" },
] as const;

/**
 * Barra segmentada con los conteos de requisitos por estado, y su leyenda.
 * Representa cantidades; no sustituye ni modifica la fórmula del puntaje.
 * Cada estado se distingue por icono y etiqueta además del color (accesibilidad).
 */
export function BarraRequisitos({ requirements }: { requirements: readonly Requisito[] }) {
  const total = requirements.length;
  if (total === 0) return null;

  const cantidades = SEGMENTOS.map((segmento) => ({
    ...segmento,
    cantidad: requirements.filter((requisito) => requisito.status === segmento.estado).length,
  })).filter((segmento) => segmento.cantidad > 0);

  const resumen = cantidades.map((s) => `${s.cantidad} ${s.etiqueta.toLowerCase()}`).join(", ");

  return (
    <div className="flex flex-col gap-2">
      <div
        className="grid h-2.5 w-full overflow-hidden rounded-full bg-muted"
        role="img"
        aria-label={`Requisitos: ${resumen}, de ${total} en total.`}
        style={{
          gridTemplateColumns: cantidades.map((segmento) => `${segmento.cantidad}fr`).join(" "),
        }}
      >
        {cantidades.map((segmento) => (
          <div key={segmento.estado} className={segmento.clase} />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1">
        {SEGMENTOS.map((segmento) => {
          const Icono = segmento.icono;
          const cantidad = requirements.filter((requisito) => requisito.status === segmento.estado).length;
          return (
            <li key={segmento.estado} className="flex items-center gap-1.5 text-xs">
              <Icono className={`size-3.5 ${segmento.iconoClase}`} aria-hidden="true" />
              <span className="text-muted-foreground">{segmento.etiqueta}</span>
              <span className="font-mono font-medium text-foreground">{cantidad}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}