/**
 * Extracción de texto de PDF con unpdf (serverless build de Mozilla PDF.js:
 * worker embebido, sin eval y sin dependencias nativas para extraer texto).
 *
 * El PDF se procesa entero en memoria (nunca se escribe a disco). Antes de
 * extraer nada se comprueba el tope de páginas; después, la sesión de pdf.js
 * se cierra siempre para liberar memoria. Ante cualquier fallo de la librería
 * —corrupto, cifrado, estructura imposible— el error es ErrorDocumentoInvalido:
 * no se distingue al usuario entre esas causas, todas son «no procesable».
 */

import { extractText, getDocumentProxy } from "unpdf";
import { ErrorDemasiadasPaginas, ErrorDocumentoInvalido } from "./errores.ts";
import { MAXIMO_PAGINAS_PDF } from "./limites.ts";

/**
 * Devuelve todo el texto del PDF, sin recortar (el servicio decide cómo
 * limitarlo). Une las páginas con saltos de línea.
 */
export async function extraerTextoPdf(bytes: Uint8Array): Promise<string> {
  try {
    // pdf.js toma posesión de los bytes: se usan una sola vez, aquí.
    const pdf = await getDocumentProxy(bytes);
    try {
      if (pdf.numPages > MAXIMO_PAGINAS_PDF) {
        throw new ErrorDemasiadasPaginas(pdf.numPages);
      }
      const { text } = await extractText(pdf, { mergePages: true });
      // La sobrecarga con mergePages: true devuelve una sola cadena.
      return text;
    } finally {
      // Liberar siempre, también tras un fallo; y un fallo al liberar no debe
      // enmascarar el resultado ni el error original.
      await pdf.loadingTask.destroy().catch(() => undefined);
    }
  } catch (error) {
    if (error instanceof ErrorDemasiadasPaginas) throw error;
    throw new ErrorDocumentoInvalido();
  }
}
