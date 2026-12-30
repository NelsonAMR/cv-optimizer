/**
 * Detección del formato de un documento por su firma (magic bytes): la única
 * señal fiable. La extensión y el MIME los envía el navegador y no se confían
 * en el servidor (constitution.md: entradas no confiables) — un PDF con
 * extensión o MIME equivocados se extrae igual, porque el contenido manda.
 */

export type FormatoDocumento = "pdf" | "docx";

/** Encabezado de PDF: «%PDF-» (0x25 0x50 0x44 0x46 0x2D). */
const FIRMA_PDF = [0x25, 0x50, 0x44, 0x46, 0x2d] as const;
/** Firmas de ZIP: cabecera de entrada local y directorio final (archivo vacío). */
const FIRMAS_ZIP = [
  [0x50, 0x4b, 0x03, 0x04],
  [0x50, 0x4b, 0x05, 0x06],
] as const;

/**
 * La especificación de PDF tolera basura antes del encabezado, y pdf.js busca
 * la firma en el primer KiB: la detección hace lo mismo para no rechazar esos
 * archivos. Un ZIP cuyo primer nombre de entrada empezase por «%PDF-» quedaría
 * fuera de la ventana al comprobarse el ZIP después, y aun si no fuese así, se
 * resolvería en error de extracción de todas formas.
 */
const VENTANA_PDF = 1024;

function coincideEn(bytes: Uint8Array, posicion: number, firma: readonly number[]): boolean {
  if (posicion + firma.length > bytes.length) return false;
  for (let i = 0; i < firma.length; i++) {
    if (bytes[posicion + i] !== firma[i]) return false;
  }
  return true;
}

/** Formato real del documento según su contenido; null si no es PDF ni DOCX. */
export function detectarFormato(bytes: Uint8Array): FormatoDocumento | null {
  const limite = Math.min(bytes.length, VENTANA_PDF);
  for (let posicion = 0; posicion + FIRMA_PDF.length <= limite; posicion++) {
    if (coincideEn(bytes, posicion, FIRMA_PDF)) return "pdf";
  }
  for (const firma of FIRMAS_ZIP) {
    if (coincideEn(bytes, 0, firma)) return "docx";
  }
  return null;
}
