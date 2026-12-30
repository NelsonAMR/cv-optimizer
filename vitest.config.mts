import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Configuración de Vitest. El alias "@" replica el `paths` de tsconfig.json:
 * el código de producción (p. ej. el Route Handler) importa con "@/…" y Vite no
 * resuelve los paths de tsconfig por sí solo. Sin dependencias adicionales.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
