/**
 * Datos ficticios para la pantalla de resultados (constitution.md: nunca CVs
 * reales). Ninguna persona, empresa, vacante ni dato corresponde a algo real.
 *
 * El resultado se genera con `verificarAnalisis` sobre la respuesta ficticia,
 * así los flags de las sugerencias (cifras nuevas, placeholders, matices) salen
 * del código real y no de valores escritos a mano.
 *
 * Casos cubiertos:
 * - Sugerencia cuyo `original` abarca dos líneas contiguas del CV (unificación).
 * - Cifra nueva (`numberReview`): propuesta con «35%» ausente en el original.
 * - Posible matiz eliminado (`nuanceReview`): la propuesta quita «A veces».
 * - Placeholder (`hasPlaceholder`): propuesta con «[N]» que el usuario debe
 *   completar; bloquea la aceptación hasta resolverse por edición.
 * - Líneas ajenas: puede venir de `verificarAnalisis` (conserva la sugerencia
 *   con la advertencia, sin aceptación hasta confirmar) o al editar. La sugerencia «Diseñé y mantuve…» lo
 *   demuestra: si se edita proponiendo, p. ej., «…y gestioné un equipo de 4
 *   personas.», `reverificarPropuesta` marca `absorbeLineaAjena` porque esa
 *   línea ya existe en el CV y aceptarla la duplicaría.
 */

import { verificarAnalisis } from "@/modules/analyzer/verificacion.ts";
import type { RespuestaLlm, ResultadoAnalisis } from "@/modules/analyzer/schemas.ts";

export const CV_FICTICIO_RESULTADOS = `Nora Vela
Desarrolladora Backend — Ciudad Prisma

EXPERIENCIA

Quimera Software (2021-2025)
• Diseñé y mantuve servicios con Node.js y PostgreSQL.
• Gestioné un equipo de 4 personas.
• A veces desplegué servicios con Docker.

Vela Labs (2019-2021)
• Desarrollé endpoints REST con Node.js.
• Escribí endpoints REST con Express.
• Migré la base de datos de MySQL a PostgreSQL.

HABILIDADES
Node.js, PostgreSQL, Docker, TypeScript, Vitest.

IDIOMAS
Español nativo. Inglés B2.`;

const RESPUESTA_FICTICIA: RespuestaLlm = {
  requirements: [
    {
      description: "Experiencia con Node.js",
      status: "matched",
      evidence: "Diseñé y mantuve servicios con Node.js y PostgreSQL.",
    },
    {
      description: "Experiencia gestionando o liderando equipos",
      status: "matched",
      evidence: "Gestioné un equipo de 4 personas.",
    },
    {
      description: "Conocimientos de Docker",
      status: "partial",
      evidence: "A veces desplegué servicios con Docker.",
    },
    { description: "Experiencia con Kubernetes", status: "missing", evidence: null },
    { description: "Inglés avanzado (C1)", status: "partial", evidence: "Inglés B2." },
  ],
  suggestions: [
    {
      // Original de dos líneas contiguas: unifica responsabilidades repetidas.
      original: "Desarrollé endpoints REST con Node.js.\nEscribí endpoints REST con Express.",
      proposal: "Desarrollé y escribí endpoints REST con Node.js y Express.",
      reason: "Unifica dos líneas repetidas en una sola, sin combinar experiencias distintas.",
      evidence: "Desarrollé endpoints REST con Node.js.",
    },
    {
      // Cifra nueva: «35» no está en el original; se marca para revisión.
      original: "Migré la base de datos de MySQL a PostgreSQL.",
      proposal: "Migré la base de datos de MySQL a PostgreSQL, reduciendo los tiempos de consulta un 35%.",
      reason: "Cuantifica el impacto de la migración.",
      evidence: "Migré la base de datos de MySQL a PostgreSQL.",
    },
    {
      // Matiz eliminado: la propuesta quita «A veces»; se marca para revisión.
      original: "A veces desplegué servicios con Docker.",
      proposal: "Desplegué servicios con Docker.",
      reason: "Concreta la responsabilidad sin cambiar su alcance.",
      evidence: "A veces desplegué servicios con Docker.",
    },
    {
      // Placeholder: «[N]» no aparece en el CV; el usuario debe completarlo.
      original: "Gestioné un equipo de 4 personas.",
      proposal: "Gestioné un equipo de [N] personas.",
      reason: "Formato alternativo que el usuario debe completar.",
      evidence: "Gestioné un equipo de 4 personas.",
    },
    {
      // Sin advertencias. Editarla absorbiendo otra línea (p. ej. añadiendo
      // «…y gestioné un equipo de 4 personas.») dispara `absorbeLineaAjena`.
      original: "Diseñé y mantuve servicios con Node.js y PostgreSQL.",
      proposal: "Diseñé, mantuve y escalé servicios con Node.js y PostgreSQL.",
      reason: "La vacante valora experiencia escalando servicios.",
      evidence: "Diseñé y mantuve servicios con Node.js y PostgreSQL.",
    },
  ],
};

/** Resultado ficticio, tipado, generado con la verificación real. */
export const RESULTADO_FICTICIO: ResultadoAnalisis = verificarAnalisis(
  RESPUESTA_FICTICIA,
  CV_FICTICIO_RESULTADOS,
);
