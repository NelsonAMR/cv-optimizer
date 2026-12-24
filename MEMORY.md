# MEMORY — CV Optimizer

Breve y vigente. Reemplaza lo obsoleto; no es un diario.

## Estado

Proyecto inicializado (Next.js 16, React 19, Zod 4, Vitest 5). Paso 1 implementado: `src/modules/analyzer` (schemas, prompt, verificación de evidencia y servicio) probado solo con fixtures ficticios. Sin cliente de OpenRouter todavía.

## Decisiones

- Next.js full stack; sin NestJS ni arquitectura hexagonal.
- Sin base de datos remota ni autenticación en el MVP.
- LLM vía OpenRouter, solo desde el servidor; modelo en `OPENROUTER_MODEL`.
  - Pruebas iniciales: Claude Haiku 5.5 (verificar identificador exacto y endpoint con ZDR + structured outputs antes de integrar en el paso 2).
- Puntaje calculado en código: (matched + 0.5 × partial) / total × 100, redondeado; sin requisitos, `null`.
- Respuesta del LLM validada con Zod; las claves extra se ignoran (Zod es la validación real).
- Requisito `matched`/`partial` cuya evidencia no se verifica en el CV se degrada a `missing`.
- Reintento único solo si la respuesta no cumple el schema; errores de transporte sin reintento. Rate limit: en el Route Handler (paso 2).
- Verificación de evidencia por palabras completas con límites Unicode (`\p{L}\p{N}_+#`), tras normalizar (NFKC, minúsculas, espacios/saltos, comillas, viñetas, guion a final de línea).
- Sugerencias: `numberReview` (cifras nuevas) y `hasPlaceholder` (`[X%]`) son marcas separadas.
- CV y vacante viajan al LLM como JSON (`JSON.stringify`) en el mensaje de usuario; sin delimitadores XML.
- En cada solicitud a OpenRouter: `provider: { data_collection: "deny", zdr: true }` + `require_parameters: true`.

## Siguiente paso

Paso 2: verificar identificador y endpoint (ZDR + structured outputs) de Claude Haiku 5.5; cliente de OpenRouter y Route Handler con rate limit, probados con datos ficticios.

## Pendiente

- Modelo definitivo de OpenRouter (comparar calidad y costo tras las pruebas iniciales).
- Librerías para extraer texto de PDF y DOCX.