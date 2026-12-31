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
 * Prefijo habitual de elemento de lista al inicio de una línea del CV:
 * viñetas (•, ‣, ▪, ◦, ●, ○, ◗, ⁃, ·, ∙, *), guiones de cualquier ancho
 * (-, ‐, ‑, ‒, –, —, ―, −) o numeración («3.», «3)», «(3)», «03.»). Es
 * decoración de la línea, no contenido que la propuesta pueda absorber: se
 * elimina una sola vez y solo al inicio de la línea, antes de comparar.
 */
const PREFIJO_LISTA =
  /^(?:[\u2022\u2023\u2043\u00B7\u2219\u25AA\u25AB\u25E6\u25CF\u25CB\u25D7*\-\u2010\u2011\u2012\u2013\u2014\u2015\u2212]+|(?:\(\d{1,3}\)|\d{1,3}[.)]))[ \t]*/;

/** La línea sin su prefijo de lista; vacía si la línea era solo el prefijo. */
function sinPrefijoLista(linea: string): string {
  return linea.replace(PREFIJO_LISTA, "");
}

/**
 * ¿Está el bloque `original` en el CV? Primero la vía literal; si falla,
 * reintenta la comparación con el prefijo de lista eliminado de cada línea de
 * ambos textos: un `original` multi-línea que omite el guion o la numeración
 * interior de las líneas del CV sigue siendo el bloque contiguo completo (la
 * decoración no es contenido). El orden de las líneas se conserva al unirlas,
 * así que un bloque no contiguo sigue sin verificar.
 */
function originalEnCv(cvTexto: string, original: string): boolean {
  if (contieneFrase(cvTexto, original)) return true;
  const sinPrefijosDeLista = (texto: string): string =>
    texto
      .split(/\r?\n/)
      .map((linea) => sinPrefijoLista(linea.trim()))
      .join(" ");
  return contieneFrase(sinPrefijosDeLista(cvTexto), sinPrefijosDeLista(original));
}

/**
 * ¿La propuesta absorbe un fragmento sustancial de una línea del CV que `original`
 * no cubre? Aceptarla y reemplazar `original` dejaría esa línea en el CV y la
 * duplicaría (hallazgo del caso 6: unificar dos líneas citando solo una en
 * `original`). Detección conservadora por palabras consecutivas completas, tras
 * normalizar; no pretende entender la semántica. La sugerencia no se
 * descarta (decisión del usuario, 2026-12-30): se conserva y la interfaz exige
 * confirmación explícita para aceptarla.
 * El prefijo de lista de cada línea (viñeta, guion o numeración) no es
 * contenido: se ignora al comparar, para que la línea fuente citada en
 * `original` sin su prefijo no parezca una línea ajena absorbida.
 */
function absorbeLineaAjena(original: string, propuesta: string, cvTexto: string): boolean {
  const lineas = cvTexto
    .split(/\r?\n/)
    .map((linea) => sinPrefijoLista(linea.trim()))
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
 * `verificarAnalisis`; sin reglas duplicadas. `absorbeLineaAjena` es una
 * advertencia que exige confirmación, tanto al verificar la respuesta del
 * modelo como al revisar una edición del usuario (nunca un bloqueo).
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

/** Contadores de la verificación de sugerencias: solo enteros, nunca contenido. */
export interface InformeVerificacion {
  /** Sugerencias que generó el modelo, antes de verificar. */
  readonly sugerenciasGeneradas: number;
  /** Sugerencias que pasaron todas las verificaciones. */
  readonly sugerenciasConservadas: number;
  /** Descartadas porque su texto original no está en el CV. */
  readonly descartadasOriginalNoEnCv: number;
  /** Descartadas porque su evidencia no está en el CV. */
  readonly descartadasEvidenciaNoEnCv: number;
  /** Descartadas porque la propuesta no cambia nada respecto al original. */
  readonly descartadasSinCambio: number;
  /** Conservadas con la advertencia de línea ajena: exigen confirmación para aceptarse. */
  readonly marcadasAbsorbenLinea: number;
}

/**
 * Notifica al observador, aislado de la verificación: si el callback lanza, su
 * error se descarta y nunca altera el resultado. Se llama exactamente una vez
 * por verificación y solo con enteros (constitution.md: nunca contenido del
 * CV, la vacante ni la respuesta del modelo).
 */
function notificarInforme(
  onInforme: ((informe: InformeVerificacion) => void) | undefined,
  informe: InformeVerificacion,
): void {
  if (onInforme === undefined) return;
  try {
    onInforme(informe);
  } catch {
    // Aislado a propósito: el callback solo observa (mismo patrón que el
    // informe de solicitudes del cliente de OpenRouter).
  }
}

/**
 * Verifica la respuesta del LLM contra el CV y calcula el puntaje:
 * - Descarta sugerencias cuyo texto original o evidencia no estén en el CV
 *   (el original tolera que se omitan los prefijos de lista de las líneas que
 *   une) y las que tras normalizar no cambian nada respecto al texto original.
 * - Conserva, marcándolas, las que absorben contenido de líneas que
 *   `original` no reemplaza: la interfaz recalcula la advertencia en cada
 *   render y exige confirmación explícita para aceptarlas.
 * - Degrada a missing los requisitos matched/partial con evidencia no verificable.
 * - Marca para revisión humana, sin descartar, las cifras nuevas (numberReview),
 *   los placeholders (hasPlaceholder) y los posibles matices eliminados (nuanceReview).
 *
 * `onInforme` es opcional y solo observa: recibe una sola vez los contadores
 * enteros de la verificación (generadas, conservadas y descartes por motivo);
 * si lanza, su error se descarta. Nunca contenido, solo enteros.
 */
export function verificarAnalisis(
  respuesta: RespuestaLlm,
  cvTexto: string,
  onInforme?: (informe: InformeVerificacion) => void,
): ResultadoAnalisis {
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
  const descartes = {
    originalNoEnCv: 0,
    evidenciaNoEnCv: 0,
    sinCambio: 0,
  };
  let marcadasAbsorbenLinea = 0;
  for (const sugerencia of respuesta.suggestions) {
    if (!originalEnCv(cvTexto, sugerencia.original)) {
      descartes.originalNoEnCv++;
      continue;
    }
    if (!contieneFrase(cvTexto, sugerencia.evidence)) {
      descartes.evidenciaNoEnCv++;
      continue;
    }
    // Sin cambio real: la propuesta es el mismo texto tras normalizar (espacios,
    // mayúsculas, saltos de línea). No se usa similitud semántica, solo igualdad.
    if (normalizarTexto(sugerencia.proposal) === normalizarTexto(sugerencia.original)) {
      descartes.sinCambio++;
      continue;
    }
    // La propuesta puede absorber contenido de líneas que `original` no
    // reemplaza: aceptarla duplicaría esas líneas. No se descarta (decisión
    // del usuario, 2026-12-30): la UI recalcula esta advertencia en cada
    // render y exige confirmación explícita para aceptar.
    const advertencias = calcularAdvertencias(sugerencia.original, sugerencia.proposal, cvTexto);
    if (advertencias.absorbeLineaAjena) {
      marcadasAbsorbenLinea++;
    }
    sugerencias.push({
      ...sugerencia,
      numberReview: advertencias.numberReview,
      hasPlaceholder: advertencias.hasPlaceholder,
      nuanceReview: advertencias.nuanceReview,
    });
  }

  notificarInforme(onInforme, {
    sugerenciasGeneradas: respuesta.suggestions.length,
    sugerenciasConservadas: sugerencias.length,
    descartadasOriginalNoEnCv: descartes.originalNoEnCv,
    descartadasEvidenciaNoEnCv: descartes.evidenciaNoEnCv,
    descartadasSinCambio: descartes.sinCambio,
    marcadasAbsorbenLinea,
  });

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