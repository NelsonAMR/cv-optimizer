"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { FlaskConical } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button.tsx";
import { cn } from "cn";

/**
 * Acciones de la pantalla de entrada. «Ver ejemplo con datos ficticios» está
 * siempre disponible y deja claro que la demo es ficticia; «Analizar mi CV»
 * permanece deshabilitado hasta que exista el análisis real. Si el usuario ya
 * introdujo algo, pedir confirmación antes de salir de la pantalla: no se
 * descarta su información en silencio.
 */
export function AccionesEntrada({ tieneDatos }: { tieneDatos: boolean }) {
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
          disabled
          className="w-fit text-base"
          aria-describedby={idNotaAnalisis}
        >
          Analizar mi CV
        </Button>
        <p id={idNotaAnalisis} className="text-sm text-muted-foreground">
          El análisis real todavía no está conectado en esta demostración. Cuando lo esté, analizará
          tu CV contra la vacante y generará sugerencias verificadas con evidencia.
        </p>
      </div>
    </div>
  );
}