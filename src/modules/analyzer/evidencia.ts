/**
 * Coincidencia de evidencia por palabras completas con límites Unicode:
 * evita confusiones tipo Java/JavaScript o C/C++/C#.
 * Ambos textos se normalizan antes de comparar.
 */

import { normalizarTexto } from "./normalizar.ts";

/** Caracteres que cuentan como parte de una palabra al marcar los límites. */
const PALABRA = "[\\p{L}\\p{N}_+#]";

const RESERVADOS = /[.*+?^${}()|[\]\\]/g;
const CIFRA = /(?<![\p{L}\p{N}_+#])\d+(?:[.,]\d+)?/gu;

function escapar(texto: string): string {
  return texto.replace(RESERVADOS, "\\$&");
}

/** Indica si `frase` aparece en `texto` como palabras completas. */
export function contieneFrase(texto: string, frase: string): boolean {
  const pajar = normalizarTexto(texto);
  const aguja = normalizarTexto(frase);
  if (aguja.length === 0) return false;
  return new RegExp(`(?<!${PALABRA})${escapar(aguja)}(?!${PALABRA})`, "u").test(pajar);
}

/** Cifras (enteras o decimales) presentes en `texto`, sin las pegadas a palabras. */
export function cifrasDe(texto: string): string[] {
  return normalizarTexto(texto).match(CIFRA) ?? [];
}