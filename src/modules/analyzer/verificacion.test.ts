import { describe, expect, it } from "vitest";
import {
  CV_FICTICIO,
  LLM_EVIDENCIA_INVENTADA,
  LLM_NUMERO_NUEVO,
  LLM_PLACEHOLDER,
  LLM_VALIDA,
} from "./fixtures";
import type { RespuestaLlm } from "./schemas";
import { verificarAnalisis } from "./verificacion";

describe("verificarAnalisis", () => {
  it("degrada a missing los requisitos que inventan evidencia", () => {
    const resultado = verificarAnalisis(LLM_EVIDENCIA_INVENTADA, CV_FICTICIO);
    expect(resultado.requirements[0]).toEqual({
      description: "Experiencia con Kubernetes",
      status: "missing",
      evidence: null,
    });
    expect(resultado.requirements[1]?.status).toBe("matched");
    expect(resultado.score).toBe(50);
  });

  it("descarta la sugerencia con evidencia inventada", () => {
    const resultado = verificarAnalisis(LLM_EVIDENCIA_INVENTADA, CV_FICTICIO);
    expect(resultado.suggestions).toHaveLength(0);
  });

  it("descarta sugerencias cuyo texto original no está en el CV", () => {
    const respuesta: RespuestaLlm = {
      requirements: [],
      suggestions: [
        {
          original: "Trabajé en Google con Kubernetes.",
          proposal: "Trabajé en Google con Kubernetes.",
          reason: "La vacante pide Kubernetes.",
          evidence: "Gestioné un equipo de 4 personas.",
        },
      ],
    };
    const resultado = verificarAnalisis(respuesta, CV_FICTICIO);
    expect(resultado.suggestions).toHaveLength(0);
  });

  it("marca con numberReview las cifras nuevas en la propuesta", () => {
    const resultado = verificarAnalisis(LLM_NUMERO_NUEVO, CV_FICTICIO);
    const sugerencia = resultado.suggestions[0];
    expect(sugerencia?.numberReview).toBe(true);
    expect(sugerencia?.hasPlaceholder).toBe(false);
  });

  it("no marca numberReview si la cifra ya estaba en el original", () => {
    const respuesta: RespuestaLlm = {
      requirements: [],
      suggestions: [
        {
          original: "Gestioné un equipo de 4 personas.",
          proposal: "Gestioné un equipo de 4 personas en Corail Software.",
          reason: "Añade el contexto de la empresa.",
          evidence: "Gestioné un equipo de 4 personas.",
        },
      ],
    };
    const resultado = verificarAnalisis(respuesta, CV_FICTICIO);
    expect(resultado.suggestions[0]?.numberReview).toBe(false);
  });

  it("marca placeholders con hasPlaceholder y no el contenido literal entre corchetes", () => {
    const resultado = verificarAnalisis(LLM_PLACEHOLDER, CV_FICTICIO);
    // [X] y [X%] son placeholders; [2021-2024] es contenido literal.
    expect(resultado.suggestions.map((s) => s.hasPlaceholder)).toEqual([true, true, false]);
    expect(resultado.suggestions.map((s) => s.numberReview)).toEqual([false, false, false]);
  });

  it("calcula el puntaje (matched + 0.5 × partial) / total, redondeado", () => {
    const resultado = verificarAnalisis(LLM_VALIDA, CV_FICTICIO);
    expect(resultado.score).toBe(70);
  });

  it("sin requisitos no hay puntaje", () => {
    const resultado = verificarAnalisis(LLM_NUMERO_NUEVO, CV_FICTICIO);
    expect(resultado.score).toBe(null);
  });

  it("verifica textos que difieren en mayúsculas, comillas y saltos de línea", () => {
    const respuesta: RespuestaLlm = {
      requirements: [],
      suggestions: [
        {
          original: "Gestioné un equipo de 4 personas.",
          proposal: "Lideré un equipo de 4 personas.",
          reason: "La vacante valora liderazgo.",
          evidence: "“Gestioné un equipo de\n4 personas.”",
        },
      ],
    };
    const cv = 'Gestión: “Gestioné un equipo de\n4 personas.”';
    const resultado = verificarAnalisis(respuesta, cv);
    expect(resultado.suggestions).toHaveLength(1);
  });
});