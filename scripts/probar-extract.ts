/**
 * Prueba puntual de POST /api/extract con documentos exclusivamente sintéticos
 * (paso 4 del MVP). NO se ejecuta solo: ni en build, ni en pruebas, ni en
 * tareas automatizadas. Ejecutar manualmente con el servidor activo
 * (`next dev` o `next start`): `node scripts/probar-extract.ts`.
 *
 * - Envía un PDF sintético, un DOCX sintético, un PDF largo (recorte), un PDF
 *   sin texto y bytes que no son ningún documento. Todo ficticio
 *   (constitution.md): nunca CVs reales.
 * - No llama a OpenRouter: la extracción es local al servidor de Next.
 * - Comprueba el estado esperado de cada caso y un marcador de texto; muestra
 *   estados, códigos y longitudes, nunca el contenido de los documentos.
 */

import { crearDocx, crearPdf } from "../src/lib/documents/fixtures.ts";
import { LIMITE_CV } from "../src/modules/analyzer/schemas.ts";

const URL_ENDPOINT = process.env.URL_EXTRACT ?? "http://localhost:3000/api/extract";

const TEXTO_PDF = "CV ficticio de Dana Ruiz para la prueba del endpoint de extraccion.";
const TEXTO_DOCX = "CV ficticio de Alex Vega para la prueba del endpoint de extraccion.";

let fallos = 0;

/**
 * Envía el cuerpo y comprueba el estado esperado; con esperado 200 exige el
 * marcador de texto y, si se indica, el recorte al límite.
 */
async function enviar(
  nombre: string,
  cuerpo: Uint8Array,
  esperado: number,
  marcador?: string,
  recortado?: boolean,
): Promise<void> {
  const respuesta = await fetch(URL_ENDPOINT, {
    method: "POST",
    // La copia normaliza el tipo del buffer al que exige BodyInit.
    body: new Uint8Array(cuerpo),
  });
  let analizado: unknown = null;
  try {
    analizado = await respuesta.json();
  } catch {
    // Sin cuerpo procesable: se reporta el estado tal cual.
  }

  let detalle = "";
  if (respuesta.ok && typeof analizado === "object" && analizado !== null) {
    const { texto, excedeLimite, totalCaracteres } = analizado as {
      texto: string;
      excedeLimite: boolean;
      totalCaracteres: number;
    };
    detalle =
      ` — ${totalCaracteres.toLocaleString("es")} caracteres` +
      (excedeLimite ? ` (recortado a ${texto.length.toLocaleString("es")})` : "");
    // El PDF de prueba envuelve el texto en líneas: la extracción une las
    // líneas con saltos, así que se normalizan antes de comparar.
    if (marcador !== undefined && !texto.replace(/\r?\n/g, " ").includes(marcador)) {
      fallos += 1;
      console.log(`${nombre}: ${respuesta.status}${detalle} — el texto NO contiene el marcador`);
      return;
    }
    if (recortado === true && (texto.length !== LIMITE_CV || !excedeLimite)) {
      fallos += 1;
      console.log(`${nombre}: ${respuesta.status}${detalle} — el recorte no es el esperado`);
      return;
    }
  } else {
    const codigo =
      typeof analizado === "object" && analizado !== null
        ? (analizado as { error?: { code?: unknown } }).error?.code
        : null;
    detalle = codigo !== null ? ` (${String(codigo)})` : "";
  }

  if (respuesta.status !== esperado) {
    fallos += 1;
    console.log(`${nombre}: ${respuesta.status}${detalle} — se esperaba ${esperado}`);
    return;
  }
  console.log(`${nombre}: ${respuesta.status}${detalle}`);
}

async function main(): Promise<void> {
  console.log(`Endpoint: ${URL_ENDPOINT}`);

  await enviar("PDF con texto", crearPdf(TEXTO_PDF), 200, TEXTO_PDF);
  await enviar("DOCX con texto", crearDocx(TEXTO_DOCX), 200, TEXTO_DOCX);
  await enviar("PDF largo (recorte)", crearPdf("p".repeat(LIMITE_CV + 5_000)), 200, undefined, true);
  await enviar("PDF sin texto (escaneado)", crearPdf(""), 422);
  await enviar(
    "Contenido no admitido",
    new TextEncoder().encode("no soy ningun documento"),
    415,
  );

  if (fallos > 0) {
    console.log(`${fallos} caso(s) inesperado(s).`);
    process.exitCode = 1;
  } else {
    console.log("Todos los casos devolvieron lo esperado.");
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? `${error.name}: ${error.message}` : "Fallo desconocido.");
  process.exitCode = 1;
});
