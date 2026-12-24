import { describe, expect, it } from "vitest";
import { cifrasDe, contieneFrase } from "./evidencia";

const CV = "Desarrollé con JavaScript, TypeScript y Java. También C++, C# y .NET. Redis 6.";

describe("contieneFrase", () => {
  it("encuentra coincidencias por palabras completas", () => {
    expect(contieneFrase(CV, "JavaScript")).toBe(true);
    expect(contieneFrase(CV, "TypeScript")).toBe(true);
    expect(contieneFrase(CV, "Java")).toBe(true);
  });

  it("no confunde Java con JavaScript", () => {
    expect(contieneFrase("JavaScript y TypeScript", "Java")).toBe(false);
  });

  it("no confunde C con C++ ni con C#", () => {
    expect(contieneFrase("Programé en C++ y C#", "C")).toBe(false);
  });

  it("encuentra C++ y C# como palabras completas", () => {
    expect(contieneFrase(CV, "C++")).toBe(true);
    expect(contieneFrase(CV, "C#")).toBe(true);
  });

  it("encuentra .NET", () => {
    expect(contieneFrase(CV, ".NET")).toBe(true);
  });

  it("no extrae .NET de ASP.NET", () => {
    expect(contieneFrase("trabajo con ASP.NET", ".NET")).toBe(false);
  });

  it("coincide frases de varias palabras con normalización de mayúsculas y espacios", () => {
    expect(contieneFrase("Gestioné un EQUIPO de 4 personas", "equipo de 4 personas")).toBe(true);
  });

  it("rechaza coincidencias dentro de una palabra", () => {
    expect(contieneFrase("TypeScript", "Script")).toBe(false);
  });

  it("rechaza frases vacías", () => {
    expect(contieneFrase(CV, "   ")).toBe(false);
  });
});

describe("cifrasDe", () => {
  it("extrae enteras y decimales, no las pegadas a palabras", () => {
    expect(cifrasDe("Inglés B2 y un 40%. Versión 2.5")).toEqual(["40", "2.5"]);
  });

  it("no extrae cifras dentro de palabras", () => {
    expect(cifrasDe("IPv6 e inglés B2")).toEqual([]);
  });

  it("extrae cifras junto a puntuación", () => {
    expect(cifrasDe("con 100, y 99,9")).toEqual(["100", "99,9"]);
  });
});