"use client";

import { ArrowRight } from "lucide-react";
import { esEntradaAnalizable } from "@/lib/analizar.ts";
import { LIMITE_CV, LIMITE_VACANTE } from "@/modules/analyzer/schemas.ts";
import { AccionesEntrada } from "./acciones-entrada.tsx";
import { AvisoPrivacidad } from "./aviso-privacidad.tsx";
import { CargaArchivo } from "./carga-archivo.tsx";
import type { EstadoExtraccion } from "./estado-extraccion.ts";
import { EditorTexto } from "./editor-texto.tsx";
import { SelectorModalidad, type Modalidad } from "./selector-modalidad.tsx";

/**
 * Punto de entrada de la aplicación: CV (archivo o texto) y descripción de la
 * vacante. Presentacional: todo el estado vive en FlujoAnalisis para que
 * «Volver a la entrada» no pierda la sesión, y «Continuar revisión» retoma
 * los resultados guardados. Al elegir un archivo, el texto se
 * extrae automáticamente en POST /api/extract (solo a nuestro servidor: el
 * archivo nunca va a OpenRouter) y se abre en un editor compartido por ambas
 * pestañas; ese texto se envía únicamente al pulsar «Analizar mi CV»
 * (POST /api/analyze).
 */
export function PantallaEntrada({
  modalidad,
  onCambiarModalidad,
  archivo,
  onCambiarArchivo,
  estadoExtraccion,
  cvTexto,
  onCambiarCv,
  vacanteTexto,
  onCambiarVacante,
  cargando,
  error,
  onAnalizar,
  puedeContinuarRevision,
  onContinuarRevision,
}: {
  modalidad: Modalidad;
  onCambiarModalidad: (modalidad: Modalidad) => void;
  archivo: File | null;
  onCambiarArchivo: (archivo: File | null) => void;
  /** Estado de la extracción del archivo actual. */
  estadoExtraccion: EstadoExtraccion;
  cvTexto: string;
  onCambiarCv: (valor: string) => void;
  vacanteTexto: string;
  onCambiarVacante: (valor: string) => void;
  /** Una solicitud de análisis está en curso: se bloquean las ediciones para que el resultado corresponda exactamente a lo enviado. */
  cargando: boolean;
  /** Mensaje fijo del último fallo del análisis; null si no hay fallo pendiente. */
  error: string | null;
  onAnalizar: () => void;
  /** Hay un análisis anterior guardado cuya revisión puede retomarse. */
  puedeContinuarRevision: boolean;
  /** Volver a los resultados guardados (cambio de vista, sin navegación). */
  onContinuarRevision: () => void;
}) {
  const tieneDatos =
    archivo !== null || cvTexto.trim().length > 0 || vacanteTexto.trim().length > 0;
  // La habilitación es la regla del schema del analyzer, la misma que valida
  // el servidor, y vale en ambas pestañas: el CV siempre es este editor.
  const puedeAnalizar = esEntradaAnalizable(cvTexto, vacanteTexto);

  // Aviso de recorte: visible mientras el texto venga de una extracción que
  // excedió el límite, también tras cambiar a «Pegar texto». Habla del
  // documento (hecho pasado): el texto actual puede haberse editado.
  const avisoTruncado =
    estadoExtraccion.fase === "completada" && estadoExtraccion.excedeLimite
      ? `El documento tiene ${estadoExtraccion.totalCaracteres.toLocaleString("es")} caracteres y solo se extrajeron los primeros ${LIMITE_CV.toLocaleString("es")}: falta contenido del final. Revisa qué queda fuera o pega en «Pegar texto» el texto que prefieras analizar (hasta ${LIMITE_CV.toLocaleString("es")} caracteres).`
      : null;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-10 px-4 py-10 sm:py-14">
      <header className="flex flex-col gap-3">
        {/* Enfocable solo por código: el cambio de vista de FlujoAnalisis lo recibe para anunciar la pantalla (SPA de una página). */}
        <h1 tabIndex={-1} className="font-heading text-4xl font-bold leading-[1.05] tracking-tight text-foreground sm:text-5xl">
          Tu CV, afinado para la vacante que quieres<span className="text-coral" aria-hidden="true">.</span>
        </h1>
        <p className="max-w-xl text-base leading-relaxed text-muted-foreground">
          Proporciona tu CV y la descripción de la vacante: CV Optimizer detecta los requisitos, estima
          tu compatibilidad y propone mejoras de redacción respaldadas por la evidencia de tu
          documento. Sin inventar nada.
        </p>
        {/* Retoma la revisión guardada; se esconde mientras se analiza, porque
            el resultado de esa solicitud la reemplazará. */}
        {puedeContinuarRevision && !cargando ? (
          <button
            type="button"
            onClick={onContinuarRevision}
            className="flex w-fit items-center gap-1.5 rounded-md text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <ArrowRight className="size-4" aria-hidden="true" />
            Continuar revisión
          </button>
        ) : null}
      </header>

      <section aria-labelledby="seccion-cv" className="flex flex-col gap-3">
        <div className="flex items-baseline gap-3">
          <span aria-hidden="true" className="font-mono text-sm font-medium text-primary">
            01
          </span>
          <h2 id="seccion-cv" className="font-heading text-2xl font-semibold tracking-tight">
            Tu CV
          </h2>
        </div>
        <p className="text-sm text-muted-foreground">
          Sube un archivo PDF o DOCX de hasta 5 MB, o pega el texto directamente.
        </p>
        <SelectorModalidad
          modalidad={modalidad}
          onCambiar={onCambiarModalidad}
          deshabilitado={cargando}
          panelArchivo={
            <div className="flex flex-col gap-4">
              <CargaArchivo
                archivo={archivo}
                onCambiar={onCambiarArchivo}
                estado={estadoExtraccion}
                deshabilitado={cargando}
              />
              {estadoExtraccion.fase === "completada" && (
                <EditorTexto
                  etiqueta="Texto extraído de tu CV"
                  valor={cvTexto}
                  onCambiar={onCambiarCv}
                  limite={LIMITE_CV}
                  filas={12}
                  descripcion="Revisa y corrige el texto extraído antes de analizar: el análisis usará exactamente este texto."
                  aviso={avisoTruncado}
                  deshabilitado={cargando}
                />
              )}
            </div>
          }
          panelTexto={
            <EditorTexto
              etiqueta="Texto de tu CV"
              valor={cvTexto}
              onCambiar={onCambiarCv}
              limite={LIMITE_CV}
              filas={12}
              placeholder={"Pega aquí el texto completo de tu CV…\n\nIncluye tu experiencia, formación, habilidades e idiomas."}
              descripcion="Pega el contenido de tu CV tal como está: el análisis usará exactamente este texto."
              aviso={avisoTruncado}
              deshabilitado={cargando}
            />
          }
        />
      </section>

      <section aria-labelledby="seccion-vacante" className="flex flex-col gap-3">
        <div className="flex items-baseline gap-3">
          <span aria-hidden="true" className="font-mono text-sm font-medium text-primary">
            02
          </span>
          <h2 id="seccion-vacante" className="font-heading text-2xl font-semibold tracking-tight">
            La vacante
          </h2>
        </div>
        <EditorTexto
          etiqueta="Descripción de la vacante"
          valor={vacanteTexto}
          onCambiar={onCambiarVacante}
          limite={LIMITE_VACANTE}
          filas={8}
          placeholder="Pega aquí la descripción completa de la oferta laboral: responsabilidades, requisitos, tecnologías y lo que pida la empresa."
          descripcion="La publicación de la vacante contra la que se comparará tu CV."
          deshabilitado={cargando}
        />
      </section>

      <AvisoPrivacidad />

      <AccionesEntrada
        tieneDatos={tieneDatos}
        modalidad={modalidad}
        estadoExtraccion={estadoExtraccion}
        puedeAnalizar={puedeAnalizar}
        cargando={cargando}
        error={error}
        onAnalizar={onAnalizar}
      />
    </div>
  );
}
