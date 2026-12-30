import {
  ErrorConfiguracionOpenRouter,
  ErrorHttpOpenRouter,
  ErrorRespuestaInvalidaOpenRouter,
  ErrorRespuestaTruncadaOpenRouter,
  ErrorTimeoutOpenRouter,
  ErrorTransporteOpenRouter,
} from "@/lib/ai/errores.ts";
import { ErrorEntradaInvalida, ErrorRespuestaInvalida } from "@/modules/analyzer/errores.ts";

/**
 * Traduce errores internos a respuestas HTTP seguras (constitution.md, fallos).
 * Los mensajes son fijos: nunca incluyen el CV, la vacante, el prompt, la
 * respuesta del modelo ni texto libre del proveedor. El error original nunca se
 * expone al cliente.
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
  if (error instanceof ErrorEntradaInvalida) {
    return {
      estado: 400,
      codigo: "entrada_invalida",
      mensaje: "El CV o la vacante están vacíos o exceden el límite de caracteres.",
    };
  }
  if (error instanceof ErrorRespuestaInvalida) {
    return {
      estado: 502,
      codigo: "respuesta_invalida",
      mensaje: "El modelo devolvió una respuesta no válida. Inténtalo de nuevo.",
    };
  }
  if (error instanceof ErrorConfiguracionOpenRouter) {
    return {
      estado: 500,
      codigo: "configuracion",
      mensaje: "El servicio no está configurado correctamente. Inténtalo más tarde.",
    };
  }
  if (error instanceof ErrorTransporteOpenRouter) {
    return {
      estado: 502,
      codigo: "proveedor",
      mensaje: "No se pudo conectar con el proveedor de IA. Inténtalo de nuevo.",
    };
  }
  if (error instanceof ErrorTimeoutOpenRouter) {
    return {
      estado: 504,
      codigo: "timeout",
      mensaje: "El análisis superó el tiempo límite. Inténtalo de nuevo.",
    };
  }
  if (error instanceof ErrorHttpOpenRouter) {
    // Solo estado y código del proveedor; el mensaje fijo nunca los repite.
    return {
      estado: 502,
      codigo: "proveedor",
      mensaje: "El proveedor de IA devolvió un error. Inténtalo de nuevo.",
    };
  }
  if (error instanceof ErrorRespuestaTruncadaOpenRouter) {
    return {
      estado: 502,
      codigo: "respuesta_truncada",
      mensaje: "La respuesta del modelo quedó incompleta. Inténtalo de nuevo.",
    };
  }
  if (error instanceof ErrorRespuestaInvalidaOpenRouter) {
    // Defensivo: crearGeneradorLlm la convierte en null antes de llegar aquí.
    return {
      estado: 502,
      codigo: "respuesta_invalida",
      mensaje: "El modelo devolvió una respuesta no válida. Inténtalo de nuevo.",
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
