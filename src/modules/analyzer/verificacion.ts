import { cifrasDe, contieneFrase } from "./evidencia.ts";
import {
  resultadoAnalisisSchema,
  type Requisito,
  type RespuestaLlm,
  type ResultadoAnalisis,
  type SugerenciaVerificada,
} from "./schemas.ts";

/** Texto entre corchetes: [X], [N usuarios], [2021-2024], … */
const CORCHETES = /\[([^\[\]\n]+)\]/g;

/**
 * Placeholder que el usuario debe completar (constitution.md).
 * Marca cualquier texto entre corchetes de la propuesta que no aparezca en el CV
 * original normalizado, sin limitarse a patrones conocidos como [X%]; el contenido
 * que sí aparece en el CV (p. ej. [2021-2024] si el CV contiene 2021-2024) no se marca.
 */
function tienePlaceholder(propuesta: string, cvTexto: string): boolean {
  for (const [, contenido] of propuesta.matchAll(CORCHETES)) {
    if (contenido.trim().length === 0) continue;
    if (!contieneFrase(cvTexto, contenido)) return true;
  }
  return false;
}

/**
 * Verifica la respuesta del LLM contra el CV y calcula el puntaje:
 * - Descarta sugerencias cuyo texto original o evidencia no estén en el CV.
 * - Degrada a missing los requisitos matched/partial con evidencia no verificable.
 * - Marca cifras nuevas (numberReview) y placeholders (hasPlaceholder).
 */
export function verificarAnalisis(respuesta: RespuestaLlm, cvTexto: string): ResultadoAnalisis {
  const requisitos: Requisito[] = respuesta.requirements.map((requisito) => {
    if (
      requisito.status !== "missing" &&
      requisito.evidence !== null &&
      contieneFrase(cvTexto, requisito.evidence)
    ) {
      return requisito;
    }
    return { description: requisito.description, status: "missing" as const, evidence: null };
  });

  const sugerencias: SugerenciaVerificada[] = [];
  for (const sugerencia of respuesta.suggestions) {
    if (!contieneFrase(cvTexto, sugerencia.original)) continue;
    if (!contieneFrase(cvTexto, sugerencia.evidence)) continue;
    const cifrasOriginales = new Set(cifrasDe(sugerencia.original));
    sugerencias.push({
      ...sugerencia,
      numberReview: cifrasDe(sugerencia.proposal).some((cifra) => !cifrasOriginales.has(cifra)),
      hasPlaceholder: tienePlaceholder(sugerencia.proposal, cvTexto),
    });
  }

  return resultadoAnalisisSchema.parse({
    score: calcularPuntaje(requisitos),
    requirements: requisitos,
    suggestions: sugerencias,
  });
}

/** (matched + 0.5 × partial) / total × 100, redondeado; null si no hay requisitos. */
function calcularPuntaje(requisitos: Requisito[]): number | null {
  if (requisitos.length === 0) return null;
  const matched = requisitos.filter((requisito) => requisito.status === "matched").length;
  const partial = requisitos.filter((requisito) => requisito.status === "partial").length;
  return Math.round(((matched + partial * 0.5) / requisitos.length) * 100);
}