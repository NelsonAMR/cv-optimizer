import { cifrasDe, contieneFrase } from "./evidencia.ts";
import { normalizarTexto } from "./normalizar.ts";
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
 * Expresiones limitantes de matiz, en español e inglés. Lista conservadora y
 * deliberadamente pequeña: busca evitar falsos positivos y no pretende cubrir
 * toda la semántica (eso lo resuelve la revisión humana, no las expresiones
 * regulares). Si el original contiene una y la propuesta la elimina, la
 * sugerencia se conserva y se marca con `nuanceReview`.
 */
const MATICES: readonly string[] = [
  // Frecuencia.
  "a veces",
  "en ocasiones",
  "ocasionalmente",
  "algunas veces",
  "occasionally",
  "sometimes",
  "at times",
  // Nivel de conocimiento.
  "conocimientos básicos",
  "nociones básicas",
  "basic knowledge",
  "basic understanding",
  // Participación y apoyo.
  "participé",
  "participó",
  "colaboré",
  "colaboró",
  "apoyé",
  "apoyó",
  "ayudé",
  "ayudó",
  "participated",
  "collaborated",
  "supported",
  "assisted",
  "helped",
  // Alcance.
  "algunos",
  "algunas",
  "varios",
  "varias",
  "pocos",
  "pocas",
  "some",
  "a few",
  // Autonomía.
  "bajo supervisión",
  "con supervisión",
  "under supervision",
];

/** ¿La propuesta elimina alguna expresión limitante presente en el original? */
function eliminaMatiz(original: string, propuesta: string): boolean {
  return MATICES.some((matiz) => contieneFrase(original, matiz) && !contieneFrase(propuesta, matiz));
}

/**
 * Verifica la respuesta del LLM contra el CV y calcula el puntaje:
 * - Descarta sugerencias cuyo texto original o evidencia no estén en el CV,
 *   y las que tras normalizar no cambian nada respecto al texto original.
 * - Degrada a missing los requisitos matched/partial con evidencia no verificable.
 * - Marca cifras nuevas (numberReview), placeholders (hasPlaceholder) y posibles
 *   matices eliminados (nuanceReview); los dos primeros se marcan sin descartar,
 *   y un matiz eliminado también conserva la sugerencia para revisión humana.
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
    // Sin cambio real: la propuesta es el mismo texto tras normalizar (espacios,
    // mayúsculas, saltos de línea). No se usa similitud semántica, solo igualdad.
    if (normalizarTexto(sugerencia.proposal) === normalizarTexto(sugerencia.original)) continue;
    const cifrasOriginales = new Set(cifrasDe(sugerencia.original));
    sugerencias.push({
      ...sugerencia,
      numberReview: cifrasDe(sugerencia.proposal).some((cifra) => !cifrasOriginales.has(cifra)),
      hasPlaceholder: tienePlaceholder(sugerencia.proposal, cvTexto),
      nuanceReview: eliminaMatiz(sugerencia.original, sugerencia.proposal),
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