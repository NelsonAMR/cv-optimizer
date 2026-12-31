import { describe, expect, it } from "vitest";
import {
  CV_FICTICIO,
  LLM_EVIDENCIA_INVENTADA,
  LLM_NUMERO_NUEVO,
  LLM_PLACEHOLDER,
  LLM_PLACEHOLDER_GENERICO,
  LLM_VALIDA,
} from "./fixtures";
import type { RespuestaLlm } from "./schemas";
import type { SugerenciaVerificada } from "./schemas";
import { reverificarPropuesta, verificarAnalisis, type InformeVerificacion } from "./verificacion";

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
    // [X] y [X%] son placeholders; el contenido de [2021-2024] sí aparece en el CV.
    expect(resultado.suggestions.map((s) => s.hasPlaceholder)).toEqual([true, true, false]);
    expect(resultado.suggestions.map((s) => s.numberReview)).toEqual([false, false, false]);
  });

  it("marca cualquier corchete ausente del CV, no solo patrones conocidos", () => {
    const resultado = verificarAnalisis(LLM_PLACEHOLDER_GENERICO, CV_FICTICIO);
    expect(resultado.suggestions.map((s) => s.hasPlaceholder)).toEqual([true, true, true, false]);
  });

  it("no marca el corchete cuyo mismo texto sí aparece en el CV original", () => {
    const cv = `Dana Torres
Corail Software [2021-2024]
• Gestioné un equipo de 4 personas.`;
    const respuesta: RespuestaLlm = {
      requirements: [],
      suggestions: [
        {
          original: "Corail Software [2021-2024]",
          proposal: "Corail Software [2021-2024] — Backend",
          reason: "Añade el rol.",
          evidence: "Corail Software [2021-2024]",
        },
        {
          original: "Gestioné un equipo de 4 personas.",
          proposal: "Gestioné un equipo de [4] personas en [ciudad].",
          reason: "El usuario debe completar la ciudad.",
          evidence: "Gestioné un equipo de 4 personas.",
        },
      ],
    };
    const resultado = verificarAnalisis(respuesta, cv);
    // [2021-2024] está en el CV; [4] también (aunque con otro formato), [ciudad] no.
    expect(resultado.suggestions.map((s) => s.hasPlaceholder)).toEqual([false, true]);
  });

  it("descarta sugerencias sin cambio real tras normalizar y conserva las mejoras reales", () => {
    const respuesta: RespuestaLlm = {
      requirements: [],
      suggestions: [
        {
          // Texto idéntico: se descarta.
          original: "Gestioné un equipo de 4 personas.",
          proposal: "Gestioné un equipo de 4 personas.",
          reason: "Sin cambios.",
          evidence: "Gestioné un equipo de 4 personas.",
        },
        {
          // Diferencias de espacios: normalizado es idéntico, se descarta.
          original: "Desplegué servicios con Docker y Redis.",
          proposal: "Desplegué   servicios\tcon Docker y  Redis.",
          reason: "Solo espacios.",
          evidence: "Desplegué servicios con Docker y Redis.",
        },
        {
          // Diferencias de mayúsculas y minúsculas: se descarta.
          original: "Diseñé y mantuve servicios con Node.js y PostgreSQL.",
          proposal: "DISEÑÉ Y MANTUVE SERVICIOS CON NODE.JS Y POSTGRESQL.",
          reason: "Solo mayúsculas.",
          evidence: "Diseñé y mantuve servicios con Node.js y PostgreSQL.",
        },
        {
          // Mejora real: se conserva.
          original: "Gestioné un equipo de 4 personas.",
          proposal: "Gestioné y lideré un equipo de 4 personas.",
          reason: "La vacante valora liderar equipos.",
          evidence: "Gestioné un equipo de 4 personas.",
        },
      ],
    };
    const resultado = verificarAnalisis(respuesta, CV_FICTICIO);
    expect(resultado.suggestions).toHaveLength(1);
    expect(resultado.suggestions[0]?.proposal).toBe("Gestioné y lideré un equipo de 4 personas.");
    expect(resultado.suggestions[0]?.numberReview).toBe(false);
    expect(resultado.suggestions[0]?.hasPlaceholder).toBe(false);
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

describe("detección conservadora de matices eliminados (nuanceReview)", () => {
  it("conserva la sugerencia y la marca cuando la propuesta elimina «a veces»", () => {
    const cv = `Dana Torres
A veces desplegué con Docker.`;
    const respuesta: RespuestaLlm = {
      requirements: [],
      suggestions: [
        {
          original: "A veces desplegué con Docker.",
          proposal: "Desplegué servicios con Docker.",
          reason: "Concreta la responsabilidad.",
          evidence: "A veces desplegué con Docker.",
        },
      ],
    };
    const resultado = verificarAnalisis(respuesta, cv);
    expect(resultado.suggestions).toHaveLength(1);
    const sugerencia = resultado.suggestions[0];
    expect(sugerencia?.nuanceReview).toBe(true);
    expect(sugerencia?.numberReview).toBe(false);
    expect(sugerencia?.hasPlaceholder).toBe(false);
  });

  it("detecta matices en inglés (frecuencia y participación)", () => {
    const cv = "Dana Torres\nI occasionally wrote automated tests.";
    const respuesta: RespuestaLlm = {
      requirements: [],
      suggestions: [
        {
          original: "I occasionally wrote automated tests.",
          proposal: "I wrote automated tests.",
          reason: "Claridad.",
          evidence: "I occasionally wrote automated tests.",
        },
      ],
    };
    const resultado = verificarAnalisis(respuesta, cv);
    expect(resultado.suggestions).toHaveLength(1);
    expect(resultado.suggestions[0]?.nuanceReview).toBe(true);
  });

  it("marca la eliminación de un limitador de nivel de conocimiento", () => {
    const cv = "Dana Torres\nConocimientos básicos de Kubernetes.";
    const respuesta: RespuestaLlm = {
      requirements: [],
      suggestions: [
        {
          original: "Conocimientos básicos de Kubernetes.",
          proposal: "Experiencia avanzada con Kubernetes.",
          reason: "Fortalece la descripción.",
          evidence: "Conocimientos básicos de Kubernetes.",
        },
      ],
    };
    const resultado = verificarAnalisis(respuesta, cv);
    expect(resultado.suggestions).toHaveLength(1);
    expect(resultado.suggestions[0]?.nuanceReview).toBe(true);
  });

  it("no marca cuando la propuesta conserva las expresiones limitantes", () => {
    const cv = `Dana Torres
A veces desplegué con Docker.
Participé en varios proyectos de datos.`;
    const respuesta: RespuestaLlm = {
      requirements: [],
      suggestions: [
        {
          original: "A veces desplegué con Docker.",
          proposal: "A veces desplegué contenedores con Docker.",
          reason: "Claridad.",
          evidence: "A veces desplegué con Docker.",
        },
        {
          original: "Participé en varios proyectos de datos.",
          proposal: "Participé en varios proyectos de datos del equipo de backend.",
          reason: "Claridad.",
          evidence: "Participé en varios proyectos de datos.",
        },
      ],
    };
    const resultado = verificarAnalisis(respuesta, cv);
    expect(resultado.suggestions.map((s) => s.nuanceReview)).toEqual([false, false]);
  });

  it("no marca sugerencias cuyo original no tiene expresiones limitantes", () => {
    const respuesta: RespuestaLlm = {
      requirements: [],
      suggestions: [
        {
          original: "Desarrollé endpoints con Node.js y Express.",
          proposal: "Desarrollé endpoints REST con Node.js y Express.",
          reason: "Especificidad.",
          evidence: "Desarrollé endpoints con Node.js y Express.",
        },
      ],
    };
    const resultado = verificarAnalisis(respuesta, CV_FICTICIO);
    expect(resultado.suggestions[0]?.nuanceReview).toBe(false);
  });

  it("las marcas son independientes: un matiz y un placeholder pueden coexistir", () => {
    const cv = "Dana Torres\nA veces desplegué con Docker.";
    const respuesta: RespuestaLlm = {
      requirements: [],
      suggestions: [
        {
          original: "A veces desplegué con Docker.",
          proposal: "Desplegué el [X%] de los servicios con Docker.",
          reason: "Cuantifica con un dato que completa el usuario.",
          evidence: "A veces desplegué con Docker.",
        },
      ],
    };
    const resultado = verificarAnalisis(respuesta, cv);
    const sugerencia = resultado.suggestions[0];
    expect(sugerencia?.nuanceReview).toBe(true);
    expect(sugerencia?.hasPlaceholder).toBe(true);
    expect(sugerencia?.numberReview).toBe(false);
  });

  it("no relaja la verificación de evidencia aunque la propuesta elimine un matiz", () => {
    const cv = "Dana Torres\nA veces desplegué con Docker.";
    const respuesta: RespuestaLlm = {
      requirements: [],
      suggestions: [
        {
          original: "A veces desplegué con Docker.",
          proposal: "Desplegué servicios con Docker.",
          reason: "Claridad.",
          // Evidencia inventada: no está en el CV, así que se descarta igualmente.
          evidence: "Desplegué clústeres de Kubernetes en producción.",
        },
      ],
    };
    const resultado = verificarAnalisis(respuesta, cv);
    expect(resultado.suggestions).toHaveLength(0);
  });
});

describe("originales que unifican varias líneas del CV", () => {
  const cv = `Rafa Duarte
Desarrollador Backend

Colosal Systems (2024-2026)
• Usé Node.js y PostgreSQL.
• Desarrollé endpoints REST con Node.js.
• Escribí endpoints REST con Express.`;

  it("verifica un original compuesto por dos líneas contiguas", () => {
    const respuesta: RespuestaLlm = {
      requirements: [],
      suggestions: [
        {
          original: "Desarrollé endpoints REST con Node.js.\nEscribí endpoints REST con Express.",
          proposal: "Desarrollé endpoints REST con Node.js y Express.",
          reason: "Unifica responsabilidades repetidas en una sola línea.",
          evidence: "Desarrollé endpoints REST con Node.js.",
        },
      ],
    };
    const resultado = verificarAnalisis(respuesta, cv);
    expect(resultado.suggestions).toHaveLength(1);
    expect(resultado.suggestions[0]?.proposal).toBe("Desarrollé endpoints REST con Node.js y Express.");
  });

  it("conserva con advertencia un original de una sola línea cuando la propuesta absorbe la otra línea", () => {
    // Hallazgo del caso 6: la propuesta unifica dos líneas pero `original` cita solo una;
    // aceptarla dejaría la segunda línea en el CV y la duplicaría. Decisión del
    // usuario: no se descarta en silencio; la UI exige confirmación explícita.
    const respuesta: RespuestaLlm = {
      requirements: [],
      suggestions: [
        {
          original: "Desarrollé endpoints REST con Node.js.",
          proposal: "Desarrollé endpoints REST con Node.js y Express.",
          reason: "Unifica responsabilidades repetidas en una sola línea.",
          evidence: "Desarrollé endpoints REST con Node.js.",
        },
      ],
    };
    const resultado = verificarAnalisis(respuesta, cv);
    expect(resultado.suggestions).toHaveLength(1);
    const sugerencia = resultado.suggestions[0];
    expect(sugerencia).toBeDefined();
    if (sugerencia === undefined) return;
    // La advertencia que la UI recalcula y que bloquea la aceptación:
    expect(reverificarPropuesta(sugerencia, sugerencia.proposal, cv).absorbeLineaAjena).toBe(true);
  });

  it("descarta un original inexistente en el CV", () => {
    const respuesta: RespuestaLlm = {
      requirements: [],
      suggestions: [
        {
          original: "Desarrollé aplicaciones móviles con Swift.",
          proposal: "Desarrollé aplicaciones móviles con Swift y Kotlin.",
          reason: "Amplía el alcance.",
          evidence: "Desarrollé endpoints REST con Node.js.",
        },
      ],
    };
    const resultado = verificarAnalisis(respuesta, cv);
    expect(resultado.suggestions).toHaveLength(0);
  });

  it("las sugerencias válidas siguen verificándose igual que antes", () => {
    const respuesta: RespuestaLlm = {
      requirements: [],
      suggestions: [
        {
          // Mejora respaldada: añade contexto de empresa presente en el propio CV.
          original: "Usé Node.js y PostgreSQL.",
          proposal: "Usé Node.js y PostgreSQL en servicios backend.",
          reason: "Añade el contexto del puesto.",
          evidence: "Desarrollador Backend",
        },
      ],
    };
    const resultado = verificarAnalisis(respuesta, cv);
    expect(resultado.suggestions).toHaveLength(1);
    expect(resultado.suggestions[0]?.nuanceReview).toBe(false);
    expect(resultado.suggestions[0]?.hasPlaceholder).toBe(false);
    expect(resultado.suggestions[0]?.numberReview).toBe(false);
  });

  it("no descarta cuando el fragmento compartido con otra línea es corto", () => {
    const respuesta: RespuestaLlm = {
      requirements: [],
      suggestions: [
        {
          // «Corail» no está aquí: comparte «Node.js» (1 palabra) con las otras líneas.
          original: "Usé Node.js y PostgreSQL.",
          proposal: "Usé Node.js y PostgreSQL para la capa de datos.",
          reason: "Claridad.",
          evidence: "Usé Node.js y PostgreSQL.",
        },
      ],
    };
    const resultado = verificarAnalisis(respuesta, cv);
    expect(resultado.suggestions).toHaveLength(1);
  });
});

describe("líneas del CV con prefijo de lista (viñeta, guion, raya, numeración)", () => {
  /**
   * Reformulación legítima de la línea fuente: conserva su cola sustantiva y
   * solo cambia el prefijo de lista del CV. Sin el ajuste, la propia línea
   * fuente no se reconocía como cubierta por `original` y la sugerencia se
   * descartaba como si absorbiera una línea ajena.
   */
  function casoReformulacion(propio: string, vecino: string): { cv: string; respuesta: RespuestaLlm } {
    return {
      cv: `Nora Vela\n${propio} Escribí pruebas con Vitest y Jest.\n${vecino} Implementé APIs con Node.js y Express.`,
      respuesta: {
        requirements: [],
        suggestions: [
          {
            original: "Escribí pruebas con Vitest y Jest.",
            proposal: "Escribí pruebas automatizadas con Vitest y Jest.",
            reason: "Concreta el tipo de pruebas.",
            evidence: "Escribí pruebas con Vitest y Jest.",
          },
        ],
      },
    };
  }

  it("conserva la reformulación legítima de una línea con viñeta •", () => {
    const { cv, respuesta } = casoReformulacion("•", "•");
    const resultado = verificarAnalisis(respuesta, cv);
    expect(resultado.suggestions).toHaveLength(1);
    expect(resultado.suggestions[0]?.proposal).toBe("Escribí pruebas automatizadas con Vitest y Jest.");
  });

  it("conserva la reformulación legítima de una línea con guion -", () => {
    const { cv, respuesta } = casoReformulacion("-", "-");
    expect(verificarAnalisis(respuesta, cv).suggestions).toHaveLength(1);
  });

  it("conserva la reformulación legítima de una línea con raya –", () => {
    const { cv, respuesta } = casoReformulacion("–", "–");
    expect(verificarAnalisis(respuesta, cv).suggestions).toHaveLength(1);
  });

  it("conserva la reformulación legítima de una línea numerada", () => {
    const { cv, respuesta } = casoReformulacion("1.", "2.");
    expect(verificarAnalisis(respuesta, cv).suggestions).toHaveLength(1);
  });

  /** Como el caso 6, pero con prefijos de lista: la propuesta cita una línea y absorbe la vecina. */
  function casoAbsorcion(propio: string, vecino: string): { cv: string; respuesta: RespuestaLlm } {
    return {
      cv: `Nora Vela\n${propio} Desarrollé endpoints REST con Node.js.\n${vecino} Escribió endpoints REST con Express.`,
      respuesta: {
        requirements: [],
        suggestions: [
          {
            original: "Desarrollé endpoints REST con Node.js.",
            proposal: "Desarrollé endpoints REST con Node.js y Express.",
            reason: "Unifica responsabilidades repetidas en una sola línea.",
            evidence: "Desarrollé endpoints REST con Node.js.",
          },
        ],
      },
    };
  }

  it("conserva con viñeta • la propuesta que absorbe la línea vecina", () => {
    const { cv, respuesta } = casoAbsorcion("•", "•");
    expect(verificarAnalisis(respuesta, cv).suggestions).toHaveLength(1);
  });

  it("conserva con guion - la propuesta que absorbe la línea vecina", () => {
    const { cv, respuesta } = casoAbsorcion("-", "-");
    expect(verificarAnalisis(respuesta, cv).suggestions).toHaveLength(1);
  });

  it("conserva con raya – la propuesta que absorbe la línea vecina", () => {
    const { cv, respuesta } = casoAbsorcion("–", "–");
    expect(verificarAnalisis(respuesta, cv).suggestions).toHaveLength(1);
  });

  it("conserva con numeración la propuesta que absorbe la línea vecina", () => {
    const { cv, respuesta } = casoAbsorcion("1.", "2.");
    expect(verificarAnalisis(respuesta, cv).suggestions).toHaveLength(1);
  });

  it("un original de dos líneas contiguas con guiones sigue verificándose", () => {
    // `original` cita el bloque contiguo completo, incluido el guion interior de
    // la segunda línea: ambas líneas se reconocen como cubiertas y la
    // sugerencia sobrevive.
    const cv = `Rafa Duarte\n- Desarrollé endpoints REST con Node.js.\n- Escribió endpoints REST con Express.`;
    const respuesta: RespuestaLlm = {
      requirements: [],
      suggestions: [
        {
          original: "Desarrollé endpoints REST con Node.js.\n- Escribió endpoints REST con Express.",
          proposal: "Desarrollé y escribí endpoints REST con Node.js y Express.",
          reason: "Unifica responsabilidades repetidas en una sola línea.",
          evidence: "Desarrollé endpoints REST con Node.js.",
        },
      ],
    };
    const resultado = verificarAnalisis(respuesta, cv);
    expect(resultado.suggestions).toHaveLength(1);
  });

  /** Unificación de dos líneas contiguas citando el bloque sin los prefijos interiores del CV. */
  function casoUnificacionSinPrefijoInterior(
    propio: string,
    vecino: string,
  ): { cv: string; respuesta: RespuestaLlm } {
    return {
      cv: `Rafa Duarte\n${propio} Desarrollé endpoints REST con Node.js.\n${vecino} Escribió endpoints REST con Express.`,
      respuesta: {
        requirements: [],
        suggestions: [
          {
            // `original` une ambas líneas sin copiar el prefijo de lista interior.
            original: "Desarrollé endpoints REST con Node.js.\nEscribió endpoints REST con Express.",
            proposal: "Desarrollé y escribí endpoints REST con Node.js y Express.",
            reason: "Unifica responsabilidades repetidas en una sola línea.",
            evidence: "Desarrollé endpoints REST con Node.js.",
          },
        ],
      },
    };
  }

  it("conserva la unificación de líneas con guion aunque «original» omita el guion interior", () => {
    const { cv, respuesta } = casoUnificacionSinPrefijoInterior("-", "-");
    expect(verificarAnalisis(respuesta, cv).suggestions).toHaveLength(1);
  });

  it("conserva la unificación de líneas con raya aunque «original» omita la raya interior", () => {
    const { cv, respuesta } = casoUnificacionSinPrefijoInterior("–", "–");
    expect(verificarAnalisis(respuesta, cv).suggestions).toHaveLength(1);
  });

  it("conserva la unificación de líneas numeradas aunque «original» omita la numeración interior", () => {
    const { cv, respuesta } = casoUnificacionSinPrefijoInterior("1.", "2.");
    expect(verificarAnalisis(respuesta, cv).suggestions).toHaveLength(1);
  });

  it("descarta una unificación cuyo bloque no es contiguo en el CV", () => {
    // Entre las dos líneas citadas hay una tercera: el bloque «original» no
    // existe tal cual en el CV y la tolerancia a prefijos no lo crea.
    const cv = `Rafa Duarte\n- Desarrollé endpoints REST con Node.js.\n- Configuré CI con GitHub Actions.\n- Escribió endpoints REST con Express.`;
    const { respuesta } = casoUnificacionSinPrefijoInterior("-", "-");
    expect(verificarAnalisis(respuesta, cv).suggestions).toHaveLength(0);
  });
});

describe("reverificarPropuesta (ediciones del usuario)", () => {
  /** Sugerencia verificada base, coherente con CV_FICTICIO. */
  const sugerenciaBase: SugerenciaVerificada = {
    original: "Gestioné un equipo de 4 personas.",
    proposal: "Gestioné y lideré un equipo de 4 personas.",
    reason: "La vacante valora liderar equipos.",
    evidence: "Gestioné un equipo de 4 personas.",
    numberReview: false,
    hasPlaceholder: false,
    nuanceReview: false,
  };

  it("detecta una cifra nueva introducida al editar", () => {
    const advertencias = reverificarPropuesta(
      sugerenciaBase,
      "Gestioné un equipo de 12 personas.",
      CV_FICTICIO,
    );
    expect(advertencias.numberReview).toBe(true);
    expect(advertencias.hasPlaceholder).toBe(false);
    expect(advertencias.nuanceReview).toBe(false);
    expect(advertencias.absorbeLineaAjena).toBe(false);
  });

  it("detecta un placeholder introducido al editar", () => {
    const advertencias = reverificarPropuesta(
      sugerenciaBase,
      "Gestioné un equipo de [N] personas.",
      CV_FICTICIO,
    );
    expect(advertencias.hasPlaceholder).toBe(true);
  });

  it("no marca como placeholder un corchete cuyo contenido sí está en el CV", () => {
    const advertencias = reverificarPropuesta(
      sugerenciaBase,
      "Gestioné un equipo de 4 personas en Corail Software [2021-2024].",
      CV_FICTICIO,
    );
    expect(advertencias.hasPlaceholder).toBe(false);
  });

  it("detecta la eliminación de un matiz limitante al editar", () => {
    const sugerencia: SugerenciaVerificada = {
      ...sugerenciaBase,
      original: "A veces desplegué con Docker.",
      proposal: "A veces desplegué contenedores con Docker.",
      evidence: "Desplegué servicios con Docker y Redis.",
    };
    const advertencias = reverificarPropuesta(sugerencia, "Desplegué contenedores con Docker.", CV_FICTICIO);
    expect(advertencias.nuanceReview).toBe(true);
  });

  it("detecta que la edición absorbe una línea ajena del CV (advertencia, no bloqueo)", () => {
    // El CV tiene «Diseñé y mantuve servicios con Node.js y PostgreSQL.» en otra
    // línea; una edición que absorba ese fragmento duplicaría la línea al aceptar.
    const advertencias = reverificarPropuesta(
      sugerenciaBase,
      "Gestioné y lideré un equipo de 4 personas en servicios con Node.js y PostgreSQL.",
      CV_FICTICIO,
    );
    expect(advertencias.absorbeLineaAjena).toBe(true);
  });

  it("una edición sin advertencias las deja todas en false", () => {
    const advertencias = reverificarPropuesta(
      sugerenciaBase,
      "Gestioné y lideré un equipo de 4 personas en Corail Software.",
      CV_FICTICIO,
    );
    expect(advertencias).toEqual({
      numberReview: false,
      hasPlaceholder: false,
      nuanceReview: false,
      absorbeLineaAjena: false,
    });
  });
});

describe("informe de verificación (contadores enteros)", () => {
  /** Una sugerencia por desenlace: conservada y una por motivo de descarte. */
  const respuesta: RespuestaLlm = {
    requirements: [],
    suggestions: [
      {
        // Conservada: mejora respaldada por el CV.
        original: "Gestioné un equipo de 4 personas.",
        proposal: "Gestioné y lideré un equipo de 4 personas.",
        reason: "La vacante valora liderar equipos.",
        evidence: "Gestioné un equipo de 4 personas.",
      },
      {
        // original_no_en_cv: el texto original no está en el CV.
        original: "Trabajé en Google con Kubernetes.",
        proposal: "Trabajé en Google con Kubernetes y AWS.",
        reason: "La vacante pide cloud.",
        evidence: "Trabajé en Google con Kubernetes.",
      },
      {
        // evidencia_no_en_cv: el original sí está, la evidencia no.
        original: "Desplegué servicios con Docker y Redis.",
        proposal: "Desplegué servicios con Docker.",
        reason: "Claridad.",
        evidence: "Desplegué clústeres de Kubernetes en producción.",
      },
      {
        // sin_cambio: la propuesta es el mismo texto.
        original: "Diseñé y mantuve servicios con Node.js y PostgreSQL.",
        proposal: "Diseñé y mantuve servicios con Node.js y PostgreSQL.",
        reason: "Sin cambios.",
        evidence: "Diseñé y mantuve servicios con Node.js y PostgreSQL.",
      },
      {
        // absorben_linea: la propuesta absorbe otra línea del CV.
        original: "Desarrollé endpoints con Node.js y Express.",
        proposal:
          "Desarrollé endpoints con Node.js y Express y mantuve servicios con Node.js y PostgreSQL.",
        reason: "Unifica responsabilidades repetidas.",
        evidence: "Desarrollé endpoints con Node.js y Express.",
      },
    ],
  };

  it("cuenta generadas, conservadas y descartes por motivo, sin perder ninguna", () => {
    const informes: InformeVerificacion[] = [];
    const resultado = verificarAnalisis(respuesta, CV_FICTICIO, (informe) => informes.push(informe));
    expect(informes).toHaveLength(1);
    expect(informes[0]).toEqual({
      sugerenciasGeneradas: 5,
      sugerenciasConservadas: 2,
      descartadasOriginalNoEnCv: 1,
      descartadasEvidenciaNoEnCv: 1,
      descartadasSinCambio: 1,
      marcadasAbsorbenLinea: 1,
    });
    // Invariante: generadas = conservadas + descartes (la marcada ya está entre
    // las conservadas); nada se cuenta dos veces.
    expect(resultado.suggestions).toHaveLength(2);
  });

  it("un observador que lanza no altera el resultado", () => {
    const resultado = verificarAnalisis(LLM_VALIDA, CV_FICTICIO, () => {
      throw new Error("observador ficticio roto");
    });
    expect(resultado.suggestions).toHaveLength(1);
  });
});