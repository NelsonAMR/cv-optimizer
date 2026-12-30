import { describe, expect, it, vi } from "vitest";
import { solicitarExtraccion } from "./extraer.ts";

/**
 * Pruebas del cliente de POST /api/extract con `fetch` simulado: nunca se hace
 * una llamada real y todos los datos son ficticios (constitution.md).
 */

const ARCHIVO = new File(["%PDF-1.4 ficticio"], "cv-ficticio.pdf", { type: "application/pdf" });

function respuestaError(codigo: string, mensaje: string, estado: number): Response {
  return new Response(JSON.stringify({ error: { code: codigo, message: mensaje } }), {
    status: estado,
  });
}

describe("solicitarExtraccion — éxito", () => {
  it("envía el archivo como cuerpo binario y devuelve el resultado validado", async () => {
    const texto = "CV ficticio extraido.";
    const fetchSimulado = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ texto, excedeLimite: false, totalCaracteres: texto.length }),
        { status: 200 },
      ),
    );

    const resultado = await solicitarExtraccion(ARCHIVO, fetchSimulado);

    expect(resultado).toEqual({
      ok: true,
      resultado: { texto, excedeLimite: false, totalCaracteres: texto.length },
    });
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSimulado.mock.calls[0] ?? [];
    expect(url).toBe("/api/extract");
    const opciones = init as RequestInit;
    expect(opciones.method).toBe("POST");
    // El cuerpo es el archivo tal cual: nada más viaja en la solicitud.
    expect(opciones.body).toBe(ARCHIVO);
  });
});

describe("solicitarExtraccion — errores del servidor", () => {
  it("mapea cada código conocido a un mensaje fijo, nunca el mensaje recibido", async () => {
    const casos: ReadonlyArray<{ estado: number; codigo: string; mensaje: string }> = [
      {
        estado: 415,
        codigo: "formato_no_admitido",
        mensaje:
          "El archivo no es un PDF ni un DOCX válidos. Elige otro archivo o pega el texto en la otra pestaña.",
      },
      {
        estado: 422,
        codigo: "documento_invalido",
        mensaje:
          "No se pudo leer el documento: puede estar dañado, comprimir demasiado contenido o no ser un Word real. Prueba con otro archivo o pega el texto.",
      },
      {
        estado: 422,
        codigo: "sin_texto",
        mensaje:
          "No se encontró texto en el documento (puede estar escaneado). Pega el texto o sube otro archivo.",
      },
      {
        estado: 422,
        codigo: "demasiado_grande",
        mensaje: "El documento tiene demasiadas páginas. Sube uno más corto o pega el texto.",
      },
      {
        estado: 413,
        codigo: "archivo_excedido",
        mensaje: "El archivo supera el límite de 5 MB. Comprime el documento o pega el texto.",
      },
      {
        estado: 400,
        codigo: "cuerpo_ilegible",
        mensaje: "El archivo no se pudo enviar. Inténtalo de nuevo.",
      },
      {
        estado: 429,
        codigo: "limite_tasa",
        mensaje: "Has realizado demasiadas solicitudes. Espera unos minutos e inténtalo de nuevo.",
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

      const resultado = await solicitarExtraccion(ARCHIVO, fetchSimulado);

      expect(resultado).toEqual({ ok: false, codigo, mensaje });
    }
  });

  it("un código desconocido cae en el mensaje genérico, sin filtrar el recibido", async () => {
    const fetchSimulado = vi.fn().mockResolvedValue(
      respuestaError("codigo_del_futuro", "detalle interno del servidor", 599),
    );

    const resultado = await solicitarExtraccion(ARCHIVO, fetchSimulado);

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

      const resultado = await solicitarExtraccion(ARCHIVO, fetchSimulado);

      expect(resultado).toEqual({
        ok: false,
        codigo: "desconocido",
        mensaje: "El servidor no pudo procesar la solicitud. Inténtalo de nuevo.",
      });
    }
  });
});

describe("solicitarExtraccion — red y respuestas inesperadas", () => {
  it("un fallo de red devuelve el mensaje fijo de conexión", async () => {
    const fetchSimulado = vi.fn().mockRejectedValue(new TypeError("getaddrinfo failed"));

    const resultado = await solicitarExtraccion(ARCHIVO, fetchSimulado);

    expect(resultado).toEqual({
      ok: false,
      codigo: "red",
      mensaje: "No se pudo conectar con el servidor. Comprueba tu conexión e inténtalo de nuevo.",
    });
  });

  it("un 200 cuyo cuerpo no es el resultado esperado se rechaza", async () => {
    const fetchSimulado = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ texto: "" }), { status: 200 }));

    const resultado = await solicitarExtraccion(ARCHIVO, fetchSimulado);

    expect(resultado).toEqual({
      ok: false,
      codigo: "respuesta_inesperada",
      mensaje: "El servidor devolvió una respuesta inesperada. Inténtalo de nuevo.",
    });
  });

  it("un 200 con incoherencia entre excedeLimite y totalCaracteres se rechaza", async () => {
    const fetchSimulado = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ texto: "a", excedeLimite: false, totalCaracteres: 99 }), {
        status: 200,
      }),
    );

    const resultado = await solicitarExtraccion(ARCHIVO, fetchSimulado);

    expect(resultado).toEqual({
      ok: false,
      codigo: "respuesta_inesperada",
      mensaje: "El servidor devolvió una respuesta inesperada. Inténtalo de nuevo.",
    });
  });

  it("un cuerpo que no es JSON se rechaza como respuesta inesperada", async () => {
    const fetchSimulado = vi.fn().mockResolvedValue(new Response("<html>proxy</html>", { status: 502 }));

    const resultado = await solicitarExtraccion(ARCHIVO, fetchSimulado);

    expect(resultado).toEqual({
      ok: false,
      codigo: "respuesta_inesperada",
      mensaje: "El servidor devolvió una respuesta inesperada. Inténtalo de nuevo.",
    });
  });

  it("un JSON de error sin la forma `{ error: { code } }` se rechaza", async () => {
    const sinEnvoltorio = vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 500 }));
    expect(await solicitarExtraccion(ARCHIVO, sinEnvoltorio)).toEqual({
      ok: false,
      codigo: "respuesta_inesperada",
      mensaje: "El servidor devolvió una respuesta inesperada. Inténtalo de nuevo.",
    });

    const codigoNoTexto = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { code: 42, message: "x" } }), { status: 500 }),
    );
    expect(await solicitarExtraccion(ARCHIVO, codigoNoTexto)).toEqual({
      ok: false,
      codigo: "respuesta_inesperada",
      mensaje: "El servidor devolvió una respuesta inesperada. Inténtalo de nuevo.",
    });
  });
});
