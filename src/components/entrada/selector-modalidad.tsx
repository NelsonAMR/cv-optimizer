"use client";

import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";

export type Modalidad = "archivo" | "texto";

const PESTANAS: ReadonlyArray<{ modalidad: Modalidad; etiqueta: string }> = [
  { modalidad: "archivo", etiqueta: "Subir archivo" },
  { modalidad: "texto", etiqueta: "Pegar texto" },
];

/**
 * Selector segmentado con semántica de pestañas real: `tablist`/`tab`,
 * `aria-selected`, `aria-controls`, roving `tabindex` y navegación con flechas.
 * Los paneles existen en el DOM desde el inicio pero solo el activo es visible.
 */
export function SelectorModalidad({
  modalidad,
  onCambiar,
  deshabilitado = false,
  panelArchivo,
  panelTexto,
}: {
  modalidad: Modalidad;
  onCambiar: (modalidad: Modalidad) => void;
  /** Bloquea el cambio de modalidad, p. ej. con una solicitud en curso. */
  deshabilitado?: boolean;
  panelArchivo: ReactNode;
  panelTexto: ReactNode;
}) {
  const idBase = useId();
  const botones = useRef<Partial<Record<Modalidad, HTMLButtonElement | null>>>({});

  const idPestana = (modalidad: Modalidad) => `${idBase}-pestana-${modalidad}`;
  const idPanel = (modalidad: Modalidad) => `${idBase}-panel-${modalidad}`;

  function alPulsarTecla(evento: KeyboardEvent<HTMLButtonElement>, actual: Modalidad) {
    const indice = PESTANAS.findIndex((pestana) => pestana.modalidad === actual);
    let siguiente: number | null = null;
    if (evento.key === "ArrowRight") siguiente = (indice + 1) % PESTANAS.length;
    if (evento.key === "ArrowLeft") siguiente = (indice - 1 + PESTANAS.length) % PESTANAS.length;
    if (evento.key === "Home") siguiente = 0;
    if (evento.key === "End") siguiente = PESTANAS.length - 1;
    if (siguiente === null) return;
    evento.preventDefault();
    const destino = PESTANAS[siguiente]!;
    onCambiar(destino.modalidad);
    botones.current[destino.modalidad]?.focus();
  }

  return (
    <div className="flex flex-col gap-4">
      <div
        role="tablist"
        aria-label="Cómo quieres proporcionar tu CV"
        className="inline-flex w-fit rounded-xl bg-muted p-1"
      >
        {PESTANAS.map(({ modalidad: posible, etiqueta }) => {
          const activa = modalidad === posible;
          return (
            <button
              key={posible}
              ref={(nodo) => {
                botones.current[posible] = nodo;
              }}
              type="button"
              role="tab"
              id={idPestana(posible)}
              aria-selected={activa}
              aria-controls={idPanel(posible)}
              tabIndex={activa ? 0 : -1}
              disabled={deshabilitado}
              onClick={() => onCambiar(posible)}
              onKeyDown={(evento) => alPulsarTecla(evento, posible)}
              className={
                activa
                  ? "rounded-lg bg-card px-4 py-1.5 text-sm font-medium text-foreground shadow-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  : "rounded-lg px-4 py-1.5 text-sm font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
              }
            >
              {etiqueta}
            </button>
          );
        })}
      </div>
      <div
        role="tabpanel"
        id={idPanel("archivo")}
        aria-labelledby={idPestana("archivo")}
        tabIndex={0}
        hidden={modalidad !== "archivo"}
        className="outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:rounded-xl"
      >
        {panelArchivo}
      </div>
      <div
        role="tabpanel"
        id={idPanel("texto")}
        aria-labelledby={idPestana("texto")}
        tabIndex={0}
        hidden={modalidad !== "texto"}
        className="outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:rounded-xl"
      >
        {panelTexto}
      </div>
    </div>
  );
}