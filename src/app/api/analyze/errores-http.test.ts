import { describe, expect, it } from "vitest";
import {
  ErrorConfiguracionOpenRouter,
  ErrorHttpOpenRouter,
  ErrorRespuestaInvalidaOpenRouter,
  ErrorRespuestaTruncadaOpenRouter,
  ErrorTimeoutOpenRouter,
  ErrorTransporteOpenRouter,
} from "@/lib/ai/errores.ts";
import { ErrorEntradaInvalida, ErrorRespuestaInvalida } from "@/modules/analyzer/errores.ts";
import { mapearError, respuestaError } from "./errores-http.ts";

/**
 * Pruebas del mapeo de errores internos a respuestas HTTP seguras
 * (constitution.md, fallos y privacidad). Datos ficticios.
 */

describe("mapearError", () => {
  it("cada error tipado se traduce a su estado y código", () => {
    const casos: readonly [unknown, number, string][] = [
      [new ErrorEntradaInvalida(), 400, "entrada_invalida"],
      [new ErrorRespuestaInvalida(), 502, "respuesta_invalida"],
      [new ErrorConfiguracionOpenRouter(), 500, "configuracion"],
      [new ErrorTransporteOpenRouter(), 502, "proveedor"],
      [new ErrorTimeoutOpenRouter(), 504, "timeout"],
      [new ErrorHttpOpenRouter(429, 429), 502, "proveedor"],
      [new ErrorRespuestaTruncadaOpenRouter(), 502, "respuesta_truncada"],
      [new ErrorRespuestaInvalidaOpenRouter(), 502, "respuesta_invalida"],
    ];
    for (const [error, estado, codigo] of casos) {
      const mapeado = mapearError(error);
      expect(mapeado.estado).toBe(estado);
      expect(mapeado.codigo).toBe(codigo);
      expect(mapeado.mensaje.length).toBeGreaterThan(0);
    }
  });

  it("traduce el timeout a 504 con mensaje fijo", () => {
    expect(mapearError(new ErrorTimeoutOpenRouter())).toEqual({
      estado: 504,
      codigo: "timeout",
      mensaje: "El análisis superó el tiempo límite. Inténtalo de nuevo.",
    });
  });

  it("un error desconocido se traduce al 500 fijo, sin eco del contenido", () => {
    const mapeado = mapearError(new Error("OPENROUTER_API_KEY=ficticia Dana Torres"));
    expect(mapeado.estado).toBe(500);
    expect(mapeado.codigo).toBe("inesperado");
    expect(mapeado.mensaje).toBe("Ocurrió un error inesperado. Inténtalo de nuevo.");
    expect(mapeado.mensaje).not.toContain("ficticia");
    expect(mapeado.mensaje).not.toContain("Dana");
    expect(mapearError(null).estado).toBe(500);
    expect(mapearError("texto suelto").estado).toBe(500);
    expect(mapearError(undefined).estado).toBe(500);
  });

  it("el mensaje de un error HTTP nunca repite estado ni código del proveedor", () => {
    const mapeado = mapearError(new ErrorHttpOpenRouter(429, "rate_limit_exceeded"));
    expect(mapeado.mensaje).toBe("El proveedor de IA devolvió un error. Inténtalo de nuevo.");
    expect(mapeado.mensaje).not.toContain("429");
    expect(mapeado.mensaje).not.toContain("rate_limit");
  });
});

describe("respuestaError", () => {
  it("construye la respuesta con la forma { error: { code, message } } y cabeceras extra", async () => {
    const respuesta = respuestaError(
      { estado: 429, codigo: "limite_tasa", mensaje: "Demasiadas solicitudes." },
      { "Retry-After": "42" },
    );
    expect(respuesta.status).toBe(429);
    expect(respuesta.headers.get("content-type")).toContain("application/json");
    expect(respuesta.headers.get("retry-after")).toBe("42");
    await expect(respuesta.json()).resolves.toEqual({
      error: { code: "limite_tasa", message: "Demasiadas solicitudes." },
    });
  });

  it("sin cabeceras extra, responde solo con el cuerpo de error", async () => {
    const respuesta = respuestaError({
      estado: 400,
      codigo: "entrada_invalida",
      mensaje: "Entrada inválida.",
    });
    expect(respuesta.status).toBe(400);
    await expect(respuesta.json()).resolves.toEqual({
      error: { code: "entrada_invalida", message: "Entrada inválida." },
    });
  });
});
