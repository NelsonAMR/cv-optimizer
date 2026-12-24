import { z } from "zod";

/** Límites de la entrada (docs/product/MVP.md, sección Entrada). */
export const LIMITE_CV = 30_000;
export const LIMITE_VACANTE = 15_000;

const LIMITE_REQUISITOS = 100;
const LIMITE_SUGERENCIAS = 100;

/** Entrada del analizador: textos ya extraídos y corregidos por el usuario. */
export const entradaAnalizadorSchema = z.object({
  cvTexto: z.string().trim().min(1).max(LIMITE_CV),
  vacanteTexto: z.string().trim().min(1).max(LIMITE_VACANTE),
});
export type EntradaAnalizador = z.infer<typeof entradaAnalizadorSchema>;

export const estadoRequisitoSchema = z.enum(["matched", "partial", "missing"]);

const requisitoBase = z.object({
  /** Requisito que pide la vacante. */
  description: z.string().trim().min(1).max(500),
  status: estadoRequisitoSchema,
  /** Cita literal del CV que respalda el requisito; nula solo cuando falta. */
  evidence: z.string().trim().min(1).max(2_000).nullable(),
});

/** Respuesta cruda del LLM, no confiable: se valida en el servidor. */
export const requisitoSchema = requisitoBase.superRefine((requisito, ctx) => {
  if (requisito.status === "missing" && requisito.evidence !== null) {
    ctx.addIssue({ code: "custom", message: "Un requisito missing no lleva evidencia." });
  }
  if (requisito.status !== "missing" && requisito.evidence === null) {
    ctx.addIssue({ code: "custom", message: "Un requisito matched o partial exige evidencia." });
  }
});
export type Requisito = z.infer<typeof requisitoSchema>;

export const sugerenciaSchema = z.object({
  /** Texto literal del CV que se va a mejorar. */
  original: z.string().trim().min(1).max(2_000),
  /** Texto propuesto. */
  proposal: z.string().trim().min(1).max(2_000),
  /** Motivo de la sugerencia. */
  reason: z.string().trim().min(1).max(2_000),
  /** Cita literal del CV que respalda la propuesta. */
  evidence: z.string().trim().min(1).max(2_000),
});
export type Sugerencia = z.infer<typeof sugerenciaSchema>;

/** Respuesta cruda del LLM. Las claves extra se ignoran; Zod es la validación real. */
export const respuestaLlmSchema = z.object({
  requirements: z.array(requisitoSchema).max(LIMITE_REQUISITOS),
  suggestions: z.array(sugerenciaSchema).max(LIMITE_SUGERENCIAS),
});
export type RespuestaLlm = z.infer<typeof respuestaLlmSchema>;

/** Sugerencia ya verificada contra el CV. */
export const sugerenciaVerificadaSchema = sugerenciaSchema.extend({
  /** La propuesta introduce una cifra ausente en el texto original. */
  numberReview: z.boolean(),
  /** La propuesta contiene texto entre corchetes ausente en el CV (placeholder tipo [X%]) que el usuario debe resolver. */
  hasPlaceholder: z.boolean(),
  /** La propuesta podría eliminar una expresión limitante del original (frecuencia, nivel, alcance, participación, responsabilidad o autonomía); requiere revisión humana. */
  nuanceReview: z.boolean(),
});
export type SugerenciaVerificada = z.infer<typeof sugerenciaVerificadaSchema>;

/** Resultado que consume la interfaz. El puntaje lo calcula el código, nunca el LLM. */
export const resultadoAnalisisSchema = z.object({
  score: z.number().min(0).max(100).nullable(),
  requirements: z.array(requisitoSchema),
  suggestions: z.array(sugerenciaVerificadaSchema),
});
export type ResultadoAnalisis = z.infer<typeof resultadoAnalisisSchema>;