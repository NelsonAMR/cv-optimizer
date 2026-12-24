/**
 * Cliente de OpenRouter (chat completions) para generar JSON con Structured
 * Outputs en modo estricto. Independiente del módulo analyzer y de Next.js:
 * solo usa `fetch` y variables de entorno del servidor.
 *
 * Enrutamiento obligatorio (constitution.md): proveedores con ZDR, sin
 * recolección de datos y que soporten todos los parámetros (`strict`).
 * Si ningún proveedor cumple, OpenRouter responde con error; el cliente nunca
 * relaja estas restricciones ni reintenta con un endpoint menos estricto.
 *
 * El cliente en crudo no reintenta: ante un contenido que no es JSON válido
 * lanza un error de respuesta inválida (el generador que conecta con
 * `analizarCv` lo convierte en `null` para su único reintento) y ante una
 * respuesta truncada propaga el error sin reintento. Sus errores nunca
 * incluyen el CV, la vacante, los prompts ni el contenido de la respuesta.
 */

import {
  ErrorConfiguracionOpenRouter,
  ErrorHttpOpenRouter,
  ErrorRespuestaInvalidaOpenRouter,
  ErrorRespuestaTruncadaOpenRouter,
  ErrorTimeoutOpenRouter,
  ErrorTransporteOpenRouter,
} from "./errores.ts";

export const URL_CHAT_COMPLETIONS = "https://openrouter.ai/api/v1/chat/completions";

export const MAX_TOKENS_POR_DEFECTO = 4_096;
export const TIMEOUT_POR_DEFECTO_MS = 60_000;

/** Mensajes del chat: sistema con instrucciones, usuario con los datos. */
export interface SolicitudLlm {
  readonly system: string;
  readonly user: string;
}

/** JSON Schema (draft 2020-12) del contenido esperado de la respuesta. */
export type EsquemaJson = Record<string, unknown>;

export interface OpcionesLlm {
  /** Límite de tokens de salida: controla el coste. */
  readonly maxTokens?: number;
  /** Tiempo límite de la solicitud en milisegundos. */
  readonly timeoutMs?: number;
}

/** Datos que la API incluye solo en algunas respuestas; null si no vienen. */
export interface MetadatosLlm {
  readonly modelo: string | null;
  readonly proveedor: string | null;
  readonly tokensEntrada: number | null;
  readonly tokensSalida: number | null;
  readonly tokensTotal: number | null;
  readonly coste: number | null;
}

export interface ResultadoLlm {
  /** Contenido de la respuesta ya convertido de JSON; lo valida el consumidor. */
  readonly resultado: unknown;
  readonly metadatos: MetadatosLlm;
}

/** Enrutamiento obligatorio: nunca relajar (constitution.md). */
interface EnrutamientoPrivado {
  readonly data_collection: "deny";
  readonly require_parameters: true;
  readonly zdr: true;
}
const ENRUTAMIENTO: EnrutamientoPrivado = {
  data_collection: "deny",
  require_parameters: true,
  zdr: true,
};

const NOMBRE_ESQUEMA = "analisis_cv";
const LIMITE_CUERPO_ERROR = 4_000;
const LIMITE_CODIGO_ERROR = 100;

/** API key y modelo, exclusivamente desde variables de entorno del servidor. */
function leerConfiguracion(): { readonly apiKey: string; readonly modelo: string } {
  const apiKey = process.env.OPENROUTER_API_KEY;
  const modelo = process.env.OPENROUTER_MODEL;
  if (typeof apiKey !== "string" || apiKey.trim().length === 0) {
    throw new ErrorConfiguracionOpenRouter();
  }
  if (typeof modelo !== "string" || modelo.trim().length === 0) {
    throw new ErrorConfiguracionOpenRouter();
  }
  return { apiKey, modelo };
}

/**
 * Copia del esquema sin `$schema`: es metadatos de JSON Schema, no una
 * restricción, y algunos proveedores lo rechazan en modo estricto. No altera
 * ninguna restricción real del esquema.
 */
function sinMetaEsquema(esquema: EsquemaJson): EsquemaJson {
  const copia: EsquemaJson = { ...esquema };
  delete copia.$schema;
  return copia;
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function textoOpcional(valor: unknown): string | null {
  return typeof valor === "string" && valor.length > 0 ? valor : null;
}

function numeroOpcional(valor: unknown): number | null {
  return typeof valor === "number" && Number.isFinite(valor) ? valor : null;
}

/**
 * Realiza una única solicitud a OpenRouter y devuelve el JSON de la respuesta
 * junto a los metadatos que la API incluya. Sin reintentos.
 */
export async function solicitarLlm(
  solicitud: SolicitudLlm,
  esquema: EsquemaJson,
  opciones: OpcionesLlm = {},
): Promise<ResultadoLlm> {
  const { apiKey, modelo } = leerConfiguracion();
  const maxTokens = opciones.maxTokens ?? MAX_TOKENS_POR_DEFECTO;
  const timeoutMs = opciones.timeoutMs ?? TIMEOUT_POR_DEFECTO_MS;

  const cuerpo = {
    model: modelo,
    messages: [
      { role: "system", content: solicitud.system },
      { role: "user", content: solicitud.user },
    ],
    response_format: {
      type: "json_schema",
      json_schema: {
        name: NOMBRE_ESQUEMA,
        strict: true,
        schema: sinMetaEsquema(esquema),
      },
    },
    provider: ENRUTAMIENTO,
    max_tokens: maxTokens,
  };

  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), timeoutMs);
  let respuesta: Response;
  try {
    respuesta = await fetch(URL_CHAT_COMPLETIONS, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(cuerpo),
      signal: control.signal,
    });
  } catch {
    if (control.signal.aborted) throw new ErrorTimeoutOpenRouter();
    throw new ErrorTransporteOpenRouter();
  } finally {
    clearTimeout(temporizador);
  }

  if (!respuesta.ok) throw new ErrorHttpOpenRouter(respuesta.status, await codigoHttp(respuesta));

  let crudo: unknown;
  try {
    crudo = await respuesta.json();
  } catch {
    throw new ErrorRespuestaInvalidaOpenRouter("La respuesta de OpenRouter no es JSON válido.");
  }
  return { resultado: extraerResultado(crudo), metadatos: extraerMetadatos(crudo) };
}

/** Código del error que reporta OpenRouter; null si no se puede leer. Sin texto libre del proveedor. */
async function codigoHttp(respuesta: Response): Promise<number | string | null> {
  let texto: string;
  try {
    texto = await respuesta.text();
  } catch {
    return null;
  }
  if (texto.length > LIMITE_CUERPO_ERROR) return null;
  try {
    const analizado: unknown = JSON.parse(texto);
    if (!esObjeto(analizado) || !esObjeto(analizado.error)) return null;
    const codigo = analizado.error.code;
    if (typeof codigo === "number" && Number.isFinite(codigo)) return codigo;
    if (typeof codigo === "string" && codigo.length > 0 && codigo.length <= LIMITE_CODIGO_ERROR) {
      return codigo;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Navega una respuesta 200 no confiable: exige `choices[0].message.content` y
 * `finish_reason: "stop"`, y convierte el contenido de JSON. Un `finish_reason`
 * string distinto de "stop" (p. ej. "length") es una respuesta truncada que se
 * propaga sin reintento; un `finish_reason` ausente o un contenido que no es
 * JSON válido son respuestas inválidas, que el generador de `analizarCv`
 * convierte en `null` para su único reintento. Ninguno es error de transporte.
 */
function extraerResultado(crudo: unknown): unknown {
  if (!esObjeto(crudo)) throw new ErrorRespuestaInvalidaOpenRouter();
  const { choices } = crudo;
  if (!Array.isArray(choices) || choices.length === 0) throw new ErrorRespuestaInvalidaOpenRouter();
  const opcion = choices[0];
  if (!esObjeto(opcion) || !esObjeto(opcion.message)) throw new ErrorRespuestaInvalidaOpenRouter();
  const finish = opcion.finish_reason;
  if (typeof finish === "string" && finish !== "stop") {
    if (finish === "length") {
      throw new ErrorRespuestaTruncadaOpenRouter(
        "La respuesta llegó truncada por el límite de tokens (finish_reason: length).",
      );
    }
    throw new ErrorRespuestaTruncadaOpenRouter(
      `La respuesta terminó de forma inesperada (finish_reason: ${finish}).`,
    );
  }
  if (finish !== "stop") {
    throw new ErrorRespuestaInvalidaOpenRouter("La respuesta no indica finish_reason: stop.");
  }
  const contenido = opcion.message.content;
  if (typeof contenido !== "string" || contenido.trim().length === 0) {
    throw new ErrorRespuestaInvalidaOpenRouter("La respuesta no incluye contenido.");
  }
  try {
    return JSON.parse(contenido);
  } catch {
    throw new ErrorRespuestaInvalidaOpenRouter("El contenido de la respuesta no es JSON válido.");
  }
}

/** Metadatos que la API proporciona solo en algunas respuestas. */
function extraerMetadatos(crudo: unknown): MetadatosLlm {
  const cuerpo = esObjeto(crudo) ? crudo : {};
  const uso = esObjeto(cuerpo.usage) ? cuerpo.usage : {};
  return {
    modelo: textoOpcional(cuerpo.model),
    proveedor: textoOpcional(cuerpo.provider),
    tokensEntrada: numeroOpcional(uso.prompt_tokens),
    tokensSalida: numeroOpcional(uso.completion_tokens),
    tokensTotal: numeroOpcional(uso.total_tokens),
    // OpenRouter reporta el coste dentro de usage (usage.cost); el campo de nivel
    // superior es la forma antigua y se conserva como alternativa. Nunca se inventa.
    coste: numeroOpcional(uso.cost) ?? numeroOpcional(cuerpo.cost),
  };
}

/**
 * Cliente directo: una función que recibe los mensajes y el JSON Schema como
 * argumentos y devuelve el contenido convertido de JSON (`Promise<unknown>`).
 * Estructuralmente compatible con el parámetro `generar` de `analizarCv`,
 * sin acoplar este módulo al analyzer.
 */
export async function generarLlm(
  solicitud: SolicitudLlm,
  esquema: EsquemaJson,
  opciones?: OpcionesLlm,
): Promise<unknown> {
  return (await solicitarLlm(solicitud, esquema, opciones)).resultado;
}

/**
 * Resultado de cada solicitud del generador: si produjo un resultado y los
 * metadatos que incluyó la API. `metadatos` es null cuando la solicitud falló
 * sin una respuesta procesable.
 */
export interface InformeSolicitudLlm {
  readonly exitosa: boolean;
  readonly metadatos: MetadatosLlm | null;
}

/**
 * Notifica al observador, aislado del generador: si el callback lanza, su
 * error se descarta y nunca altera el resultado ni el error original. Se
 * llama exactamente una vez por solicitud, sea exitosa o no.
 */
function notificarAlFinalizar(
  alFinalizar: ((informe: InformeSolicitudLlm) => void) | undefined,
  informe: InformeSolicitudLlm,
): void {
  if (alFinalizar === undefined) return;
  try {
    alFinalizar(informe);
  } catch {
    // Aislado a propósito: el callback solo observa; su fallo no se registra
    // (constitution.md: sin efectos colaterales sobre el resultado original).
  }
}

/**
 * Enlaza el esquema y las opciones al cliente, para usarlo como `generar` de
 * `analizarCv`. Ante un contenido que no es JSON válido devuelve `null`, para
 * que `analizarCv` aplique su único reintento sin conocer OpenRouter (su schema
 * no acepta null). Las respuestas truncadas y los errores de transporte,
 * timeout, HTTP y configuración se propagan sin reintento.
 *
 * `alFinalizar` es opcional y solo observa: se llama exactamente una vez por
 * solicitud, sea exitosa o no, con los metadatos disponibles (null si la API
 * no los incluyó o la solicitud falló). Está aislado: si lanza, su error se
 * descarta y no altera el resultado ni el error original del generador.
 */
export function crearGeneradorLlm(
  esquema: EsquemaJson,
  opciones?: OpcionesLlm,
  alFinalizar?: (informe: InformeSolicitudLlm) => void,
): (solicitud: SolicitudLlm) => Promise<unknown> {
  return async (solicitud) => {
    try {
      const { resultado, metadatos } = await solicitarLlm(solicitud, esquema, opciones);
      notificarAlFinalizar(alFinalizar, { exitosa: true, metadatos });
      return resultado;
    } catch (error) {
      notificarAlFinalizar(alFinalizar, { exitosa: false, metadatos: null });
      if (error instanceof ErrorRespuestaInvalidaOpenRouter) return null;
      throw error;
    }
  };
}