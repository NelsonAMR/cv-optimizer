import { describe, expect, it } from "vitest";
import { crearPdf, crearPdfCorrupto } from "./fixtures.ts";
import { ErrorDemasiadasPaginas, ErrorDocumentoInvalido } from "./errores.ts";
import { MAXIMO_PAGINAS_PDF } from "./limites.ts";
import { extraerTextoPdf } from "./pdf.ts";

/**
 * Pruebas de extracción de PDF con unpdf sobre PDFs sintéticos (fixtures.ts):
 * nunca archivos reales (constitution.md).
 */

const TEXTO = "CV ficticio de Dana Ruiz, desarrolladora.";

describe("extraerTextoPdf", () => {
  it("extrae el texto de un PDF válido de una página", async () => {
    const texto = await extraerTextoPdf(crearPdf(TEXTO));
    expect(texto.trim()).toBe(TEXTO);
  });

  it("extrae el texto de todas las páginas (paginación natural)", async () => {
    // 3 700 caracteres → 93 líneas de 40 → 3 páginas (45 líneas por página).
    const texto = await extraerTextoPdf(crearPdf("p".repeat(3700)));
    expect(texto.split("\n").length).toBe(93);
    expect(texto.replace(/\n/g, "")).toBe("p".repeat(3700));
  });

  it("devuelve texto vacío para un PDF sin texto (escaneado: no hay OCR)", async () => {
    const texto = await extraerTextoPdf(crearPdf(""));
    expect(texto.trim().length).toBe(0);
  });

  it("rechaza un PDF corrupto con ErrorDocumentoInvalido", async () => {
    await expect(extraerTextoPdf(crearPdfCorrupto())).rejects.toBeInstanceOf(
      ErrorDocumentoInvalido,
    );
  });

  it("rechaza con ErrorDemasiadasPaginas un PDF que excede el tope", async () => {
    await expect(
      extraerTextoPdf(crearPdf(TEXTO, { paginas: MAXIMO_PAGINAS_PDF + 1 })),
    ).rejects.toBeInstanceOf(ErrorDemasiadasPaginas);
  });

  it("acepta un PDF justo en el tope de páginas", async () => {
    const texto = await extraerTextoPdf(crearPdf(TEXTO, { paginas: MAXIMO_PAGINAS_PDF }));
    expect(texto).toContain(TEXTO);
  });
});
