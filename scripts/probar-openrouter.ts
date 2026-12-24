/**
 * Prueba puntual de OpenRouter con datos exclusivamente ficticios (paso 2 del MVP).
 * NO se ejecuta solo: ni en build, ni en pruebas, ni en tareas automatizadas.
 * Ejecutar manualmente y solo con autorización: `node scripts/probar-openrouter.ts`.
 *
 * - Lee `.env.local` a mano, sin dependencias; las variables ya definidas en el
 *   entorno tienen prioridad (mismo criterio que Next.js).
 * - Realiza exactamente una solicitud a /chat/completions.
 * - Usa las mismas restricciones que el cliente (`src/lib/ai/openrouter.ts`):
 *   enrutamiento con `zdr`, `data_collection: "deny"` y `require_parameters`,
 *   y Structured Outputs con `json_schema` en modo `strict`.
 * - Muestra modelo, proveedor, tokens y coste solo si la API los incluye.
 * - Nunca imprime el prompt ni el contenido de la respuesta (constitution.md).
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { URL_CHAT_COMPLETIONS, solicitarLlm } from "../src/lib/ai/openrouter.ts";
import type { EsquemaJson } from "../src/lib/ai/openrouter.ts";
import { ENTRADA_FICTICIA } from "../src/modules/analyzer/fixtures.ts";
import { construirPrompt } from "../src/modules/analyzer/prompt.ts";
import { respuestaLlmSchema } from "../src/modules/analyzer/schemas.ts";

/** Lee un .env simple (clave=valor por línea, # comentarios, comillas opcionales). */
function leerEnv(ruta: string): Map<string, string> {
  const variables = new Map<string, string>();
  for (const linea of readFileSync(ruta, "utf8").split(/\r?\n/)) {
    const limpia = linea.trim();
    if (limpia.length === 0 || limpia.startsWith("#")) continue;
    const separador = limpia.indexOf("=");
    if (separador <= 0) continue;
    const clave = limpia.slice(0, separador).trim();
    let valor = limpia.slice(separador + 1).trim();
    if (
      (valor.startsWith('"') && valor.endsWith('"')) ||
      (valor.startsWith("'") && valor.endsWith("'"))
    ) {
      valor = valor.slice(1, -1);
    }
    variables.set(clave, valor);
  }
  return variables;
}

async function main(): Promise<void> {
  // El entorno real (p. ej. OPENROUTER_API_KEY ya exportada) prevalece sobre .env.local.
  for (const [clave, valor] of leerEnv(join(import.meta.dirname, "..", ".env.local"))) {
    if (process.env[clave] === undefined) process.env[clave] = valor;
  }

  const esquema = z.toJSONSchema(respuestaLlmSchema) as unknown as EsquemaJson;
  const prompt = construirPrompt(ENTRADA_FICTICIA);

  console.log(`Endpoint: ${URL_CHAT_COMPLETIONS}`);
  console.log(`Modelo solicitado (OPENROUTER_MODEL): ${process.env.OPENROUTER_MODEL ?? "(sin definir)"}`);
  console.log("Realizando una única solicitud con datos ficticios…");

  const { resultado, metadatos } = await solicitarLlm(prompt, esquema);

  // Metadatos solo si la API los incluye en la respuesta.
  if (metadatos.modelo !== null) console.log(`Modelo usado: ${metadatos.modelo}`);
  if (metadatos.proveedor !== null) console.log(`Proveedor: ${metadatos.proveedor}`);
  if (metadatos.tokensEntrada !== null) console.log(`Tokens de entrada: ${metadatos.tokensEntrada}`);
  if (metadatos.tokensSalida !== null) console.log(`Tokens de salida: ${metadatos.tokensSalida}`);
  if (metadatos.tokensTotal !== null) console.log(`Tokens totales: ${metadatos.tokensTotal}`);
  if (metadatos.coste !== null) console.log(`Coste (USD): ${metadatos.coste}`);

  // Sin imprimir el contenido: solo si cumple la forma esperada.
  const verificado = respuestaLlmSchema.safeParse(resultado);
  if (verificado.success) {
    console.log("La respuesta cumple el schema del analizador.");
  } else {
    const campos = verificado.error.issues
      .map((issue) => issue.path.map(String).join("."))
      .filter((campo) => campo.length > 0)
      .join(", ");
    console.log(`La respuesta NO cumple el schema (campos: ${campos.length > 0 ? campos : "(sin ruta)"}).`);
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? `${error.name}: ${error.message}` : "Fallo desconocido.");
  process.exitCode = 1;
});