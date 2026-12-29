import { CircleX } from "lucide-react";
import type { AdvertenciasPropuesta } from "@/modules/analyzer/verificacion.ts";
import type { Accion, EstadoSugerencia } from "./estado.ts";

/** Descripción de cada advertencia que exige confirmación explícita. */
const MENSAJE_ADVERTENCIA = {
  numberReview:
    "La propuesta añade una cifra que no está en tu CV. Confírmala solo si es real.",
  nuanceReview:
    "La propuesta podría eliminar un matiz limitante del original (frecuencia, nivel, alcance, participación o autonomía).",
  absorbeLineaAjena:
    "La propuesta incorpora texto de otra línea del CV; aceptarla duplicaría esa línea.",
} as const;

/**
 * Advertencias de la versión actual de la propuesta. El placeholder bloquea la
 * aceptación; el resto se confirma una por una (confirmar una no autoriza las
 * demás). Editar invalida todas las confirmaciones.
 */
export function AdvertenciasSugerencia({
  indice,
  estado,
  advertencias,
  dispatch,
}: {
  indice: number;
  estado: EstadoSugerencia;
  advertencias: AdvertenciasPropuesta;
  dispatch: React.Dispatch<Accion>;
}) {
  const porConfirmar: { clave: keyof typeof MENSAJE_ADVERTENCIA; texto: string }[] = [];
  if (advertencias.numberReview) {
    porConfirmar.push({ clave: "numberReview", texto: MENSAJE_ADVERTENCIA.numberReview });
  }
  if (advertencias.nuanceReview) {
    porConfirmar.push({ clave: "nuanceReview", texto: MENSAJE_ADVERTENCIA.nuanceReview });
  }
  if (advertencias.absorbeLineaAjena) {
    porConfirmar.push({ clave: "absorbeLineaAjena", texto: MENSAJE_ADVERTENCIA.absorbeLineaAjena });
  }

  return (
    <div className="flex flex-col gap-2">
      {estado.decision === "aceptada" && porConfirmar.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Aceptada con advertencias confirmadas por ti.
        </p>
      )}
      {estado.decision === "rechazada" ? null : (
        <>
          {advertencias.hasPlaceholder && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm leading-relaxed text-foreground"
            >
              <CircleX className="mt-0.5 size-4 shrink-0 text-danger-text" aria-hidden="true" />
              <span>
                La propuesta contiene un dato entre corchetes que debes completar. Edítala para
                resolverlo: no puede aceptarse mientras el placeholder siga sin resolver.
              </span>
            </p>
          )}
          {porConfirmar.length > 0 && (
            <fieldset className="flex flex-col gap-2">
              <legend className="sr-only">Advertencias de la propuesta</legend>
              {porConfirmar.map(({ clave, texto }) => (
                <div
                  key={clave}
                  className="flex items-start gap-2 rounded-lg border border-warning/50 bg-warning/10 p-3 text-sm leading-relaxed text-foreground"
                >
                  <input
                    id={`confirmar-${indice}-${clave}`}
                    type="checkbox"
                    className="mt-0.5 size-4 accent-warning-text"
                    checked={estado.confirmaciones[clave]}
                    onChange={(evento) =>
                      dispatch({
                        tipo: "confirmar",
                        indice,
                        advertencia: clave,
                        valor: evento.currentTarget.checked,
                      })
                    }
                  />
                  <label
                    htmlFor={`confirmar-${indice}-${clave}`}
                    className="flex-1 cursor-pointer"
                  >
                    {texto}
                    <span className="block text-muted-foreground">
                      Marca la casilla solo si confirmas que el cambio es correcto.
                    </span>
                  </label>
                </div>
              ))}
            </fieldset>
          )}
        </>
      )}
    </div>
  );
}