import { describe, expect, it, vi } from "vitest";
import { LIMITE_CV } from "@/modules/analyzer/schemas.ts";
import { ErrorDocumentoInvalido, ErrorFormatoNoAdmitido, ErrorSinTexto } from "./errores.ts";
import { resultadoExtraccionSchema } from "./schemas.ts";
import { extraerTextoDocumento, type ExtractoresDocumento } from "./servicio.ts";

/**
 * Pruebas del servicio de extracción con extractores inyectados: sin librerías
 * reales aquí (las cubren pdf.test.ts y docx.test.ts) y datos ficticios.
 */

const CODIFICADOR = new TextEncoder();
const FIRMA_PDF = CODIFICADOR.encode("%PDF-1.4\nficticio");
const FIRMA_ZIP = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);

function extractores(pdf: string = "", docx: string = ""): ExtractoresDocumento {
  return {
    extraerPdf: vi.fn().mockResolvedValue(pdf),
    extraerDocx: vi.fn().mockResolvedValue(docx),
  };
}

describe("extraerTextoDocumento", () => {
  it("enruta al extractor de PDF por la firma del contenido", async () => {
    const extractoresFicticios = extractores("texto pdf ficticio", "texto docx ficticio");
    const resultado = await extraerTextoDocumento(FIRMA_PDF, extractoresFicticios);
    expect(resultado).toEqual({
      texto: "texto pdf ficticio",
      excedeLimite: false,
      totalCaracteres: "texto pdf ficticio".length,
    });
    expect(extractoresFicticios.extraerPdf).toHaveBeenCalledTimes(1);
    expect(extractoresFicticios.extraerDocx).not.toHaveBeenCalled();
  });

  it("enruta al extractor de DOCX por la firma del contenido", async () => {
    const extractoresFicticios = extractores("a", "texto docx ficticio");
    await extraerTextoDocumento(FIRMA_ZIP, extractoresFicticios);
    expect(extractoresFicticios.extraerDocx).toHaveBeenCalledTimes(1);
    expect(extractoresFicticios.extraerPdf).not.toHaveBeenCalled();
  });

  it("rechaza contenido que no es PDF ni DOCX sin llamar a los extractores", async () => {
    const extractoresFicticios = extractores();
    await expect(
      extraerTextoDocumento(CODIFICADOR.encode("hola"), extractoresFicticios),
    ).rejects.toBeInstanceOf(ErrorFormatoNoAdmitido);
    expect(extractoresFicticios.extraerPdf).not.toHaveBeenCalled();
    expect(extractoresFicticios.extraerDocx).not.toHaveBeenCalled();
  });

  it("convierte el texto en blanco (PDF escaneado) en ErrorSinTexto", async () => {
    await expect(
      extraerTextoDocumento(FIRMA_PDF, extractores("  \n\t ")),
    ).rejects.toBeInstanceOf(ErrorSinTexto);
  });

  it("devuelve el texto completo cuando no excede el límite del CV", async () => {
    const texto = "a".repeat(LIMITE_CV);
    const resultado = await extraerTextoDocumento(FIRMA_PDF, extractores(texto));
    expect(resultado).toEqual({ texto, excedeLimite: false, totalCaracteres: LIMITE_CV });
  });

  it("recorta explícitamente al límite y conserva el total real", async () => {
    const texto = "a".repeat(LIMITE_CV + 50);
    const resultado = await extraerTextoDocumento(FIRMA_PDF, extractores(texto));
    expect(resultado).toEqual({
      texto: "a".repeat(LIMITE_CV),
      excedeLimite: true,
      totalCaracteres: LIMITE_CV + 50,
    });
  });

  it("no deja un par subrogado huérfano al recortar", async () => {
    // «a» + 15 000 emojis = 1 + 30 000 unidades UTF-16: el límite cae dentro
    // del último par.
    const texto = `a${"🙂".repeat(15_000)}`;
    const resultado = await extraerTextoDocumento(FIRMA_PDF, extractores(texto));
    expect(resultado.excedeLimite).toBe(true);
    expect(resultado.totalCaracteres).toBe(30_001);
    expect(resultado.texto.length).toBe(29_999);
    // El texto termina con el emoji completo, no con un sustituto suelto.
    expect(resultado.texto.endsWith("🙂")).toBe(true);
  });

  it("propaga los errores tipados de los extractores", async () => {
    const extractoresFicticios: ExtractoresDocumento = {
      extraerPdf: vi.fn().mockRejectedValue(new ErrorDocumentoInvalido()),
      extraerDocx: vi.fn(),
    };
    await expect(extraerTextoDocumento(FIRMA_PDF, extractoresFicticios)).rejects.toBeInstanceOf(
      ErrorDocumentoInvalido,
    );
  });

  it("el resultado siempre cumple el schema con que el cliente lo valida", async () => {
    const corto = await extraerTextoDocumento(FIRMA_PDF, extractores("cv ficticio"));
    expect(resultadoExtraccionSchema.safeParse(corto).success).toBe(true);
    const largo = await extraerTextoDocumento(FIRMA_PDF, extractores("b".repeat(LIMITE_CV + 1)));
    expect(resultadoExtraccionSchema.safeParse(largo).success).toBe(true);
  });
});
