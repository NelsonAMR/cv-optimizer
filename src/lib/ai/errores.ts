/**
 * Errores del cliente de OpenRouter.
 * Los mensajes nunca incluyen el CV, la vacante, los prompts ni el contenido de la
 * respuesta del modelo (constitution.md, sección Privacidad y seguridad).
 */

/** Falta la API key o el modelo en las variables de entorno del servidor. */
export class ErrorConfiguracionOpenRouter extends Error {
  constructor(mensaje?: string) {
    super(mensaje ?? "Falta OPENROUTER_API_KEY u OPENROUTER_MODEL en las variables de entorno del servidor.");
    this.name = "ErrorConfiguracionOpenRouter";
  }
}

/** Fallo de red antes de recibir una respuesta del servidor. */
export class ErrorTransporteOpenRouter extends Error {
  constructor(mensaje?: string) {
    super(mensaje ?? "No se pudo conectar con OpenRouter.");
    this.name = "ErrorTransporteOpenRouter";
  }
}

/** La solicitud superó el tiempo límite (AbortController). */
export class ErrorTimeoutOpenRouter extends Error {
  constructor(mensaje?: string) {
    super(mensaje ?? "La solicitud a OpenRouter superó el tiempo límite.");
    this.name = "ErrorTimeoutOpenRouter";
  }
}

/**
 * Respuesta HTTP de error (4xx/5xx). Conserva solo el estado y el código que
 * reporta OpenRouter; nunca texto libre del proveedor ni contenido sensible.
 */
export class ErrorHttpOpenRouter extends Error {
  readonly estado: number;
  readonly codigo: number | string | null;

  constructor(estado: number, codigo: number | string | null = null) {
    super(
      codigo === null
        ? `OpenRouter respondió con estado ${estado}.`
        : `OpenRouter respondió con estado ${estado} (código: ${String(codigo)}).`,
    );
    this.name = "ErrorHttpOpenRouter";
    this.estado = estado;
    this.codigo = codigo;
  }
}

/**
 * Respuesta 200 cuyo contenido no es un JSON válido: cuerpo no JSON, forma
 * inesperada (sin choices, sin message, sin contenido) o contenido que no
 * parsea. El generador que conecta con `analizarCv` la convierte en `null`
 * para que `analizarCv` aplique su único reintento sin conocer OpenRouter.
 */
export class ErrorRespuestaInvalidaOpenRouter extends Error {
  constructor(mensaje?: string) {
    super(mensaje ?? "La respuesta del modelo no es un JSON válido o está incompleta.");
    this.name = "ErrorRespuestaInvalidaOpenRouter";
  }
}

/**
 * Respuesta truncada o terminada de forma inesperada (`finish_reason` distinto
 * de "stop", p. ej. "length"). Se propaga sin reintento: reintentar con el mismo
 * límite de tokens volvería a truncar y a consumir tokens.
 */
export class ErrorRespuestaTruncadaOpenRouter extends Error {
  constructor(mensaje?: string) {
    super(mensaje ?? "La respuesta llegó truncada o terminó de forma inesperada.");
    this.name = "ErrorRespuestaTruncadaOpenRouter";
  }
}