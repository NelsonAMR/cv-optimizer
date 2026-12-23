# AGENTS.md — CV Optimizer

App para analizar un CV contra una vacante y proponer mejoras sin inventar nada.
Prioridad: un MVP funcional y confiable para uso real.

## Contexto

- `constitution.md`: reglas no negociables. Prevalece sobre todo lo demás; si una petición o documento la contradice, pregunta antes de actuar.
- `MEMORY.md`: estado, decisiones y siguiente paso.
- `docs/product/MVP.md`: léelo antes de tocar funcionalidad.

## Stack

Next.js (App Router), TypeScript strict, Tailwind CSS, shadcn/ui, Lucide React, Zod, OpenRouter, Vitest, pnpm.
shadcn/ui, sus dependencias y Lucide están aprobados; agrega solo los componentes que se usen.
No agregues dependencias sin justificarlo y obtener aprobación.
No actualices Next.js ni otras versiones sin mi aprobación, aunque aparezca un recordatorio del CLI.

## Comandos

`pnpm dev` · `pnpm lint` · `pnpm typecheck` (`tsc --noEmit`) · `pnpm test` (`vitest run`) · `pnpm build`
Si un script no existe en `package.json`, dilo; no lo des por ejecutado.

## Estructura

```
src/app/                 UI y Route Handlers (solo HTTP y validación)
src/modules/analyzer/    schemas, prompt, servicio; sin React ni Next.js
src/lib/ai/              cliente de OpenRouter
src/lib/documents/       extracción de texto de PDF/DOCX
src/components/          UI reutilizable
```

Crea carpetas solo cuando tengan contenido.

## Código

- Sin `any` ni supresiones de TypeScript o lint para forzar un build.
- Tipos derivados de Zod (`z.infer`).
- React Compiler activo: no uses `useMemo`, `useCallback` ni `memo` sin un motivo concreto.
- Sin capas que solo reenvían llamadas, repositorios abstractos ni contenedores de DI.
- Un cambio en la respuesta del LLM empieza en el schema y el prompt, con sus pruebas.

## Flujo

- Cambio pequeño: `build` lo hace directamente.
- Funcionalidad grande: especificación → aprobación → plan (`plan`) → aprobación → implementación.
- Delega solo si aporta: `explore` (buscar), `coder` (tarea aislada), `tester` (pruebas), `reviewer` (revisión), `debugger` (fallos complejos).
- Al delegar, indica objetivo, archivos, criterios de aceptación y qué no tocar.
- Máximo dos rondas de corrección tras una revisión; después, detente y consúltame.

## Terminado significa

1. Cumple los criterios de aceptación.
2. Pasan lint, typecheck, pruebas y build.
3. Revisaste el diff.
4. Reportas qué ejecutaste y qué quedó sin verificar.

Las pruebas unitarias no llaman a OpenRouter: usan fixtures válidos e inválidos, con datos ficticios.

## Git

Nunca ejecutes `git add`, `commit` o `push` sin mi aprobación.
No descartes cambios ajenos, ni hagas reset, rebase o force-push sin aprobación.

## Decisiones

Yo decido producto y arquitectura. Recomienda y explica trade-offs, pero pregunta antes de cambiar algo relevante.
Actualiza `MEMORY.md` solo cuando cambie una decisión, el estado o el siguiente paso.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
