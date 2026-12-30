import { LIMITE_ARCHIVO } from "@/lib/documents/limites.ts";
import {
  resultadoExtraccionSchema,
  type ResultadoExtraccion,
} from "@/lib/documents/schemas.ts";

/**
 * Cliente de POST /api/extract (modalidad «Subir archivo»).
 *
 * Privacidad (constitution.md): envía el archivo, como cuerpo binario, solo al
 * endpoint propio; el archivo nunca va a OpenRouter ni a terceros. Nunca se
 * registra el archivo ni el texto extraído.
 *
 * Fallos: la respuesta de la red no es confiable. Los mensajes de error son
 * fijos y los elige este cliente a partir del código del servidor; nunca se
 * muestra texto arbitrario recibido de la red. Espejo del cliente de
 * /api/analyze (src/lib/analizar.ts), sin compartir código con él.
 */

/** Mensajes fijos por código de error del servidor (src/app/api/extract/errores-http.ts). */
const MENSAJE_POR_CODIGO: Readonly<Record<string, string>> = {
  formato_no_admitido:
    "El archivo no es un PDF ni un DOCX válidos. Elige otro archivo o pega el texto en la otra pestaña.",
  documento_invalido:
    "No se pudo leer el documento: puede estar dañado, comprimir demasiado contenido o no ser un Word real. Prueba con otro archivo o pega el texto.",
  sin_texto:
    "No se encontró texto en el documento (puede estar escaneado). Pega el texto o sube otro archivo.",
  demasiado_grande: "El documento tiene demasiadas páginas. Sube uno más corto o pega el texto.",
  archivo_excedido: `El archivo supera el límite de ${LIMITE_ARCHIVO / (1024 * 1024)} MB. Comprime el documento o pega el texto.`,
  cuerpo_ilegible: "El archivo no se pudo enviar. Inténtalo de nuevo.",
  limite_tasa: "Has realizado demasiadas solicitudes. Espera unos minutos e inténtalo de nuevo.",
  inesperado: "Ocurrió un error inesperado. Inténtalo de nuevo.",
};

const MENSAJE_RED = "No se pudo conectar con el servidor. Comprueba tu conexión e inténtalo de nuevo.";
const MENSAJE_INESPERADO = "El servidor devolvió una respuesta inesperada. Inténtalo de nuevo.";
const MENSAJE_DESCONOCIDO = "El servidor no pudo procesar la solicitud. Inténtalo de nuevo.";

export type ResultadoSolicitudExtraccion =
  | { ok: true; resultado: ResultadoExtraccion }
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
 * Envía el archivo a POST /api/extract y devuelve el texto extraído. Ante
 * cualquier fallo (HTTP de error, red, respuesta que no es la esperada)
 * devuelve `{ ok: false }` con un mensaje fijo y seguro; nunca lanza y nunca
 * presenta un resultado parcial como válido (constitution.md).
 */
export async function solicitarExtraccion(
  archivo: File,
  fetchImpl: typeof fetch = fetch,
): Promise<ResultadoSolicitudExtraccion> {
  let respuesta: Response;
  try {
    // Cuerpo binario: el navegador pone el Content-Type del archivo; el
    // servidor no lo usa (el formato se decide por la firma del contenido).
    respuesta = await fetchImpl("/api/extract", {
      method: "POST",
      body: archivo,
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
    const validado = resultadoExtraccionSchema.safeParse(cuerpo);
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
