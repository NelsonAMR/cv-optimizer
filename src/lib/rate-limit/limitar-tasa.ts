/**
 * Limitador de tasa en memoria, por clave (la IP del cliente; véanse los Route
 * Handlers /api/analyze y /api/extract).
 *
 * Best-effort (constitution.md: simplicidad): el estado vive en el proceso, así
 * que NO ofrece límites globales entre instancias serverless ni sobrevive a
 * reinicios. Su función es proteger el coste de las llamadas al LLM ante uso
 * abusivo; no es un mecanismo de seguridad.
 */

export const MAXIMO_POR_DEFECTO = 10;
export const VENTANA_POR_DEFECTO_MS = 10 * 60 * 1_000;

/** Tope de entradas del mapa: al superarlo se limpian las expiradas y, si hace falta, se expulsan las más antiguas. */
const MAXIMO_ENTRADAS = 1_000;

export interface DecisionTasa {
  readonly permitido: boolean;
  /** Segundos hasta que la ventana se libere; 0 cuando se permite la solicitud. */
  readonly reintentarDespuesDe: number;
}

export interface LimitadorTasa {
  consultar(clave: string): DecisionTasa;
  /** Solo para pruebas: olvida todas las ventanas. */
  reiniciar(): void;
}

interface Ventana {
  readonly inicio: number;
  contador: number;
}

function esEnteroPositivo(valor: number): boolean {
  return Number.isInteger(valor) && valor > 0;
}

/** Lee una variable de entorno opcional; null si falta o no es un entero positivo. */
function enteroPositivoDeEntorno(nombre: string): number | null {
  const crudo = process.env[nombre];
  if (crudo === undefined || crudo.trim().length === 0) return null;
  const numero = Number(crudo);
  return esEnteroPositivo(numero) ? numero : null;
}

/**
 * Límites del endpoint: RATE_LIMIT_MAXIMO y RATE_LIMIT_VENTANA_MS. Un valor
 * ausente o inválido (no entero positivo) deja el predeterminado: un límite de
 * tasa mal configurado no debe tirar el endpoint.
 */
export function leerLimitesTasa(): { maximo: number; ventanaMs: number } {
  return {
    maximo: enteroPositivoDeEntorno("RATE_LIMIT_MAXIMO") ?? MAXIMO_POR_DEFECTO,
    ventanaMs: enteroPositivoDeEntorno("RATE_LIMIT_VENTANA_MS") ?? VENTANA_POR_DEFECTO_MS,
  };
}

/**
 * Ventana fija por clave: hasta `maximo` solicitudes por `ventanaMs`; al
 * expirar, la siguiente solicitud abre una ventana nueva. Simple y suficiente
 * para el MVP. Ráfaga posible en el borde de dos ventanas: conocida y aceptada.
 */
export function crearLimitadorTasa(limites: { maximo: number; ventanaMs: number }): LimitadorTasa {
  if (!esEnteroPositivo(limites.maximo) || !esEnteroPositivo(limites.ventanaMs)) {
    throw new RangeError("maximo y ventanaMs deben ser enteros positivos.");
  }
  const ventanas = new Map<string, Ventana>();

  function limpiar(ahora: number): void {
    // Primero las expiradas; si el mapa sigue lleno de ventanas activas (ráfaga
    // de claves nuevas), tope duro: se expulsan las más antiguas (orden de
    // inserción). Una clave expulsada abre una ventana nueva en su siguiente
    // solicitud; nunca se deniega servicio por memoria.
    for (const [clave, ventana] of ventanas) {
      if (ahora - ventana.inicio >= limites.ventanaMs) ventanas.delete(clave);
    }
    while (ventanas.size >= MAXIMO_ENTRADAS) {
      const masAntigua = ventanas.keys().next().value;
      if (masAntigua === undefined) break;
      ventanas.delete(masAntigua);
    }
  }

  return {
    consultar(clave: string): DecisionTasa {
      const ahora = Date.now();
      // El mapa crece con cada clave distinta (la IP puede ser falsa): al
      // superar el tope se limpia; la memoria queda acotada (tope duro).
      if (ventanas.size >= MAXIMO_ENTRADAS) limpiar(ahora);
      const ventana = ventanas.get(clave);
      if (ventana === undefined || ahora - ventana.inicio >= limites.ventanaMs) {
        ventanas.set(clave, { inicio: ahora, contador: 1 });
        return { permitido: true, reintentarDespuesDe: 0 };
      }
      if (ventana.contador < limites.maximo) {
        ventana.contador += 1;
        return { permitido: true, reintentarDespuesDe: 0 };
      }
      const restanteMs = Math.max(1, ventana.inicio + limites.ventanaMs - ahora);
      return { permitido: false, reintentarDespuesDe: Math.ceil(restanteMs / 1_000) };
    },
    reiniciar(): void {
      ventanas.clear();
    },
  };
}

/** Instancia de POST /api/analyze (best-effort, en memoria). */
export const limitadorTasa = crearLimitadorTasa(leerLimitesTasa());

/**
 * Instancia de POST /api/extract. Presupuesto separado del análisis con el
 * mismo mecanismo y la misma configuración (RATE_LIMIT_*): agotar la
 * extracción de archivos no debe bloquear el análisis, ni al revés.
 */
export const limitadorTasaDocumentos = crearLimitadorTasa(leerLimitesTasa());
