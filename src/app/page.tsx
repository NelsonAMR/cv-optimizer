import { FlujoAnalisis } from "@/components/analisis/flujo-analisis.tsx";

/**
 * Punto de entrada de la aplicación: CV y vacante, y el flujo de análisis
 * real en una sola página (sin URL ni persistencia). La demostración con
 * datos ficticios vive en `/resultados` (constitution.md: nunca CVs reales).
 */
export default function Home() {
  return (
    <main className="flex flex-1 flex-col bg-background">
      <FlujoAnalisis />
    </main>
  );
}