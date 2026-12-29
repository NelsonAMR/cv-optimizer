# MEMORY — CV Optimizer

Breve y vigente. Reemplaza lo obsoleto; no es un diario.

## Estado

Pasos 1 y 2 (parcial) implementados. `src/modules/analyzer` y el cliente de OpenRouter (`src/lib/ai`) probados con fixtures ficticios y `fetch` simulado. La solicitud real (`probar-openrouter.ts`) y la evaluación real con Haiku (`evaluar-modelo.ts`) ya se ejecutaron; corregidos sus tres hallazgos. Sin Route Handler ni rate limit todavía.

Pantalla de resultados y revisión implementada (`src/components/resultado/`): puntaje estimado, requisitos y sugerencias con aceptar/editar/rechazar/deshacer sin llamar al LLM. `verificacion.ts` exporta `reverificarPropuesta` (misma lógica que `verificarAnalisis` vía `calcularAdvertencias`, sin reglas duplicadas) para recalcular advertencias al editar. Reducer puro en `estado.ts` con historial por acción: deshacer restaura el estado anterior; confirmaciones específicas por advertencia (cifra nueva, matiz, líneas ajenas), invalidadas al editar; placeholder bloquea aceptar. La advertencia de líneas ajenas solo puede surgir al editar: `verificarAnalisis` descarta esas sugerencias de origen. Revisada una ronda con `reviewer`; hallazgos menores corregidos.

Rediseño frontend (solo presentación; sin backend) completado y revisado una ronda. Fuentes: la causa del fallo de Geist era `--font-sans: var(--font-sans)` (autorreferencia) en `@theme inline`; ahora `--font-sans: var(--font-geist-sans)` y `--font-heading: var(--font-bricolage)` (Bricolage Grotesque, `next/font`; `layout.tsx` con `lang="es"` y metadatos reales). Identidad «Editorial Tech» solo vía tokens en `globals.css`: marfil `#F6F3EC`, tinta `#1D1A27`, primario índigo `#4F46E5`, acentos coral `#EF5E46`/lima `#85B846` (solo decorativos o como fondo de resaltado con texto tinta, nunca como texto pequeño sobre marfil), estados con tonos `*-text` verificados WCAG AA (`#1B6E47`, `#7A4E0B`, `#9B1C1C`) e icono+etiqueta además del color. Rutas: `/` es la entrada (`src/components/entrada/`: selector de modalidad con tabs accesibles, dropzone PDF/DOCX 5 MB sin leer el archivo, editores 30 000/15 000 con contadores, aviso de privacidad futuro/presente, «Analizar mi CV» deshabilitado) y `/resultados` la demo con fixtures e indicador visible de ficticio; al ir a la demo con datos introducidos pide confirmación antes de descartarlos. `estado.ts`, `verificacion.ts`, fixtures y pruebas intactos.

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
- El coste que OpenRouter reporta va dentro de `usage` (`usage.cost`); `extraerMetadatos` lo lee de ahí con el campo de nivel superior como forma antigua alternativa. Nunca se inventa: lo ausente queda `null`.
- `evaluar-modelo.ts` acumula las métricas dato a dato (tokens y coste por separado), incluidos los reintentos; lo que la API no incluye queda como «no disponible» con el total parcial indicado. No usa todo-o-nada (así se perdían los tokens cuando faltaba el coste).
- El prompt del analizador exige que la propuesta no agregue contexto, alcance, tecnologías, responsabilidades ni resultados sin respaldo de la evidencia original (la evidencia respalda toda la afirmación), y que sin mejora real no se devuelva sugerencia alguna.
- Clasificación general en el prompt: `matched` = evidencia directa y suficiente al nivel solicitado; `partial` = evidencia directa limitada u ocasional; `missing` = sin evidencia directa. Una tecnología similar solo respalda requisitos genéricos de su familia, nunca una tecnología concreta. Sin ejemplos de los casos de evaluación en el prompt.
- El prompt exige conservar matices limitantes (frecuencia, nivel de conocimiento, alcance, participación, responsabilidad, autonomía) y priorizar mejoras reales (redundancias, claridad, concreción, unificación sin combinar experiencias), sin cambios superficiales.
- `nuanceReview` (booleano en `SugerenciaVerificada`): detección conservadora de matices eliminados — lista pequeña de expresiones limitantes en español e inglés (`a veces`, `conocimientos básicos`, `participé`, `some`, `under supervision`, …); si el original tiene una y la propuesta no, la sugerencia se conserva y se marca para revisión humana. No pretende resolver la equivalencia semántica: una reformulación con sinónimo se marca igualmente (conservador). No relaja evidencia, cifras ni placeholders.
- `temperature`: sin confirmar que la ruta ZDR actual del modelo lo admita (exige `GET /api/v1/endpoints/zdr` o `/models/{author}/{slug}/endpoints` → `supported_parameters`, una llamada real). Cliente sin cambios; no se envía el parámetro.
- La verificación descarta sugerencias cuya propuesta, tras normalizar, es idéntica al texto original; sin similitud semántica.
- La verificación descarta sugerencias cuya propuesta absorbe un fragmento sustancial (≥3 palabras consecutivas, ≥2 con contenido) de una línea del CV que «original» no cubre: aceptarla duplicaría esa línea (hallazgo del caso 6). Los orígenes multi-línea contiguos se verifican correctamente (la normalización une saltos de línea).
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