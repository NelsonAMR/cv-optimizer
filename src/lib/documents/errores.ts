/**
 * Errores de la extracción de documentos.
 * Los mensajes nunca incluyen contenido del archivo ni del texto extraído
 * (constitution.md, sección Privacidad y seguridad).
 */

/** El contenido no es un PDF ni un ZIP de DOCX (firma desconocida). */
export class ErrorFormatoNoAdmitido extends Error {
  constructor() {
    super("El archivo no es un PDF ni un DOCX.");
    this.name = "ErrorFormatoNoAdmitido";
  }
}

/**
 * Corrupto, ilegible para la librería, ZIP sin la estructura de un DOCX o
 * índice que excede los topes de entradas o de descompresión.
 */
export class ErrorDocumentoInvalido extends Error {
  constructor() {
    super("El documento está dañado o no se puede procesar.");
    this.name = "ErrorDocumentoInvalido";
  }
}

/** Válido, pero sin texto extraíble (p. ej. un PDF escaneado: solo imágenes). */
export class ErrorSinTexto extends Error {
  constructor() {
    super("El documento no contiene texto extraíble.");
    this.name = "ErrorSinTexto";
  }
}

/** PDF con más páginas de las admitidas; el tope se comprueba antes de extraer. */
export class ErrorDemasiadasPaginas extends Error {
  /** Páginas del PDF rechazado; nunca contenido. */
  readonly paginas: number;

  constructor(paginas: number) {
    super("El PDF tiene demasiadas páginas.");
    this.name = "ErrorDemasiadasPaginas";
    this.paginas = paginas;
  }
}
