/**
 * Límites de la extracción de documentos (docs/product/MVP.md, sección Entrada).
 *
 * Solo constantes: este archivo lo importan también componentes de cliente
 * (p. ej. el aviso de tamaño de la dropzone), así que no debe depender de
 * nada del servidor ni de las librerías de extracción.
 */

/** Tamaño máximo del archivo recibido en POST /api/extract. */
export const LIMITE_ARCHIVO = 5 * 1024 * 1024;

/**
 * Máximo de páginas de un PDF. Se comprueba antes de extraer nada: acota el
 * trabajo por página de antemano (un CV legítimo no llega ni a 20).
 */
export const MAXIMO_PAGINAS_PDF = 300;

/**
 * Máximo de entradas del ZIP que envuelve un DOCX. Un DOCX real lleva decenas
 * (partes XML, relaciones, imágenes); el tope solo frena índices inflados.
 */
export const MAXIMO_ENTRADAS_ZIP = 1_000;

/**
 * Tamaño descomprimido máximo declarado por cada entrada del ZIP (una parte
 * de un DOCX de CV rara vez supera 1 MiB, salvo imágenes atípicas).
 */
export const MAXIMO_DESCOMPRIMIDO_ENTRADA = 50 * 1024 * 1024;

/**
 * Tamaño descomprimido total máximo declarado por el ZIP. Junto con el tope
 * por entrada, frena bombas de descompresión antes de pasar el archivo a la
 * librería que lo descomprime.
 */
export const MAXIMO_DESCOMPRIMIDO_ZIP = 100 * 1024 * 1024;
