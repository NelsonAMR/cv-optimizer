/**
 * Servicio de extracción: recibe los bytes del documento y devuelve el texto
 * listo para el editor, con el recorte explícito al límite del CV.
 *
 * El formato se decide por la firma del contenido (no por extensión ni MIME,
 * que vienen del navegador y no son confiables). El texto vacío es un error
 * tipado (PDF escaneado, sin OCR por decisión del MVP), nunca un resultado.
 */

import { LIMITE_CV } from "@/modules/analyzer/schemas.ts";
import { extraerTextoDocx } from "./docx.ts";
import { ErrorFormatoNoAdmitido, ErrorSinTexto } from "./errores.ts";
import { detectarFormato } from "./formatos.ts";
import { extraerTextoPdf } from "./pdf.ts";
import type { ResultadoExtraccion } from "./schemas.ts";

/** Extractores por formato, inyectables para probar el servicio sin librerías. */
export interface ExtractoresDocumento {
  extraerPdf(bytes: Uint8Array): Promise<string>;
  extraerDocx(bytes: Uint8Array): Promise<string>;
}

const EXTRACTORES: ExtractoresDocumento = {
  extraerPdf: extraerTextoPdf,
  extraerDocx: extraerTextoDocx,
};

export async function extraerTextoDocumento(
  bytes: Uint8Array,
  extractores: ExtractoresDocumento = EXTRACTORES,
): Promise<ResultadoExtraccion> {
  const formato = detectarFormato(bytes);
  if (formato === null) throw new ErrorFormatoNoAdmitido();
  const texto =
    formato === "pdf"
      ? await extractores.extraerPdf(bytes)
      : await extractores.extraerDocx(bytes);
  // Solo espacios o saltos equivale a sin texto (p. ej. PDF escaneado).
  if (texto.trim().length === 0) throw new ErrorSinTexto();
  const totalCaracteres = texto.length;
  if (totalCaracteres <= LIMITE_CV) {
    return { texto, excedeLimite: false, totalCaracteres };
  }
  // Recorte explícito y avisado: el resultado informa de cuánto había. Si el
  // límite cae en medio de un par subrogado (p. ej. un emoji), se recorta un
  // carácter menos para no dejar un sustituto huérfano al final.
  let textoFinal = texto.slice(0, LIMITE_CV);
  const ultimo = textoFinal.charCodeAt(textoFinal.length - 1);
  if (ultimo >= 0xd800 && ultimo <= 0xdbff) {
    textoFinal = textoFinal.slice(0, -1);
  }
  return { texto: textoFinal, excedeLimite: true, totalCaracteres };
}
