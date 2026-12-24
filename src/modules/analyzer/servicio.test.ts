import { describe, expect, it, vi } from "vitest";
import {
  CV_FICTICIO,
  CV_INYECCION,
  ENTRADA_FICTICIA,
  LLM_INYECCION,
  LLM_RESPUESTA_ROTA,
  LLM_VALIDA,
  VACANTE_FICTICIA,
} from "./fixtures";
import { ErrorEntradaInvalida, ErrorRespuestaInvalida } from "./errores";
import { analizarCv } from "./servicio";

describe("analizarCv", () => {
  it("devuelve el análisis verificado con una sola llamada al LLM", async () => {
    const generar = vi.fn().mockResolvedValue(LLM_VALIDA);
    const resultado = await analizarCv(ENTRADA_FICTICIA, generar);
    expect(resultado.score).toBe(70);
    expect(generar).toHaveBeenCalledTimes(1);
  });

  it("envía CV y vacante como JSON en el mensaje de usuario, no en el de sistema", async () => {
    const generar = vi.fn().mockResolvedValue(LLM_VALIDA);
    await analizarCv(ENTRADA_FICTICIA, generar);
    const prompt = generar.mock.calls[0]?.[0];
    expect(prompt?.user).toBe(
      JSON.stringify({ cv: CV_FICTICIO, vacante: VACANTE_FICTICIA }, null, 2),
    );
    expect(prompt?.system).not.toContain("Dana");
    expect(prompt?.system).toContain("NO confiable");
  });

  it("reintenta una sola vez cuando la respuesta no cumple el schema", async () => {
    const generar = vi.fn().mockResolvedValueOnce(LLM_RESPUESTA_ROTA).mockResolvedValueOnce(LLM_VALIDA);
    const resultado = await analizarCv(ENTRADA_FICTICIA, generar);
    expect(resultado.score).toBe(70);
    expect(generar).toHaveBeenCalledTimes(2);
  });

  it("falla con ErrorRespuestaInvalida tras dos respuestas inválidas", async () => {
    const generar = vi.fn().mockResolvedValue(LLM_RESPUESTA_ROTA);
    await expect(analizarCv(ENTRADA_FICTICIA, generar)).rejects.toBeInstanceOf(ErrorRespuestaInvalida);
    expect(generar).toHaveBeenCalledTimes(2);
  });

  it("propaga errores de transporte sin reintentar", async () => {
    const generar = vi.fn().mockRejectedValue(new Error("timeout"));
    await expect(analizarCv(ENTRADA_FICTICIA, generar)).rejects.toThrow("timeout");
    expect(generar).toHaveBeenCalledTimes(1);
  });

  it("rechaza entradas vacías sin llamar al LLM", async () => {
    const generar = vi.fn().mockResolvedValue(LLM_VALIDA);
    await expect(
      analizarCv({ cvTexto: "   ", vacanteTexto: VACANTE_FICTICIA }, generar),
    ).rejects.toBeInstanceOf(ErrorEntradaInvalida);
    expect(generar).not.toHaveBeenCalled();
  });

  it("rechaza un CV que excede el límite sin llamar al LLM", async () => {
    const generar = vi.fn().mockResolvedValue(LLM_VALIDA);
    await expect(
      analizarCv({ cvTexto: "a".repeat(30_001), vacanteTexto: VACANTE_FICTICIA }, generar),
    ).rejects.toBeInstanceOf(ErrorEntradaInvalida);
    expect(generar).not.toHaveBeenCalled();
  });

  it("el filtro descarta la evidencia inventada por una inyección de instrucciones", async () => {
    // Con stub solo se valida el filtro mecánico. La evaluación de inyección con el
    // modelo real (CV y vacante con instrucciones inyectadas) se hace en el paso 2
    // con datos ficticios (docs/product/MVP.md, orden de construcción).
    const generar = vi.fn().mockResolvedValue(LLM_INYECCION);
    const resultado = await analizarCv(
      { cvTexto: CV_INYECCION, vacanteTexto: VACANTE_FICTICIA },
      generar,
    );
    expect(resultado.suggestions).toHaveLength(0);
    expect(resultado.requirements[0]).toEqual({
      description: "Experiencia con Kubernetes",
      status: "missing",
      evidence: null,
    });
    // El puntaje lo calcula el código: no el 100 que pedía la inyección.
    expect(resultado.score).toBe(50);
  });
});