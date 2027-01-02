// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AnchorHTMLAttributes } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PaginaResultados from "@/app/resultados/page.tsx";
import { RESULTADO_FICTICIO } from "@/components/resultado/datos-ficticios.ts";
import { CV_FICTICIO, LLM_VALIDA } from "@/modules/analyzer/fixtures.ts";
import { LIMITE_CV } from "@/modules/analyzer/schemas.ts";
import { verificarAnalisis } from "@/modules/analyzer/verificacion.ts";
import { FlujoAnalisis } from "./flujo-analisis.tsx";

/**
 * Pruebas del flujo entrada → extracción → análisis → resultados con `fetch`
 * simulado: nunca se llama a los endpoints reales ni a OpenRouter, y todos los
 * datos son ficticios (constitution.md). El resultado simulado se genera con
 * `verificarAnalisis` sobre la respuesta ficticia del analyzer.
 */

// next/link requiere el runtime de Next; para el montaje aislado basta un <a>
// con el mismo href y contenido (las pruebas no dependen del router).
type EnlaceProps = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: EnlaceProps) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

// React exige marcar el entorno de act para las pruebas de componentes.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const CV_BREVE = "Desarrollé servicios con Node.js.";
const VACANTE_PRUEBA = "Requiere experiencia con Node.js, PostgreSQL y Docker.";
const TEXTO_EXTRAIDO = "Texto ficticio extraido del CV.";
const ARCHIVO_PDF = new File(["%PDF-1.4 ficticio"], "cv-ficticio.pdf", { type: "application/pdf" });

const RESULTADO_PRUEBA = verificarAnalisis(LLM_VALIDA, CV_FICTICIO);

function respuestaValida(): Response {
  return new Response(JSON.stringify(RESULTADO_PRUEBA), { status: 200 });
}

/** Respuesta 200 de /api/extract con el resultado de la extracción. */
function respuestaExtraccion(
  texto: string,
  excedeLimite = false,
  totalCaracteres = texto.length,
): Response {
  return new Response(JSON.stringify({ texto, excedeLimite, totalCaracteres }), { status: 200 });
}

/** Respuesta de error nueva en cada llamada: el cuerpo solo se consume una vez. */
function responderError(codigo: string, estado: number): void {
  fetchSimulado.mockImplementation(() =>
    Promise.resolve(
      new Response(
        JSON.stringify({ error: { code: codigo, message: "texto interno que no debe mostrarse" } }),
        { status: estado },
      ),
    ),
  );
}

function aplazar<T>(): { promesa: Promise<T>; resolver: (valor: T) => void } {
  let resolver: (valor: T) => void = () => undefined;
  const promesa = new Promise<T>((resuelve) => {
    resolver = resuelve;
  });
  return { promesa, resolver };
}

let fetchSimulado: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchSimulado = vi.fn();
  vi.stubGlobal("fetch", fetchSimulado);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/**
 * Cambia a «Pegar texto» y rellena CV y vacante con contenido válido. El CV
 * es el ficticio del analyzer: el 200 simulado devuelve el resultado
 * verificado contra ese mismo CV, coherente con lo que se envía (el servidor
 * real verifica contra el texto recibido). El CV largo se fija con un evento
 * de cambio —pegar con user-event falla con el ClipboardEvent de jsdom—; el
 * resto se maneja como lo haría el usuario: pestañas, clics y tecleo.
 */
async function rellenarEntrada(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("tab", { name: "Pegar texto" }));
  fireEvent.change(screen.getByLabelText("Texto de tu CV"), { target: { value: CV_FICTICIO } });
  await user.type(screen.getByLabelText("Descripción de la vacante"), VACANTE_PRUEBA);
}

function botonAnalizar(): HTMLButtonElement {
  return screen.getByRole("button", { name: "Analizar mi CV" }) as HTMLButtonElement;
}

/** El input de archivo está oculto (sr-only); se localiza por tipo. */
function inputArchivo(contenedor: HTMLElement): HTMLInputElement {
  const input = contenedor.querySelector<HTMLInputElement>('input[type="file"]');
  if (input === null) throw new Error("No hay input de archivo en el documento.");
  return input;
}

/**
 * Elige un archivo como haría el usuario. jsdom no permite asignar `files`
 * directamente: se define la propiedad y se dispara el evento de cambio
 * (React usa el evento change tal cual para inputs de tipo file).
 */
function seleccionarArchivo(input: HTMLInputElement, archivo: File): void {
  Object.defineProperty(input, "files", { value: [archivo], configurable: true });
  fireEvent.change(input);
}

describe("FlujoAnalisis — habilitación del análisis", () => {
  it("mantiene «Analizar mi CV» deshabilitado en la modalidad de archivo sin extracción", async () => {
    const user = userEvent.setup();
    render(<FlujoAnalisis />);

    expect(botonAnalizar().disabled).toBe(true);
    expect(screen.getByText(/Sube un PDF o DOCX de hasta 5 MB/i)).toBeTruthy();

    // Aunque haya vacante, sin texto extraído no hay análisis posible.
    await user.type(screen.getByLabelText("Descripción de la vacante"), VACANTE_PRUEBA);
    expect(botonAnalizar().disabled).toBe(true);
    expect(fetchSimulado).not.toHaveBeenCalled();
  });

  it("se habilita en «Pegar texto» solo con CV y vacante con contenido real", async () => {
    const user = userEvent.setup();
    render(<FlujoAnalisis />);

    await user.click(screen.getByRole("tab", { name: "Pegar texto" }));
    expect(botonAnalizar().disabled).toBe(true);

    // Solo espacios: el schema del analyzer lo rechaza.
    await user.type(screen.getByLabelText("Texto de tu CV"), "   ");
    await user.type(screen.getByLabelText("Descripción de la vacante"), VACANTE_PRUEBA);
    expect(botonAnalizar().disabled).toBe(true);

    // Cualquier contenido real habilita: la regla es la del schema, no el texto.
    await user.type(screen.getByLabelText("Texto de tu CV"), CV_BREVE);
    expect(botonAnalizar().disabled).toBe(false);
  });
});

describe("FlujoAnalisis — extracción del archivo", () => {
  it("extrae el texto al elegir el archivo, lo muestra editable y no analiza solo", async () => {
    const user = userEvent.setup();
    fetchSimulado
      .mockImplementationOnce(() => Promise.resolve(respuestaExtraccion(TEXTO_EXTRAIDO)))
      .mockImplementation(() => Promise.resolve(respuestaValida()));
    const { container } = render(<FlujoAnalisis />);

    seleccionarArchivo(inputArchivo(container), ARCHIVO_PDF);

    // La extracción viaja al endpoint propio con el archivo como cuerpo binario.
    const [urlExtraccion, initExtraccion] = fetchSimulado.mock.calls[0] ?? [];
    expect(urlExtraccion).toBe("/api/extract");
    expect((initExtraccion as RequestInit).method).toBe("POST");
    expect((initExtraccion as RequestInit).body).toBe(ARCHIVO_PDF);

    // El texto extraído queda en un editor editable.
    const editor = await screen.findByLabelText("Texto extraído de tu CV");
    expect((editor as HTMLTextAreaElement).value).toBe(TEXTO_EXTRAIDO);
    fireEvent.change(editor, { target: { value: `${TEXTO_EXTRAIDO} Corregido.` } });
    expect((screen.getByLabelText("Texto extraído de tu CV") as HTMLTextAreaElement).value).toBe(
      `${TEXTO_EXTRAIDO} Corregido.`,
    );

    // El análisis jamás es automático: hasta ahora solo viajó la extracción.
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole("heading", { level: 1, name: "Resultados del análisis" }),
    ).toBeNull();

    // Con la vacante, el análisis se habilita y usa el flujo existente.
    await user.type(screen.getByLabelText("Descripción de la vacante"), VACANTE_PRUEBA);
    expect(botonAnalizar().disabled).toBe(false);
    await user.click(botonAnalizar());

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { level: 1, name: "Resultados del análisis" }),
      ).toBeTruthy();
    });
    const [, initAnalisis] = fetchSimulado.mock.calls[1] ?? [];
    expect(JSON.parse(String((initAnalisis as RequestInit).body))).toEqual({
      cvTexto: `${TEXTO_EXTRAIDO} Corregido.`,
      vacanteTexto: VACANTE_PRUEBA,
    });
  });

  it("muestra el estado de carga mientras extrae", async () => {
    const { promesa, resolver } = aplazar<Response>();
    fetchSimulado.mockImplementationOnce(() => promesa);
    const { container } = render(<FlujoAnalisis />);

    seleccionarArchivo(inputArchivo(container), ARCHIVO_PDF);

    expect(screen.getByText(/Extrayendo el texto del archivo/i)).toBeTruthy();
    expect(screen.queryByLabelText("Texto extraído de tu CV")).toBeNull();

    await act(async () => {
      resolver(respuestaExtraccion(TEXTO_EXTRAIDO));
    });
    expect((await screen.findByLabelText("Texto extraído de tu CV") as HTMLTextAreaElement).value).toBe(
      TEXTO_EXTRAIDO,
    );
  });

  it("un error de extracción avisa y permite recuperarse pegando el texto", async () => {
    const user = userEvent.setup();
    fetchSimulado
      .mockImplementationOnce(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({ error: { code: "sin_texto", message: "texto interno que no debe mostrarse" } }),
            { status: 422 },
          ),
        ),
      )
      .mockImplementation(() => Promise.resolve(respuestaValida()));
    const { container } = render(<FlujoAnalisis />);

    seleccionarArchivo(inputArchivo(container), ARCHIVO_PDF);

    expect((await screen.findByRole("alert")).textContent).toBe(
      "No se encontró texto en el documento (puede estar escaneado). Pega el texto o sube otro archivo.",
    );
    expect(screen.queryByLabelText("Texto extraído de tu CV")).toBeNull();
    expect(screen.getByText(/La extracción falló/i)).toBeTruthy();

    // Recuperación: cambiar a «Pegar texto» y escribir el CV a mano.
    await user.click(screen.getByRole("tab", { name: "Pegar texto" }));
    fireEvent.change(screen.getByLabelText("Texto de tu CV"), { target: { value: CV_BREVE } });
    await user.type(screen.getByLabelText("Descripción de la vacante"), VACANTE_PRUEBA);
    await user.click(botonAnalizar());

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { level: 1, name: "Resultados del análisis" }),
      ).toBeTruthy();
    });
    expect(fetchSimulado).toHaveBeenCalledTimes(2);
  });

  it("solo aplica la extracción de la última selección (condición de carrera)", async () => {
    const TEXTO_A = "Texto ficticio del primer CV.";
    const TEXTO_B = "Texto ficticio del segundo CV.";
    const { promesa: promesaA, resolver: resolverA } = aplazar<Response>();
    const { promesa: promesaB, resolver: resolverB } = aplazar<Response>();
    fetchSimulado.mockImplementationOnce(() => promesaA).mockImplementationOnce(() => promesaB);
    const { container } = render(<FlujoAnalisis />);
    const input = inputArchivo(container);
    const archivoA = new File(["a"], "cv-a.pdf", { type: "application/pdf" });
    const archivoB = new File(["b"], "cv-b.pdf", { type: "application/pdf" });

    seleccionarArchivo(input, archivoA);
    seleccionarArchivo(input, archivoB);

    // Se piden ambas extracciones, en orden de selección.
    expect(fetchSimulado).toHaveBeenCalledTimes(2);
    expect((fetchSimulado.mock.calls[0]?.[1] as RequestInit).body).toBe(archivoA);
    expect((fetchSimulado.mock.calls[1]?.[1] as RequestInit).body).toBe(archivoB);

    // B resuelve primero y se aplica.
    await act(async () => {
      resolverB(respuestaExtraccion(TEXTO_B));
    });
    expect((screen.getByLabelText("Texto extraído de tu CV") as HTMLTextAreaElement).value).toBe(
      TEXTO_B,
    );

    // A resuelve después y se descarta completo: no pisa a la selección vigente.
    await act(async () => {
      resolverA(respuestaExtraccion(TEXTO_A));
    });
    expect((screen.getByLabelText("Texto extraído de tu CV") as HTMLTextAreaElement).value).toBe(
      TEXTO_B,
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("una extracción fallida no conserva el texto de la selección anterior", async () => {
    const user = userEvent.setup();
    const TEXTO_A = "Texto ficticio del primer CV.";
    fetchSimulado
      .mockImplementationOnce(() => Promise.resolve(respuestaExtraccion(TEXTO_A)))
      .mockImplementationOnce(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({ error: { code: "documento_invalido", message: "x" } }),
            { status: 422 },
          ),
        ),
      );
    const { container } = render(<FlujoAnalisis />);
    const input = inputArchivo(container);
    const archivoA = new File(["a"], "cv-a.pdf", { type: "application/pdf" });
    const archivoB = new File(["b"], "cv-b.pdf", { type: "application/pdf" });

    seleccionarArchivo(input, archivoA);
    expect((await screen.findByLabelText("Texto extraído de tu CV") as HTMLTextAreaElement).value).toBe(
      TEXTO_A,
    );

    seleccionarArchivo(input, archivoB);
    // Al elegir B, el texto de A se descarta de inmediato: si B falla, no queda
    // texto huérfano de otro documento.
    await waitFor(() => {
      expect(screen.queryByLabelText("Texto extraído de tu CV")).toBeNull();
    });
    expect((await screen.findByRole("alert")).textContent).toBe(
      "No se pudo leer el documento: puede estar dañado, comprimir demasiado contenido o no ser un Word real. Prueba con otro archivo o pega el texto.",
    );

    // Sin CV, el análisis queda deshabilitado aunque haya vacante.
    await user.type(screen.getByLabelText("Descripción de la vacante"), VACANTE_PRUEBA);
    expect(botonAnalizar().disabled).toBe(true);
    expect(fetchSimulado).toHaveBeenCalledTimes(2);
  });

  it("quitar el archivo durante la extracción descarta su resultado tardío", async () => {
    const user = userEvent.setup();
    const { promesa, resolver } = aplazar<Response>();
    fetchSimulado.mockImplementationOnce(() => promesa);
    const { container } = render(<FlujoAnalisis />);

    seleccionarArchivo(inputArchivo(container), ARCHIVO_PDF);
    expect(screen.getByText(/Extrayendo el texto del archivo/i)).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Quitar el archivo cv-ficticio.pdf" }));

    await act(async () => {
      resolver(respuestaExtraccion(TEXTO_EXTRAIDO));
    });
    // La respuesta tardía no revive el texto ni el editor, y no hay error.
    expect(screen.queryByLabelText("Texto extraído de tu CV")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
  });

  it("quitar el archivo descarta también su texto extraído", async () => {
    const user = userEvent.setup();
    fetchSimulado.mockImplementationOnce(() => Promise.resolve(respuestaExtraccion(TEXTO_EXTRAIDO)));
    const { container } = render(<FlujoAnalisis />);

    seleccionarArchivo(inputArchivo(container), ARCHIVO_PDF);
    await screen.findByLabelText("Texto extraído de tu CV");

    await user.click(screen.getByRole("button", { name: "Quitar el archivo cv-ficticio.pdf" }));

    expect(screen.getByRole("button", { name: "Elegir archivo" })).toBeTruthy();
    expect(screen.queryByLabelText("Texto extraído de tu CV")).toBeNull();
    await user.type(screen.getByLabelText("Descripción de la vacante"), VACANTE_PRUEBA);
    expect(botonAnalizar().disabled).toBe(true);
  });

  it("editar el texto durante una extracción en vuelo cancela la extracción", async () => {
    const user = userEvent.setup();
    const { promesa, resolver } = aplazar<Response>();
    fetchSimulado.mockImplementationOnce(() => promesa);
    const { container } = render(<FlujoAnalisis />);

    seleccionarArchivo(inputArchivo(container), ARCHIVO_PDF);
    expect(screen.getByText(/Extrayendo el texto del archivo/i)).toBeTruthy();

    // El usuario cambia a «Pegar texto» y pega su CV mientras el servidor extrae.
    await user.click(screen.getByRole("tab", { name: "Pegar texto" }));
    fireEvent.change(screen.getByLabelText("Texto de tu CV"), { target: { value: CV_BREVE } });

    // La respuesta tardía de la extracción no pisa lo pegado por el usuario.
    await act(async () => {
      resolver(respuestaExtraccion(TEXTO_EXTRAIDO));
    });
    expect((screen.getByLabelText("Texto de tu CV") as HTMLTextAreaElement).value).toBe(CV_BREVE);
    expect(screen.queryByLabelText("Texto extraído de tu CV")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();

    // La pestaña de archivo refleja la cancelación y permite elegir otro.
    await user.click(screen.getByRole("tab", { name: "Subir archivo" }));
    expect(screen.getByText(/La extracción se canceló al editar el texto/i)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Sustituir archivo" }) as HTMLButtonElement).disabled).toBe(
      false,
    );

    // Y el análisis queda habilitado con lo pegado.
    await user.type(screen.getByLabelText("Descripción de la vacante"), VACANTE_PRUEBA);
    expect(botonAnalizar().disabled).toBe(false);
  });

  it("muestra el aviso de recorte mientras el texto esté truncado, también en «Pegar texto»", async () => {
    const user = userEvent.setup();
    const textoTruncado = "t".repeat(LIMITE_CV);
    fetchSimulado.mockImplementationOnce(() =>
      Promise.resolve(respuestaExtraccion(textoTruncado, true, LIMITE_CV + 15_000)),
    );
    const { container } = render(<FlujoAnalisis />);

    seleccionarArchivo(inputArchivo(container), ARCHIVO_PDF);

    const editor = await screen.findByLabelText("Texto extraído de tu CV");
    expect((editor as HTMLTextAreaElement).value).toBe(textoTruncado);
    // El aviso es explícito: cuánto tenía el documento y que falta contenido
    // del final. Ambas pestañas lo muestran (el texto compartido sigue
    // viniendo de una extracción recortada).
    const avisos = screen.getAllByText(/solo se extrajeron los primeros 30\.000/i);
    expect(avisos.length).toBeGreaterThan(0);
    for (const aviso of avisos) {
      expect(aviso.textContent).toContain("45.000");
    }

    // Sigue visible al cambiar a «Pegar texto», donde puede pegarse el texto
    // que el usuario prefiera analizar (dentro del límite).
    await user.click(screen.getByRole("tab", { name: "Pegar texto" }));
    expect(screen.getAllByText(/solo se extrajeron los primeros 30\.000/i).length).toBeGreaterThan(0);
    expect((screen.getByLabelText("Texto de tu CV") as HTMLTextAreaElement).value).toBe(
      textoTruncado,
    );

    // El texto al límite sigue siendo válido para el análisis.
    await user.type(screen.getByLabelText("Descripción de la vacante"), VACANTE_PRUEBA);
    expect(botonAnalizar().disabled).toBe(false);
  });

  it("durante el análisis quedan bloqueados también los controles del archivo", async () => {
    const user = userEvent.setup();
    const { promesa, resolver } = aplazar<Response>();
    fetchSimulado
      .mockImplementationOnce(() => Promise.resolve(respuestaExtraccion(TEXTO_EXTRAIDO)))
      .mockImplementationOnce(() => promesa);
    const { container } = render(<FlujoAnalisis />);

    seleccionarArchivo(inputArchivo(container), ARCHIVO_PDF);
    await screen.findByLabelText("Texto extraído de tu CV");
    await user.type(screen.getByLabelText("Descripción de la vacante"), VACANTE_PRUEBA);
    await user.click(botonAnalizar());

    // El archivo y su texto no pueden cambiar mientras se analiza.
    expect(
      (screen.getByRole("button", { name: "Quitar el archivo cv-ficticio.pdf" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: "Sustituir archivo" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect((screen.getByLabelText("Texto extraído de tu CV") as HTMLTextAreaElement).disabled).toBe(
      true,
    );

    await act(async () => {
      resolver(respuestaValida());
    });
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { level: 1, name: "Resultados del análisis" }),
      ).toBeTruthy();
    });
  });
});

describe("FlujoAnalisis — análisis real", () => {
  it("envía la entrada y muestra los resultados reales, sin indicador de demo", async () => {
    const user = userEvent.setup();
    fetchSimulado.mockImplementation(() => Promise.resolve(respuestaValida()));
    render(<FlujoAnalisis />);

    await rellenarEntrada(user);
    await user.click(botonAnalizar());

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { level: 1, name: "Resultados del análisis" }),
      ).toBeTruthy();
    });
    // La solicitud lleva exactamente el texto introducido, nada más.
    const [, init] = fetchSimulado.mock.calls[0] ?? [];
    const opciones = init as RequestInit;
    expect(JSON.parse(String(opciones.body))).toEqual({
      cvTexto: CV_FICTICIO,
      vacanteTexto: VACANTE_PRUEBA,
    });
    // Resultados reales: nunca el banner de datos ficticios.
    expect(screen.queryByText(/datos ficticios/i)).toBeNull();
    // La nueva vista se anuncia: el foco pasa al encabezado de resultados.
    expect(document.activeElement?.textContent).toContain("Resultados del análisis");
    // Contenido del resultado verificado y el CV analizado, del usuario.
    expect(screen.getByText("Experiencia con Node.js")).toBeTruthy();
    expect(screen.getByText("Lideré y gestioné un equipo de 4 personas.")).toBeTruthy();
    expect(screen.getByText("Ver el texto completo del CV analizado")).toBeTruthy();
  });

  it("«Volver a la entrada» conserva la sesión y permite analizar de nuevo", async () => {
    const user = userEvent.setup();
    fetchSimulado.mockImplementation(() => Promise.resolve(respuestaValida()));
    render(<FlujoAnalisis />);

    await rellenarEntrada(user);
    await user.click(botonAnalizar());
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { level: 1, name: "Resultados del análisis" }),
      ).toBeTruthy();
    });

    await user.click(screen.getByRole("button", { name: "Volver a la entrada" }));

    // Sin resultados a la vista y con la sesión intacta, incluida la modalidad.
    expect(screen.queryByRole("heading", { level: 1, name: "Resultados del análisis" })).toBeNull();
    expect((screen.getByLabelText("Texto de tu CV") as HTMLTextAreaElement).value).toBe(CV_FICTICIO);
    expect((screen.getByLabelText("Descripción de la vacante") as HTMLTextAreaElement).value).toBe(
      VACANTE_PRUEBA,
    );
    expect(botonAnalizar().disabled).toBe(false);
    // El regreso también se anuncia: el foco pasa al encabezado de la entrada.
    expect(document.activeElement?.textContent).toContain("Tu CV, afinado");

    // Se puede analizar de nuevo sin volver a escribir nada.
    await user.click(botonAnalizar());
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { level: 1, name: "Resultados del análisis" }),
      ).toBeTruthy();
    });
    expect(fetchSimulado).toHaveBeenCalledTimes(2);
  });

  it("muestra el estado de carga y bloquea ediciones, pestañas y reenvíos", async () => {
    const user = userEvent.setup();
    const { promesa, resolver } = aplazar<Response>();
    fetchSimulado.mockReturnValue(promesa);
    render(<FlujoAnalisis />);

    await rellenarEntrada(user);
    await user.click(botonAnalizar());

    // Estado de carga visible y botón bloqueado.
    const botonCargando = screen.getByRole("button", { name: /Analizando/ }) as HTMLButtonElement;
    expect(botonCargando.disabled).toBe(true);
    // Mientras se procesa, los datos enviados no pueden cambiar.
    expect((screen.getByLabelText("Texto de tu CV") as HTMLTextAreaElement).disabled).toBe(true);
    expect(
      (screen.getByLabelText("Descripción de la vacante") as HTMLTextAreaElement).disabled,
    ).toBe(true);
    for (const pestana of screen.getAllByRole("tab")) {
      expect((pestana as HTMLButtonElement).disabled).toBe(true);
    }

    // Un clic extra durante la carga no envía nada nuevo.
    await user.click(botonCargando);
    expect(fetchSimulado).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolver(respuestaValida());
    });
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { level: 1, name: "Resultados del análisis" }),
      ).toBeTruthy();
    });
    expect(fetchSimulado).toHaveBeenCalledTimes(1);
  });
});

describe("FlujoAnalisis — persistencia de la revisión", () => {
  it("conserva la revisión al volver a la entrada y continuarla después", async () => {
    const user = userEvent.setup();
    fetchSimulado.mockImplementation(() => Promise.resolve(respuestaValida()));
    render(<FlujoAnalisis />);

    await rellenarEntrada(user);
    await user.click(botonAnalizar());
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { level: 1, name: "Resultados del análisis" }),
      ).toBeTruthy();
    });

    // La única sugerencia del resultado ficticio no tiene advertencias: se
    // acepta con un clic directo.
    await user.click(screen.getByRole("button", { name: "Aceptar" }));
    expect(screen.getByText("Aceptada")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Volver a la entrada" }));

    // La entrada conserva la sesión y ofrece retomar la revisión guardada.
    expect((screen.getByLabelText("Texto de tu CV") as HTMLTextAreaElement).value).toBe(CV_FICTICIO);
    expect(screen.getByRole("button", { name: "Continuar revisión" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Continuar revisión" }));

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { level: 1, name: "Resultados del análisis" }),
      ).toBeTruthy();
    });
    // La decisión sobrevivió al viaje y el foco volvió a anunciarse.
    expect(screen.getByText("Aceptada")).toBeTruthy();
    expect(document.activeElement?.textContent).toContain("Resultados del análisis");
  });

  it("un análisis nuevo reinicia la revisión", async () => {
    const user = userEvent.setup();
    fetchSimulado.mockImplementation(() => Promise.resolve(respuestaValida()));
    render(<FlujoAnalisis />);

    await rellenarEntrada(user);
    await user.click(botonAnalizar());
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { level: 1, name: "Resultados del análisis" }),
      ).toBeTruthy();
    });
    await user.click(screen.getByRole("button", { name: "Aceptar" }));

    await user.click(screen.getByRole("button", { name: "Volver a la entrada" }));
    await user.click(botonAnalizar());
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { level: 1, name: "Resultados del análisis" }),
      ).toBeTruthy();
    });

    // La revisión partió de cero con el resultado nuevo.
    expect(screen.getByText("Pendiente")).toBeTruthy();
    expect(screen.queryByText("Aceptada")).toBeNull();
  });

  it("un análisis fallido conserva el resultado y la revisión anteriores", async () => {
    const user = userEvent.setup();
    fetchSimulado
      .mockImplementationOnce(() => Promise.resolve(respuestaValida()))
      .mockImplementationOnce(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({ error: { code: "limite_tasa", message: "texto interno que no debe mostrarse" } }),
            { status: 429 },
          ),
        ),
      );
    render(<FlujoAnalisis />);

    await rellenarEntrada(user);
    await user.click(botonAnalizar());
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { level: 1, name: "Resultados del análisis" }),
      ).toBeTruthy();
    });
    await user.click(screen.getByRole("button", { name: "Aceptar" }));

    await user.click(screen.getByRole("button", { name: "Volver a la entrada" }));

    // El reintento falla: mensaje fijo y sin perder nada de lo anterior.
    await user.click(botonAnalizar());
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Has realizado demasiadas solicitudes. Espera unos minutos e inténtalo de nuevo.",
    );
    expect(
      screen.queryByRole("heading", { level: 1, name: "Resultados del análisis" }),
    ).toBeNull();

    // La revisión anterior sigue ahí para continuarla.
    await user.click(screen.getByRole("button", { name: "Continuar revisión" }));
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { level: 1, name: "Resultados del análisis" }),
      ).toBeTruthy();
    });
    expect(screen.getByText("Aceptada")).toBeTruthy();
  });

  it("reescribir la propuesta original del analyzer retira la edición", async () => {
    const user = userEvent.setup();
    fetchSimulado.mockImplementation(() => Promise.resolve(respuestaValida()));
    render(<FlujoAnalisis />);

    await rellenarEntrada(user);
    await user.click(botonAnalizar());
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { level: 1, name: "Resultados del análisis" }),
      ).toBeTruthy();
    });

    // Edita la propuesta: aparece la marca de editada.
    await user.click(screen.getByRole("button", { name: "Editar" }));
    fireEvent.change(screen.getByLabelText("Editar la propuesta de la sugerencia 1"), {
      target: { value: "Cambio ficticio de la propuesta." },
    });
    await user.click(screen.getByRole("button", { name: "Guardar" }));
    expect(screen.getByText(/Editada por ti/)).toBeTruthy();

    // Vuelve a escribir, tal cual, la propuesta original del analyzer.
    await user.click(screen.getByRole("button", { name: "Editar" }));
    fireEvent.change(screen.getByLabelText("Editar la propuesta de la sugerencia 1"), {
      target: { value: RESULTADO_PRUEBA.suggestions[0].proposal },
    });
    await user.click(screen.getByRole("button", { name: "Guardar" }));

    // La edición se retira: sin marca y con la propuesta verificada visible.
    expect(screen.queryByText(/Editada por ti/)).toBeNull();
    expect(screen.getByText(RESULTADO_PRUEBA.suggestions[0].proposal)).toBeTruthy();
  });
});

describe("FlujoAnalisis — errores sin perder el contenido", () => {
  it("429 de límite de tasa: mensaje fijo y contenido intacto", async () => {
    const user = userEvent.setup();
    responderError("limite_tasa", 429);
    render(<FlujoAnalisis />);

    await rellenarEntrada(user);
    await user.click(botonAnalizar());

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Has realizado demasiadas solicitudes. Espera unos minutos e inténtalo de nuevo.",
    );
    expect(screen.queryByText(/texto interno/)).toBeNull();
    // El contenido introducido sigue ahí y se puede reintentar.
    expect((screen.getByLabelText("Texto de tu CV") as HTMLTextAreaElement).value).toBe(CV_FICTICIO);
    expect((screen.getByLabelText("Descripción de la vacante") as HTMLTextAreaElement).value).toBe(
      VACANTE_PRUEBA,
    );
    expect(botonAnalizar().disabled).toBe(false);
  });

  it("504 de timeout: mensaje fijo del cliente", async () => {
    const user = userEvent.setup();
    responderError("timeout", 504);
    render(<FlujoAnalisis />);

    await rellenarEntrada(user);
    await user.click(botonAnalizar());

    expect((await screen.findByRole("alert")).textContent).toBe(
      "El análisis superó el tiempo límite. Inténtalo de nuevo.",
    );
  });

  it("502 del proveedor: mensaje fijo del cliente", async () => {
    const user = userEvent.setup();
    responderError("proveedor", 502);
    render(<FlujoAnalisis />);

    await rellenarEntrada(user);
    await user.click(botonAnalizar());

    expect((await screen.findByRole("alert")).textContent).toBe(
      "El proveedor de IA no pudo completar el análisis. Inténtalo de nuevo.",
    );
  });

  it("fallo de red: mensaje fijo de conexión y contenido intacto", async () => {
    const user = userEvent.setup();
    fetchSimulado.mockRejectedValue(new TypeError("fallo ficticio de red"));
    render(<FlujoAnalisis />);

    await rellenarEntrada(user);
    await user.click(botonAnalizar());

    expect((await screen.findByRole("alert")).textContent).toBe(
      "No se pudo conectar con el servidor. Comprueba tu conexión e inténtalo de nuevo.",
    );
    expect((screen.getByLabelText("Texto de tu CV") as HTMLTextAreaElement).value).toBe(CV_FICTICIO);
    expect(
      screen.queryByRole("heading", { level: 1, name: "Resultados del análisis" }),
    ).toBeNull();
  });

  it("respuesta inesperada del servidor: mensaje fijo, sin resultados", async () => {
    const user = userEvent.setup();
    fetchSimulado.mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200 })),
    );
    render(<FlujoAnalisis />);

    await rellenarEntrada(user);
    await user.click(botonAnalizar());

    expect((await screen.findByRole("alert")).textContent).toBe(
      "El servidor devolvió una respuesta inesperada. Inténtalo de nuevo.",
    );
    expect(
      screen.queryByRole("heading", { level: 1, name: "Resultados del análisis" }),
    ).toBeNull();
  });

  it("editar tras un fallo limpia el mensaje de error", async () => {
    const user = userEvent.setup();
    responderError("limite_tasa", 429);
    render(<FlujoAnalisis />);

    await rellenarEntrada(user);
    await user.click(botonAnalizar());
    await screen.findByRole("alert");

    await user.type(screen.getByLabelText("Texto de tu CV"), " Y algo más.");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("PaginaResultados — demo frente a resultados reales", () => {
  it("la demo muestra el indicador de datos ficticios y vuelve al inicio", () => {
    render(<PaginaResultados />);

    expect(screen.getByText(/Demostración con datos ficticios/)).toBeTruthy();
    const volver = screen.getByRole("link", { name: "Volver al inicio" });
    expect(volver.getAttribute("href")).toBe("/");
    expect(screen.queryByRole("button", { name: "Volver a la entrada" })).toBeNull();
  });

  it("la demo conserva sus cinco sugerencias verificadas", () => {
    // `RESULTADO_FICTICIO` se genera con `verificarAnalisis`: si el verificador
    // descartara sugerencias legítimas, la demo se quedaría sin tarjetas.
    expect(RESULTADO_FICTICIO.suggestions).toHaveLength(5);
  });

  it("la demo aloja su propio estado de revisión", async () => {
    const user = userEvent.setup();
    render(<PaginaResultados />);

    // La primera sugerencia de la demo no tiene advertencias: se acepta con
    // un clic y el badge refleja la decisión dentro de la propia página.
    const aceptar = screen.getAllByRole("button", { name: "Aceptar" })[0] as HTMLButtonElement;
    expect(aceptar.disabled).toBe(false);
    await user.click(aceptar);
    expect(screen.getByText("Aceptada")).toBeTruthy();
  });

  it("el flujo real nunca muestra el indicador de datos ficticios", async () => {
    const user = userEvent.setup();
    fetchSimulado.mockImplementation(() => Promise.resolve(respuestaValida()));
    render(<FlujoAnalisis />);

    await rellenarEntrada(user);
    await user.click(botonAnalizar());
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { level: 1, name: "Resultados del análisis" }),
      ).toBeTruthy();
    });

    expect(screen.queryByText(/Demostración con datos ficticios/)).toBeNull();
    expect(screen.getByRole("button", { name: "Volver a la entrada" })).toBeTruthy();
  });
});
