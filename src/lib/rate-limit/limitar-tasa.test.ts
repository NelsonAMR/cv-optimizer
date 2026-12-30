import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAXIMO_POR_DEFECTO,
  VENTANA_POR_DEFECTO_MS,
  crearLimitadorTasa,
  leerLimitesTasa,
} from "./limitar-tasa.ts";

/**
 * Pruebas del limitador de tasa en memoria, con el reloj simulado (usa Date.now
 * para las ventanas). Sin llamadas de red y con IPs ficticias (constitution.md).
 */

const MAXIMO_PREVIO = process.env.RATE_LIMIT_MAXIMO;
const VENTANA_PREVIA = process.env.RATE_LIMIT_VENTANA_MS;

afterAll(() => {
  if (MAXIMO_PREVIO === undefined) delete process.env.RATE_LIMIT_MAXIMO;
  else process.env.RATE_LIMIT_MAXIMO = MAXIMO_PREVIO;
  if (VENTANA_PREVIA === undefined) delete process.env.RATE_LIMIT_VENTANA_MS;
  else process.env.RATE_LIMIT_VENTANA_MS = VENTANA_PREVIA;
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-01T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("crearLimitadorTasa", () => {
  it("permite hasta el máximo y deniega la siguiente con los segundos restantes", () => {
    const limitador = crearLimitadorTasa({ maximo: 3, ventanaMs: 60_000 });
    for (let i = 0; i < 3; i++) {
      expect(limitador.consultar("203.0.113.10")).toEqual({ permitido: true, reintentarDespuesDe: 0 });
    }
    expect(limitador.consultar("203.0.113.10")).toEqual({ permitido: false, reintentarDespuesDe: 60 });
  });

  it("cada clave tiene su propia ventana", () => {
    const limitador = crearLimitadorTasa({ maximo: 1, ventanaMs: 60_000 });
    expect(limitador.consultar("203.0.113.10").permitido).toBe(true);
    expect(limitador.consultar("203.0.113.10").permitido).toBe(false);
    expect(limitador.consultar("203.0.113.11").permitido).toBe(true);
  });

  it("la ventana se libera al expirar y el contador vuelve a empezar", () => {
    const limitador = crearLimitadorTasa({ maximo: 2, ventanaMs: 60_000 });
    limitador.consultar("ip");
    limitador.consultar("ip");
    expect(limitador.consultar("ip").permitido).toBe(false);
    vi.advanceTimersByTime(60_001);
    expect(limitador.consultar("ip")).toEqual({ permitido: true, reintentarDespuesDe: 0 });
    expect(limitador.consultar("ip").permitido).toBe(true);
    expect(limitador.consultar("ip").permitido).toBe(false);
  });

  it("reintentarDespuesDe refleja el tiempo restante de la ventana", () => {
    const limitador = crearLimitadorTasa({ maximo: 1, ventanaMs: 60_000 });
    limitador.consultar("ip");
    vi.advanceTimersByTime(30_000);
    expect(limitador.consultar("ip")).toEqual({ permitido: false, reintentarDespuesDe: 30 });
  });

  it("reiniciar olvida todas las ventanas", () => {
    const limitador = crearLimitadorTasa({ maximo: 1, ventanaMs: 60_000 });
    limitador.consultar("ip");
    expect(limitador.consultar("ip").permitido).toBe(false);
    limitador.reiniciar();
    expect(limitador.consultar("ip").permitido).toBe(true);
  });

  it("rechaza límites inválidos", () => {
    expect(() => crearLimitadorTasa({ maximo: 0, ventanaMs: 60_000 })).toThrow(RangeError);
    expect(() => crearLimitadorTasa({ maximo: 1.5, ventanaMs: 60_000 })).toThrow(RangeError);
    expect(() => crearLimitadorTasa({ maximo: 3, ventanaMs: 0 })).toThrow(RangeError);
    expect(() => crearLimitadorTasa({ maximo: 3, ventanaMs: -1 })).toThrow(RangeError);
  });

  it("limpia las ventanas expiradas cuando el mapa supera el tope", () => {
    const limitador = crearLimitadorTasa({ maximo: 1, ventanaMs: 1_000 });
    for (let i = 0; i < 1_001; i++) limitador.consultar(`clave-${i}`);
    vi.advanceTimersByTime(1_001);
    // Esta consulta dispara la limpieza: todas las ventanas previas expiraron.
    expect(limitador.consultar("clave-nueva").permitido).toBe(true);
    // Las claves limpiadas abren una ventana nueva en lugar de heredar el contador.
    expect(limitador.consultar("clave-0").permitido).toBe(true);
  });

  it("expulsa las claves más antiguas al llegar al tope: memoria acotada sin denegar servicio", () => {
    const limitador = crearLimitadorTasa({ maximo: 1, ventanaMs: 60_000 });
    // Ráfaga de claves nuevas dentro de la misma ventana: nada ha expirado.
    for (let i = 0; i < 1_001; i++) limitador.consultar(`clave-${i}`);
    // clave-0 fue expulsada como la más antigua: su siguiente solicitud abre
    // una ventana nueva (más cuota, nunca menos; best-effort aceptado).
    expect(limitador.consultar("clave-0").permitido).toBe(true);
    // Las claves recientes conservan su estado: clave-1000 ya agotó su máximo.
    expect(limitador.consultar("clave-1000").permitido).toBe(false);
  });
});

describe("leerLimitesTasa", () => {
  it("usa los predeterminados sin variables de entorno", () => {
    delete process.env.RATE_LIMIT_MAXIMO;
    delete process.env.RATE_LIMIT_VENTANA_MS;
    expect(leerLimitesTasa()).toEqual({ maximo: MAXIMO_POR_DEFECTO, ventanaMs: VENTANA_POR_DEFECTO_MS });
  });

  it("lee enteros positivos de las variables de entorno", () => {
    process.env.RATE_LIMIT_MAXIMO = "5";
    process.env.RATE_LIMIT_VENTANA_MS = "120000";
    expect(leerLimitesTasa()).toEqual({ maximo: 5, ventanaMs: 120_000 });
  });

  it("ignora valores que no son enteros positivos y deja el predeterminado", () => {
    for (const invalido of ["abc", "0", "-3", "2.5", ""]) {
      process.env.RATE_LIMIT_MAXIMO = invalido;
      process.env.RATE_LIMIT_VENTANA_MS = invalido;
      expect(leerLimitesTasa()).toEqual({ maximo: MAXIMO_POR_DEFECTO, ventanaMs: VENTANA_POR_DEFECTO_MS });
    }
  });
});
