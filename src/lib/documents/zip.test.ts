import { describe, expect, it } from "vitest";
import { crearZip } from "./fixtures.ts";
import { ErrorDocumentoInvalido } from "./errores.ts";
import { leerEntradasZip, localizarDatosEntrada } from "./zip.ts";

/**
 * Pruebas del lector del directorio central de ZIP con archivos sintéticos.
 */

describe("leerEntradasZip", () => {
  it("lee nombres, métodos y tamaños declarados de un ZIP bien formado", () => {
    const zip = crearZip([
      { nombre: "word/document.xml", contenido: "documento ficticio" },
      { nombre: "media/logo.png", contenido: "xxxx" },
    ]);
    expect(leerEntradasZip(zip)).toEqual([
      {
        nombre: "word/document.xml",
        metodo: 0,
        tamanoComprimido: 18,
        tamanoDescomprimido: 18,
        offsetLocal: 0,
      },
      {
        nombre: "media/logo.png",
        metodo: 0,
        tamanoComprimido: 4,
        tamanoDescomprimido: 4,
        // 30 de cabecera local + nombre + datos de la primera entrada.
        offsetLocal: 30 + "word/document.xml".length + 18,
      },
    ]);
  });

  it("lee el método deflate y los tamaños de una entrada comprimida", () => {
    const zip = crearZip([
      { nombre: "word/document.xml", contenido: "documento ficticio repetido", comprimido: true },
    ]);
    const [entrada] = leerEntradasZip(zip);
    expect(entrada?.metodo).toBe(8);
    expect(entrada?.tamanoDescomprimido).toBe(27);
    expect(entrada?.tamanoComprimido).toBeGreaterThan(0);
  });

  it("acepta un ZIP vacío (solo EOCD)", () => {
    const eocd = new Uint8Array(22);
    const vista = new DataView(eocd.buffer);
    vista.setUint32(0, 0x0605_4b50, true);
    expect(leerEntradasZip(eocd)).toEqual([]);
  });

  it("lee el tamaño declarado, no el real, de una entrada falseada", () => {
    const zip = crearZip([{ nombre: "a.txt", contenido: "hola", tamanoReclamado: 123 }]);
    expect(leerEntradasZip(zip)).toEqual([
      {
        nombre: "a.txt",
        metodo: 0,
        tamanoComprimido: 4,
        tamanoDescomprimido: 123,
        offsetLocal: 0,
      },
    ]);
  });

  it("localiza los datos de una entrada por su cabecera local", () => {
    const zip = crearZip([{ nombre: "a.txt", contenido: "hola" }]);
    const [entrada] = leerEntradasZip(zip);
    const inicio = entrada === undefined ? -1 : localizarDatosEntrada(zip, entrada);
    expect(inicio).toBeGreaterThan(0);
    expect(new TextDecoder().decode(zip.subarray(inicio, inicio + 4))).toBe("hola");
  });

  it("localizarDatosEntrada rechaza una cabecera local corrupta", () => {
    const zip = crearZip([{ nombre: "a.txt", contenido: "hola" }]);
    zip[0] = 0x51; // Rompe la firma de la primera cabecera local.
    const [entrada] = leerEntradasZip(zip);
    expect(() => (entrada === undefined ? null : localizarDatosEntrada(zip, entrada))).toThrowError(
      ErrorDocumentoInvalido,
    );
  });

  it("rechaza contenido que no es un ZIP", () => {
    expect(() => leerEntradasZip(new TextEncoder().encode("no es un zip"))).toThrowError(
      ErrorDocumentoInvalido,
    );
  });

  it("rechaza un ZIP truncado, sin EOCD", () => {
    const zip = crearZip([{ nombre: "a.txt", contenido: "hola" }]);
    expect(() => leerEntradasZip(zip.subarray(0, 10))).toThrowError(ErrorDocumentoInvalido);
  });

  it("rechaza un índice que apunta fuera del archivo", () => {
    const zip = crearZip([{ nombre: "a.txt", contenido: "hola" }]);
    const vista = new DataView(zip.buffer);
    const posicionEocd = zip.byteLength - 22;
    // Inicio del directorio central mentido, más allá del final.
    vista.setUint32(posicionEocd + 16, zip.byteLength + 100, true);
    expect(() => leerEntradasZip(zip)).toThrowError(ErrorDocumentoInvalido);
  });

  it("rechaza la marca ZIP64 en el tamaño declarado de una entrada", () => {
    const zip = crearZip([{ nombre: "a.txt", contenido: "hola", tamanoReclamado: 0xffff_ffff }]);
    expect(() => leerEntradasZip(zip)).toThrowError(ErrorDocumentoInvalido);
  });
});
