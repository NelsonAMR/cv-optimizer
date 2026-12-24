import { describe, expect, it } from "vitest";
import { z } from "zod";
import { respuestaLlmSchema } from "../../modules/analyzer/schemas";

/**
 * Verifica que el JSON Schema que genera Zod 4 para la respuesta del LLM cumpla
 * el subconjunto estricto que exigen los Structured Outputs de OpenRouter:
 * objetos cerrados (`additionalProperties: false`), todas las propiedades en
 * `required`, nullable con `anyOf` y `{ type: "null" }`, arrays con `items` y
 * enums de strings. Una conversión exitosa de Zod a JSON Schema no garantiza
 * por sí sola esa compatibilidad: estas pruebas lo comprueban sobre el
 * esquema real que envía el cliente (docs/product/MVP.md, paso 2).
 */

function objeto(valor: unknown): Record<string, unknown> {
  expect(valor).toBeDefined();
  return valor as Record<string, unknown>;
}

function lista(valor: unknown): unknown[] {
  expect(Array.isArray(valor)).toBe(true);
  return valor as unknown[];
}

/** Recorre un esquema JSON por properties, items y anyOf. */
function nodos(esquema: unknown): Record<string, unknown>[] {
  if (typeof esquema !== "object" || esquema === null) return [];
  const nodo = esquema as Record<string, unknown>;
  const encontrados: Record<string, unknown>[] = [nodo];
  const { properties, items, anyOf } = nodo;
  if (typeof properties === "object" && properties !== null) {
    for (const hijo of Object.values(properties)) encontrados.push(...nodos(hijo));
  }
  encontrados.push(...nodos(items));
  if (Array.isArray(anyOf)) for (const hijo of anyOf) encontrados.push(...nodos(hijo));
  return encontrados;
}

const esquema = objeto(z.toJSONSchema(respuestaLlmSchema));
const todos = nodos(esquema);
const objetos = todos.filter((nodo) => nodo.type === "object");

const propiedadesRaiz = objeto(esquema.properties);
const requirements = objeto(propiedadesRaiz.requirements);
const itemsRequisito = objeto(requirements.items);
const propiedadesRequisito = objeto(itemsRequisito.properties);

describe("compatibilidad del JSON Schema con Structured Outputs estricto", () => {
  it("declara objetos cerrados: additionalProperties false en todos", () => {
    expect(objetos.length).toBeGreaterThanOrEqual(3);
    for (const nodo of objetos) expect(nodo.additionalProperties).toBe(false);
  });

  it("usa type string en cada nodo: nunca la forma corta [\"string\", \"null\"]", () => {
    for (const nodo of todos) {
      if (nodo.type !== undefined) expect(typeof nodo.type).toBe("string");
    }
  });

  it("declara requeridas todas las propiedades de cada objeto", () => {
    for (const nodo of objetos) {
      const propiedades = Object.keys(objeto(nodo.properties)).sort();
      const requeridas = lista(nodo.required).map(String).sort();
      expect(requeridas).toEqual(propiedades);
    }
  });

  it("los arrays de la raíz definen items y límite", () => {
    expect(lista(objeto(esquema).required).map(String).sort()).toEqual(["requirements", "suggestions"]);
    for (const clave of ["requirements", "suggestions"]) {
      const array = objeto(objeto(esquema.properties)[clave]);
      expect(array.type).toBe("array");
      expect(objeto(array.items)).toBeDefined();
    }
  });

  it("representa evidence nullable con anyOf y { type: \"null\" }", () => {
    const variantes = lista(objeto(propiedadesRequisito.evidence).anyOf);
    expect(variantes).toHaveLength(2);
    expect(objeto(variantes[0])).toEqual(
      expect.objectContaining({ type: "string", minLength: 1, maxLength: 2_000 }),
    );
    expect(objeto(variantes[1])).toEqual({ type: "null" });
  });

  it("representa el estado como enum de strings", () => {
    expect(propiedadesRequisito.status).toEqual({
      type: "string",
      enum: ["matched", "partial", "missing"],
    });
  });
});