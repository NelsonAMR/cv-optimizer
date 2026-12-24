import { describe, expect, it } from "vitest";
import { normalizarTexto } from "./normalizar";

describe("normalizarTexto", () => {
  it("aplica NFKC", () => {
    expect(normalizarTexto("ＪＡＶＡ ①")).toBe("java 1");
  });

  it("pasa a minúsculas y colapsa espacios y saltos de línea", () => {
    expect(normalizarTexto("  Hola\r\n\tMundo  ")).toBe("hola mundo");
  });

  it("convierte comillas tipográficas", () => {
    expect(normalizarTexto("“Gestión” y ‘Diseño’")).toBe(`"gestión" y 'diseño'`);
  });

  it("convierte viñetas a espacios", () => {
    expect(normalizarTexto("•Node.js\n•Docker")).toBe("node.js docker");
  });

  it("reúne palabras cortadas con guion al final de línea", () => {
    expect(normalizarTexto("Desarro-\nllo backend")).toBe("desarrollo backend");
    expect(normalizarTexto("Desarro‐\nllo backend")).toBe("desarrollo backend");
  });

  it("no reúne cuando el guion no está a final de línea", () => {
    expect(normalizarTexto("micro-servicios")).toBe("micro-servicios");
  });

  it("conserva los acentos", () => {
    expect(normalizarTexto("Gestión")).toBe("gestión");
  });
});