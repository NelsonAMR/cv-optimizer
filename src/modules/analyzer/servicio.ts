import { ErrorEntradaInvalida, ErrorRespuestaInvalida } from "./errores.ts";
import { construirPrompt, type PromptAnalizador } from "./prompt.ts";
import { entradaAnalizadorSchema, respuestaLlmSchema, type ResultadoAnalisis } from "./schemas.ts";
import { verificarAnalisis, type InformeVerificacion } from "./verificacion.ts";

/** Genera la respuesta cruda del LLM. La implementación real es el cliente de OpenRouter (paso 2). */
export type GenerarLlm = (prompt: PromptAnalizador) => Promise<unknown>;

/**
 * Analiza un CV contra una vacante.
 * Una llamada al LLM y, solo si la respuesta no cumple el schema, un único reintento
 * con el mismo prompt (docs/product/MVP.md, sección Análisis). Nunca devuelve un
 * resultado parcial: ante error, la respuesta del LLM inválida o el reintento agotado,
 * se lanza un error tipado.
 *
 * `onInforme` es opcional y solo observa la verificación final: se llama
 * exactamente una vez por análisis (aunque haya reintento), con contadores
 * enteros; si lanza, su error se descarta (patrón del informe de solicitudes).
 */
export async function analizarCv(
  entrada: unknown,
  generar: GenerarLlm,
  onInforme?: (informe: InformeVerificacion) => void,
): Promise<ResultadoAnalisis> {
  const entradaValida = entradaAnalizadorSchema.safeParse(entrada);
  if (!entradaValida.success) {
    const campos = entradaValida.error.issues
      .map((issue) => issue.path.map(String).join("."))
      .filter((campo) => campo.length > 0);
    throw new ErrorEntradaInvalida(campos);
  }

  const prompt = construirPrompt(entradaValida.data);

  const primera = await generar(prompt);
  const primerResultado = respuestaLlmSchema.safeParse(primera);
  if (primerResultado.success) {
    return verificarAnalisis(primerResultado.data, entradaValida.data.cvTexto, onInforme);
  }

  const segunda = await generar(prompt);
  const segundoResultado = respuestaLlmSchema.safeParse(segunda);
  if (!segundoResultado.success) {
    throw new ErrorRespuestaInvalida();
  }
  return verificarAnalisis(segundoResultado.data, entradaValida.data.cvTexto, onInforme);
}