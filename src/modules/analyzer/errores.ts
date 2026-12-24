/**
 * Errores del analizador.
 * Los mensajes nunca incluyen contenido del CV, de la vacante ni de la respuesta del modelo.
 */

export class ErrorEntradaInvalida extends Error {
  /** Rutas de los campos que fallaron la validación; nunca contenido. */
  readonly campos: readonly string[];

  constructor(campos: readonly string[] = [], mensaje?: string) {
    super(mensaje ?? "El CV o la vacante están vacíos o exceden el límite de caracteres.");
    this.name = "ErrorEntradaInvalida";
    this.campos = campos;
  }
}

export class ErrorRespuestaInvalida extends Error {
  constructor(mensaje?: string) {
    super(mensaje ?? "La respuesta del modelo no es válida. Inténtalo de nuevo.");
    this.name = "ErrorRespuestaInvalida";
  }
}