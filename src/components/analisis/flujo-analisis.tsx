"use client";

import { useEffect, useRef, useState } from "react";
import type { EstadoExtraccion } from "@/components/entrada/estado-extraccion.ts";
import { PantallaEntrada } from "@/components/entrada/pantalla-entrada.tsx";
import type { Modalidad } from "@/components/entrada/selector-modalidad.tsx";
import { PantallaResultados } from "@/components/resultado/pantalla-resultados.tsx";
import { solicitarAnalisis } from "@/lib/analizar.ts";
import { solicitarExtraccion } from "@/lib/extraer.ts";
import type { ResultadoAnalisis } from "@/modules/analyzer/schemas.ts";

/**
 * Flujo completo en una sola página: entrada → análisis → resultados.
 *
 * Todo el estado de la sesión vive aquí —entradas, modalidad, archivo,
 * extracción, resultado, carga y error— porque este componente nunca se
 * desmonta al cambiar de vista: así «Volver a la entrada» conserva lo
 * introducido sin URL, sin persistencia ni estado global, y sin documentos
 * sensibles en la ruta. Los resultados reales nunca conviven con la demo de
 * `/resultados` (datos ficticios).
 *
 * La extracción es automática al elegir un archivo, pero el análisis jamás:
 * solo ocurre al pulsar «Analizar mi CV». El texto del CV (extraído o pegado)
 * es un único editor compartido por ambas pestañas.
 */
export function FlujoAnalisis() {
  const [modalidad, setModalidad] = useState<Modalidad>("archivo");
  const [archivo, setArchivo] = useState<File | null>(null);
  const [estadoExtraccion, setEstadoExtraccion] = useState<EstadoExtraccion>({
    fase: "inactiva",
  });
  const [cvTexto, setCvTexto] = useState("");
  const [vacanteTexto, setVacanteTexto] = useState("");
  const [resultado, setResultado] = useState<ResultadoAnalisis | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Guard síncrono contra el doble envío: entre dos clics rápidos el estado de
  // React todavía no se ha actualizado. El botón deshabilitado es la primera
  // barrera; este, la segunda.
  const enviandoRef = useRef(false);
  // Extracción vigente: cada cambio de archivo la invalida. Si se eligen
  // varios archivos seguidos, las respuestas pueden llegar en cualquier orden
  // y solo debe aplicarse la de la última selección; quitar el archivo
  // descarta también la extracción en vuelo.
  const extraccionVigenteRef = useRef(0);
  const contenedorRef = useRef<HTMLDivElement>(null);
  const primerRenderizado = useRef(true);
  const enResultados = resultado !== null;

  function cambiarCv(valor: string) {
    // Editar el texto durante una extracción en vuelo la cancela: el texto
    // del editor pasa a ser el CV y la respuesta tardía no debe pisarlo (el
    // token invalida esa extracción completa).
    if (estadoExtraccion.fase === "extrayendo") {
      extraccionVigenteRef.current += 1;
      setEstadoExtraccion({ fase: "inactiva" });
    }
    setCvTexto(valor);
    setError(null);
  }

  function cambiarVacante(valor: string) {
    setVacanteTexto(valor);
    setError(null);
  }

  async function extraer(archivoElegido: File): Promise<void> {
    const vigente = extraccionVigenteRef.current;
    setEstadoExtraccion({ fase: "extrayendo" });
    const respuesta = await solicitarExtraccion(archivoElegido);
    // La selección más reciente (o haber quitado el archivo) reemplazó esta
    // extracción: su resultado se descarta completo, sea éxito o error.
    if (extraccionVigenteRef.current !== vigente) return;
    if (respuesta.ok) {
      setCvTexto(respuesta.resultado.texto);
      setEstadoExtraccion({
        fase: "completada",
        excedeLimite: respuesta.resultado.excedeLimite,
        totalCaracteres: respuesta.resultado.totalCaracteres,
      });
    } else {
      setEstadoExtraccion({ fase: "error", mensaje: respuesta.mensaje });
    }
  }

  function cambiarArchivo(nuevo: File | null) {
    // Invalida la extracción en vuelo, si la hay.
    extraccionVigenteRef.current += 1;
    setArchivo(nuevo);
    // El texto anterior deja de corresponder al CV en cuanto cambia el
    // archivo: se descarta ya, no tras la extracción, para que un fallo no
    // deje texto huérfano de otro documento.
    setCvTexto("");
    setError(null);
    if (nuevo === null) {
      setEstadoExtraccion({ fase: "inactiva" });
      return;
    }
    void extraer(nuevo);
  }

  async function analizar() {
    if (enviandoRef.current) return;
    enviandoRef.current = true;
    setCargando(true);
    setError(null);
    // Mientras dura la solicitud, las entradas, la modalidad y el archivo
    // quedan bloqueados: el resultado debe corresponder exactamente a lo
    // enviado.
    const respuesta = await solicitarAnalisis({ cvTexto, vacanteTexto });
    enviandoRef.current = false;
    setCargando(false);
    if (respuesta.ok) {
      setResultado(respuesta.resultado);
    } else {
      setError(respuesta.mensaje);
    }
  }

  function volverAEntrada() {
    setResultado(null);
    setError(null);
  }

  // Anuncio del cambio de vista (patrón SPA de una página): el botón que lo
  // dispara se desmonta y el foco caería en <body>; el encabezado de la vista
  // que llega lo recibe para que el lector de pantalla lo anuncie.
  useEffect(() => {
    if (primerRenderizado.current) {
      primerRenderizado.current = false;
      return;
    }
    contenedorRef.current?.querySelector("h1")?.focus();
  }, [enResultados]);

  return (
    <div ref={contenedorRef}>
      {resultado !== null ? (
        <PantallaResultados
          cvTexto={cvTexto}
          resultado={resultado}
          esDemo={false}
          onVolver={volverAEntrada}
        />
      ) : (
        <PantallaEntrada
          modalidad={modalidad}
          onCambiarModalidad={setModalidad}
          archivo={archivo}
          onCambiarArchivo={cambiarArchivo}
          estadoExtraccion={estadoExtraccion}
          cvTexto={cvTexto}
          onCambiarCv={cambiarCv}
          vacanteTexto={vacanteTexto}
          onCambiarVacante={cambiarVacante}
          cargando={cargando}
          error={error}
          onAnalizar={analizar}
        />
      )}
    </div>
  );
}
