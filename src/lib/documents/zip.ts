/**
 * Lector del directorio central de un ZIP (el índice que todo ZIP lleva al
 * final), escrito a mano para poder revisar un DOCX antes de descomprimirlo:
 * cantidad de entradas, métodos y tamaños declarados, y nombres de las
 * partes esenciales. No descomprime nada (el pre-inflado vive en docx.ts).
 *
 * Sin ZIP64 ni volúmenes múltiples: un DOCX de CV real no los necesita, y ante
 * sus marcas (0xFFFFFFFF / 0xFFFF) el archivo se rechaza como no procesable.
 */

import { ErrorDocumentoInvalido } from "./errores.ts";

export interface EntradaZip {
  readonly nombre: string;
  /** Método de compresión (0 almacenado, 8 deflate). */
  readonly metodo: number;
  /** Tamaño comprimido declarado por el directorio central. */
  readonly tamanoComprimido: number;
  /** Tamaño descomprimido declarado por el directorio central. */
  readonly tamanoDescomprimido: number;
  /** Offset absoluto de la cabecera local de la entrada. */
  readonly offsetLocal: number;
}

const FIRMA_EOCD = 0x0605_4b50;
const FIRMA_ENTRADA = 0x0201_4b50;
const MINIMO_EOCD = 22;
/** El comentario del EOCD puede ocupar hasta 64 KiB: la firma se busca también por detrás de él. */
const MAXIMO_COMENTARIO = 65_535;
/** Marca ZIP64 en tamaños u offsets; el valor real vive en un campo extra que no se interpreta. */
const MARCA_ZIP64 = 0xffff_ffff;

function leerUint16(vista: DataView, offset: number): number {
  if (offset < 0 || offset + 2 > vista.byteLength) throw new ErrorDocumentoInvalido();
  return vista.getUint16(offset, true);
}

function leerUint32(vista: DataView, offset: number): number {
  if (offset < 0 || offset + 4 > vista.byteLength) throw new ErrorDocumentoInvalido();
  return vista.getUint32(offset, true);
}

/**
 * Busca el EOCD desde el final: gana la firma más cercana, porque un comentario
 * anterior podría contener una firma falsa. null si el archivo es demasiado
 * corto o no hay índice.
 */
function buscarEocd(vista: DataView): number | null {
  const minimo = Math.max(0, vista.byteLength - MINIMO_EOCD - MAXIMO_COMENTARIO);
  for (let posicion = vista.byteLength - MINIMO_EOCD; posicion >= minimo; posicion--) {
    if (leerUint32(vista, posicion) === FIRMA_EOCD) return posicion;
  }
  return null;
}

/**
 * Lee el índice completo del ZIP. Ante cualquier inconsistencia —sin EOCD,
 * volúmenes múltiples, marcas ZIP64, firma inesperada, campos que se salen del
 * archivo— lanza ErrorDocumentoInvalido: un DOCX legítimo siempre presenta un
 * índice bien formado.
 */
export function leerEntradasZip(bytes: Uint8Array): EntradaZip[] {
  const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = buscarEocd(vista);
  if (eocd === null) throw new ErrorDocumentoInvalido();

  if (leerUint16(vista, eocd + 4) !== 0 || leerUint16(vista, eocd + 6) !== 0) {
    throw new ErrorDocumentoInvalido(); // Archivo multivolumen.
  }
  const totalEntradas = leerUint16(vista, eocd + 10);
  if (totalEntradas === 0xffff) throw new ErrorDocumentoInvalido(); // ZIP64.
  const tamanoIndice = leerUint32(vista, eocd + 12);
  const inicioIndice = leerUint32(vista, eocd + 16);
  if (tamanoIndice === MARCA_ZIP64 || inicioIndice === MARCA_ZIP64) {
    throw new ErrorDocumentoInvalido(); // ZIP64.
  }
  if (inicioIndice + tamanoIndice > vista.byteLength) throw new ErrorDocumentoInvalido();

  const entradas: EntradaZip[] = [];
  let posicion = inicioIndice;
  for (let i = 0; i < totalEntradas; i++) {
    if (leerUint32(vista, posicion) !== FIRMA_ENTRADA) throw new ErrorDocumentoInvalido();
    const metodo = leerUint16(vista, posicion + 10);
    const tamanoComprimido = leerUint32(vista, posicion + 20);
    const tamanoDescomprimido = leerUint32(vista, posicion + 24);
    if (tamanoDescomprimido === MARCA_ZIP64 || tamanoComprimido === MARCA_ZIP64) {
      throw new ErrorDocumentoInvalido(); // ZIP64.
    }
    const longitudNombre = leerUint16(vista, posicion + 28);
    const longitudExtra = leerUint16(vista, posicion + 30);
    const longitudComentario = leerUint16(vista, posicion + 32);
    const offsetLocal = leerUint32(vista, posicion + 42);
    if (offsetLocal === MARCA_ZIP64) throw new ErrorDocumentoInvalido(); // ZIP64.
    const inicioNombre = posicion + 46;
    if (inicioNombre + longitudNombre > vista.byteLength) throw new ErrorDocumentoInvalido();
    entradas.push({
      nombre: new TextDecoder().decode(bytes.subarray(inicioNombre, inicioNombre + longitudNombre)),
      metodo,
      tamanoComprimido,
      tamanoDescomprimido,
      offsetLocal,
    });
    posicion = inicioNombre + longitudNombre + longitudExtra + longitudComentario;
  }
  return entradas;
}

/**
 * Offset absoluto de los datos de una entrada (cabecera local + nombre +
 * extra). Ante cualquier inconsistencia —firma inesperada, campos que se
 * salen del archivo— lanza ErrorDocumentoInvalido. El campo extra de la
 * cabecera local puede diferir del central, así que se lee del propio local.
 */
export function localizarDatosEntrada(bytes: Uint8Array, entrada: EntradaZip): number {
  const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const FIRMA_LOCAL = 0x0403_4b50;
  if (leerUint32(vista, entrada.offsetLocal) !== FIRMA_LOCAL) throw new ErrorDocumentoInvalido();
  const longitudNombre = leerUint16(vista, entrada.offsetLocal + 26);
  const longitudExtra = leerUint16(vista, entrada.offsetLocal + 28);
  const inicio = entrada.offsetLocal + 30 + longitudNombre + longitudExtra;
  if (inicio + entrada.tamanoComprimido > vista.byteLength) throw new ErrorDocumentoInvalido();
  return inicio;
}
