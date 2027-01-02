"use client";

import { useState } from "react";
import { ArrowRight, PencilLine } from "lucide-react";
import { Button } from "@/components/ui/button.tsx";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card.tsx";
import { Textarea } from "@/components/ui/textarea.tsx";
import { Badge } from "@/components/ui/badge.tsx";
import { normalizarTexto } from "@/modules/analyzer/normalizar.ts";
import type { SugerenciaVerificada } from "@/modules/analyzer/schemas.ts";
import { reverificarPropuesta } from "@/modules/analyzer/verificacion.ts";
import { AdvertenciasSugerencia } from "./advertencias-sugerencia.tsx";
import { advertenciasPorConfirmar, type Accion, type EstadoSugerencia } from "./estado.ts";

const ETIQUETA_DECISION = {
  pendiente: "Pendiente",
  aceptada: "Aceptada",
  rechazada: "Rechazada",
} as const;

const VARIANT_DECISION = {
  pendiente: "secondary",
  aceptada: "default",
  rechazada: "outline",
} as const;

/**
 * Una sugerencia con su original (siempre visible), la propuesta vigente, el
 * motivo, la evidencia y las acciones de revisión. La edición es inline, sin
 * diálogo; el CV original nunca se sobrescribe y la evidencia no se edita.
 */
export function TarjetaSugerencia({
  indice,
  sugerencia,
  cvTexto,
  estado,
  puedeDeshacer,
  dispatch,
}: {
  indice: number;
  sugerencia: SugerenciaVerificada;
  cvTexto: string;
  estado: EstadoSugerencia;
  puedeDeshacer: boolean;
  dispatch: React.Dispatch<Accion>;
}) {
  const [editando, setEditando] = useState(false);
  const [borrador, setBorrador] = useState("");
  const [errorEdicion, setErrorEdicion] = useState<string | null>(null);

  const propuestaActual = estado.propuestaEditada ?? sugerencia.proposal;
  // La propuesta editada no está verificada por el analyzer; solo se recalculan
  // las advertencias para que el usuario decida con información.
  const advertencias = reverificarPropuesta(sugerencia, propuestaActual, cvTexto);
  const porConfirmar = advertenciasPorConfirmar(estado, advertencias);
  const aceptacionBloqueada = advertencias.hasPlaceholder || porConfirmar.length > 0;

  function iniciarEdicion() {
    setBorrador(propuestaActual);
    setErrorEdicion(null);
    setEditando(true);
  }

  function guardarEdicion() {
    const texto = borrador.trim();
    if (texto.length === 0) {
      setErrorEdicion("La propuesta no puede quedar vacía.");
      return;
    }
    if (normalizarTexto(texto) === normalizarTexto(sugerencia.original)) {
      setErrorEdicion("La propuesta es igual al texto original; no supone una mejora.");
      return;
    }
    // Guardar el texto tal cual lo propuso el analyzer no es una edición. Si
    // había una edición previa, se retira (la propuesta vuelve a ser la
    // verificada del analyzer y desaparece la marca de editada); sin edición
    // previa no cambia nada.
    if (normalizarTexto(texto) === normalizarTexto(sugerencia.proposal)) {
      if (estado.propuestaEditada !== null) {
        dispatch({ tipo: "restaurar", indice });
      }
      setEditando(false);
      setErrorEdicion(null);
      return;
    }
    dispatch({ tipo: "editar", indice, propuesta: texto });
    setEditando(false);
    setErrorEdicion(null);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-col gap-1.5">
          <span className="flex items-baseline gap-2 font-heading text-lg font-semibold tracking-tight">
            <span aria-hidden="true" className="font-mono text-xs font-medium text-primary">
              {String(indice + 1).padStart(2, "0")}
            </span>
            Sugerencia de redacción
          </span>
          <span className="text-sm font-normal leading-relaxed text-muted-foreground">
            Motivo: {sugerencia.reason}
          </span>
        </CardTitle>
        <CardAction>
          <Badge variant={VARIANT_DECISION[estado.decision]}>
            {ETIQUETA_DECISION[estado.decision]}
          </Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {estado.propuestaEditada !== null && (
          <p className="flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground">
            <PencilLine className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            Editada por ti: la propuesta editada no pasa por una nueva verificación del analyzer.
            Comprueba que tu cambio sigue respaldado por la evidencia y que no añade información
            que no esté en tu CV.
          </p>
        )}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_auto_1fr]">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Texto original del CV
            </span>
            <p className="h-full whitespace-pre-wrap break-words [overflow-wrap:anywhere] rounded-lg bg-muted/60 p-3 text-sm leading-relaxed text-foreground">
              {sugerencia.original}
            </p>
          </div>
          <div className="hidden items-center justify-center md:flex" aria-hidden="true">
            <ArrowRight className="size-4 text-coral" />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium uppercase tracking-wide text-primary">
              Propuesta
            </span>
            {editando ? (
              <div className="flex flex-col gap-2">
                <Textarea
                  value={borrador}
                  onChange={(evento) => setBorrador(evento.currentTarget.value)}
                  rows={4}
                  aria-label={`Editar la propuesta de la sugerencia ${indice + 1}`}
                />
                {errorEdicion !== null && (
                  <p role="alert" className="text-sm text-danger-text">
                    {errorEdicion}
                  </p>
                )}
                <div className="flex gap-2">
                  <Button size="sm" onClick={guardarEdicion}>
                    Guardar
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setEditando(false)}>
                    Cancelar
                  </Button>
                </div>
              </div>
            ) : (
              <p className="h-full whitespace-pre-wrap break-words [overflow-wrap:anywhere] rounded-lg border border-primary/25 bg-primary/5 p-3 text-sm leading-relaxed text-foreground">
                {propuestaActual}
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Evidencia del CV que respalda la sugerencia
          </span>
          <blockquote className="break-words [overflow-wrap:anywhere] rounded-lg border-l-2 border-lime bg-lime/15 px-3 py-2 text-sm leading-relaxed text-foreground">
            «{sugerencia.evidence}»
          </blockquote>
        </div>
        <AdvertenciasSugerencia
          indice={indice}
          estado={estado}
          advertencias={advertencias}
          dispatch={dispatch}
        />
        <div className="flex flex-wrap gap-2" role="group" aria-label="Acciones sobre la sugerencia">
          {editando ? null : (
            <>
              <Button
                size="sm"
                disabled={aceptacionBloqueada || estado.decision === "aceptada"}
                onClick={() =>
                  dispatch({
                    tipo: "aceptar",
                    indice,
                    advertencias,
                  })
                }
              >
                Aceptar
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={estado.decision === "rechazada"}
                onClick={() => dispatch({ tipo: "rechazar", indice })}
              >
                Rechazar
              </Button>
              <Button size="sm" variant="ghost" onClick={iniciarEdicion}>
                Editar
              </Button>
              {puedeDeshacer && (
                <Button size="sm" variant="ghost" onClick={() => dispatch({ tipo: "deshacer" })}>
                  Deshacer
                </Button>
              )}
            </>
          )}
        </div>
        {aceptacionBloqueada && estado.decision === "pendiente" && !editando && (
          <p className="text-sm text-muted-foreground">
            {advertencias.hasPlaceholder
              ? "Acepta solo cuando la propuesta no tenga placeholders sin resolver."
              : "Confirma cada advertencia para poder aceptar."}
          </p>
        )}
      </CardContent>
    </Card>
  );
}