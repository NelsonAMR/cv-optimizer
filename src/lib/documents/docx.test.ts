import { describe, expect, it } from "vitest";
import { extraerTextoDocx } from "./docx.ts";
import { ErrorDocumentoInvalido } from "./errores.ts";
import { crearDocx, crearZip } from "./fixtures.ts";
import {
  MAXIMO_DESCOMPRIMIDO_ENTRADA,
  MAXIMO_DESCOMPRIMIDO_ZIP,
  MAXIMO_ENTRADAS_ZIP,
} from "./limites.ts";

/**
 * Pruebas de extracción de DOCX con mammoth y del pre-check del índice ZIP,
 * sobre DOCX sintéticos (fixtures.ts): nunca archivos reales (constitution.md).
 */

const TEXTO = "CV ficticio de Alex Vega, analista.";

/** Un DOCX sintético cuyas partes XML no importan (mammoth no llega a leerlas
 * cuando el pre-check rechaza; cuando acepta se usa crearDocx). */
function entradasDocx(extra: { nombre: string; contenido: string }[] = []) {
  return [
    { nombre: "[Content_Types].xml", contenido: "<Types/>" },
    { nombre: "word/document.xml", contenido: "<w:document/>" },
    ...extra,
  ];
}

describe("extraerTextoDocx", () => {
  it("extrae el texto de un DOCX válido con entradas en deflate (como Word)", async () => {
    const texto = await extraerTextoDocx(crearDocx(TEXTO));
    expect(texto.trim()).toBe(TEXTO);
  });

  it("rechaza un ZIP sin las partes esenciales de un DOCX", async () => {
    const zipCualquiera = crearZip([{ nombre: "notas.txt", contenido: "hola" }]);
    await expect(extraerTextoDocx(zipCualquiera)).rejects.toBeInstanceOf(ErrorDocumentoInvalido);

    const soloTipos = crearZip([{ nombre: "[Content_Types].xml", contenido: "<Types/>" }]);
    await expect(extraerTextoDocx(soloTipos)).rejects.toBeInstanceOf(ErrorDocumentoInvalido);
  });

  it("rechaza un ZIP truncado, con el índice ilegible", async () => {
    const zip = crearZip(entradasDocx());
    const roto = zip.subarray(0, zip.byteLength - 5);
    await expect(extraerTextoDocx(roto)).rejects.toBeInstanceOf(ErrorDocumentoInvalido);
  });

  it("rechaza más entradas de las admitidas", async () => {
    const infladas = Array.from({ length: MAXIMO_ENTRADAS_ZIP + 1 }, (_, i) => ({
      nombre: `parte-${i}.xml`,
      contenido: "x",
    }));
    const zip = crearZip([...entradasDocx(), ...infladas]);
    await expect(extraerTextoDocx(zip)).rejects.toBeInstanceOf(ErrorDocumentoInvalido);
  });

  it("rechaza una entrada que declara más descompresión de la admitida", async () => {
    const zip = crearZip([
      ...entradasDocx(),
      { nombre: "grande.bin", contenido: "x", tamanoReclamado: MAXIMO_DESCOMPRIMIDO_ENTRADA + 1 },
    ]);
    await expect(extraerTextoDocx(zip)).rejects.toBeInstanceOf(ErrorDocumentoInvalido);
  });

  it("rechaza cuando el total declarado excede el tope de descompresión", async () => {
    // Cada entrada dentro del tope individual, pero la suma lo supera.
    const porEntrada = Math.floor(MAXIMO_DESCOMPRIMIDO_ZIP / 3) + 1;
    const zip = crearZip([
      ...entradasDocx(),
      { nombre: "a.bin", contenido: "x", tamanoReclamado: porEntrada },
      { nombre: "b.bin", contenido: "x", tamanoReclamado: porEntrada },
      { nombre: "c.bin", contenido: "x", tamanoReclamado: porEntrada },
    ]);
    await expect(extraerTextoDocx(zip)).rejects.toBeInstanceOf(ErrorDocumentoInvalido);
  });

  it("rechaza un índice que miente sobre el tamaño real de una parte XML", async () => {
    // Un millón de caracteres reales declarados como 100: el pre-inflado
    // comprueba el tamaño real contra el declarado antes de leer nada.
    const zip = crearZip([
      { nombre: "[Content_Types].xml", contenido: "<Types/>" },
      { nombre: "_rels/.rels", contenido: "<Relationships/>" },
      {
        nombre: "word/document.xml",
        contenido: "x".repeat(1_000_000),
        comprimido: true,
        tamanoReclamado: 100,
      },
    ]);
    await expect(extraerTextoDocx(zip)).rejects.toBeInstanceOf(ErrorDocumentoInvalido);
  });

  it("rechaza una parte XML que se expande por encima del tope real", async () => {
    // Deflate comprime ~1000:1: 55 MB de XML caben en ~55 KB de ZIP, y el
    // índice declara 100 para pasar los topes declarados. El inflado real
    // está acotado por maxOutputLength y la expansión se rechaza.
    const zip = crearZip([
      { nombre: "[Content_Types].xml", contenido: "<Types/>" },
      { nombre: "_rels/.rels", contenido: "<Relationships/>" },
      {
        nombre: "word/document.xml",
        contenido: "x".repeat(MAXIMO_DESCOMPRIMIDO_ENTRADA + 5 * 1024 * 1024),
        comprimido: true,
        tamanoReclamado: 100,
      },
    ]);
    await expect(extraerTextoDocx(zip)).rejects.toBeInstanceOf(ErrorDocumentoInvalido);
  });

  it("rechaza una entrada almacenada con tamaños incoherentes", async () => {
    // Almacenada: comprimido y descomprimido declarados deben coincidir.
    const zip = crearZip([
      ...entradasDocx(),
      { nombre: "extra/parte.xml", contenido: "x", tamanoReclamado: 50_000 },
    ]);
    await expect(extraerTextoDocx(zip)).rejects.toBeInstanceOf(ErrorDocumentoInvalido);
  });
});
