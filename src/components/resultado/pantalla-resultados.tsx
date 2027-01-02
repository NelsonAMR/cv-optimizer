"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { IndicadorDemo } from "@/components/indicador-demo.tsx";
import type { ResultadoAnalisis } from "@/modules/analyzer/schemas.ts";
import { ListaRequisitos } from "./lista-requisitos.tsx";
import { ResumenPuntaje } from "./resumen-puntaje.tsx";
import { TarjetaSugerencia } from "./tarjeta-sugerencia.tsx";
import { puedeDeshacerEn, type Accion, type EstadoRevision } from "./estado.ts";

/**
 * Pantalla de resultados y revisión: puntaje estimado, requisitos detectados y
 * sugerencias que el usuario acepta, edita o rechaza sin volver a llamar al LLM.
 * El CV original permanece accesible y nunca se sobrescribe.
 *
 * El estado de revisión lo posee el llamador y llega por props (FlujoAnalisis
 * en el flujo real, la página de la demo): así «Volver a la entrada» no pierde
 * las decisiones al desmontarse esta pantalla.
 *
 * Dos modos, siempre distinguibles: la demo (`esDemo`, página /resultados)
 * muestra el indicador de datos ficticios y vuelve al inicio; los resultados
 * reales no lo muestran y «Volver a la entrada» conserva la sesión.
 */
export function PantallaResultados({
  cvTexto,
  resultado,
  estado,
  dispatch,
  esDemo = false,
  onVolver,
}: {
  cvTexto: string;
  resultado: ResultadoAnalisis;
  /** Estado de revisión de las sugerencias de `resultado`. */
  estado: EstadoRevision;
  /** Acciones de revisión; el propietario es el llamador. */
  dispatch: React.Dispatch<Accion>;
  /** Modo demostración con datos ficticios: indicador visible y enlace a «/». */
  esDemo?: boolean;
  /** Resultados reales: volver a la entrada conservando la sesión, sin recargar. */
  onVolver?: () => void;
}) {
  const volver =
    onVolver !== undefined ? (
      <button
        type="button"
        onClick={onVolver}
        className="flex w-fit items-center gap-1.5 rounded-md text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Volver a la entrada
      </button>
    ) : (
      <Link
        href="/"
        className="flex w-fit items-center gap-1.5 rounded-md text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Volver al inicio
      </Link>
    );

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-10 px-4 py-10">
      {esDemo ? <IndicadorDemo /> : null}

      <header className="flex flex-col gap-3">
        {volver}
        {/* Enfocable solo por código: el cambio de vista de FlujoAnalisis lo recibe para anunciar la pantalla (SPA de una página). */}
        <h1 tabIndex={-1} className="font-heading text-3xl font-bold leading-tight tracking-tight text-foreground sm:text-4xl">
          Resultados del análisis
        </h1>
        <p className="max-w-xl text-muted-foreground">
          Revisa los requisitos detectados y decide qué sugerencias de redacción incorporar. Ningún
          cambio se aplica sin tu decisión.
        </p>
      </header>

      <section aria-labelledby="compatibilidad" className="flex flex-col gap-3">
        <div className="flex items-baseline gap-3">
          <span aria-hidden="true" className="font-mono text-sm font-medium text-primary">
            01
          </span>
          <h2 id="compatibilidad" className="font-heading text-2xl font-semibold tracking-tight">
            Compatibilidad
          </h2>
        </div>
        <ResumenPuntaje score={resultado.score} requirements={resultado.requirements} />
      </section>

      <section aria-labelledby="requisitos" className="flex flex-col gap-3">
        <div className="flex items-baseline gap-3">
          <span aria-hidden="true" className="font-mono text-sm font-medium text-primary">
            02
          </span>
          <h2 id="requisitos" className="font-heading text-2xl font-semibold tracking-tight">
            Requisitos de la vacante
          </h2>
        </div>
        <ListaRequisitos requirements={resultado.requirements} />
      </section>

      <section aria-labelledby="sugerencias" className="flex flex-col gap-4">
        <div className="flex items-baseline gap-3">
          <span aria-hidden="true" className="font-mono text-sm font-medium text-primary">
            03
          </span>
          <h2 id="sugerencias" className="font-heading text-2xl font-semibold tracking-tight">
            Sugerencias de redacción
          </h2>
        </div>
        {resultado.suggestions.length === 0 ? (
          <p className="text-muted-foreground">
            El análisis no encontró sugerencias verificables para tu CV.
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            {resultado.suggestions.map((sugerencia, indice) => (
              <TarjetaSugerencia
                key={`${sugerencia.original}-${indice}`}
                indice={indice}
                sugerencia={sugerencia}
                cvTexto={cvTexto}
                estado={estado.sugerencias[indice] ?? {
                  decision: "pendiente",
                  propuestaEditada: null,
                  confirmaciones: {
                    numberReview: false,
                    nuanceReview: false,
                    absorbeLineaAjena: false,
                  },
                }}
                puedeDeshacer={puedeDeshacerEn(estado, indice)}
                dispatch={dispatch}
              />
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="cv-original" className="flex flex-col gap-3">
        <div className="flex items-baseline gap-3">
          <span aria-hidden="true" className="font-mono text-sm font-medium text-primary">
            04
          </span>
          <h2 id="cv-original" className="font-heading text-2xl font-semibold tracking-tight">
            CV original
          </h2>
        </div>
        <p className="-mt-1 text-sm text-muted-foreground">
          El texto analizado, tal como estaba. Nunca se sobrescribe.
        </p>
        <Accordion>
          <AccordionItem>
            <AccordionTrigger>Ver el texto completo del CV analizado</AccordionTrigger>
            <AccordionContent>
              <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] rounded-lg bg-muted/50 p-3 text-sm leading-relaxed">
                {cvTexto}
              </p>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </section>
    </div>
  );
}