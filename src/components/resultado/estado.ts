/**
 * Estado local de la revisión de sugerencias: puro y testeable sin React.
 * La revisión nunca llama al LLM (docs/product/MVP.md, sección Revisión).
 */

import type { AdvertenciasPropuesta } from "@/modules/analyzer/verificacion.ts";

export type Decision = "pendiente" | "aceptada" | "rechazada";

/** Advertencias que exigen confirmación explícita antes de aceptar. */
export type ClaveAdvertencia = "numberReview" | "nuanceReview" | "absorbeLineaAjena";

export type EstadoSugerencia = {
  decision: Decision;
  /** Propuesta editada por el usuario; null mientras no edite. */
  propuestaEditada: string | null;
  /** Confirmaciones específicas de la versión actual de la propuesta. */
  confirmaciones: Record<ClaveAdvertencia, boolean>;
};

/** Estado inmediatamente anterior a una acción, para deshacer. */
type EntradaHistorial = { indice: number; estado: EstadoSugerencia };

export type EstadoRevision = {
  sugerencias: Record<number, EstadoSugerencia>;
  historial: EntradaHistorial[];
};

export type Accion =
  | { tipo: "aceptar"; indice: number; advertencias: AdvertenciasPropuesta }
  | { tipo: "rechazar"; indice: number }
  | { tipo: "confirmar"; indice: number; advertencia: ClaveAdvertencia; valor: boolean }
  | { tipo: "editar"; indice: number; propuesta: string }
  | { tipo: "restaurar"; indice: number }
  | { tipo: "reiniciar"; cantidad: number }
  | { tipo: "deshacer" };

const SIN_CONFIRMACIONES = {
  numberReview: false,
  nuanceReview: false,
  absorbeLineaAjena: false,
} as const satisfies Record<ClaveAdvertencia, boolean>;

/** Estado inicial: todas las sugerencias pendientes, sin confirmaciones. */
export function crearEstadoRevision(cantidad: number): EstadoRevision {
  const sugerencias: Record<number, EstadoSugerencia> = {};
  for (let indice = 0; indice < cantidad; indice++) {
    sugerencias[indice] = { decision: "pendiente", propuestaEditada: null, confirmaciones: { ...SIN_CONFIRMACIONES } };
  }
  return { sugerencias, historial: [] };
}

/**
 * ¿La última acción registrada en el historial corresponde a esta sugerencia?
 * Deshacer restaura el estado inmediatamente anterior a esa acción.
 */
export function puedeDeshacerEn(estado: EstadoRevision, indice: number): boolean {
  return estado.historial.at(-1)?.indice === indice;
}

/** Advertencias activas que exigen confirmación explícita antes de aceptar. */
export function advertenciasPorConfirmar(
  estado: EstadoSugerencia,
  advertencias: AdvertenciasPropuesta,
): ClaveAdvertencia[] {
  const claves: ClaveAdvertencia[] = [];
  if (advertencias.numberReview && !estado.confirmaciones.numberReview) claves.push("numberReview");
  if (advertencias.nuanceReview && !estado.confirmaciones.nuanceReview) claves.push("nuanceReview");
  if (advertencias.absorbeLineaAjena && !estado.confirmaciones.absorbeLineaAjena) claves.push("absorbeLineaAjena");
  return claves;
}

function apilar(estado: EstadoRevision, indice: number, previa: EstadoSugerencia, siguiente: EstadoSugerencia): EstadoRevision {
  return {
    sugerencias: { ...estado.sugerencias, [indice]: siguiente },
    historial: [...estado.historial, { indice, estado: previa }],
  };
}

/**
 * Reglas (constitución y decisiones aprobadas):
 * - Un placeholder sin resolver bloquea la aceptación, incluso tras editar.
 * - Aceptar exige confirmación explícita de cada advertencia activa de la
 *   versión actual de la propuesta; confirmar una no autoriza las demás.
 * - Editar guarda el texto, invalida todas las confirmaciones y deja la
 *   sugerencia pendiente; solo «Aceptar» aplica la propuesta.
 * - Restaurar retira la edición: la propuesta vuelve a ser la verificada del
 *   analyzer y la sugerencia queda pendiente y sin confirmaciones. Sin
 *   edición previa es un no-op.
 * - Reiniciar descarta la revisión completa, historial incluido: solo para un
 *   análisis nuevo, nunca para navegar entre entrada y resultados.
 * - Deshacer restaura el estado inmediatamente anterior a la última acción.
 */
export function reductorRevision(estado: EstadoRevision, accion: Accion): EstadoRevision {
  switch (accion.tipo) {
    case "aceptar": {
      const previa = estado.sugerencias[accion.indice];
      if (!previa) return estado;
      if (previa.decision === "aceptada") return estado;
      // Un placeholder sin resolver nunca se acepta (constitution.md).
      if (accion.advertencias.hasPlaceholder) return estado;
      if (advertenciasPorConfirmar(previa, accion.advertencias).length > 0) return estado;
      return apilar(estado, accion.indice, previa, { ...previa, decision: "aceptada" });
    }
    case "rechazar": {
      const previa = estado.sugerencias[accion.indice];
      if (!previa || previa.decision === "rechazada") return estado;
      return apilar(estado, accion.indice, previa, { ...previa, decision: "rechazada" });
    }
    case "confirmar": {
      const previa = estado.sugerencias[accion.indice];
      if (!previa || previa.confirmaciones[accion.advertencia] === accion.valor) return estado;
      return apilar(estado, accion.indice, previa, {
        ...previa,
        confirmaciones: { ...previa.confirmaciones, [accion.advertencia]: accion.valor },
      });
    }
    case "editar": {
      const previa = estado.sugerencias[accion.indice];
      if (!previa) return estado;
      const propuesta = accion.propuesta.trim();
      if (propuesta.length === 0) return estado;
      if (propuesta === previa.propuestaEditada) return estado;
      // Editar no acepta: invalida las confirmaciones y deja la sugerencia pendiente.
      return apilar(estado, accion.indice, previa, {
        decision: "pendiente",
        propuestaEditada: propuesta,
        confirmaciones: { ...SIN_CONFIRMACIONES },
      });
    }
    case "restaurar": {
      const previa = estado.sugerencias[accion.indice];
      // Sin edición previa no hay nada que restaurar: no cambia ni el estado
      // ni el historial.
      if (!previa || previa.propuestaEditada === null) return estado;
      // La propuesta vuelve a ser la verificada del analyzer: la sugerencia
      // queda pendiente y sin confirmaciones, como recién llegada.
      return apilar(estado, accion.indice, previa, {
        decision: "pendiente",
        propuestaEditada: null,
        confirmaciones: { ...SIN_CONFIRMACIONES },
      });
    }
    case "reiniciar": {
      // Análisis nuevo: la revisión anterior se descarta entera, historial
      // incluido, y se crea estado fresco para las sugerencias nuevas.
      return crearEstadoRevision(accion.cantidad);
    }
    case "deshacer": {
      const ultima = estado.historial.at(-1);
      if (!ultima) return estado;
      return {
        sugerencias: { ...estado.sugerencias, [ultima.indice]: ultima.estado },
        historial: estado.historial.slice(0, -1),
      };
    }
  }
}
