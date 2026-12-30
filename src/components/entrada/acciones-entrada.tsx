"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { FlaskConical, LoaderCircle } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button.tsx";
import { cn } from "cn";
import type { EstadoExtraccion } from "./estado-extraccion.ts";
import type { Modalidad } from "./selector-modalidad.tsx";

/**
 * Acciones de la pantalla de entrada.
 * - «Ver ejemplo con datos ficticios»: siempre deja claro que la demo es
 *   ficticia; si hay datos introducidos, pide confirmación antes de salir.
 * - «Analizar mi CV»: envía el texto del CV y la vacante a POST /api/analyze.
 *   Se habilita con ambos textos válidos (sea el texto extraído de un archivo
 *   o pegado); durante la solicitud muestra el estado de carga y bloquea
 *   reenvíos. Un fallo muestra un mensaje fijo sin perder lo introducido.
 */
export function AccionesEntrada({
  tieneDatos,
  modalidad,
  estadoExtraccion,
  puedeAnalizar,
  cargando,
  error,
  onAnalizar,
}: {
  tieneDatos: boolean;
  modalidad: Modalidad;
  /** Estado de la extracción, para las notas de la modalidad de archivo. */
  estadoExtraccion: EstadoExtraccion;
  /** CV y vacante válidos (schema del analyzer), en cualquier pestaña. */
  puedeAnalizar: boolean;
  /** Una solicitud de análisis está en curso. */
  cargando: boolean;
  /** Mensaje fijo del último fallo del análisis; null si no hay fallo pendiente. */
  error: string | null;
  onAnalizar: () => void;
}) {
  const [pidiendoConfirmacion, setPidiendoConfirmacion] = useState(false);
  const idNotaAnalisis = useId();

  const demoLink = (
    <Link
      href="/resultados"
      className={cn(buttonVariants({ size: "lg" }), "w-fit text-base")}
    >
      <FlaskConical data-icon="inline-start" />
      Ver ejemplo con datos ficticios
    </Link>
  );

  const notaAnalisis =
    modalidad === "texto"
      ? puedeAnalizar
        ? "Analizará tu CV contra la vacante y devolverá sugerencias verificadas con evidencia del propio documento."
        : "Pega el texto de tu CV y la descripción de la vacante para habilitar el análisis."
      : estadoExtraccion.fase === "extrayendo"
        ? "Extrayendo el texto de tu CV…"
        : estadoExtraccion.fase === "error"
          ? "La extracción falló: elige otro archivo o pega el texto en la pestaña «Pegar texto»."
          : puedeAnalizar
            ? "Analizará tu CV contra la vacante y devolverá sugerencias verificadas con evidencia del propio documento."
            : "Sube un PDF o DOCX de hasta 5 MB: extraeremos su texto para que lo revises antes de analizar.";

  return (
    <div className="flex flex-col gap-4">
      {pidiendoConfirmacion ? (
        <div className="flex flex-col gap-3 rounded-xl border border-warning/40 bg-warning/10 p-4">
          <p className="flex items-start gap-2 text-sm leading-relaxed text-foreground">
            <FlaskConical className="mt-0.5 size-4 shrink-0 text-warning-text" aria-hidden="true" />
            La demostración usa datos ficticios: no analiza lo que acabas de introducir. Al salir de
            esta pantalla se perderá el CV y la vacante que escribiste o el archivo que elegiste.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href="/resultados" className={buttonVariants()}>
              Continuar a la demo
            </Link>
            <Button variant="outline" onClick={() => setPidiendoConfirmacion(false)}>
              Cancelar
            </Button>
          </div>
        </div>
      ) : tieneDatos ? (
        <>
          <Button size="lg" className="w-fit text-base" onClick={() => setPidiendoConfirmacion(true)}>
            <FlaskConical data-icon="inline-start" />
            Ver ejemplo con datos ficticios
          </Button>
          <p className="-mt-2 text-sm text-muted-foreground">
            Has introducido información: te pediremos confirmación antes de ir a la demo.
          </p>
        </>
      ) : (
        demoLink
      )}

      <div className="flex flex-col gap-1.5">
        <Button
          size="lg"
          variant="outline"
          disabled={!puedeAnalizar || cargando}
          onClick={onAnalizar}
          aria-describedby={idNotaAnalisis}
          aria-busy={cargando}
          className="w-fit text-base"
        >
          {cargando ? (
            <>
              <LoaderCircle data-icon="inline-start" className="animate-spin" />
              Analizando…
            </>
          ) : (
            "Analizar mi CV"
          )}
        </Button>
        <p id={idNotaAnalisis} className="text-sm text-muted-foreground">
          {notaAnalisis}
        </p>
        {error !== null && (
          <p role="alert" className="text-sm text-danger-text">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
