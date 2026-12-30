import { beforeEach, describe, expect, it, vi } from "vitest";
import { crearDocx, crearPdf, crearPdfCorrupto, crearZip } from "@/lib/documents/fixtures.ts";
import { LIMITE_ARCHIVO, MAXIMO_PAGINAS_PDF } from "@/lib/documents/limites.ts";
import { limitadorTasa, limitadorTasaDocumentos } from "@/lib/rate-limit/limitar-tasa.ts";
import { LIMITE_CV } from "@/modules/analyzer/schemas.ts";
import { POST } from "./route.ts";

/**
 * Pruebas del Route Handler POST /api/extract con documentos sintéticos: se
 * invoca POST directamente con objetos Request. Este endpoint no llama a
 * OpenRouter (no hay nada que simular) y todos los datos son ficticios
 * (constitution.md).
 */

// Antes de que se evalúen los imports: el singleton limitadorTasaDocumentos lee
// el entorno al crearse. Sin RATE_LIMIT_*, las pruebas usan los
// predeterminados (10/10 min) aunque el proceso traiga otros valores.
vi.hoisted(() => {
  delete process.env.RATE_LIMIT_MAXIMO;
  delete process.env.RATE_LIMIT_VENTANA_MS;
});

const URL_ENDPOINT = "http://localhost/api/extract";
const TEXTO_PDF = "CV ficticio de Dana Ruiz, desarrolladora.";
const TEXTO_DOCX = "CV ficticio de Alex Vega, analista.";

beforeEach(() => {
  limitadorTasaDocumentos.reiniciar();
});

function peticion(
  cuerpo: Uint8Array | ReadableStream<Uint8Array>,
  cabeceras: Record<string, string> = {},
): Request {
  return new Request(URL_ENDPOINT, {
    method: "POST",
    headers: cabeceras,
    // La copia normaliza el tipo del buffer al que exige BodyInit; el stream
    // pasa tal cual (con duplex, como en las pruebas de /api/analyze).
    body: cuerpo instanceof ReadableStream ? cuerpo : new Uint8Array(cuerpo),
  });
}

interface Resultado {
  texto: string;
  excedeLimite: boolean;
  totalCaracteres: number;
}

async function cuerpoExito(respuesta: Response): Promise<Resultado> {
  return (await respuesta.json()) as Resultado;
}

interface CuerpoError {
  error: { code: string; message: string };
}

async function cuerpoError(respuesta: Response): Promise<CuerpoError> {
  return (await respuesta.json()) as CuerpoError;
}

describe("POST /api/extract — extracción", () => {
  it("extrae el texto de un PDF y devuelve el resultado completo", async () => {
    const respuesta = await POST(peticion(crearPdf(TEXTO_PDF)));

    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("content-type")).toContain("application/json");
    const cuerpo = await cuerpoExito(respuesta);
    expect(cuerpo.texto).toContain(TEXTO_PDF);
    expect(cuerpo.excedeLimite).toBe(false);
    expect(cuerpo.totalCaracteres).toBe(cuerpo.texto.length);
  });

  it("extrae el texto de un DOCX", async () => {
    const respuesta = await POST(peticion(crearDocx(TEXTO_DOCX)));

    expect(respuesta.status).toBe(200);
    const cuerpo = await cuerpoExito(respuesta);
    expect(cuerpo.texto.trim()).toBe(TEXTO_DOCX);
    expect(cuerpo.excedeLimite).toBe(false);
  });

  it("extrae por el contenido aunque el MIME declarado no coincida", async () => {
    // Un PDF enviado con Content-Type de DOCX: la firma del contenido manda,
    // el MIME del navegador nunca se consulta.
    const respuesta = await POST(
      peticion(crearPdf(TEXTO_PDF), {
        "content-type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      }),
    );

    expect(respuesta.status).toBe(200);
    const cuerpo = await cuerpoExito(respuesta);
    expect(cuerpo.texto).toContain(TEXTO_PDF);
  });

  it("recorta explícitamente un texto extraído que excede el límite del CV", async () => {
    const respuesta = await POST(peticion(crearPdf("p".repeat(LIMITE_CV + 100))));

    expect(respuesta.status).toBe(200);
    const cuerpo = await cuerpoExito(respuesta);
    expect(cuerpo.texto.length).toBe(LIMITE_CV);
    expect(cuerpo.excedeLimite).toBe(true);
    expect(cuerpo.totalCaracteres).toBeGreaterThan(LIMITE_CV);
  });

  it("responde 422 sin_texto a un PDF sin texto (escaneado)", async () => {
    const respuesta = await POST(peticion(crearPdf("")));

    expect(respuesta.status).toBe(422);
    expect((await cuerpoError(respuesta)).error.code).toBe("sin_texto");
  });

  it("responde 422 documento_invalido a un PDF corrupto", async () => {
    const respuesta = await POST(peticion(crearPdfCorrupto()));

    expect(respuesta.status).toBe(422);
    expect((await cuerpoError(respuesta)).error.code).toBe("documento_invalido");
  });

  it("responde 422 documento_invalido a un ZIP que no es un DOCX", async () => {
    const respuesta = await POST(
      peticion(crearZip([{ nombre: "leeme.txt", contenido: "ficticio" }])),
    );

    expect(respuesta.status).toBe(422);
    expect((await cuerpoError(respuesta)).error.code).toBe("documento_invalido");
  });

  it("responde 422 demasiado_grande a un PDF con más páginas del tope", async () => {
    const respuesta = await POST(peticion(crearPdf("x", { paginas: MAXIMO_PAGINAS_PDF + 1 })));

    expect(respuesta.status).toBe(422);
    expect((await cuerpoError(respuesta)).error.code).toBe("demasiado_grande");
  });
});

describe("POST /api/extract — protocolo HTTP", () => {
  it("responde 415 formato_no_admitido a contenido que no es PDF ni DOCX", async () => {
    const respuesta = await POST(peticion(new TextEncoder().encode("no es ningun documento")));

    expect(respuesta.status).toBe(415);
    await expect(cuerpoError(respuesta)).resolves.toEqual({
      error: {
        code: "formato_no_admitido",
        message: "El archivo no es un PDF ni un DOCX válidos.",
      },
    });
  });

  it("responde 413 a un cuerpo que excede el tope de 5 MB", async () => {
    const enorme = new Uint8Array(LIMITE_ARCHIVO + 1);
    const respuesta = await POST(peticion(enorme));

    expect(respuesta.status).toBe(413);
    expect((await cuerpoError(respuesta)).error.code).toBe("archivo_excedido");
  });

  it("responde 413 a un cuerpo excesivo leído del stream, sin Content-Length fiable", async () => {
    const trozo = new Uint8Array(2 * 1024 * 1024);
    const stream = new ReadableStream<Uint8Array>({
      start(controlador) {
        controlador.enqueue(trozo);
        controlador.enqueue(trozo);
        controlador.enqueue(trozo); // 6 MB: excede el tope en el tercer trozo.
        controlador.close();
      },
    });
    const respuesta = await POST(
      new Request(URL_ENDPOINT, {
        method: "POST",
        body: stream,
        // Requerido por fetch/undici cuando el cuerpo es un stream.
        duplex: "half",
      } as RequestInit),
    );

    expect(respuesta.status).toBe(413);
    expect((await cuerpoError(respuesta)).error.code).toBe("archivo_excedido");
  });

  it("responde 400 fijo cuando la lectura del cuerpo falla a mitad del stream", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controlador) {
        controlador.enqueue(new TextEncoder().encode("%PDF-1.4\n"));
        controlador.error(new Error("fallo ficticio de transporte"));
      },
    });
    const respuesta = await POST(
      new Request(URL_ENDPOINT, {
        method: "POST",
        body: stream,
        duplex: "half",
      } as RequestInit),
    );

    expect(respuesta.status).toBe(400);
    await expect(cuerpoError(respuesta)).resolves.toEqual({
      error: {
        code: "cuerpo_ilegible",
        message: "El archivo no se pudo leer.",
      },
    });
  });

  it("las respuestas de error nunca incluyen contenido del documento", async () => {
    const respuesta = await POST(peticion(crearPdfCorrupto()));
    const cuerpo = JSON.stringify(await respuesta.json());
    // La basura del PDF corrupto sintético jamás viaja en la respuesta.
    expect(cuerpo).not.toContain("basura");
  });
});

describe("POST /api/extract — límite de tasa", () => {
  it("permite 10 solicitudes por IP y responde 429 con Retry-After en la undécima", async () => {
    const pdf = crearPdf(TEXTO_PDF);
    for (let i = 0; i < 10; i++) {
      const respuesta = await POST(peticion(pdf, { "x-forwarded-for": "203.0.113.10" }));
      expect(respuesta.status).toBe(200);
    }
    const denegada = await POST(peticion(pdf, { "x-forwarded-for": "203.0.113.10" }));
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
  });

  it("cada IP agota su propio límite", async () => {
    const pdf = crearPdf(TEXTO_PDF);
    for (let i = 0; i < 10; i++) {
      const respuesta = await POST(peticion(pdf, { "x-forwarded-for": "203.0.113.10" }));
      expect(respuesta.status).toBe(200);
    }
    const saturada = await POST(peticion(pdf, { "x-forwarded-for": "203.0.113.10" }));
    const otra = await POST(peticion(pdf, { "x-forwarded-for": "203.0.113.11" }));
    expect(saturada.status).toBe(429);
    expect(otra.status).toBe(200);
  });

  it("sin cabeceras de IP, todas las solicitudes comparten el mismo límite", async () => {
    const pdf = crearPdf(TEXTO_PDF);
    for (let i = 0; i < 10; i++) {
      const respuesta = await POST(peticion(pdf));
      expect(respuesta.status).toBe(200);
    }
    expect((await POST(peticion(pdf))).status).toBe(429);
  });

  it("el presupuesto de extracción es independiente del de análisis", () => {
    // Dos instancias: agotar la extracción no bloquea el análisis (ni al revés).
    expect(limitadorTasaDocumentos).not.toBe(limitadorTasa);
  });
});
