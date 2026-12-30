"use client";

import { useId } from "react";
import { Textarea } from "@/components/ui/textarea.tsx";

/**
 * Editor de texto con etiqueta, contador de caracteres y límite. El valor vive
 * en el estado del flujo (FlujoAnalisis) y solo se envía al analizar, al
 * endpoint propio (constitution.md).
 */
export function EditorTexto({
  etiqueta,
  valor,
  onCambiar,
  limite,
  placeholder,
  descripcion,
  aviso,
  filas,
  deshabilitado = false,
}: {
  etiqueta: string;
  valor: string;
  onCambiar: (valor: string) => void;
  /** Máximo de caracteres (docs/product/MVP.md, sección Entrada). */
  limite: number;
  /** Placeholder del editor; opcional (el texto extraído ya trae contenido). */
  placeholder?: string;
  descripcion?: string;
  /** Aviso persistente bajo el editor (p. ej. texto extraído recortado). */
  aviso?: string | null;
  filas: number;
  /** Bloquea la edición, p. ej. mientras se procesa una solicitud en curso. */
  deshabilitado?: boolean;
}) {
  const id = useId();
  const idContador = `${id}-contador`;
  const alLimite = valor.length >= limite;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium text-foreground">
          {etiqueta}
        </label>
        <span id={idContador} className="font-mono text-xs text-muted-foreground" aria-live="off">
          {valor.length.toLocaleString("es")} / {limite.toLocaleString("es")}
        </span>
      </div>
      {descripcion !== undefined && (
        <p id={`${id}-descripcion`} className="text-sm text-muted-foreground">
          {descripcion}
        </p>
      )}
      <Textarea
        id={id}
        value={valor}
        onChange={(evento) => onCambiar(evento.currentTarget.value)}
        maxLength={limite}
        rows={filas}
        placeholder={placeholder}
        disabled={deshabilitado}
        aria-describedby={[idContador, descripcion !== undefined ? `${id}-descripcion` : null, aviso !== null && aviso !== undefined ? `${id}-aviso` : null, alLimite ? `${id}-limite` : null]
          .filter((parte) => parte !== null)
          .join(" ")}
        className="min-h-40 max-h-96 overflow-y-auto leading-relaxed"
      />
      {aviso !== null && aviso !== undefined && (
        <p id={`${id}-aviso`} className="text-xs text-warning-text">
          {aviso}
        </p>
      )}
      {alLimite && (
        <p id={`${id}-limite`} className="text-xs text-warning-text">
          Has llegado al límite de {limite.toLocaleString("es")} caracteres.
        </p>
      )}
    </div>
  );
}
