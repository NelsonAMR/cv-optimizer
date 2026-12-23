# CV Optimizer

**Adapta tu CV a cada vacante sin inventar lo que no has hecho.**

CV Optimizer compara tu CV con la descripción de un puesto, muestra qué requisitos cubres y cuáles no, y propone mejoras respaldadas por tu propia experiencia. Tú decides qué se queda.

> **Estado:** configuración inicial. Las funciones descritas son el alcance del MVP y aún están en construcción.

## El problema

Adaptar un CV para cada postulación es lento. Pedirle a un chatbot que "lo reescriba" es rápido, pero puede devolver habilidades que no tienes, porcentajes inventados y un texto que no podrías defender en una entrevista.

## La propuesta

- **Honestidad primero.** Cada sugerencia debe citar evidencia de tu CV. Lo que falta se señala como faltante.
- **Tú tienes el control.** Aceptas, editas o rechazas cada cambio. Tu original no se sobrescribe.
- **Resultados explicables.** El puntaje se calcula en código: `(matched + 0.5 × partial) / total × 100`.
- **Listo para enviar.** Un PDF de una columna con texto seleccionable, pensado para sistemas ATS.

El puntaje es una estimación sobre la clasificación que hace el modelo. No es un puntaje ATS oficial ni garantiza entrevistas.

## Cómo funciona

1. Subes tu CV (PDF o DOCX) o pegas el texto, y agregas la vacante.
2. Revisas el texto extraído antes de enviarlo.
3. La IA clasifica cada requisito como `matched`, `partial` o `missing`.
4. El código descarta las sugerencias cuya cita no exista en tu CV.
5. Revisas los cambios y exportas a PDF desde el navegador.

Estos controles reducen las alucinaciones, pero no las eliminan. Revisa el resultado antes de enviarlo.

## Decisiones de ingeniería

- Respuestas del LLM validadas con Zod, con un solo reintento.
- El texto del CV y la vacante se trata como dato no confiable frente a _prompt injection_.
- Lógica de análisis separada de React y Next.js.
- Sin base de datos, autenticación ni capas que el MVP no necesite.

Fuera del MVP: cuentas, pagos, historial, varias plantillas, OCR y cartas de presentación.

## Stack

| Área       | Tecnología                                  |
| ---------- | ------------------------------------------- |
| Framework  | Next.js (App Router), React, React Compiler |
| Lenguaje   | TypeScript `strict`                         |
| Interfaz   | Tailwind CSS, shadcn/ui, Lucide             |
| Validación | Zod                                         |
| IA         | OpenRouter, solo desde el servidor          |
| Pruebas    | Vitest, con datos ficticios                 |
| Paquetes   | pnpm                                        |

## Estructura

```text
src/
├── app/                 UI y Route Handlers
├── modules/analyzer/    Schemas, prompt y servicio
├── lib/ai/              Cliente de OpenRouter
├── lib/documents/       Extracción de texto de PDF/DOCX
└── components/          Componentes de interfaz
```

## Primeros pasos

Necesitas Node.js, pnpm y una API key de [OpenRouter](https://openrouter.ai/). Desde la carpeta del repositorio:

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

La aplicación queda disponible en `http://localhost:3000`.

Completa `.env.local`, que nunca debe subirse a Git:

```dotenv
OPENROUTER_API_KEY=
OPENROUTER_MODEL=
```

El modelo debe soportar structured outputs y tener un endpoint ZDR.

| Comando          | Uso                    |
| ---------------- | ---------------------- |
| `pnpm dev`       | Servidor de desarrollo |
| `pnpm lint`      | Linting                |
| `pnpm typecheck` | Verificación de tipos  |
| `pnpm test`      | Pruebas                |
| `pnpm build`     | Build de producción    |

## Privacidad

Para analizar tu CV, su texto y el de la vacante se envían a OpenRouter y a un proveedor de IA externo. Las solicitudes exigen:

```ts
provider: { zdr: true, data_collection: "deny", require_parameters: true }
```

Si ningún proveedor cumple, el análisis falla en lugar de relajar el filtro. Zero Data Retention no equivale a privacidad absoluta.

## Documentación

- [`docs/product/MVP.md`](docs/product/MVP.md): alcance y criterios de aceptación.
- [`constitution.md`](constitution.md): reglas no negociables.
- [`AGENTS.md`](AGENTS.md): guía para los agentes de código.
- [`MEMORY.md`](MEMORY.md): estado y decisiones.

OpenCode carga la constitución y la memoria con `"instructions": ["constitution.md", "MEMORY.md"]` en su configuración.

## Licencia

Todos los derechos reservados. El código se publica con fines de portafolio y revisión; no se concede licencia para copiarlo, modificarlo, distribuirlo ni usarlo comercialmente sin permiso.
