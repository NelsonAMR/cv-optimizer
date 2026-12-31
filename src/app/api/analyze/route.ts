import { z } from "zod";
import { crearGeneradorLlm } from "@/lib/ai/openrouter.ts";
import type { EsquemaJson, InformeSolicitudLlm } from "@/lib/ai/openrouter.ts";
import { limitadorTasa } from "@/lib/rate-limit/limitar-tasa.ts";
import { respuestaLlmSchema } from "@/modules/analyzer/schemas.ts";
import { analizarCv } from "@/modules/analyzer/servicio.ts";
import type { InformeVerificacion } from "@/modules/analyzer/verificacion.ts";
import { mapearError, respuestaError } from "./errores-http.ts";

/**
 * POST /api/analyze — analiza un CV en texto contra una vacante en texto y
 * devuelve el resultado ya verificado: { score, requirements, suggestions }.
 *
 * Flujo: límite de tasa por IP → Content-Type → tope de tamaño del cuerpo →
 * JSON válido → `analizarCv` con el cliente de OpenRouter existente. No
 * duplica la validación de la entrada (la hace `entradaAnalizadorSchema`
 * dentro de `analizarCv`) ni la verificación del resultado (`verificarAnalisis`).
 *
 * Privacidad (constitution.md):
 * - El enrutamiento ZDR / data_collection deny / require_parameters y los
 *   Structured Outputs viven en el cliente de OpenRouter; este handler no los
 *   relaja ni reintenta por su cuenta. Sin fallback.
 * - Nunca se registra el CV, la vacante, el prompt ni la respuesta del modelo.
 *   Única excepción (aprobada): una línea de contadores enteros por análisis
 *   (cuántas sugerencias se generaron, conservaron y descartaron por motivo).
 * - Las respuestas de error usan mensajes fijos (errores-http.ts); nunca
 *   contenido sensible.
 */

/**
 * Tope del cuerpo JSON: 512 KiB. Las entradas válidas caben con holgura:
 * CV (30 000) + vacante (15 000) = 45 000 caracteres y la expansión peor al
 * serializar JSON (caracteres de control → \uXXXX, ×6) da 270 000 bytes, con
 * casi el doble de margen. El límite de caracteres real lo impone el schema
 * (Zod) tras el parseo; este tope solo frena cuerpos excesivos.
 */
const MAXIMO_CUERPO_BYTES = 512 * 1_024;

/**
 * Tope de tokens de salida para el análisis. El valor por defecto del cliente
 * compartido (4 096) se quedó corto con CVs reales: los requisitos con
 * evidencia literal y las sugerencias pueden superarlo, y el modelo respondía
 * con finish_reason "length" (→ 502 respuesta_truncada). 8 192 dobla el margen
 * sin tocar el valor por defecto del cliente, el analyzer ni el prompt.
 *
 * Trade-off: un tope mayor al máximo del modelo configurado (OPENROUTER_MODEL)
 * puede hacer que el proveedor rechace la solicitud (→ 502 proveedor), y
 * generaciones más largas acercan la solicitud al timeout de 60 s (→ 504).
 * 8 192 se mantiene dentro de la salida máxima de los modelos comunes de
 * OpenRouter y acota el coste de cada llamada.
 */
const MAXIMO_TOKENS_SALIDA = 8_192;

/** Generador enlazado al JSON Schema de la respuesta del LLM (única dependencia con OpenRouter). */
const generar = crearGeneradorLlm(
  z.toJSONSchema(respuestaLlmSchema) as unknown as EsquemaJson,
  { maxTokens: MAXIMO_TOKENS_SALIDA },
  informarSolicitudLlm,
);

/**
 * Clave del limitador: la IP del cliente. Origen y confianza según el entorno:
 * - Vercel y PaaS similares SOBRESCRIBEN x-forwarded-for con la IP real del
 *   cliente como primer valor: fiable.
 * - Self-hosted tras un proxy inverso: fiable solo si el proxy está configurado
 *   para sobrescribir (no añadir a) la cabecera.
 * - Self-hosted expuesto directamente o proxy mal configurado: el cliente
 *   puede falsearla y rotar valores para evadir el límite. Aceptado: el límite
 *   es best-effort y protege coste, no es un mecanismo de seguridad.
 * Sin cabeceras de IP, todas las solicitudes comparten la clave "desconocido":
 * lo conservador, porque agrupa a todos los clientes sin IP en un mismo límite.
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

/** Acepta application/json con parámetros (p. ej. charset=utf-8). */
function esApplicationJson(tipoContenido: string): boolean {
  return tipoContenido.split(";")[0].trim().toLowerCase() === "application/json";
}

/**
 * Lee el cuerpo con tope duro de bytes. Content-Length se comprueba primero
 * como rechazo temprano, pero no se confía en él (puede faltar o mentir): el
 * límite real se aplica al leer el stream, cancelándolo en cuanto se supera,
 * para no mantener en memoria cuerpos excesivos. Devuelve null si excede el tope.
 */
async function leerCuerpo(request: Request): Promise<string | null> {
  const declarada = request.headers.get("content-length");
  if (declarada !== null) {
    const bytes = Number(declarada);
    if (Number.isFinite(bytes) && bytes > MAXIMO_CUERPO_BYTES) return null;
  }
  if (request.body === null) return "";
  const lector = request.body.getReader();
  const trozos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAXIMO_CUERPO_BYTES) {
      // Cancelar libera el stream sin seguir leyendo el resto del cuerpo.
      await lector.cancel();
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
  return new TextDecoder().decode(combinado);
}

/**
 * Instrumentación de la verificación (aprobada por el usuario): loguea SOLO
 * enteros, nunca contenido del CV, la vacante ni la respuesta del modelo
 * (constitution.md, privacidad). Con una sola ejecución real distingue «el
 * modelo no generó sugerencias» (generadas = 0) de los descartes por motivo.
 */
function informarVerificacion(informe: InformeVerificacion): void {
  console.log(
    `[analyze] generadas=${informe.sugerenciasGeneradas} conservadas=${informe.sugerenciasConservadas}` +
      ` original_no_en_cv=${informe.descartadasOriginalNoEnCv}` +
      ` evidencia_no_en_cv=${informe.descartadasEvidenciaNoEnCv}` +
      ` sin_cambio=${informe.descartadasSinCambio} marcadas_absorben_linea=${informe.marcadasAbsorbenLinea}`,
  );
}

/**
 * Instrumentación de las solicitudes al LLM (aprobada por el usuario): una
 * línea por llamada a OpenRouter con SOLO enteros (constitution.md, sin
 * contenido). Dos líneas en un análisis = la primera respuesta no cumplió el
 * schema y `analizarCv` reintentó; un tokens_salida pequeño junto a
 * sugerencias vacías confirma una generación breve del modelo.
 */
function informarSolicitudLlm(informe: InformeSolicitudLlm): void {
  const partes: string[] = [`[llm] exitosa=${informe.exitosa ? 1 : 0}`];
  if (informe.metadatos !== null) {
    if (informe.metadatos.tokensEntrada !== null) {
      partes.push(`tokens_entrada=${informe.metadatos.tokensEntrada}`);
    }
    if (informe.metadatos.tokensSalida !== null) {
      partes.push(`tokens_salida=${informe.metadatos.tokensSalida}`);
    }
  }
  console.log(partes.join(" "));
}

export async function POST(request: Request): Promise<Response> {
  // 1. Límite de tasa por cliente, antes de cualquier trabajo. Cuenta todos los
  //    intentos (válidos o no): protege el coste de las llamadas al LLM.
  const decision = limitadorTasa.consultar(claveCliente(request));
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

  // 2. Content-Type: JSON explícito.
  const tipoContenido = request.headers.get("content-type") ?? "";
  if (!esApplicationJson(tipoContenido)) {
    return respuestaError({
      estado: 415,
      codigo: "tipo_contenido",
      mensaje: "La solicitud debe enviar Content-Type application/json.",
    });
  }

  // 3. Cuerpo con tope de bytes. Si la lectura falla (p. ej. el cliente aborta
  //    a mitad del cuerpo), error fijo: nunca escapa un error sin mapear que
  //    rompería la forma de la respuesta y el runtime podría registrarlo entero.
  let texto: string | null;
  try {
    texto = await leerCuerpo(request);
  } catch {
    return respuestaError({
      estado: 400,
      codigo: "cuerpo_ilegible",
      mensaje: "El cuerpo de la solicitud no se pudo leer.",
    });
  }
  if (texto === null) {
    return respuestaError({
      estado: 413,
      codigo: "cuerpo_excedido",
      mensaje: "El cuerpo de la solicitud excede el tamaño máximo permitido.",
    });
  }

  // 4. JSON válido; la forma la valida analizarCv con el schema existente.
  let cuerpo: unknown;
  try {
    cuerpo = JSON.parse(texto);
  } catch {
    return respuestaError({
      estado: 400,
      codigo: "json_invalido",
      mensaje: "El cuerpo de la solicitud no es JSON válido.",
    });
  }

  // 5. Análisis: una llamada al LLM y, solo si la respuesta no cumple el
  //    schema, un único reintento (lo decide analizarCv). Nunca se devuelve un
  //    resultado parcial (constitution.md, fallos).
  try {
    const resultado = await analizarCv(cuerpo, generar, informarVerificacion);
    return Response.json(resultado);
  } catch (error) {
    const mapeado = mapearError(error);
    if (mapeado.codigo === "inesperado") {
      // Solo el nombre de la clase del error; nunca el mensaje ni la pila,
      // que podrían contener datos del CV o de la vacante (constitution.md).
      console.error(
        `Error inesperado en /api/analyze: ${error instanceof Error ? error.name : typeof error}`,
      );
    }
    return respuestaError(mapeado);
  }
}
