import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  CV_FICTICIO,
  LLM_CLAVES_EXTRA,
  LLM_MISSING_CON_EVIDENCIA,
  LLM_RESPUESTA_ROTA,
  LLM_SIN_EVIDENCIA,
  LLM_STATUS_INVALIDO,
  LLM_VALIDA,
  VACANTE_FICTICIA,
} from "./fixtures";
import { LIMITE_CV, LIMITE_VACANTE, entradaAnalizadorSchema, respuestaLlmSchema } from "./schemas";

describe("entradaAnalizadorSchema", () => {
  it("acepta CV y vacante ficticios", () => {
    const parsed = entradaAnalizadorSchema.safeParse({
      cvTexto: CV_FICTICIO,
      vacanteTexto: VACANTE_FICTICIA,
    });
    expect(parsed.success).toBe(true);
  });

  it("recorta espacios y rechaza textos vacíos", () => {
    expect(
      entradaAnalizadorSchema.safeParse({ cvTexto: "   ", vacanteTexto: VACANTE_FICTICIA }).success,
    ).toBe(false);
    expect(entradaAnalizadorSchema.safeParse({ cvTexto: " cv ", vacanteTexto: " vacante " }).success).toBe(true);
  });

  it("rechaza un CV que excede 30 000 caracteres", () => {
    const cv = "a".repeat(LIMITE_CV + 1);
    expect(entradaAnalizadorSchema.safeParse({ cvTexto: cv, vacanteTexto: VACANTE_FICTICIA }).success).toBe(false);
  });

  it("acepta un CV en el límite exacto", () => {
    const cv = "a".repeat(LIMITE_CV);
    expect(entradaAnalizadorSchema.safeParse({ cvTexto: cv, vacanteTexto: VACANTE_FICTICIA }).success).toBe(true);
  });

  it("rechaza una vacante que excede 15 000 caracteres", () => {
    const vacante = "a".repeat(LIMITE_VACANTE + 1);
    expect(entradaAnalizadorSchema.safeParse({ cvTexto: CV_FICTICIO, vacanteTexto: vacante }).success).toBe(false);
  });

  it("rechaza claves faltantes", () => {
    expect(entradaAnalizadorSchema.safeParse({ cvTexto: CV_FICTICIO }).success).toBe(false);
  });
});

describe("respuestaLlmSchema", () => {
  it("acepta una respuesta válida", () => {
    expect(respuestaLlmSchema.safeParse(LLM_VALIDA).success).toBe(true);
  });

  it("ignora claves extra (Zod es la validación real)", () => {
    expect(respuestaLlmSchema.safeParse(LLM_CLAVES_EXTRA).success).toBe(true);
  });

  it("rechaza una respuesta con tipos incorrectos", () => {
    expect(respuestaLlmSchema.safeParse(LLM_RESPUESTA_ROTA).success).toBe(false);
  });

  it("rechaza un requisito matched sin evidencia", () => {
    expect(respuestaLlmSchema.safeParse(LLM_SIN_EVIDENCIA).success).toBe(false);
  });

  it("rechaza un requisito missing con evidencia", () => {
    expect(respuestaLlmSchema.safeParse(LLM_MISSING_CON_EVIDENCIA).success).toBe(false);
  });

  it("rechaza un estado inválido", () => {
    expect(respuestaLlmSchema.safeParse(LLM_STATUS_INVALIDO).success).toBe(false);
  });

  it("rechaza más de 100 requisitos", () => {
    const requisito = { description: "Requisito ficticio", status: "matched" as const, evidence: "Node.js" };
    const respuesta = { requirements: Array.from({ length: 101 }, () => requisito), suggestions: [] };
    expect(respuestaLlmSchema.safeParse(respuesta).success).toBe(false);
  });

  it("se convierte a JSON Schema para structured outputs (paso 2)", () => {
    const objeto = (valor: unknown): Record<string, unknown> | undefined =>
      typeof valor === "object" && valor !== null ? (valor as Record<string, unknown>) : undefined;
    const jsonSchema = z.toJSONSchema(respuestaLlmSchema);
    expect(objeto(jsonSchema)?.type).toBe("object");
    const props = objeto(objeto(jsonSchema)?.properties);
    expect(objeto(props?.requirements)?.type).toBe("array");
    expect(objeto(props?.suggestions)?.type).toBe("array");
  });
});