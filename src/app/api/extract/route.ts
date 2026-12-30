import { LIMITE_ARCHIVO } from "@/lib/documents/limites.ts";
import { extraerTextoDocumento } from "@/lib/documents/servicio.ts";
import { limitadorTasaDocumentos } from "@/lib/rate-limit/limitar-tasa.ts";
import { mapearError, respuestaError } from "./errores-http.ts";

/**
 * POST /api/extract — recibe un PDF o DOCX como cuerpo binario (hasta 5 MB) y
 * devuelve el texto extraído: { texto, excedeLimite, totalCaracteres }.
 *
 * Flujo: límite de tasa por IP → lectura del cuerpo con tope duro de bytes →
 * extracción (el formato lo decide la firma del contenido; la extensión y el
 * MIME del navegador no se consultan, no son confiables).
 *
 * Independiente del análisis (POST /api/analyze): este endpoint no llama a
 * OpenRouter ni toca el analyzer. El texto extraído solo viaja al proveedor
 * de IA si el usuario analiza después, desde el endpoint de análisis.
 *
 * Privacidad (constitution.md):
 * - El archivo se procesa entero en memoria: sin escrituras a disco, sin
 *   almacenamiento. Nunca se registra el archivo ni el texto extraído; el
 *   único log posible es el nombre de la clase de un error inesperado.
 * - Las respuestas de error usan mensajes fijos (errores-http.ts).
 */

/**
 * Clave del limitador: la IP del cliente. Misma lógica y supuestos de
 * confianza que /api/analyze (Vercel y PaaS sobrescriben x-forwarded-for;
 * self-hosted tras proxy, fiable solo si el proxy la sobrescribe; sin
 * cabeceras, clave compartida «desconocido»). Duplicada aquí a propósito para
 * no tocar ese endpoint ya probado.
 */
function claveCliente(request: Request): string {
  const reenviada = request.headers.get("x-forwarded-for");
  if (reenviada !== null) {
    const primera = reenviada.split(",")[0].trim();
    if (primera.length > 0) return primera;
  }
  const real = request.headers.get("x-real-ip");
  if (real !== null && real.trim().length > 0) return real.trim();
  return "desconocido";
}

/**
 * Lee el cuerpo binario con tope duro de LIMITE_ARCHIVO bytes. Content-Length
 * se comprueba primero como rechazo temprano, pero no se confía en él (puede
 * faltar o mentir): el límite real se aplica al leer el stream, cancelándolo
 * en cuanto se supera, para no mantener en memoria archivos excesivos.
 * Devuelve null si excede el tope.
 */
async function leerCuerpoBytes(request: Request): Promise<Uint8Array | null> {
  const declarada = request.headers.get("content-length");
  if (declarada !== null) {
    const bytes = Number(declarada);
    if (Number.isFinite(bytes) && bytes > LIMITE_ARCHIVO) return null;
  }
  if (request.body === null) return new Uint8Array(0);
  const lector = request.body.getReader();
  const trozos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > LIMITE_ARCHIVO) {
      // Cancelar libera el stream sin seguir leyendo el resto del archivo. Si
      // cancelar falla (p. ej. stream ya roto), el tope se superó igualmente:
      // se devuelve el rechazo por tamaño, no un error de lectura.
      await lector.cancel().catch(() => undefined);
      return null;
    }
    trozos.push(value);
  }
  const combinado = new Uint8Array(total);
  let posicion = 0;
  for (const trozo of trozos) {
    combinado.set(trozo, posicion);
    posicion += trozo.byteLength;
  }
  return combinado;
}

export async function POST(request: Request): Promise<Response> {
  // 1. Límite de tasa por cliente, antes de cualquier trabajo. Cuenta todos
  //    los intentos (válidos o no): la extracción consume CPU y memoria del
  //    servidor. Presupuesto separado del de análisis (limitar-tasa.ts).
  const decision = limitadorTasaDocumentos.consultar(claveCliente(request));
  if (!decision.permitido) {
    return respuestaError(
      {
        estado: 429,
        codigo: "limite_tasa",
        mensaje: "Has realizado demasiadas solicitudes. Espera unos segundos e inténtalo de nuevo.",
      },
      { "Retry-After": String(decision.reintentarDespuesDe) },
    );
  }

  // 2. Cuerpo binario con tope de bytes. Si la lectura falla (p. ej. el
  //    cliente aborta a mitad del archivo), error fijo: nunca escapa un error
  //    sin mapear que rompería la forma de la respuesta y el runtime podría
  //    registrar entero.
  let bytes: Uint8Array | null;
  try {
    bytes = await leerCuerpoBytes(request);
  } catch {
    return respuestaError({
      estado: 400,
      codigo: "cuerpo_ilegible",
      mensaje: "El archivo no se pudo leer.",
    });
  }
  if (bytes === null) {
    return respuestaError({
      estado: 413,
      codigo: "archivo_excedido",
      mensaje: `El archivo supera el límite de ${LIMITE_ARCHIVO / (1024 * 1024)} MB.`,
    });
  }

  // 3. Extracción. El formato lo decide la firma del contenido; el recorte al
  //    límite del CV es explícito (excedeLimite + totalCaracteres).
  try {
    const resultado = await extraerTextoDocumento(bytes);
    return Response.json(resultado);
  } catch (error) {
    const mapeado = mapearError(error);
    if (mapeado.codigo === "inesperado") {
      // Solo el nombre de la clase del error; nunca el mensaje ni la pila,
      // que podrían contener contenido del documento (constitution.md).
      console.error(
        `Error inesperado en /api/extract: ${error instanceof Error ? error.name : typeof error}`,
      );
    }
    return respuestaError(mapeado);
  }
}
