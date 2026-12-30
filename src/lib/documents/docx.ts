/**
 * Extracción de texto de DOCX con mammoth (texto plano: cada párrafo y dos
 * saltos de línea; nunca HTML, así el contenido del documento jamás se
 * inserta como marcado —constitution.md).
 *
 * Antes de dejar que mammoth descomprima nada, dos barreras sobre el índice
 * y las partes del ZIP, frente a archivos ZIP cualesquiera y bombas de
 * compresión:
 *
 * 1. validarEstructuraDocx: partes esenciales de un DOCX, tope de entradas y
 *    topes de los tamaños DECLARADOS por el índice (rechazo barato, sin
 *    descomprimir nada).
 * 2. preinflarPartesXml: infla las partes XML que mammoth lee con un tope
 *    REAL de salida por entrada (node:zlib, maxOutputLength) y un tope real
 *    total, y exige que el tamaño real coincida con el declarado. Un índice
 *    que mienta (tamaños pequeños declarados sobre datos que se expanden a
 *    GB) queda acotado y rechazado aquí: deflate comprime ~1000:1, así que
 *    el tope de entrada de 5 MB no acota la salida por sí solo.
 */

import { inflateRawSync } from "node:zlib";
import mammoth from "mammoth";
import { ErrorDocumentoInvalido } from "./errores.ts";
import {
  MAXIMO_DESCOMPRIMIDO_ENTRADA,
  MAXIMO_DESCOMPRIMIDO_ZIP,
  MAXIMO_ENTRADAS_ZIP,
} from "./limites.ts";
import { type EntradaZip, leerEntradasZip, localizarDatosEntrada } from "./zip.ts";

/** Partes que todo DOCX real contiene (Open Packaging Conventions). */
const PARTES_ESENCIALES: readonly string[] = ["[Content_Types].xml", "word/document.xml"];

const METODO_ALMACENADO = 0;
const METODO_DEFLATE = 8;

/**
 * Las partes que mammoth lee para el texto son siempre XML (contenido,
 * relaciones, estilos, numeración, notas). Las imágenes y otros binarios no
 * se leen para texto plano, así que no hace falta pre-inflarlos.
 */
function esParteXml(nombre: string): boolean {
  return nombre.endsWith(".xml") || nombre.endsWith(".rels");
}

/**
 * Rechaza índices que no son un DOCX o que exceden los topes declarados: sin
 * las partes esenciales (un ZIP cualquiera no es un documento de Word), con
 * demasiadas entradas o con tamaños declarados excesivos.
 */
function validarEstructuraDocx(entradas: EntradaZip[]): void {
  if (entradas.length > MAXIMO_ENTRADAS_ZIP) throw new ErrorDocumentoInvalido();
  const nombres = new Set(entradas.map((entrada) => entrada.nombre));
  for (const parte of PARTES_ESENCIALES) {
    if (!nombres.has(parte)) throw new ErrorDocumentoInvalido();
  }
  let total = 0;
  for (const { tamanoDescomprimido } of entradas) {
    if (tamanoDescomprimido > MAXIMO_DESCOMPRIMIDO_ENTRADA) throw new ErrorDocumentoInvalido();
    total += tamanoDescomprimido;
    if (total > MAXIMO_DESCOMPRIMIDO_ZIP) throw new ErrorDocumentoInvalido();
  }
}

/**
 * Infla las partes XML con topes reales y verifica la coherencia del índice.
 * Las entradas almacenadas no pueden expandirse: basta con que comprimido y
 * descomprimido declarados coincidan. Cualquier otro método (ni jszip ni
 * mammoth lo soportan) rechaza el documento.
 */
function preinflarPartesXml(bytes: Uint8Array, entradas: EntradaZip[]): void {
  let totalReal = 0;
  for (const entrada of entradas) {
    if (!esParteXml(entrada.nombre)) continue;
    if (entrada.metodo === METODO_ALMACENADO) {
      if (entrada.tamanoComprimido !== entrada.tamanoDescomprimido) {
        throw new ErrorDocumentoInvalido();
      }
      totalReal += entrada.tamanoComprimido;
    } else if (entrada.metodo === METODO_DEFLATE) {
      const inicio = localizarDatosEntrada(bytes, entrada);
      const comprimido = bytes.subarray(inicio, inicio + entrada.tamanoComprimido);
      let inflado: Uint8Array;
      try {
        // El +1 distingue «justo en el tope» de «lo supera» cuando zlib no
        // lanza por sí solo.
        inflado = inflateRawSync(comprimido, { maxOutputLength: MAXIMO_DESCOMPRIMIDO_ENTRADA + 1 });
      } catch {
        throw new ErrorDocumentoInvalido();
      }
      if (inflado.byteLength > MAXIMO_DESCOMPRIMIDO_ENTRADA) throw new ErrorDocumentoInvalido();
      // El índice debe declarar el tamaño real: si miente, el ZIP no es
      // procesable. Así un índice falseado no esquiva los topes declarados.
      if (inflado.byteLength !== entrada.tamanoDescomprimido) throw new ErrorDocumentoInvalido();
      totalReal += inflado.byteLength;
    } else {
      throw new ErrorDocumentoInvalido();
    }
    if (totalReal > MAXIMO_DESCOMPRIMIDO_ZIP) throw new ErrorDocumentoInvalido();
  }
}

/**
 * Devuelve todo el texto del documento, sin recortar (el servicio decide cómo
 * limitarlo). El buffer se procesa en memoria y nunca se escribe a disco.
 */
export async function extraerTextoDocx(bytes: Uint8Array): Promise<string> {
  const entradas = leerEntradasZip(bytes);
  validarEstructuraDocx(entradas);
  preinflarPartesXml(bytes, entradas);
  try {
    const resultado = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
    return resultado.value;
  } catch {
    throw new ErrorDocumentoInvalido();
  }
}
