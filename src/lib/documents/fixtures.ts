/**
 * Documentos sintéticos para las pruebas de la extracción (constitution.md:
 * nunca CVs reales). Un PDF mínimo escrito a mano (fuente estándar, un bloque
 * de texto por página) y un DOCX mínimo como ZIP sin compresión, ambos con
 * contenido ficticio. Nada del código de producción importa este archivo.
 */

import { deflateRawSync } from "node:zlib";

const CODIFICADOR = new TextEncoder();

// ---------- ZIP (DOCX) ----------

const TABLA_CRC32 = (() => {
  const tabla = new Array<number>(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? (0xedb88320 ^ (c >>> 1)) >>> 0 : c >>> 0;
    }
    tabla[n] = c;
  }
  return tabla;
})();

function crc32(datos: Uint8Array): number {
  let crc = 0xffff_ffff;
  for (const byte of datos) {
    crc = TABLA_CRC32[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffff_ffff) >>> 0;
}

export interface EntradaZipFicticia {
  nombre: string;
  contenido: string;
  /** Comprime la entrada con deflate real (como un DOCX de Word). */
  comprimido?: boolean;
  /**
   * Falsea el tamaño descomprimido que declara el directorio central (para
   * probar los topes y la coherencia del índice sin generar archivos
   * enormes). Solo se usa en casos que se rechazan antes de que importe.
   */
  tamanoReclamado?: number;
}

/** ZIP mínimo con entradas almacenadas o en deflate real, y CRC correcto. */
export function crearZip(entradas: EntradaZipFicticia[]): Uint8Array {
  const registros: {
    nombre: Uint8Array;
    datos: Uint8Array;
    comprimido: Uint8Array | null;
    crc: number;
    offset: number;
    reclamado: number;
  }[] = [];
  const trozos: Uint8Array[] = [];
  let tamano = 0;
  const empujar = (trozo: Uint8Array): void => {
    trozos.push(trozo);
    tamano += trozo.byteLength;
  };

  for (const entrada of entradas) {
    const nombre = CODIFICADOR.encode(entrada.nombre);
    const datos = CODIFICADOR.encode(entrada.contenido);
    // El CRC del ZIP es siempre sobre los datos sin comprimir.
    const crc = crc32(datos);
    const comprimido = entrada.comprimido === true ? deflateRawSync(datos) : null;
    const enDisco = comprimido ?? datos;
    const offset = tamano;
    const local = new Uint8Array(30 + nombre.byteLength);
    const vistaLocal = new DataView(local.buffer);
    vistaLocal.setUint32(0, 0x0403_4b50, true);
    vistaLocal.setUint16(4, 20, true);
    vistaLocal.setUint16(6, 0x0800, true); // Nombres UTF-8.
    vistaLocal.setUint16(8, comprimido === null ? 0 : 8, true); // Método.
    vistaLocal.setUint32(14, crc, true);
    vistaLocal.setUint32(18, enDisco.byteLength, true);
    vistaLocal.setUint32(22, datos.byteLength, true);
    vistaLocal.setUint16(26, nombre.byteLength, true);
    local.set(nombre, 30);
    empujar(local);
    empujar(enDisco);
    registros.push({
      nombre,
      datos,
      comprimido,
      crc,
      offset,
      reclamado: entrada.tamanoReclamado ?? datos.byteLength,
    });
  }

  const inicioIndice = tamano;
  for (const registro of registros) {
    const enDisco = registro.comprimido ?? registro.datos;
    const central = new Uint8Array(46 + registro.nombre.byteLength);
    const vista = new DataView(central.buffer);
    vista.setUint32(0, 0x0201_4b50, true);
    vista.setUint16(4, 20, true);
    vista.setUint16(6, 20, true);
    vista.setUint16(8, 0x0800, true);
    vista.setUint16(10, registro.comprimido === null ? 0 : 8, true);
    vista.setUint32(16, registro.crc, true);
    vista.setUint32(20, enDisco.byteLength, true);
    vista.setUint32(24, registro.reclamado, true);
    vista.setUint16(28, registro.nombre.byteLength, true);
    vista.setUint32(42, registro.offset, true);
    central.set(registro.nombre, 46);
    empujar(central);
  }

  const eocd = new Uint8Array(22);
  const vistaEocd = new DataView(eocd.buffer);
  vistaEocd.setUint32(0, 0x0605_4b50, true);
  vistaEocd.setUint16(8, registros.length, true);
  vistaEocd.setUint16(10, registros.length, true);
  vistaEocd.setUint32(12, tamano - inicioIndice, true);
  vistaEocd.setUint32(16, inicioIndice, true);
  empujar(eocd);

  const zip = new Uint8Array(tamano);
  let posicion = 0;
  for (const trozo of trozos) {
    zip.set(trozo, posicion);
    posicion += trozo.byteLength;
  }
  return zip;
}

function escaparXml(texto: string): string {
  return texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** DOCX mínimo y válido (Content_Types, relaciones y document.xml) con el texto dado. */
export function crearDocx(texto: string): Uint8Array {
  return crearZip([
    {
      nombre: "[Content_Types].xml",
      comprimido: true,
      contenido:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        "</Types>",
    },
    {
      nombre: "_rels/.rels",
      comprimido: true,
      contenido:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
        "</Relationships>",
    },
    {
      nombre: "word/document.xml",
      comprimido: true,
      contenido:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
        `<w:body><w:p><w:r><w:t>${escaparXml(texto)}</w:t></w:r></w:p></w:body>` +
        "</w:document>",
    },
  ]);
}

// ---------- PDF ----------

/**
 * Márgenes y tamaño de página del PDF sintético (carta: 612×792). pdf.js
 * descarta en la extracción los glifos que empiezan fuera de la caja de la
 * página, así que las líneas se envuelven para que quepan siempre: cualquier
 * escritor de PDF real hace lo mismo.
 */
const ANCHURA_CAJA = 612;
const INICIO_X = 72;
const INICIO_Y = 720;
const SALTO_LINEA = 14;
const TAMANO_FUENTE = 12;
/** Caracteres por línea al envolver: con el peor glifo (1 em) no se sale de la página. */
const CARACTERES_POR_LINEA = 40;
/** Líneas por página: la última queda dentro de la caja vertical. */
const LINEAS_POR_PAGINA = 45;

function escaparCadenaPdf(texto: string): string {
  return texto.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

/**
 * Envuelve el texto en líneas que caben en la página. Los textos cortos van
 * en una sola línea (la extracción los devuelve tal cual); los largos se
 * cortan por espacios o, sin espacios, a la fuerza — la extracción los une
 * con saltos de línea.
 */
function envolverLineas(texto: string): string[] {
  if (texto.length === 0) return [];
  // Una línea cabe si, en el peor ancho (1 em por carácter), no pasa del borde:
  // 72 + 44×12 = 600 < 612.
  if (texto.length <= (ANCHURA_CAJA - INICIO_X) / TAMANO_FUENTE) return [texto];
  const lineas: string[] = [];
  let restante = texto;
  while (restante.length > 0) {
    if (restante.length <= CARACTERES_POR_LINEA) {
      lineas.push(restante);
      break;
    }
    const corte = restante.lastIndexOf(" ", CARACTERES_POR_LINEA);
    const limite = corte > 0 ? corte : CARACTERES_POR_LINEA;
    lineas.push(restante.slice(0, limite));
    restante = restante.slice(limite).replace(/^ /, "");
  }
  return lineas;
}

function flujoDePagina(lineas: string[]): string {
  let flujo = `BT\n/F1 ${TAMANO_FUENTE} Tf\n${INICIO_X} ${INICIO_Y} Td\n`;
  lineas.forEach((linea, indice) => {
    if (indice > 0) flujo += `0 -${SALTO_LINEA} Td\n`;
    flujo += `(${escaparCadenaPdf(linea)}) Tj\n`;
  });
  return `${flujo}ET\n`;
}

/**
 * PDF mínimo y válido: catálogo, árbol de páginas, una fuente estándar y un
 * bloque de texto por página con el texto envuelto en líneas. `paginas` fija
 * el número exacto de páginas (las que sobran quedan sin texto); sin él, se
 * paginan las líneas. El texto de prueba debe ser ASCII: las cadenas literales
 * de PDF con Helvetica asumen WinAnsi.
 */
export function crearPdf(texto: string, opciones: { paginas?: number } = {}): Uint8Array {
  const lineas = envolverLineas(texto);
  const paginas = Math.max(
    1,
    opciones.paginas ?? Math.ceil(lineas.length / LINEAS_POR_PAGINA),
  );
  const flujos: string[] = [];
  for (let p = 0; p < paginas; p++) {
    flujos.push(flujoDePagina(lineas.slice(p * LINEAS_POR_PAGINA, (p + 1) * LINEAS_POR_PAGINA)));
  }

  // Objetos: 1 catálogo, 2 árbol de páginas, 3..2+N páginas,
  // 3+N..2+2N contenidos, 3+2N la fuente.
  const idFuente = 3 + 2 * paginas;
  const cuerpos: string[] = [];
  const flujosObjeto: (string | undefined)[] = [];
  cuerpos[0] = "<< /Type /Catalog /Pages 2 0 R >>";
  const hijos = Array.from({ length: paginas }, (_, i) => `${3 + i} 0 R`).join(" ");
  cuerpos[1] = `<< /Type /Pages /Kids [${hijos}] /Count ${paginas} >>`;
  for (let p = 0; p < paginas; p++) {
    cuerpos[2 + p] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ANCHURA_CAJA} 792] /Contents ${3 + paginas + p} 0 R ` +
      `/Resources << /Font << /F1 ${idFuente} 0 R >> >> >>`;
  }
  for (let p = 0; p < paginas; p++) {
    cuerpos[2 + paginas + p] = `<< /Length ${flujos[p].length} >>`;
    flujosObjeto[2 + paginas + p] = flujos[p];
  }
  cuerpos[idFuente - 1] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";

  const cabecera = "%PDF-1.4\n";
  const partes: string[] = [];
  const offsets: number[] = [];
  let acumulado = cabecera.length; // ASCII puro: un byte por carácter.
  for (let i = 0; i < cuerpos.length; i++) {
    offsets.push(acumulado);
    const flujoObjeto = flujosObjeto[i];
    const parte =
      flujoObjeto === undefined
        ? `${i + 1} 0 obj\n${cuerpos[i]}\nendobj\n`
        : `${i + 1} 0 obj\n${cuerpos[i]}\nstream\n${flujoObjeto}\nendstream\nendobj\n`;
    partes.push(parte);
    acumulado += parte.length;
  }
  const inicioXref = acumulado;
  let xref = `xref\n0 ${cuerpos.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    xref += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  const cierre = `trailer\n<< /Size ${cuerpos.length + 1} /Root 1 0 R >>\nstartxref\n${inicioXref}\n%%EOF\n`;
  return CODIFICADOR.encode(cabecera + partes.join("") + xref + cierre);
}

/** Encabezado de PDF seguido de basura: pdf.js lo rechaza como inválido. */
export function crearPdfCorrupto(): Uint8Array {
  return CODIFICADOR.encode(`%PDF-1.4\n${"basura ficticia ".repeat(16)}`);
}
