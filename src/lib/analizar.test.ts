import { describe, expect, it, vi } from "vitest";
import {
  CV_FICTICIO,
  ENTRADA_FICTICIA,
  LLM_VALIDA,
  VACANTE_FICTICIA,
} from "@/modules/analyzer/fixtures.ts";
import { LIMITE_CV, LIMITE_VACANTE } from "@/modules/analyzer/schemas.ts";
import { verificarAnalisis } from "@/modules/analyzer/verificacion.ts";
import { esEntradaAnalizable, solicitarAnalisis } from "./analizar.ts";

/**
 * Pruebas del cliente de POST /api/analyze con `fetch` simulado: nunca se hace
 * una llamada real (ni al endpoint ni a OpenRouter) y todos los datos son
 * ficticios (constitution.md).
 */

function respuestaError(codigo: string, mensaje: string, estado: number): Response {
  return new Response(JSON.stringify({ error: { code: codigo, message: mensaje } }), {
    status: estado,
  });
}

describe("esEntradaAnalizable", () => {
  it("acepta la entrada ficticia válida", () => {
    expect(esEntradaAnalizable(CV_FICTICIO, VACANTE_FICTICIA)).toBe(true);
  });

  it("rechaza CV o vacante vacíos, o con solo espacios", () => {
    expect(esEntradaAnalizable("", VACANTE_FICTICIA)).toBe(false);
    expect(esEntradaAnalizable(CV_FICTICIO, "")).toBe(false);
    expect(esEntradaAnalizable("   \n\t", VACANTE_FICTICIA)).toBe(false);
    expect(esEntradaAnalizable(CV_FICTICIO, "  ")).toBe(false);
  });

  it("rechaza textos que superan sus límites", () => {
    expect(esEntradaAnalizable("a".repeat(LIMITE_CV + 1), VACANTE_FICTICIA)).toBe(false);
    expect(esEntradaAnalizable(CV_FICTICIO, "b".repeat(LIMITE_VACANTE + 1))).toBe(false);
  });
});

describe("solicitarAnalisis — éxito", () => {
  it("envía la entrada como JSON al endpoint y devuelve el resultado verificado", async () => {
    const fetchSimulado = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(verificarAnalisis(LLM_VALIDA, CV_FICTICIO)), { status: 200 }),
    );

    const resultado = await solicitarAnalisis(ENTRADA_FICTICIA, fetchSimulado);

    expect(resultado).toEqual({ ok: true, resultado: verificarAnalisis(LLM_VALIDA, CV_FICTICIO) });
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSimulado.mock.calls[0] ?? [];
    expect(url).toBe("/api/analyze");
    const opciones = init as RequestInit;
    expect(opciones.method).toBe("POST");
    expect((opciones.headers as Record<string, string>)["content-type"]).toBe("application/json");
    // Se envía exactamente la entrada y nada más.
    expect(JSON.parse(String(opciones.body))).toEqual(ENTRADA_FICTICIA);
  });
});

describe("solicitarAnalisis — errores del servidor", () => {
  it("mapea cada código conocido a un mensaje fijo, nunca el mensaje recibido", async () => {
    const casos: ReadonlyArray<{ estado: number; codigo: string; mensaje: string }> = [
      {
        estado: 400,
        codigo: "entrada_invalida",
        mensaje: "El CV o la vacante están vacíos o superan el límite de caracteres.",
      },
      {
        estado: 429,
        codigo: "limite_tasa",
        mensaje: "Has realizado demasiadas solicitudes. Espera unos minutos e inténtalo de nuevo.",
      },
      {
        estado: 504,
        codigo: "timeout",
        mensaje: "El análisis superó el tiempo límite. Inténtalo de nuevo.",
      },
      {
        estado: 502,
        codigo: "proveedor",
        mensaje: "El proveedor de IA no pudo completar el análisis. Inténtalo de nuevo.",
      },
      {
        estado: 502,
        codigo: "respuesta_invalida",
        mensaje: "El modelo devolvió una respuesta no válida. Inténtalo de nuevo.",
      },
      {
        estado: 502,
        codigo: "respuesta_truncada",
        mensaje: "La respuesta del modelo quedó incompleta. Inténtalo de nuevo.",
      },
      {
        estado: 500,
        codigo: "configuracion",
        mensaje: "El servicio no está configurado correctamente. Inténtalo más tarde.",
      },
      {
        estado: 500,
        codigo: "inesperado",
        mensaje: "Ocurrió un error inesperado. Inténtalo de nuevo.",
      },
    ];
    for (const { estado, codigo, mensaje } of casos) {
      const fetchSimulado = vi.fn().mockResolvedValue(
        respuestaError(codigo, `TEXTO ARBITRARIO ${estado} que no debe mostrarse`, estado),
      );

      const resultado = await solicitarAnalisis(ENTRADA_FICTICIA, fetchSimulado);

      expect(resultado).toEqual({ ok: false, codigo, mensaje });
    }
  });

  it("un código desconocido cae en el mensaje genérico, sin filtrar el recibido", async () => {
    const fetchSimulado = vi.fn().mockResolvedValue(
      respuestaError("codigo_del_futuro", "detalle interno del servidor", 599),
    );

    const resultado = await solicitarAnalisis(ENTRADA_FICTICIA, fetchSimulado);

    expect(resultado).toEqual({
      ok: false,
      codigo: "desconocido",
      mensaje: "El servidor no pudo procesar la solicitud. Inténtalo de nuevo.",
    });
    if (!resultado.ok) {
      expect(resultado.mensaje).not.toContain("detalle interno");
    }
  });

  it("códigos que chocan con claves heredadas de Object.prototype caen en el genérico", async () => {
    // «toString» o «__proto__» desde la red no deben resolver a un valor
    // heredado: solo propiedad propia del mapa de mensajes.
    for (const codigo of ["toString", "valueOf", "constructor", "hasOwnProperty", "__proto__"]) {
      const fetchSimulado = vi.fn().mockResolvedValue(respuestaError(codigo, "x", 500));

      const resultado = await solicitarAnalisis(ENTRADA_FICTICIA, fetchSimulado);

      expect(resultado).toEqual({
        ok: false,
        codigo: "desconocido",
        mensaje: "El servidor no pudo procesar la solicitud. Inténtalo de nuevo.",
      });
    }
  });
});

describe("solicitarAnalisis — red y respuestas inesperadas", () => {
  it("un fallo de red devuelve el mensaje fijo de conexión", async () => {
    const fetchSimulado = vi.fn().mockRejectedValue(new TypeError("getaddrinfo failed"));

    const resultado = await solicitarAnalisis(ENTRADA_FICTICIA, fetchSimulado);

    expect(resultado).toEqual({
      ok: false,
      codigo: "red",
      mensaje: "No se pudo conectar con el servidor. Comprueba tu conexión e inténtalo de nuevo.",
    });
  });

  it("un 200 cuyo cuerpo no es el resultado esperado se rechaza", async () => {
    const fetchSimulado = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ requirements: [] }), { status: 200 }));

    const resultado = await solicitarAnalisis(ENTRADA_FICTICIA, fetchSimulado);

    expect(resultado).toEqual({
      ok: false,
      codigo: "respuesta_inesperada",
      mensaje: "El servidor devolvió una respuesta inesperada. Inténtalo de nuevo.",
    });
  });

  it("un cuerpo que no es JSON se rechaza como respuesta inesperada", async () => {
    const fetchSimulado = vi.fn().mockResolvedValue(new Response("<html>proxy</html>", { status: 502 }));

    const resultado = await solicitarAnalisis(ENTRADA_FICTICIA, fetchSimulado);

    expect(resultado).toEqual({
      ok: false,
      codigo: "respuesta_inesperada",
      mensaje: "El servidor devolvió una respuesta inesperada. Inténtalo de nuevo.",
    });
  });

  it("un JSON de error sin la forma `{ error: { code } }` se rechaza", async () => {
    const sinEnvoltorio = vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 500 }));
    expect(await solicitarAnalisis(ENTRADA_FICTICIA, sinEnvoltorio)).toEqual({
      ok: false,
      codigo: "respuesta_inesperada",
      mensaje: "El servidor devolvió una respuesta inesperada. Inténtalo de nuevo.",
    });

    const codigoNoTexto = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { code: 42, message: "x" } }), { status: 500 }),
    );
    expect(await solicitarAnalisis(ENTRADA_FICTICIA, codigoNoTexto)).toEqual({
      ok: false,
      codigo: "respuesta_inesperada",
      mensaje: "El servidor devolvió una respuesta inesperada. Inténtalo de nuevo.",
    });
  });
});
