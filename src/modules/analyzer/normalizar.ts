/**
 * Normalización para comparar evidencia con el CV (docs/product/MVP.md, sección Análisis):
 * Unicode NFKC, comillas, viñetas, palabras cortadas con guion al final de línea,
 * mayúsculas y espacios. Idempotente.
 */

const COMILLAS_DOBLES = /[\u201C\u201D\u201E\u201F\u00AB\u00BB]/g;
const COMILLAS_SIMPLES = /[\u2018\u2019\u201A\u201B]/g;
const VINETAS = /[\u2022\u2023\u25AA\u25AB\u25E6\u25CF\u25CB\u25D7]/g;
const GUION_FIN_DE_LINEA = /(\p{L})[-\u2010\u2011][ \t]*(?:\r\n|\r|\n)[ \t]*(\p{L})/gu;
const ESPACIOS = /\s+/g;

/** Normaliza texto no confiable (CV, vacante, evidencia) para comparaciones. */
export function normalizarTexto(texto: string): string {
  return texto
    .normalize("NFKC")
    .replace(COMILLAS_DOBLES, '"')
    .replace(COMILLAS_SIMPLES, "'")
    .replace(GUION_FIN_DE_LINEA, "$1$2")
    .replace(VINETAS, " ")
    .toLowerCase()
    .replace(ESPACIOS, " ")
    .trim();
}