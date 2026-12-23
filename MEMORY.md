# MEMORY — CV Optimizer

Breve y vigente. Reemplaza lo obsoleto; no es un diario.

## Estado

Proyecto sin inicializar. Todavía no hay código.

## Decisiones

- Next.js full stack; sin NestJS ni arquitectura hexagonal.
- Sin base de datos remota ni autenticación en el MVP.
- LLM vía OpenRouter, solo desde el servidor; modelo en `OPENROUTER_MODEL`.
- Puntaje calculado en código a partir del estado de los requisitos.
- Exportación a PDF con `@media print`; sin Puppeteer.

## Siguiente paso

Aprobar `docs/product/MVP.md` e inicializar el proyecto.

## Pendiente

- Modelo de OpenRouter: debe tener endpoint ZDR y structured outputs; preferir Verified ZDR. Luego comparar calidad y costo.
- Librerías para extraer texto de PDF y DOCX.
