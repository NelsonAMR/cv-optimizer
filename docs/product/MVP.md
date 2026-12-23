# MVP — CV Optimizer

Estado: borrador, pendiente de aprobación.

## Objetivo

Adaptar mi CV a una vacante concreta y obtener un PDF que pueda enviar.

## Flujo y criterios de aceptación

### 1. Entrada

- CV en PDF, DOCX o texto pegado; vacante en texto.
- Límites: archivo de 5 MB, CV de 30 000 caracteres, vacante de 15 000.
- El texto extraído se muestra y se puede corregir antes de analizar.
- Un PDF sin texto (escaneado) muestra un aviso; no hay OCR.
- Si la extracción falla, el error indica que se puede pegar el texto.
- Nunca se envía texto vacío al LLM.
- Antes de analizar, la interfaz avisa que el texto del CV y la vacante se enviará a OpenRouter y a un proveedor de IA externo.

### 2. Análisis

- Una llamada al LLM, con un solo reintento si la respuesta no cumple el schema.
- Cada requisito: `matched`, `partial` o `missing`, con evidencia cuando exista.
- Cada sugerencia: texto original, propuesta, motivo y evidencia.
- Una sugerencia cuya evidencia no esté en el CV (el texto ya corregido) se descarta.
- Para comparar, ambos textos se normalizan: Unicode NFKC, mayúsculas, espacios y saltos de línea, comillas, viñetas y palabras cortadas con guion al final de línea.
- Una cifra presente en la propuesta y ausente en el texto original se marca para revisión.
- Puntaje: (matched + 0.5 × partial) / total de requisitos × 100.
- Sin requisitos detectados, no hay puntaje.
- Timeout y rate limit básico.

### 3. Revisión

- Aceptar, editar o rechazar cada sugerencia sin volver a llamar al LLM.
- El original permanece visible.

### 4. Exportación

- Una plantilla de una columna.
- PDF desde el navegador, con texto seleccionable y sin controles de la interfaz.

## Idioma

Las sugerencias usan el idioma del CV.

## Fuera del MVP

Cuentas, pagos, base de datos, historial, varias plantillas, OCR, carta de presentación.

## Orden de construcción

1. Schemas, prompt y servicio, probados con fixtures.
2. Route Handler y prueba con el modelo real usando datos ficticios.
3. Entrada de texto y revisión de sugerencias.
4. Extracción de PDF y DOCX.
5. Exportación.
