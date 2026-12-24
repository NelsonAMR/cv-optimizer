# MEMORY — CV Optimizer

Breve y vigente. Reemplaza lo obsoleto; no es un diario.

## Estado

Pasos 1 y 2 (parcial) implementados. `src/modules/analyzer` y el cliente de OpenRouter (`src/lib/ai`: errores tipados y cliente) probados con fixtures ficticios y `fetch` simulado. La solicitud real con datos ficticios ya se ejecutó y la respuesta cumplió el schema. Creados `scripts/probar-openrouter.ts` y `scripts/evaluar-modelo.ts` (evaluación manual de la calidad con 5 casos ficticios); ninguno se ejecuta en build/pruebas. Sin Route Handler ni rate limit todavía.

## Decisiones

- Next.js full stack; sin NestJS ni arquitectura hexagonal.
- Sin base de datos remota ni autenticación en el MVP.
- LLM vía OpenRouter (`https://openrouter.ai/api/v1/chat/completions`), solo desde el servidor; API key y modelo solo desde `OPENROUTER_API_KEY` y `OPENROUTER_MODEL` (`.env.local`).
- Enrutamiento obligatorio e irrebatible por solicitud: `provider: { data_collection: "deny", require_parameters: true, zdr: true }`. Si ningún proveedor cumple, OpenRouter devuelve error: se falla, no se relaja.
- Structured Outputs con `response_format: { type: "json_schema", json_schema: { name, strict: true, schema } }`. El cliente recibe el JSON Schema como argumento y devuelve `Promise<unknown>`; `crearGeneradorLlm` lo enlaza como `generar` de `analizarCv` sin acoplar módulos.
- Zod 4 → JSON Schema verificado con pruebas contra el subconjunto estricto (`additionalProperties: false`, todo en `required`, nullable como `anyOf` + `{type: "null"}`, arrays con `items`, enums). `superRefine` y `.trim()` no bloquean la conversión (los refinamientos no se representan; Zod valida después).
- El cliente elimina la clave de metadatos `$schema` antes de enviar (algunos proveedores la rechazan en modo estricto); no toca ninguna restricción real.
- `hasPlaceholder`: marca cualquier texto entre corchetes de la propuesta ausente en el CV normalizado, no solo patrones conocidos como `[X%]`.
- Reintento: solo el de `analizarCv`. `crearGeneradorLlm` devuelve `null` ante contenido no JSON válido (el schema del analyzer rechaza null y reintenta una vez) sin que `analizarCv` conozca OpenRouter. Respuestas truncadas (`finish_reason` distinto de `"stop"`, p. ej. `"length"`) y errores de transporte, timeout, HTTP y configuración se propagan sin reintento. Ninguno es error de transporte.
- `ErrorHttpOpenRouter` conserva solo estado y código del proveedor; nunca texto libre del proveedor ni contenido sensible.
- `max_tokens` por opción explícita (por defecto 4096) y timeout por `AbortController` (por defecto 60 s, configurable).
- `crearGeneradorLlm` acepta un callback opcional (`InformeSolicitudLlm`) que se llama exactamente una vez por solicitud (exitosa o no) solo para observar métricas; está aislado: si lanza, su error se descarta y no altera el resultado ni el error original del generador. `scripts/evaluar-modelo.ts` lo usa para contar solicitudes, tokens y coste, incluidos reintentos; sin calificación automática: imprime lo esperado junto a lo obtenido.
- `tsconfig` con `allowImportingTsExtensions` (compatible con `noEmit`): el script de prueba se ejecuta con el soporte nativo de TS de Node 26 (type stripping), sin dependencias nuevas; requiere imports relativos con extensión `.ts`.
- Puntaje calculado en código: (matched + 0.5 × partial) / total × 100, redondeado; sin requisitos, `null`.
- Respuesta del LLM validada con Zod; las claves extra se ignoran (Zod es la validación real).
- Requisito `matched`/`partial` cuya evidencia no se verifica en el CV se degrada a `missing`.
- Verificación de evidencia por palabras completas con límites Unicode (`\p{L}\p{N}_+#`), tras normalizar (NFKC, minúsculas, espacios/saltos, comillas, viñetas, guion a final de línea).
- CV y vacante viajan al LLM como JSON (`JSON.stringify`) en el mensaje de usuario; sin delimitadores XML.

## Siguiente paso

Route Handler con rate limit, usando `crearGeneradorLlm(z.toJSONSchema(respuestaLlmSchema))`.

## Pendiente

- Modelo definitivo de OpenRouter (comparar calidad y costo tras las pruebas iniciales).
- Librerías para extraer texto de PDF y DOCX.