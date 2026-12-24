import { cifrasDe, contieneFrase } from "./evidencia";
import {
  resultadoAnalisisSchema,
  type Requisito,
  type RespuestaLlm,
  type ResultadoAnalisis,
  type SugerenciaVerificada,
} from "./schemas";

/**
 * Placeholder que el usuario debe completar, tipo [X%] (constitution.md).
 * Marca corchetes que contienen señales de placeholder (X, %, _); deja fuera
 * contenido literal entre corchetes como [2021] o [Node.js]. Prefiere falsos
 * negativos leves a dejar pasar un placeholder sin resolver.
 */
const PLACEHOLDER = /\[[^\[\]\n]{0,28}[Xx%_][^\[\]\n]{0,28}\]/;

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
      hasPlaceholder: PLACEHOLDER.test(sugerencia.proposal),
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