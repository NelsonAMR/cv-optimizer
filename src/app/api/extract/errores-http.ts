import {
  ErrorDemasiadasPaginas,
  ErrorDocumentoInvalido,
  ErrorFormatoNoAdmitido,
  ErrorSinTexto,
} from "@/lib/documents/errores.ts";
import { MAXIMO_PAGINAS_PDF } from "@/lib/documents/limites.ts";

/**
 * Traduce errores de la extracción a respuestas HTTP seguras (constitution.md,
 * fallos). Los mensajes son fijos: nunca incluyen contenido del archivo ni del
 * texto extraído, y el error original nunca se expone al cliente.
 *
 * Mismo criterio y misma forma que los de /api/analyze; duplicado a propósito
 * para no tocar ese endpoint ya probado.
 */

export interface ErrorHttp {
  readonly estado: number;
  readonly codigo: string;
  readonly mensaje: string;
}

const INESPERADO: ErrorHttp = {
  estado: 500,
  codigo: "inesperado",
  mensaje: "Ocurrió un error inesperado. Inténtalo de nuevo.",
};

export function mapearError(error: unknown): ErrorHttp {
  if (error instanceof ErrorFormatoNoAdmitido) {
    return {
      estado: 415,
      codigo: "formato_no_admitido",
      mensaje: "El archivo no es un PDF ni un DOCX válidos.",
    };
  }
  if (error instanceof ErrorDocumentoInvalido) {
    return {
      estado: 422,
      codigo: "documento_invalido",
      mensaje: "El documento está dañado, comprime demasiado contenido o no se puede procesar.",
    };
  }
  if (error instanceof ErrorSinTexto) {
    return {
      estado: 422,
      codigo: "sin_texto",
      mensaje: "No se encontró texto en el documento (puede estar escaneado). Pega el texto o sube otro archivo.",
    };
  }
  if (error instanceof ErrorDemasiadasPaginas) {
    return {
      estado: 422,
      codigo: "demasiado_grande",
      mensaje: `El documento tiene demasiadas páginas (máximo ${MAXIMO_PAGINAS_PDF}).`,
    };
  }
  return INESPERADO;
}

/** Construye la respuesta con la forma acordada: { error: { code, message } }. */
export function respuestaError(error: ErrorHttp, cabeceras: Record<string, string> = {}): Response {
  return Response.json(
    { error: { code: error.codigo, message: error.mensaje } },
    { status: error.estado, headers: cabeceras },
  );
}
