import {
  entradaAnalizadorSchema,
  resultadoAnalisisSchema,
  type EntradaAnalizador,
  type ResultadoAnalisis,
} from "@/modules/analyzer/schemas.ts";

/**
 * Cliente de POST /api/analyze (modalidad «Pegar texto»).
 *
 * Privacidad (constitution.md): envía solo el CV y la vacante, como JSON, al
 * endpoint propio; el enrutamiento hacia OpenRouter vive en el Route Handler.
 * Nunca registra el CV, la vacante ni la respuesta del modelo.
 *
 * Fallos: la respuesta de la red no es confiable. Los mensajes de error son
 * fijos y los elige el cliente a partir del código del servidor; nunca se
 * muestra texto arbitrario recibido de la red (un proxy o un despliegue
 * inesperado podrían devolver cualquier cosa con la misma forma).
 */

/**
 * ¿La entrada activa el análisis? Reutiliza el schema del analyzer: la regla
 * de habilitación del botón es exactamente la que valida el servidor, sin
 * lógica duplicada.
 */
export function esEntradaAnalizable(cvTexto: string, vacanteTexto: string): boolean {
  return entradaAnalizadorSchema.safeParse({ cvTexto, vacanteTexto }).success;
}

/**
 * Mensajes fijos por código de error del servidor
 * (src/app/api/analyze/errores-http.ts). Códigos de protocolo que este cliente
 * nunca provoca (JSON malformado, Content-Type, tamaño del cuerpo) no están:
 * caen en el mensaje genérico.
 */
const MENSAJE_POR_CODIGO: Readonly<Record<string, string>> = {
  entrada_invalida: "El CV o la vacante están vacíos o superan el límite de caracteres.",
  limite_tasa: "Has realizado demasiadas solicitudes. Espera unos minutos e inténtalo de nuevo.",
  timeout: "El análisis superó el tiempo límite. Inténtalo de nuevo.",
  proveedor: "El proveedor de IA no pudo completar el análisis. Inténtalo de nuevo.",
  respuesta_invalida: "El modelo devolvió una respuesta no válida. Inténtalo de nuevo.",
  respuesta_truncada: "La respuesta del modelo quedó incompleta. Inténtalo de nuevo.",
  configuracion: "El servicio no está configurado correctamente. Inténtalo más tarde.",
  inesperado: "Ocurrió un error inesperado. Inténtalo de nuevo.",
};

const MENSAJE_RED = "No se pudo conectar con el servidor. Comprueba tu conexión e inténtalo de nuevo.";
const MENSAJE_INESPERADO = "El servidor devolvió una respuesta inesperada. Inténtalo de nuevo.";
const MENSAJE_DESCONOCIDO = "El servidor no pudo procesar la solicitud. Inténtalo de nuevo.";

export type ResultadoSolicitud =
  | { ok: true; resultado: ResultadoAnalisis }
  | { ok: false; codigo: string; mensaje: string };

/** Extrae `error.code` del cuerpo de error `{ error: { code, message } }`. */
function extraerCodigoError(cuerpo: unknown): string | null {
  if (typeof cuerpo !== "object" || cuerpo === null) return null;
  const posible = (cuerpo as { error?: unknown }).error;
  if (typeof posible !== "object" || posible === null) return null;
  const codigo = (posible as { code?: unknown }).code;
  return typeof codigo === "string" && codigo.length > 0 ? codigo : null;
}

/**
 * Envía el CV y la vacante a POST /api/analyze y devuelve el resultado ya
 * verificado. Ante cualquier fallo (HTTP de error, red, respuesta que no es
 * la esperada) devuelve `{ ok: false }` con un mensaje fijo y seguro; nunca
 * lanza y nunca presenta un resultado parcial como válido (constitution.md).
 */
export async function solicitarAnalisis(
  entrada: EntradaAnalizador,
  fetchImpl: typeof fetch = fetch,
): Promise<ResultadoSolicitud> {
  let respuesta: Response;
  try {
    respuesta = await fetchImpl("/api/analyze", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(entrada),
    });
  } catch {
    return { ok: false, codigo: "red", mensaje: MENSAJE_RED };
  }

  let cuerpo: unknown;
  try {
    cuerpo = await respuesta.json();
  } catch {
    return { ok: false, codigo: "respuesta_inesperada", mensaje: MENSAJE_INESPERADO };
  }

  if (respuesta.ok) {
    const validado = resultadoAnalisisSchema.safeParse(cuerpo);
    if (!validado.success) {
      return { ok: false, codigo: "respuesta_inesperada", mensaje: MENSAJE_INESPERADO };
    }
    return { ok: true, resultado: validado.data };
  }

  const codigo = extraerCodigoError(cuerpo);
  if (codigo === null) {
    return { ok: false, codigo: "respuesta_inesperada", mensaje: MENSAJE_INESPERADO };
  }
  // Propiedad propia, nunca heredada: el código llega de la red y podría
  // coincidir con una clave de Object.prototype («toString», «__proto__», …)
  // cuyo valor no es un mensaje; jamás se muestra algo fuera del mapa.
  const mensaje = Object.hasOwn(MENSAJE_POR_CODIGO, codigo)
    ? MENSAJE_POR_CODIGO[codigo]
    : undefined;
  if (mensaje === undefined) {
    return { ok: false, codigo: "desconocido", mensaje: MENSAJE_DESCONOCIDO };
  }
  return { ok: false, codigo, mensaje };
}
