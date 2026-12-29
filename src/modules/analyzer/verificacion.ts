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

/** Palabras comunes que no aportan identidad a un fragmento (español e inglés). */
const PALABRAS_VACIAS: ReadonlySet<string> = new Set([
  "de", "del", "la", "el", "los", "las", "un", "una", "unos", "unas",
  "y", "o", "con", "sin", "en", "al", "para", "por", "que", "su", "sus",
  "the", "a", "an", "of", "and", "or", "with", "in", "for", "to", "on", "at",
]);

/** Palabras consecutivas mínimas para considerar que un fragmento fue absorbido. */
const MINIMO_TRAMO = 3;
/** Palabras con contenido que exige un fragmento absorbido (frente a conectores). */
const MINIMO_SIGNIFICATIVAS = 2;

function palabrasDe(texto: string): string[] {
  return normalizarTexto(texto).split(" ").filter((palabra) => palabra.length > 0);
}

/** El tramo más largo de palabras consecutivas presente en ambos listados. */
function tramoComun(a: readonly string[], b: readonly string[]): string[] {
  let mejor: string[] = [];
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      let longitud = 0;
      while (i + longitud < a.length && j + longitud < b.length && a[i + longitud] === b[j + longitud]) {
        longitud++;
      }
      if (longitud > mejor.length) mejor = a.slice(i, i + longitud);
    }
  }
  return mejor;
}

/**
 * ¿La propuesta absorbe un fragmento sustancial de una línea del CV que `original`
 * no cubre? Aceptarla y reemplazar `original` dejaría esa línea en el CV y la
 * duplicaría (hallazgo del caso 6: unificar dos líneas citando solo una en
 * `original`). Detección conservadora por palabras consecutivas completas, tras
 * normalizar; no pretende entender la semántica. La sugerencia se descarta.
 */
function absorbeLineaAjena(original: string, propuesta: string, cvTexto: string): boolean {
  const lineas = cvTexto
    .split(/\r?\n/)
    .map((linea) => linea.trim())
    .filter((linea) => linea.length > 0);
  const palabrasPropuesta = palabrasDe(propuesta);
  for (const linea of lineas) {
    if (contieneFrase(original, linea)) continue; // cubierta por el original
    const tramo = tramoComun(palabrasPropuesta, palabrasDe(linea));
    if (tramo.length < MINIMO_TRAMO) continue;
    const significativas = tramo.filter((palabra) => !PALABRAS_VACIAS.has(palabra)).length;
    if (significativas >= MINIMO_SIGNIFICATIVAS) return true;
  }
  return false;
}

/** Advertencias de una propuesta frente a su original y al CV. */
export type AdvertenciasPropuesta = {
  /** La propuesta introduce una cifra ausente en el texto original. */
  numberReview: boolean;
  /** La propuesta contiene un placeholder que el usuario debe resolver. */
  hasPlaceholder: boolean;
  /** La propuesta podría eliminar una expresión limitante del original. */
  nuanceReview: boolean;
  /** La propuesta absorbe un fragmento sustancial de una línea que `original` no cubre. */
  absorbeLineaAjena: boolean;
};

/**
 * Advertencias de una propuesta calculadas con exactamente la misma lógica que
 * `verificarAnalisis`; sin reglas duplicadas. En `verificarAnalisis`,
 * `absorbeLineaAjena` descarta la sugerencia; al revisar una edición del
 * usuario es una advertencia, no un bloqueo (decisión del usuario).
 */
function calcularAdvertencias(original: string, propuesta: string, cvTexto: string): AdvertenciasPropuesta {
  const cifrasOriginales = new Set(cifrasDe(original));
  return {
    numberReview: cifrasDe(propuesta).some((cifra) => !cifrasOriginales.has(cifra)),
    hasPlaceholder: tienePlaceholder(propuesta, cvTexto),
    nuanceReview: eliminaMatiz(original, propuesta),
    absorbeLineaAjena: absorbeLineaAjena(original, propuesta, cvTexto),
  };
}

/**
 * Recalcula las advertencias de una sugerencia cuando el usuario edita su
 * propuesta. Reutiliza la lógica de `verificarAnalisis` sin alterarla: la
 * propuesta editada no pasa a estar «verificada» por el analyzer, solo se
 * recalculan las advertencias para que el usuario decida con información.
 */
export function reverificarPropuesta(
  sugerencia: Pick<SugerenciaVerificada, "original">,
  propuesta: string,
  cvTexto: string,
): AdvertenciasPropuesta {
  return calcularAdvertencias(sugerencia.original, propuesta, cvTexto);
}

/**
 * Verifica la respuesta del LLM contra el CV y calcula el puntaje:
 * - Descarta sugerencias cuyo texto original o evidencia no estén en el CV,
 *   las que tras normalizar no cambian nada respecto al texto original y las
 *   que absorben contenido de líneas que `original` no reemplaza.
 * - Degrada a missing los requisitos matched/partial con evidencia no verificable.
 * - Marca para revisión humana, sin descartar, las cifras nuevas (numberReview),
 *   los placeholders (hasPlaceholder) y los posibles matices eliminados (nuanceReview).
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
    // La propuesta no puede absorber contenido de líneas que `original` no
    // reemplaza: aceptarla duplicaría esas líneas en el CV.
    const advertencias = calcularAdvertencias(sugerencia.original, sugerencia.proposal, cvTexto);
    if (advertencias.absorbeLineaAjena) continue;
    sugerencias.push({
      ...sugerencia,
      numberReview: advertencias.numberReview,
      hasPlaceholder: advertencias.hasPlaceholder,
      nuanceReview: advertencias.nuanceReview,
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