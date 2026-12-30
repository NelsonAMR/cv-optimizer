import { describe, expect, it } from "vitest";
import { detectarFormato } from "./formatos.ts";

/** Pruebas de la detección de formato por firma (magic bytes). */

const CODIFICADOR = new TextEncoder();

function bytes(texto: string): Uint8Array {
  return CODIFICADOR.encode(texto);
}

describe("detectarFormato", () => {
  it("reconoce un PDF por su encabezado", () => {
    expect(detectarFormato(bytes("%PDF-1.4\nresto ficticio"))).toBe("pdf");
  });

  it("reconoce un PDF con basura previa dentro del primer KiB (como pdf.js)", () => {
    expect(detectarFormato(bytes(`${"j".repeat(10)}%PDF-1.7\n`))).toBe("pdf");
  });

  it("no reconoce un PDF cuyo encabezado está más allá del primer KiB", () => {
    expect(detectarFormato(bytes(`${"j".repeat(2000)}%PDF-1.4\n`))).toBe(null);
  });

  it("reconoce un DOCX por la firma de ZIP: entrada local y archivo vacío", () => {
    expect(detectarFormato(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0]))).toBe("docx");
    expect(detectarFormato(new Uint8Array([0x50, 0x4b, 0x05, 0x06, 0, 0]))).toBe("docx");
  });

  it("devuelve null para contenido que no es PDF ni ZIP", () => {
    expect(detectarFormato(new Uint8Array(0))).toBe(null);
    expect(detectarFormato(bytes("Hola mundo"))).toBe(null);
    // PNG.
    expect(detectarFormato(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))).toBe(null);
    // ZIP con firma incompleta o método distinto: no es una firma válida.
    expect(detectarFormato(bytes("PK\x03\x05"))).toBe(null);
    expect(detectarFormato(bytes("PK"))).toBe(null);
  });
});
