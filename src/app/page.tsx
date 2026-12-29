import { PantallaEntrada } from "@/components/entrada/pantalla-entrada.tsx";

/**
 * Punto de entrada de la aplicación: CV y vacante. La demostración con datos
 * ficticios vive en `/resultados` (constitution.md: nunca CVs reales).
 */
export default function Home() {
  return (
    <main className="flex flex-1 flex-col bg-background">
      <PantallaEntrada />
    </main>
  );
}