import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ENTRADA_FICTICIA, LLM_VALIDA } from "../../modules/analyzer/fixtures";
import { ErrorRespuestaInvalida } from "../../modules/analyzer/errores";
import { construirPrompt } from "../../modules/analyzer/prompt";
import { respuestaLlmSchema } from "../../modules/analyzer/schemas";
import { analizarCv } from "../../modules/analyzer/servicio";
import {
  ErrorConfiguracionOpenRouter,
  ErrorHttpOpenRouter,
  ErrorRespuestaInvalidaOpenRouter,
  ErrorRespuestaTruncadaOpenRouter,
  ErrorTimeoutOpenRouter,
  ErrorTransporteOpenRouter,
} from "./errores";
import type { EsquemaJson, InformeSolicitudLlm } from "./openrouter";
import {
  MAX_TOKENS_POR_DEFECTO,
  URL_CHAT_COMPLETIONS,
  crearGeneradorLlm,
  generarLlm,
  solicitarLlm,
} from "./openrouter";

/**
 * Pruebas unitarias del cliente de OpenRouter con `fetch` simulado: nunca se
 * hace una llamada real (constitution.md) y todos los datos son ficticios.
 */

const CLAVE = "clave-ficticia";
const MODELO = "proveedor-ficticio/modelo-ficticio";

/** Esquema ficticio; incluye $schema para comprobar que el cliente lo omite. */
const ESQUEMA: EsquemaJson = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  type: "object",
  properties: { eleccion: { type: "string" } },
  required: ["eleccion"],
  additionalProperties: false,
};

function sinMetaEsquema(esquema: EsquemaJson): EsquemaJson {
  const copia: EsquemaJson = { ...esquema };
  delete copia.$schema;
  return copia;
}

function objeto(valor: unknown): Record<string, unknown> {
  expect(valor).toBeDefined();
  return valor as Record<string, unknown>;
}

function respuestaChat(contenido: string, extra: Record<string, unknown> = {}): Response {
  return new Response(
    JSON.stringify({
      choices: [{ message: { role: "assistant", content: contenido }, finish_reason: "stop" }],
      ...extra,
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

function respuestaTruncada(): Response {
  return new Response(
    JSON.stringify({
      choices: [{ message: { role: "assistant", content: '{"eleccion": "trunca' }, finish_reason: "length" }],
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

async function esperarError(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise;
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  }
  return new Error("La promesa no falló.");
}

const CLAVE_PREVIA = process.env.OPENROUTER_API_KEY;
const MODELO_PREVIO = process.env.OPENROUTER_MODEL;

afterAll(() => {
  if (CLAVE_PREVIA === undefined) delete process.env.OPENROUTER_API_KEY;
  else process.env.OPENROUTER_API_KEY = CLAVE_PREVIA;
  if (MODELO_PREVIO === undefined) delete process.env.OPENROUTER_MODEL;
  else process.env.OPENROUTER_MODEL = MODELO_PREVIO;
});

let fetchSimulado: ReturnType<typeof vi.fn>;

beforeEach(() => {
  process.env.OPENROUTER_API_KEY = CLAVE;
  process.env.OPENROUTER_MODEL = MODELO;
  fetchSimulado = vi.fn();
  vi.stubGlobal("fetch", fetchSimulado);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Cuerpo de la única llamada esperada, con URL, método y cabeceras ya verificadas. */
function cuerpoDeLaUnicaLlamada(): Record<string, unknown> {
  expect(fetchSimulado).toHaveBeenCalledTimes(1);
  const [url, init] = fetchSimulado.mock.calls[0] ?? [];
  expect(url).toBe(URL_CHAT_COMPLETIONS);
  const opciones = objeto(init);
  expect(opciones.method).toBe("POST");
  const headers = objeto(opciones.headers);
  expect(headers.Authorization).toBe(`Bearer ${CLAVE}`);
  expect(headers["Content-Type"]).toBe("application/json");
  return objeto(JSON.parse(String(opciones.body)));
}

describe("generarLlm", () => {
  it("realiza una solicitud con enrutamiento ZDR y esquema estricto, y devuelve el JSON", async () => {
    const contenido = { eleccion: "todo_bien" };
    fetchSimulado.mockResolvedValue(respuestaChat(JSON.stringify(contenido)));

    const resultado = await generarLlm({ system: "instrucciones ficticias", user: "datos ficticios" }, ESQUEMA);

    expect(resultado).toEqual(contenido);
    const cuerpo = cuerpoDeLaUnicaLlamada();
    expect(cuerpo.model).toBe(MODELO);
    expect(cuerpo.messages).toEqual([
      { role: "system", content: "instrucciones ficticias" },
      { role: "user", content: "datos ficticios" },
    ]);
    // Enrutamiento obligatorio, nunca relajado (constitution.md).
    expect(cuerpo.provider).toEqual({ data_collection: "deny", require_parameters: true, zdr: true });
    // Structured Outputs en modo estricto, sin la clave de metadatos $schema.
    expect(cuerpo.response_format).toEqual({
      type: "json_schema",
      json_schema: { name: "analisis_cv", strict: true, schema: sinMetaEsquema(ESQUEMA) },
    });
    expect(cuerpo.max_tokens).toBe(MAX_TOKENS_POR_DEFECTO);
  });

  it("respeta max_tokens explícito para controlar el coste", async () => {
    fetchSimulado.mockResolvedValue(respuestaChat("{}"));
    await generarLlm({ system: "s", user: "u" }, ESQUEMA, { maxTokens: 128 });
    expect(cuerpoDeLaUnicaLlamada().max_tokens).toBe(128);
  });
});

describe("solicitarLlm", () => {
  it("devuelve modelo, proveedor, tokens y coste solo si la API los incluye", async () => {
    fetchSimulado.mockResolvedValue(
      respuestaChat(JSON.stringify({ eleccion: "x" }), {
        model: MODELO,
        provider: "proveedor-ficticio",
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
        cost: 0.001,
      }),
    );

    const { resultado, metadatos } = await solicitarLlm({ system: "s", user: "u" }, ESQUEMA);

    expect(resultado).toEqual({ eleccion: "x" });
    expect(metadatos).toEqual({
      modelo: MODELO,
      proveedor: "proveedor-ficticio",
      tokensEntrada: 10,
      tokensSalida: 5,
      tokensTotal: 15,
      coste: 0.001,
    });
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
  });

  it("extrae el coste de usage.cost, donde lo reporta OpenRouter", async () => {
    fetchSimulado.mockResolvedValue(
      respuestaChat(JSON.stringify({ eleccion: "x" }), {
        model: MODELO,
        provider: "proveedor-ficticio",
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15, cost: 0.002 },
      }),
    );

    const { metadatos } = await solicitarLlm({ system: "s", user: "u" }, ESQUEMA);

    expect(metadatos.coste).toBe(0.002);
    expect(metadatos.tokensEntrada).toBe(10);
    expect(metadatos.tokensSalida).toBe(5);
    expect(metadatos.tokensTotal).toBe(15);
  });

  it("deja en null los metadatos que la API no incluye", async () => {
    fetchSimulado.mockResolvedValue(respuestaChat(JSON.stringify({ eleccion: "x" })));
    const { metadatos } = await solicitarLlm({ system: "s", user: "u" }, ESQUEMA);
    expect(metadatos).toEqual({
      modelo: null,
      proveedor: null,
      tokensEntrada: null,
      tokensSalida: null,
      tokensTotal: null,
      coste: null,
    });
  });
});

describe("errores tipados del cliente", () => {
  it("falla con ErrorConfiguracionOpenRouter, sin llamar a fetch, si falta la clave", async () => {
    delete process.env.OPENROUTER_API_KEY;
    const error = await esperarError(generarLlm({ system: "s", user: "u" }, ESQUEMA));
    expect(error).toBeInstanceOf(ErrorConfiguracionOpenRouter);
    expect(fetchSimulado).not.toHaveBeenCalled();
  });

  it("falla con ErrorConfiguracionOpenRouter, sin llamar a fetch, si falta el modelo", async () => {
    delete process.env.OPENROUTER_MODEL;
    const error = await esperarError(generarLlm({ system: "s", user: "u" }, ESQUEMA));
    expect(error).toBeInstanceOf(ErrorConfiguracionOpenRouter);
    expect(fetchSimulado).not.toHaveBeenCalled();
  });

  it("clasifica un fallo de red como ErrorTransporteOpenRouter y no como timeout", async () => {
    fetchSimulado.mockRejectedValue(new TypeError("getaddrinfo failed"));
    const error = await esperarError(generarLlm({ system: "s", user: "u" }, ESQUEMA));
    expect(error).toBeInstanceOf(ErrorTransporteOpenRouter);
    expect(error).not.toBeInstanceOf(ErrorTimeoutOpenRouter);
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
  });

  it("aborta con ErrorTimeoutOpenRouter al superar el tiempo límite", async () => {
    fetchSimulado.mockImplementation(
      (_url: unknown, init?: RequestInit) =>
        new Promise((_resolver, rechazar) => {
          init?.signal?.addEventListener("abort", () => rechazar(new Error("La solicitud fue abortada.")));
        }),
    );
    const error = await esperarError(
      generarLlm({ system: "s", user: "u" }, ESQUEMA, { timeoutMs: 10 }),
    );
    expect(error).toBeInstanceOf(ErrorTimeoutOpenRouter);
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
  });

  it("falla con ErrorHttpOpenRouter conservando solo estado y código, sin texto libre del proveedor", async () => {
    fetchSimulado.mockResolvedValue(
      new Response(JSON.stringify({ error: { message: "Rate limit exceeded", code: 429 } }), { status: 429 }),
    );
    const error = await esperarError(generarLlm({ system: "s", user: "u" }, ESQUEMA));
    expect(error).toBeInstanceOf(ErrorHttpOpenRouter);
    const http = error as ErrorHttpOpenRouter;
    expect(http.estado).toBe(429);
    expect(http.codigo).toBe(429);
    expect(http.message).not.toContain("Rate limit");
    expect(http.message).not.toContain(CLAVE);
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
  });

  it("falla con ErrorHttpOpenRouter con código null si el cuerpo del error no es JSON", async () => {
    fetchSimulado.mockResolvedValue(new Response("<html>error</html>", { status: 502 }));
    const error = await esperarError(generarLlm({ system: "s", user: "u" }, ESQUEMA));
    expect(error).toBeInstanceOf(ErrorHttpOpenRouter);
    const http = error as ErrorHttpOpenRouter;
    expect(http.estado).toBe(502);
    expect(http.codigo).toBeNull();
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
  });

  it("clasifica un 200 cuyo cuerpo no es JSON válido como respuesta inválida, no transporte", async () => {
    fetchSimulado.mockResolvedValue(new Response("no soy json", { status: 200 }));
    const error = await esperarError(generarLlm({ system: "s", user: "u" }, ESQUEMA));
    expect(error).toBeInstanceOf(ErrorRespuestaInvalidaOpenRouter);
    expect(error).not.toBeInstanceOf(ErrorTransporteOpenRouter);
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
  });

  it("clasifica un contenido que no es JSON válido como respuesta inválida", async () => {
    fetchSimulado.mockResolvedValue(respuestaChat("{ eleccion: "));
    const error = await esperarError(generarLlm({ system: "s", user: "u" }, ESQUEMA));
    expect(error).toBeInstanceOf(ErrorRespuestaInvalidaOpenRouter);
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
  });

  it("trata una respuesta truncada (finish_reason length) como truncada, sin procesarla", async () => {
    fetchSimulado.mockResolvedValue(respuestaTruncada());
    const error = await esperarError(generarLlm({ system: "s", user: "u" }, ESQUEMA));
    expect(error).toBeInstanceOf(ErrorRespuestaTruncadaOpenRouter);
    expect(error.message).toContain("truncada");
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
  });

  it("rechaza respuestas sin choices, sin message o con contenido vacío", async () => {
    const cuerpos: unknown[] = [
      { choices: [] },
      { choices: [{}] },
      { choices: [{ message: {} }] },
      { choices: [{ message: { content: "   " }, finish_reason: "stop" }] },
      { choices: [{ message: { content: "{}" }, finish_reason: null }] },
      {},
    ];
    for (const cuerpo of cuerpos) {
      fetchSimulado.mockResolvedValue(new Response(JSON.stringify(cuerpo), { status: 200 }));
      const error = await esperarError(generarLlm({ system: "s", user: "u" }, ESQUEMA));
      expect(error).toBeInstanceOf(ErrorRespuestaInvalidaOpenRouter);
    }
    expect(fetchSimulado).toHaveBeenCalledTimes(cuerpos.length);
  });
});

describe("crearGeneradorLlm", () => {
  it("devuelve null ante un contenido que no es JSON válido, sin más llamadas", async () => {
    fetchSimulado.mockResolvedValue(respuestaChat("{ eleccion: "));
    const generador = crearGeneradorLlm(ESQUEMA);
    expect(await generador({ system: "s", user: "u" })).toBeNull();
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
  });

  it("propaga truncadas, transporte, HTTP y configuración sin convertirlas en null", async () => {
    fetchSimulado.mockResolvedValue(respuestaTruncada());
    const truncada = await esperarError(crearGeneradorLlm(ESQUEMA)({ system: "s", user: "u" }));
    expect(truncada).toBeInstanceOf(ErrorRespuestaTruncadaOpenRouter);

    fetchSimulado.mockReset();
    fetchSimulado.mockRejectedValue(new TypeError("red caída"));
    const transporte = await esperarError(crearGeneradorLlm(ESQUEMA)({ system: "s", user: "u" }));
    expect(transporte).toBeInstanceOf(ErrorTransporteOpenRouter);

    fetchSimulado.mockReset();
    fetchSimulado.mockResolvedValue(new Response("{}", { status: 500 }));
    const http = await esperarError(crearGeneradorLlm(ESQUEMA)({ system: "s", user: "u" }));
    expect(http).toBeInstanceOf(ErrorHttpOpenRouter);

    delete process.env.OPENROUTER_API_KEY;
    const configuracion = await esperarError(crearGeneradorLlm(ESQUEMA)({ system: "s", user: "u" }));
    expect(configuracion).toBeInstanceOf(ErrorConfiguracionOpenRouter);
  });
});

describe("informe de solicitudes del generador", () => {
  it("el callback opcional reporta cada solicitud, incluido el reintento, sin cambiar el resultado", async () => {
    const esquema = z.toJSONSchema(respuestaLlmSchema) as unknown as EsquemaJson;
    fetchSimulado
      .mockResolvedValueOnce(respuestaChat("{ eleccion: "))
      .mockResolvedValueOnce(
        respuestaChat(JSON.stringify(LLM_VALIDA), {
          model: MODELO,
          provider: "proveedor-ficticio",
          usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
          cost: 0.002,
        }),
      );
    const informes: InformeSolicitudLlm[] = [];
    const generador = crearGeneradorLlm(esquema, undefined, (informe) => {
      informes.push(informe);
    });

    const resultado = await analizarCv(ENTRADA_FICTICIA, generador);

    expect(resultado.score).toBe(70);
    expect(fetchSimulado).toHaveBeenCalledTimes(2);
    expect(informes).toHaveLength(2);
    expect(informes[0]).toEqual({ exitosa: false, metadatos: null });
    expect(informes[1]?.exitosa).toBe(true);
    expect(informes[1]?.metadatos?.coste).toBe(0.002);
  });

  it("el callback reporta también las solicitudes cuyo error se propaga", async () => {
    fetchSimulado.mockResolvedValue(respuestaTruncada());
    const informes: InformeSolicitudLlm[] = [];
    const generador = crearGeneradorLlm(ESQUEMA, undefined, (informe) => {
      informes.push(informe);
    });

    const error = await esperarError(generador({ system: "s", user: "u" }));

    expect(error).toBeInstanceOf(ErrorRespuestaTruncadaOpenRouter);
    expect(informes).toEqual([{ exitosa: false, metadatos: null }]);
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
  });

  it("un callback que lanza tras una respuesta exitosa no altera el resultado y notifica una sola vez", async () => {
    const esquema = z.toJSONSchema(respuestaLlmSchema) as unknown as EsquemaJson;
    fetchSimulado.mockResolvedValue(respuestaChat(JSON.stringify(LLM_VALIDA)));
    let notificaciones = 0;
    const generador = crearGeneradorLlm(esquema, undefined, () => {
      notificaciones++;
      throw new Error("el observador falla, dato ficticio");
    });

    const resultado = await analizarCv(ENTRADA_FICTICIA, generador);

    expect(resultado.score).toBe(70);
    expect(notificaciones).toBe(1);
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
  });

  it("un callback que lanza tras un error de OpenRouter conserva el error original y notifica una sola vez", async () => {
    fetchSimulado.mockResolvedValue(respuestaTruncada());
    let notificaciones = 0;
    const generador = crearGeneradorLlm(ESQUEMA, undefined, () => {
      notificaciones++;
      throw new Error("el observador falla, dato ficticio");
    });

    const error = await esperarError(generador({ system: "s", user: "u" }));

    // El error original del generador, no el del callback.
    expect(error).toBeInstanceOf(ErrorRespuestaTruncadaOpenRouter);
    expect(error.message).toContain("truncada");
    expect(notificaciones).toBe(1);
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
  });

  it("un callback que lanza ante contenido no JSON válido no altera el null del generador", async () => {
    fetchSimulado.mockResolvedValue(respuestaChat("{ eleccion: "));
    let notificaciones = 0;
    const generador = crearGeneradorLlm(ESQUEMA, undefined, () => {
      notificaciones++;
      throw new Error("el observador falla, dato ficticio");
    });

    expect(await generador({ system: "s", user: "u" })).toBeNull();
    expect(notificaciones).toBe(1);
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
  });
});

describe("conexión con analizarCv", () => {
  const esquema = z.toJSONSchema(respuestaLlmSchema) as unknown as EsquemaJson;

  it("conecta el cliente directamente como función generar con respuesta válida", async () => {
    fetchSimulado.mockResolvedValue(respuestaChat(JSON.stringify(LLM_VALIDA)));

    const resultado = await analizarCv(ENTRADA_FICTICIA, crearGeneradorLlm(esquema));

    expect(resultado.score).toBe(70);
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
    const cuerpo = cuerpoDeLaUnicaLlamada();
    // El CV ficticio viaja únicamente en el mensaje de usuario del cuerpo.
    expect(cuerpo.messages).toEqual([
      { role: "system", content: expect.stringContaining("currículum") },
      { role: "user", content: construirPrompt(ENTRADA_FICTICIA).user },
    ]);
    expect(objeto(objeto(cuerpo.response_format).json_schema).schema).toEqual(sinMetaEsquema(esquema));
  });

  it("JSON roto → válido: el generador devuelve null y analizarCv aplica su único reintento", async () => {
    fetchSimulado
      .mockResolvedValueOnce(respuestaChat("{ eleccion: "))
      .mockResolvedValueOnce(respuestaChat(JSON.stringify(LLM_VALIDA)));

    const resultado = await analizarCv(ENTRADA_FICTICIA, crearGeneradorLlm(esquema));

    expect(resultado.score).toBe(70);
    expect(fetchSimulado).toHaveBeenCalledTimes(2);
  });

  it("JSON roto → JSON roto: ErrorRespuestaInvalida del analyzer tras agotar el reintento", async () => {
    fetchSimulado.mockResolvedValue(respuestaChat("{ eleccion: "));

    const error = await esperarError(analizarCv(ENTRADA_FICTICIA, crearGeneradorLlm(esquema)));

    expect(error).toBeInstanceOf(ErrorRespuestaInvalida);
    expect(error).not.toBeInstanceOf(ErrorRespuestaInvalidaOpenRouter);
    expect(fetchSimulado).toHaveBeenCalledTimes(2);
  });

  it("JSON roto → JSON que no cumple Zod: ErrorRespuestaInvalida tras el reintento", async () => {
    fetchSimulado
      .mockResolvedValueOnce(respuestaChat("{ eleccion: "))
      .mockResolvedValueOnce(respuestaChat(JSON.stringify({ eleccion: "x" })));

    const error = await esperarError(analizarCv(ENTRADA_FICTICIA, crearGeneradorLlm(esquema)));

    expect(error).toBeInstanceOf(ErrorRespuestaInvalida);
    expect(fetchSimulado).toHaveBeenCalledTimes(2);
  });

  it("truncada: una sola solicitud, el error se propaga sin reintento", async () => {
    fetchSimulado.mockResolvedValue(respuestaTruncada());

    const error = await esperarError(analizarCv(ENTRADA_FICTICIA, crearGeneradorLlm(esquema)));

    expect(error).toBeInstanceOf(ErrorRespuestaTruncadaOpenRouter);
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
  });
});