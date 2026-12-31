import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { limitadorTasa } from "@/lib/rate-limit/limitar-tasa.ts";
import { CV_FICTICIO, ENTRADA_FICTICIA, LLM_VALIDA, VACANTE_FICTICIA } from "@/modules/analyzer/fixtures.ts";
import { LIMITE_CV, LIMITE_VACANTE } from "@/modules/analyzer/schemas.ts";
import { verificarAnalisis } from "@/modules/analyzer/verificacion.ts";
import { POST } from "./route.ts";

/**
 * Pruebas del Route Handler POST /api/analyze con `fetch` simulado: nunca se
 * hace una llamada real a OpenRouter y todos los datos son ficticios
 * (constitution.md). Se invoca POST directamente con objetos Request.
 */

// Antes de que se evalúen los imports: el singleton limitadorTasa lee el
// entorno al crearse. Sin RATE_LIMIT_*, las pruebas del endpoint usan los
// predeterminados (10/10 min) aunque el proceso traiga otros valores.
vi.hoisted(() => {
  delete process.env.RATE_LIMIT_MAXIMO;
  delete process.env.RATE_LIMIT_VENTANA_MS;
});

const CLAVE = "clave-ficticia";
const MODELO = "proveedor-ficticio/modelo-ficticio";
const URL_ENDPOINT = "http://localhost/api/analyze";
/** Mismo tope que el handler; no se exporta desde route.ts (Next lo restringe). */
const MAXIMO_CUERPO_BYTES = 512 * 1_024;

const CLAVE_PREVIA = process.env.OPENROUTER_API_KEY;
const MODELO_PREVIO = process.env.OPENROUTER_MODEL;

afterAll(() => {
  if (CLAVE_PREVIA === undefined) delete process.env.OPENROUTER_API_KEY;
  else process.env.OPENROUTER_API_KEY = CLAVE_PREVIA;
  if (MODELO_PREVIO === undefined) delete process.env.OPENROUTER_MODEL;
  else process.env.OPENROUTER_MODEL = MODELO_PREVIO;
});

let fetchSimulado: ReturnType<typeof vi.fn>;
// La instrumentación de la ruta (contadores enteros) escribe en consola: se
// silencia en cada prueba y se comprueba explícitamente en su propio test.
let espiaLog: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  process.env.OPENROUTER_API_KEY = CLAVE;
  process.env.OPENROUTER_MODEL = MODELO;
  fetchSimulado = vi.fn();
  vi.stubGlobal("fetch", fetchSimulado);
  limitadorTasa.reiniciar();
  espiaLog = vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  espiaLog.mockRestore();
});

function peticion(cuerpo: string, cabeceras: Record<string, string> = {}): Request {
  return new Request(URL_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json", ...cabeceras },
    body: cuerpo,
  });
}

function respuestaChat(contenido: string): Response {
  return new Response(
    JSON.stringify({
      choices: [{ message: { role: "assistant", content: contenido }, finish_reason: "stop" }],
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

/**
 * Configura el mock para devolver una Response nueva en cada llamada: un cuerpo
 * de Response solo se consume una vez y las pruebas de límite de tasa repiten.
 */
function responderValidas(): void {
  fetchSimulado.mockImplementation(() => Promise.resolve(respuestaChat(JSON.stringify(LLM_VALIDA))));
}

function respuestaTruncada(): Response {
  return new Response(
    JSON.stringify({
      choices: [{ message: { role: "assistant", content: '{"requirements": ' }, finish_reason: "length" }],
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

interface CuerpoError {
  error: { code: string; message: string };
}

async function cuerpoError(respuesta: Response): Promise<CuerpoError> {
  return (await respuesta.json()) as CuerpoError;
}

describe("POST /api/analyze — análisis", () => {
  it("devuelve el resultado verificado con una sola llamada al LLM", async () => {
    responderValidas();

    const respuesta = await POST(peticion(JSON.stringify(ENTRADA_FICTICIA)));

    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("content-type")).toContain("application/json");
    const cuerpo = await respuesta.json();
    // Mismo resultado que produce el verificador real: sin lógica duplicada.
    expect(cuerpo).toEqual(verificarAnalisis(LLM_VALIDA, CV_FICTICIO));
    expect(JSON.stringify(cuerpo)).not.toContain(CLAVE);
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
  });

  it("conserva el enrutamiento de privacidad exigido en la solicitud al LLM", async () => {
    responderValidas();

    await POST(peticion(JSON.stringify(ENTRADA_FICTICIA)));

    const [, init] = fetchSimulado.mock.calls[0] ?? [];
    const opciones = init as RequestInit;
    const cuerpoEnviado = JSON.parse(String(opciones.body)) as Record<string, unknown>;
    // Enrutamiento obligatorio, nunca relajado (constitution.md).
    expect(cuerpoEnviado.provider).toEqual({
      data_collection: "deny",
      require_parameters: true,
      zdr: true,
    });
  });

  it("envía un max_tokens ampliado para no truncar análisis completos", async () => {
    responderValidas();

    await POST(peticion(JSON.stringify(ENTRADA_FICTICIA)));

    const [, init] = fetchSimulado.mock.calls[0] ?? [];
    const opciones = init as RequestInit;
    const cuerpoEnviado = JSON.parse(String(opciones.body)) as Record<string, unknown>;
    // Tope de salida ampliado para la ruta de análisis: el valor por defecto
    // del cliente son 4 096 y truncaba análisis reales. Coincide con
    // MAXIMO_TOKENS_SALIDA de route.ts, que Next impide exportar.
    expect(cuerpoEnviado.max_tokens).toBe(8_192);
  });

  it("reintenta una sola vez ante JSON roto y responde 200 con la segunda respuesta", async () => {
    fetchSimulado
      .mockResolvedValueOnce(respuestaChat("{ eleccion: "))
      .mockResolvedValueOnce(respuestaChat(JSON.stringify(LLM_VALIDA)));

    const respuesta = await POST(peticion(JSON.stringify(ENTRADA_FICTICIA)));

    expect(respuesta.status).toBe(200);
    await expect(respuesta.json()).resolves.toEqual(verificarAnalisis(LLM_VALIDA, CV_FICTICIO));
    expect(fetchSimulado).toHaveBeenCalledTimes(2);
  });

  it("registra en consola los contadores de verificación, solo enteros", async () => {
    responderValidas();
    const log = vi.mocked(console.log);

    await POST(peticion(JSON.stringify(ENTRADA_FICTICIA)));

    const lineas = log.mock.calls.map((llamada) => String(llamada[0]));
    const linea = lineas.find((texto) => texto.startsWith("[analyze]"));
    expect(linea).toBeDefined();
    expect(linea).toContain("[analyze]");
    expect(linea).toContain("generadas=1");
    expect(linea).toContain("conservadas=1");
    // Solo enteros con claves fijas: nada del CV ni de la respuesta del modelo.
    expect(linea).not.toContain("Dana");
  });

  it("registra una línea por llamada al LLM, con enteros", async () => {
    // La primera respuesta no es JSON válido (reintento): su línea sale con
    // exitosa=0 y la segunda con exitosa=1. Los mocks no incluyen usage, así
    // que los contadores de tokens no aparecen en la línea.
    fetchSimulado
      .mockResolvedValueOnce(respuestaChat("{ eleccion: "))
      .mockResolvedValueOnce(respuestaChat(JSON.stringify(LLM_VALIDA)));
    const log = vi.mocked(console.log);

    await POST(peticion(JSON.stringify(ENTRADA_FICTICIA)));

    const lineasLlm = log.mock.calls
      .map((llamada) => String(llamada[0]))
      .filter((texto) => texto.startsWith("[llm]"));
    expect(lineasLlm).toEqual(["[llm] exitosa=0", "[llm] exitosa=1"]);
  });
});

describe("POST /api/analyze — validación de la entrada", () => {
  it("rechaza un CV vacío con 400, sin llamar al LLM", async () => {
    const respuesta = await POST(peticion(JSON.stringify({ cvTexto: "   ", vacanteTexto: VACANTE_FICTICIA })));
    expect(respuesta.status).toBe(400);
    await expect(cuerpoError(respuesta)).resolves.toEqual({
      error: {
        code: "entrada_invalida",
        message: "El CV o la vacante están vacíos o exceden el límite de caracteres.",
      },
    });
    expect(fetchSimulado).not.toHaveBeenCalled();
  });

  it("rechaza una vacante vacía con 400, sin llamar al LLM", async () => {
    const respuesta = await POST(peticion(JSON.stringify({ cvTexto: CV_FICTICIO, vacanteTexto: "" })));
    expect(respuesta.status).toBe(400);
    await expect(cuerpoError(respuesta)).resolves.toEqual({
      error: {
        code: "entrada_invalida",
        message: "El CV o la vacante están vacíos o exceden el límite de caracteres.",
      },
    });
    expect(fetchSimulado).not.toHaveBeenCalled();
  });

  it("rechaza con 400 un CV que excede 30 000 caracteres", async () => {
    const respuesta = await POST(
      peticion(JSON.stringify({ cvTexto: "a".repeat(LIMITE_CV + 1), vacanteTexto: VACANTE_FICTICIA })),
    );
    expect(respuesta.status).toBe(400);
    expect((await cuerpoError(respuesta)).error.code).toBe("entrada_invalida");
    expect(fetchSimulado).not.toHaveBeenCalled();
  });

  it("rechaza con 400 una vacante que excede 15 000 caracteres", async () => {
    const respuesta = await POST(
      peticion(JSON.stringify({ cvTexto: CV_FICTICIO, vacanteTexto: "b".repeat(LIMITE_VACANTE + 1) })),
    );
    expect(respuesta.status).toBe(400);
    expect((await cuerpoError(respuesta)).error.code).toBe("entrada_invalida");
    expect(fetchSimulado).not.toHaveBeenCalled();
  });

  it("rechaza con 400 un JSON válido que no es la entrada esperada", async () => {
    for (const cuerpo of ["[]", '"texto"', "null"]) {
      const respuesta = await POST(peticion(cuerpo));
      expect(respuesta.status).toBe(400);
      expect((await cuerpoError(respuesta)).error.code).toBe("entrada_invalida");
    }
    expect(fetchSimulado).not.toHaveBeenCalled();
  });
});

describe("POST /api/analyze — protocolo HTTP", () => {
  it("rechaza con 415 un Content-Type que no es application/json", async () => {
    const respuesta = await POST(peticion("{}", { "content-type": "text/plain" }));
    expect(respuesta.status).toBe(415);
    await expect(cuerpoError(respuesta)).resolves.toEqual({
      error: {
        code: "tipo_contenido",
        message: "La solicitud debe enviar Content-Type application/json.",
      },
    });
    expect(fetchSimulado).not.toHaveBeenCalled();
  });

  it("acepta application/json con parámetros (charset)", async () => {
    responderValidas();
    const respuesta = await POST(
      peticion(JSON.stringify(ENTRADA_FICTICIA), { "content-type": "application/json; charset=utf-8" }),
    );
    expect(respuesta.status).toBe(200);
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
  });

  it("rechaza con 400 un cuerpo que no es JSON válido", async () => {
    const respuesta = await POST(peticion("{ malformado"));
    expect(respuesta.status).toBe(400);
    await expect(cuerpoError(respuesta)).resolves.toEqual({
      error: {
        code: "json_invalido",
        message: "El cuerpo de la solicitud no es JSON válido.",
      },
    });
    expect(fetchSimulado).not.toHaveBeenCalled();
  });

  it("rechaza con 413 un cuerpo que excede el tope (rechazo temprano por Content-Length)", async () => {
    const respuesta = await POST(peticion("x".repeat(MAXIMO_CUERPO_BYTES + 1)));
    expect(respuesta.status).toBe(413);
    await expect(cuerpoError(respuesta)).resolves.toEqual({
      error: {
        code: "cuerpo_excedido",
        message: "El cuerpo de la solicitud excede el tamaño máximo permitido.",
      },
    });
    expect(fetchSimulado).not.toHaveBeenCalled();
  });

  it("rechaza con 413 un cuerpo excesivo leído del stream, sin Content-Length", async () => {
    const trozo = new TextEncoder().encode("x".repeat(256 * 1_024));
    const stream = new ReadableStream<Uint8Array>({
      start(controlador) {
        controlador.enqueue(trozo);
        controlador.enqueue(trozo);
        controlador.enqueue(trozo); // 768 KiB: excede el tope en el tercer trozo.
        controlador.close();
      },
    });
    const respuesta = await POST(
      new Request(URL_ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: stream,
        // Requerido por fetch/undici cuando el cuerpo es un stream.
        duplex: "half",
      } as RequestInit),
    );
    expect(respuesta.status).toBe(413);
    expect((await cuerpoError(respuesta)).error.code).toBe("cuerpo_excedido");
    expect(fetchSimulado).not.toHaveBeenCalled();
  });

  it("responde 400 fijo cuando la lectura del cuerpo falla a mitad del stream", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controlador) {
        controlador.enqueue(new TextEncoder().encode('{"cvTexto": '));
        controlador.error(new Error("fallo ficticio de transporte"));
      },
    });
    const respuesta = await POST(
      new Request(URL_ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: stream,
        duplex: "half",
      } as RequestInit),
    );
    expect(respuesta.status).toBe(400);
    // Mensaje fijo: el error original nunca llega al cliente.
    await expect(cuerpoError(respuesta)).resolves.toEqual({
      error: {
        code: "cuerpo_ilegible",
        message: "El cuerpo de la solicitud no se pudo leer.",
      },
    });
    expect(fetchSimulado).not.toHaveBeenCalled();
  });
});

describe("POST /api/analyze — límite de tasa", () => {
  it("permite 10 solicitudes por IP y responde 429 con Retry-After en la undécima", async () => {
    responderValidas();
    const cuerpo = JSON.stringify(ENTRADA_FICTICIA);
    for (let i = 0; i < 10; i++) {
      const respuesta = await POST(peticion(cuerpo, { "x-forwarded-for": "203.0.113.10" }));
      expect(respuesta.status).toBe(200);
    }
    const denegada = await POST(peticion(cuerpo, { "x-forwarded-for": "203.0.113.10" }));
    expect(denegada.status).toBe(429);
    const reintentar = denegada.headers.get("retry-after");
    expect(reintentar).toMatch(/^\d+$/);
    expect(Number(reintentar)).toBeGreaterThan(0);
    expect(Number(reintentar)).toBeLessThanOrEqual(600);
    await expect(cuerpoError(denegada)).resolves.toEqual({
      error: {
        code: "limite_tasa",
        message: "Has realizado demasiadas solicitudes. Espera unos segundos e inténtalo de nuevo.",
      },
    });
    // La solicitud denegada nunca llega a OpenRouter.
    expect(fetchSimulado).toHaveBeenCalledTimes(10);
  });

  it("cada IP agota su propio límite", async () => {
    responderValidas();
    const cuerpo = JSON.stringify(ENTRADA_FICTICIA);
    for (let i = 0; i < 10; i++) {
      const respuesta = await POST(peticion(cuerpo, { "x-forwarded-for": "203.0.113.10" }));
      expect(respuesta.status).toBe(200);
    }
    const saturada = await POST(peticion(cuerpo, { "x-forwarded-for": "203.0.113.10" }));
    const otra = await POST(peticion(cuerpo, { "x-forwarded-for": "203.0.113.11" }));
    expect(saturada.status).toBe(429);
    expect(otra.status).toBe(200);
    expect(fetchSimulado).toHaveBeenCalledTimes(11);
  });

  it("sin cabeceras de IP, todas las solicitudes comparten el mismo límite", async () => {
    responderValidas();
    const cuerpo = JSON.stringify(ENTRADA_FICTICIA);
    for (let i = 0; i < 10; i++) {
      const respuesta = await POST(peticion(cuerpo));
      expect(respuesta.status).toBe(200);
    }
    expect((await POST(peticion(cuerpo))).status).toBe(429);
  });
});

describe("POST /api/analyze — errores del proveedor", () => {
  it("traduce un error HTTP de OpenRouter a 502 sin exponer detalles", async () => {
    fetchSimulado.mockResolvedValue(
      new Response(JSON.stringify({ error: { message: "Rate limit exceeded", code: 429 } }), { status: 429 }),
    );

    const respuesta = await POST(peticion(JSON.stringify(ENTRADA_FICTICIA)));

    expect(respuesta.status).toBe(502);
    const cuerpo = await cuerpoError(respuesta);
    expect(cuerpo.error.code).toBe("proveedor");
    expect(cuerpo.error.message).toBe("El proveedor de IA devolvió un error. Inténtalo de nuevo.");
    // Ni texto del proveedor, ni la clave, ni contenido del CV ficticio.
    expect(JSON.stringify(cuerpo)).not.toContain("Rate limit");
    expect(JSON.stringify(cuerpo)).not.toContain(CLAVE);
    expect(JSON.stringify(cuerpo)).not.toContain("Dana");
  });

  it("traduce un fallo de transporte a 502", async () => {
    fetchSimulado.mockRejectedValue(new TypeError("getaddrinfo failed"));

    const respuesta = await POST(peticion(JSON.stringify(ENTRADA_FICTICIA)));

    expect(respuesta.status).toBe(502);
    expect((await cuerpoError(respuesta)).error.code).toBe("proveedor");
  });

  it("traduce una respuesta truncada a 502 con una sola llamada al LLM", async () => {
    fetchSimulado.mockResolvedValue(respuestaTruncada());

    const respuesta = await POST(peticion(JSON.stringify(ENTRADA_FICTICIA)));

    expect(respuesta.status).toBe(502);
    expect((await cuerpoError(respuesta)).error.code).toBe("respuesta_truncada");
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
  });

  it("traduce a 502 cuando el modelo no produce una respuesta válida tras el reintento", async () => {
    // Respuesta nueva en cada llamada: el reintento también lee el cuerpo.
    fetchSimulado.mockImplementation(() => Promise.resolve(respuestaChat("{ eleccion: ")));

    const respuesta = await POST(peticion(JSON.stringify(ENTRADA_FICTICIA)));

    expect(respuesta.status).toBe(502);
    await expect(cuerpoError(respuesta)).resolves.toEqual({
      error: {
        code: "respuesta_invalida",
        message: "El modelo devolvió una respuesta no válida. Inténtalo de nuevo.",
      },
    });
    expect(fetchSimulado).toHaveBeenCalledTimes(2);
  });

  it("traduce la falta de configuración a 500, sin llamar a OpenRouter", async () => {
    delete process.env.OPENROUTER_API_KEY;

    const respuesta = await POST(peticion(JSON.stringify(ENTRADA_FICTICIA)));

    expect(respuesta.status).toBe(500);
    const cuerpo = await cuerpoError(respuesta);
    expect(cuerpo.error.code).toBe("configuracion");
    expect(cuerpo.error.message).not.toContain("OPENROUTER_API_KEY");
    expect(fetchSimulado).not.toHaveBeenCalled();
  });
});
