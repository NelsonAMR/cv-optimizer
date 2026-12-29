import { PantallaResultados } from "@/components/resultado/pantalla-resultados.tsx";
import {
  CV_FICTICIO_RESULTADOS,
  RESULTADO_FICTICIO,
} from "@/components/resultado/datos-ficticios.ts";

/**
 * Demostración con datos ficticios (constitution.md: nunca CVs reales).
 * Ningún dato procede del usuario: es un ejemplo predefinido para explorar la
 * interfaz de resultados. El análisis real requiere el Route Handler
 * (tarea pendiente en MEMORY.md).
 */
export default function PaginaResultados() {
  return (
    <main className="flex flex-1 flex-col bg-background">
      <PantallaResultados cvTexto={CV_FICTICIO_RESULTADOS} resultado={RESULTADO_FICTICIO} />
    </main>
  );
}