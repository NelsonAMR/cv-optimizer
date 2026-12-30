import { z } from "zod";
import { LIMITE_CV } from "@/modules/analyzer/schemas.ts";

/**
 * Resultado de la extracción, tal como viaja en la respuesta de
 * POST /api/extract y lo valida el cliente. El texto se recorta a LIMITE_CV
 * (el máximo que admite el editor y el análisis) de forma explícita y avisada
 * —excedeLimite + totalCaracteres—, nunca silenciosa.
 */
export const resultadoExtraccionSchema = z
  .object({
    /** Texto extraído; nunca vacío (un documento sin texto es un error tipado). */
    texto: z.string().min(1).max(LIMITE_CV),
    /** El documento tenía más texto que el devuelto. */
    excedeLimite: z.boolean(),
    /** Caracteres extraídos en total, antes del recorte. */
    totalCaracteres: z.number().int().nonnegative(),
  })
  .superRefine((resultado, ctx) => {
    if (!resultado.excedeLimite && resultado.totalCaracteres !== resultado.texto.length) {
      ctx.addIssue({
        code: "custom",
        message: "Sin recorte, totalCaracteres debe coincidir con la longitud del texto.",
      });
    }
    if (resultado.excedeLimite && resultado.totalCaracteres <= resultado.texto.length) {
      ctx.addIssue({
        code: "custom",
        message: "Con recorte, totalCaracteres debe superar la longitud del texto devuelto.",
      });
    }
  });
export type ResultadoExtraccion = z.infer<typeof resultadoExtraccionSchema>;
