"use client";

import { useReducer } from "react";
import { PantallaResultados } from "@/components/resultado/pantalla-resultados.tsx";
import {
  crearEstadoRevision,
  reductorRevision,
} from "@/components/resultado/estado.ts";
import {
  CV_FICTICIO_RESULTADOS,
  RESULTADO_FICTICIO,
} from "@/components/resultado/datos-ficticios.ts";

/**
 * Demostración con datos ficticios (constitution.md: nunca CVs reales).
 * Ningún dato procede del usuario: es un ejemplo predefinido para explorar la
 * interfaz de resultados. El análisis real vive en `/` (FlujoAnalisis); esta
 * página siempre muestra el indicador de demostración y posee su propio
 * estado de revisión, independiente del flujo real.
 */
export default function PaginaResultados() {
  const [estado, dispatch] = useReducer(
    reductorRevision,
    RESULTADO_FICTICIO.suggestions.length,
    crearEstadoRevision,
  );

  return (
    <main className="flex flex-1 flex-col bg-background">
      <PantallaResultados
        cvTexto={CV_FICTICIO_RESULTADOS}
        resultado={RESULTADO_FICTICIO}
        estado={estado}
        dispatch={dispatch}
        esDemo
      />
    </main>
  );
}
