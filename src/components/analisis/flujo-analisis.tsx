"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import type { EstadoExtraccion } from "@/components/entrada/estado-extraccion.ts";
import { PantallaEntrada } from "@/components/entrada/pantalla-entrada.tsx";
import type { Modalidad } from "@/components/entrada/selector-modalidad.tsx";
import { PantallaResultados } from "@/components/resultado/pantalla-resultados.tsx";
import { crearEstadoRevision, reductorRevision } from "@/components/resultado/estado.ts";
import { solicitarAnalisis } from "@/lib/analizar.ts";
import { solicitarExtraccion } from "@/lib/extraer.ts";
import type { ResultadoAnalisis } from "@/modules/analyzer/schemas.ts";

/**
 * Flujo completo en una sola página: entrada → análisis → resultados.
 *
 * Todo el estado de la sesión vive aquí —entradas, modalidad, archivo,
 * extracción, resultado, carga y error— porque este componente nunca se
 * desmonta al cambiar de vista: así «Volver a la entrada» conserva lo
 * introducido y la revisión de las sugerencias, sin URL, sin persistencia ni
 * estado global, y sin documentos sensibles en la ruta. «Continuar revisión»
 * regresa a los resultados guardados; un análisis nuevo los reemplaza enteros
 * (revisión incluida, que parte de cero) y un análisis fallido no toca el
 * resultado ni la revisión anteriores.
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
  // Revisión de sugerencias: vive aquí para sobrevivir a «Volver a la
  // entrada». Se reinicia entera al completar un análisis nuevo.
  const [estadoRevision, dispatchRevision] = useReducer(
    reductorRevision,
    0,
    crearEstadoRevision,
  );
  // Vista activa: «Volver a la entrada» esconde los resultados sin
  // descartarlos; «Continuar revisión» los vuelve a mostrar.
  const [vista, setVista] = useState<"entrada" | "resultados">("entrada");
  // Texto analizado, congelado en el momento del análisis: la revisión y el
  // CV mostrado en resultados corresponden exactamente a lo enviado, aunque el
  // usuario edite el editor al volver a la entrada.
  const [cvAnalizado, setCvAnalizado] = useState("");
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
  const enResultados = vista === "resultados" && resultado !== null;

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
      // Análisis nuevo: el resultado anterior y su revisión se descartan
      // enteros. La revisión parte de cero con las sugerencias nuevas y el
      // CV analizado se congela tal como se envió.
      setResultado(respuesta.resultado);
      setCvAnalizado(cvTexto);
      dispatchRevision({
        tipo: "reiniciar",
        cantidad: respuesta.resultado.suggestions.length,
      });
      setVista("resultados");
    } else {
      // El fallo no toca el resultado ni la revisión anteriores: siguen
      // disponibles para continuarlas desde la entrada.
      setError(respuesta.mensaje);
    }
  }

  function volverAEntrada() {
    // Esconde los resultados sin descartarlos: la revisión queda disponible
    // para «Continuar revisión».
    setVista("entrada");
    setError(null);
  }

  function continuarRevision() {
    setVista("resultados");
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
      {enResultados ? (
        <PantallaResultados
          cvTexto={cvAnalizado}
          resultado={resultado}
          estado={estadoRevision}
          dispatch={dispatchRevision}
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
          puedeContinuarRevision={resultado !== null}
          onContinuarRevision={continuarRevision}
        />
      )}
    </div>
  );
}
