import { describe, expect, it } from "vitest";
import type { AdvertenciasPropuesta } from "@/modules/analyzer/verificacion";
import {
  advertenciasPorConfirmar,
  crearEstadoRevision,
  reductorRevision,
  type EstadoSugerencia,
} from "./estado";

const SIN_ADVERTENCIAS: AdvertenciasPropuesta = {
  numberReview: false,
  hasPlaceholder: false,
  nuanceReview: false,
  absorbeLineaAjena: false,
};

function conAdvertencias(parcial: Partial<AdvertenciasPropuesta>): AdvertenciasPropuesta {
  return { ...SIN_ADVERTENCIAS, ...parcial };
}

function sugerencia(estado: { sugerencias: Record<number, EstadoSugerencia> }, indice = 0): EstadoSugerencia {
  const item = estado.sugerencias[indice];
  if (!item) throw new Error(`No hay sugerencia ${indice}`);
  return item;
}

describe("crearEstadoRevision", () => {
  it("crea todas las sugerencias pendientes y sin confirmaciones", () => {
    const estado = crearEstadoRevision(3);
    expect(estado.historial).toHaveLength(0);
    for (const item of Object.values(estado.sugerencias)) {
      expect(item.decision).toBe("pendiente");
      expect(item.propuestaEditada).toBe(null);
      expect(item.confirmaciones).toEqual({ numberReview: false, nuanceReview: false, absorbeLineaAjena: false });
    }
  });
});

describe("aceptar", () => {
  it("acepta una sugerencia sin advertencias", () => {
    let estado = crearEstadoRevision(1);
    estado = reductorRevision(estado, { tipo: "aceptar", indice: 0, advertencias: SIN_ADVERTENCIAS });
    expect(sugerencia(estado).decision).toBe("aceptada");
  });

  it("bloquea la aceptación mientras haya un placeholder sin resolver", () => {
    let estado = crearEstadoRevision(1);
    const advertencias = conAdvertencias({ hasPlaceholder: true });
    estado = reductorRevision(estado, { tipo: "aceptar", indice: 0, advertencias });
    expect(sugerencia(estado).decision).toBe("pendiente");
    expect(estado.historial).toHaveLength(0);
  });

  it("bloquea la aceptación si falta confirmar una advertencia activa", () => {
    let estado = crearEstadoRevision(1);
    const advertencias = conAdvertencias({ numberReview: true, nuanceReview: true });
    estado = reductorRevision(estado, { tipo: "aceptar", indice: 0, advertencias });
    expect(sugerencia(estado).decision).toBe("pendiente");
  });

  it("acepta tras confirmar cada advertencia activa", () => {
    let estado = crearEstadoRevision(1);
    const advertencias = conAdvertencias({ numberReview: true, nuanceReview: true });
    estado = reductorRevision(estado, { tipo: "confirmar", indice: 0, advertencia: "numberReview", valor: true });
    estado = reductorRevision(estado, { tipo: "confirmar", indice: 0, advertencia: "nuanceReview", valor: true });
    estado = reductorRevision(estado, { tipo: "aceptar", indice: 0, advertencias });
    expect(sugerencia(estado).decision).toBe("aceptada");
  });

  it("confirmar una advertencia no autoriza las demás", () => {
    let estado = crearEstadoRevision(1);
    const advertencias = conAdvertencias({ numberReview: true, absorbeLineaAjena: true });
    estado = reductorRevision(estado, { tipo: "confirmar", indice: 0, advertencia: "numberReview", valor: true });
    estado = reductorRevision(estado, { tipo: "aceptar", indice: 0, advertencias });
    expect(sugerencia(estado).decision).toBe("pendiente");
  });

  it("no apila historial si la acción no cambia nada", () => {
    let estado = crearEstadoRevision(1);
    estado = reductorRevision(estado, { tipo: "aceptar", indice: 0, advertencias: SIN_ADVERTENCIAS });
    estado = reductorRevision(estado, { tipo: "aceptar", indice: 0, advertencias: SIN_ADVERTENCIAS });
    expect(estado.historial).toHaveLength(1);
  });
});

describe("editar", () => {
  it("guarda el texto, invalida las confirmaciones y deja la sugerencia pendiente", () => {
    let estado = crearEstadoRevision(1);
    estado = reductorRevision(estado, { tipo: "confirmar", indice: 0, advertencia: "numberReview", valor: true });
    estado = reductorRevision(estado, { tipo: "editar", indice: 0, propuesta: "  Propuesta editada.  " });
    const item = sugerencia(estado);
    expect(item.propuestaEditada).toBe("Propuesta editada.");
    expect(item.decision).toBe("pendiente");
    expect(item.confirmaciones).toEqual({ numberReview: false, nuanceReview: false, absorbeLineaAjena: false });
  });

  it("editar no acepta: la aceptación sigue requiriendo la acción explícita", () => {
    let estado = crearEstadoRevision(1);
    estado = reductorRevision(estado, { tipo: "editar", indice: 0, propuesta: "Propuesta editada." });
    expect(sugerencia(estado).decision).toBe("pendiente");
  });

  it("ignora ediciones vacías y ediciones idénticas a la vigente", () => {
    let estado = crearEstadoRevision(1);
    estado = reductorRevision(estado, { tipo: "editar", indice: 0, propuesta: "   " });
    expect(sugerencia(estado).propuestaEditada).toBe(null);
    estado = reductorRevision(estado, { tipo: "editar", indice: 0, propuesta: "Propuesta." });
    estado = reductorRevision(estado, { tipo: "editar", indice: 0, propuesta: "Propuesta." });
    expect(estado.historial).toHaveLength(1);
  });

  it("tras editar, las confirmaciones deben pedirse de nuevo", () => {
    let estado = crearEstadoRevision(1);
    const advertencias = conAdvertencias({ numberReview: true });
    estado = reductorRevision(estado, { tipo: "confirmar", indice: 0, advertencia: "numberReview", valor: true });
    estado = reductorRevision(estado, { tipo: "editar", indice: 0, propuesta: "Otra propuesta." });
    expect(advertenciasPorConfirmar(sugerencia(estado), advertencias)).toEqual(["numberReview"]);
  });
});

describe("restaurar", () => {
  it("retira la propuesta editada, deja la sugerencia pendiente y limpia las confirmaciones", () => {
    let estado = crearEstadoRevision(1);
    estado = reductorRevision(estado, { tipo: "editar", indice: 0, propuesta: "Propuesta editada." });
    estado = reductorRevision(estado, { tipo: "confirmar", indice: 0, advertencia: "numberReview", valor: true });
    estado = reductorRevision(estado, { tipo: "restaurar", indice: 0 });
    expect(sugerencia(estado)).toEqual({
      decision: "pendiente",
      propuestaEditada: null,
      confirmaciones: { numberReview: false, nuanceReview: false, absorbeLineaAjena: false },
    });
  });

  it("es deshacible: recupera la propuesta editada y su estado previo", () => {
    let estado = crearEstadoRevision(1);
    estado = reductorRevision(estado, { tipo: "editar", indice: 0, propuesta: "Propuesta editada." });
    estado = reductorRevision(estado, { tipo: "restaurar", indice: 0 });
    estado = reductorRevision(estado, { tipo: "deshacer" });
    const item = sugerencia(estado);
    expect(item.propuestaEditada).toBe("Propuesta editada.");
    expect(item.decision).toBe("pendiente");
  });

  it("retira también la aceptación basada en una propuesta editada", () => {
    let estado = crearEstadoRevision(1);
    const advertencias = conAdvertencias({ numberReview: true });
    estado = reductorRevision(estado, { tipo: "editar", indice: 0, propuesta: "Propuesta editada." });
    estado = reductorRevision(estado, { tipo: "confirmar", indice: 0, advertencia: "numberReview", valor: true });
    estado = reductorRevision(estado, { tipo: "aceptar", indice: 0, advertencias });
    estado = reductorRevision(estado, { tipo: "restaurar", indice: 0 });
    expect(sugerencia(estado).decision).toBe("pendiente");
  });

  it("sin edición previa no cambia el estado ni apila historial", () => {
    let estado = crearEstadoRevision(1);
    estado = reductorRevision(estado, { tipo: "aceptar", indice: 0, advertencias: SIN_ADVERTENCIAS });
    estado = reductorRevision(estado, { tipo: "restaurar", indice: 0 });
    expect(sugerencia(estado).decision).toBe("aceptada");
    expect(estado.historial).toHaveLength(1);
  });

  it("es un no-op literal cuando no hay nada que restaurar", () => {
    const estado = crearEstadoRevision(1);
    expect(reductorRevision(estado, { tipo: "restaurar", indice: 0 })).toBe(estado);
  });
});

describe("reiniciar", () => {
  it("descarta la revisión completa y crea estado fresco con la nueva cantidad", () => {
    let estado = crearEstadoRevision(2);
    estado = reductorRevision(estado, { tipo: "aceptar", indice: 0, advertencias: SIN_ADVERTENCIAS });
    estado = reductorRevision(estado, { tipo: "editar", indice: 1, propuesta: "Propuesta editada." });
    estado = reductorRevision(estado, { tipo: "reiniciar", cantidad: 3 });
    expect(estado.historial).toHaveLength(0);
    expect(Object.keys(estado.sugerencias)).toHaveLength(3);
    for (const item of Object.values(estado.sugerencias)) {
      expect(item.decision).toBe("pendiente");
      expect(item.propuestaEditada).toBe(null);
      expect(item.confirmaciones).toEqual({ numberReview: false, nuanceReview: false, absorbeLineaAjena: false });
    }
  });

  it("deshacer tras reiniciar no cambia nada: el historial se descartó", () => {
    let estado = crearEstadoRevision(1);
    estado = reductorRevision(estado, { tipo: "aceptar", indice: 0, advertencias: SIN_ADVERTENCIAS });
    estado = reductorRevision(estado, { tipo: "reiniciar", cantidad: 1 });
    expect(reductorRevision(estado, { tipo: "deshacer" })).toBe(estado);
  });
});

describe("confirmar", () => {
  it("permite desmarcar una confirmación con la misma casilla", () => {
    let estado = crearEstadoRevision(1);
    const advertencias = conAdvertencias({ numberReview: true });
    estado = reductorRevision(estado, { tipo: "confirmar", indice: 0, advertencia: "numberReview", valor: true });
    estado = reductorRevision(estado, { tipo: "confirmar", indice: 0, advertencia: "numberReview", valor: false });
    expect(advertenciasPorConfirmar(sugerencia(estado), advertencias)).toEqual(["numberReview"]);
  });

  it("no apila historial si la casilla no cambia", () => {
    let estado = crearEstadoRevision(1);
    estado = reductorRevision(estado, { tipo: "confirmar", indice: 0, advertencia: "nuanceReview", valor: false });
    expect(estado.historial).toHaveLength(0);
  });
});

describe("deshacer", () => {
  it("restaura el estado inmediatamente anterior a la última acción", () => {
    let estado = crearEstadoRevision(1);
    estado = reductorRevision(estado, { tipo: "rechazar", indice: 0 });
    estado = reductorRevision(estado, { tipo: "aceptar", indice: 0, advertencias: SIN_ADVERTENCIAS });
    expect(sugerencia(estado).decision).toBe("aceptada");
    estado = reductorRevision(estado, { tipo: "deshacer" });
    expect(sugerencia(estado).decision).toBe("rechazada");
    estado = reductorRevision(estado, { tipo: "deshacer" });
    expect(sugerencia(estado).decision).toBe("pendiente");
  });

  it("deshacer una aceptación recupera la propuesta editada como pendiente", () => {
    let estado = crearEstadoRevision(1);
    const advertencias = conAdvertencias({ numberReview: true });
    estado = reductorRevision(estado, { tipo: "editar", indice: 0, propuesta: "Propuesta editada." });
    estado = reductorRevision(estado, { tipo: "confirmar", indice: 0, advertencia: "numberReview", valor: true });
    estado = reductorRevision(estado, { tipo: "aceptar", indice: 0, advertencias });
    expect(sugerencia(estado).decision).toBe("aceptada");
    estado = reductorRevision(estado, { tipo: "deshacer" });
    const item = sugerencia(estado);
    expect(item.decision).toBe("pendiente");
    expect(item.propuestaEditada).toBe("Propuesta editada.");
    expect(item.confirmaciones.numberReview).toBe(true);
  });

  it("deshacer una edición descarta la edición y sus confirmaciones", () => {
    let estado = crearEstadoRevision(1);
    estado = reductorRevision(estado, { tipo: "editar", indice: 0, propuesta: "Propuesta editada." });
    estado = reductorRevision(estado, { tipo: "deshacer" });
    const item = sugerencia(estado);
    expect(item.propuestaEditada).toBe(null);
    expect(item.decision).toBe("pendiente");
  });

  it("deshacer sin historial no cambia nada", () => {
    const estado = crearEstadoRevision(1);
    expect(reductorRevision(estado, { tipo: "deshacer" })).toBe(estado);
  });

  it("las acciones de sugerencias distintas se deshacen en orden", () => {
    let estado = crearEstadoRevision(2);
    estado = reductorRevision(estado, { tipo: "aceptar", indice: 0, advertencias: SIN_ADVERTENCIAS });
    estado = reductorRevision(estado, { tipo: "rechazar", indice: 1 });
    estado = reductorRevision(estado, { tipo: "deshacer" });
    expect(sugerencia(estado, 1).decision).toBe("pendiente");
    expect(sugerencia(estado, 0).decision).toBe("aceptada");
  });
});

describe("advertenciasPorConfirmar", () => {
  it("lista solo las advertencias activas sin confirmar", () => {
    const item: EstadoSugerencia = {
      decision: "pendiente",
      propuestaEditada: null,
      confirmaciones: { numberReview: true, nuanceReview: false, absorbeLineaAjena: false },
    };
    const advertencias = conAdvertencias({ numberReview: true, nuanceReview: true, absorbeLineaAjena: true });
    expect(advertenciasPorConfirmar(item, advertencias)).toEqual(["nuanceReview", "absorbeLineaAjena"]);
  });

  it("no lista advertencias inactivas aunque estén sin confirmar", () => {
    const item: EstadoSugerencia = {
      decision: "pendiente",
      propuestaEditada: null,
      confirmaciones: { numberReview: false, nuanceReview: false, absorbeLineaAjena: false },
    };
    expect(advertenciasPorConfirmar(item, conAdvertencias({ hasPlaceholder: true }))).toEqual([]);
  });
});
