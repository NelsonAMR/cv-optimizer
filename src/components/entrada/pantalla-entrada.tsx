"use client";

import { useState } from "react";
import { LIMITE_CV, LIMITE_VACANTE } from "@/modules/analyzer/schemas.ts";
import { AccionesEntrada } from "./acciones-entrada.tsx";
import { AvisoPrivacidad } from "./aviso-privacidad.tsx";
import { CargaArchivo } from "./carga-archivo.tsx";
import { EditorTexto } from "./editor-texto.tsx";
import { SelectorModalidad, type Modalidad } from "./selector-modalidad.tsx";

/**
 * Punto de entrada de la aplicación: CV (archivo o texto) y descripción de la
 * vacante. El estado es local y efímero: solo vive mientras el usuario está en
 * esta pantalla y nunca se envía a un servidor (esta etapa es solo frontend).
 */
export function PantallaEntrada() {
  const [modalidad, setModalidad] = useState<Modalidad>("archivo");
  const [archivo, setArchivo] = useState<File | null>(null);
  const [cvTexto, setCvTexto] = useState("");
  const [vacanteTexto, setVacanteTexto] = useState("");

  const tieneDatos =
    archivo !== null || cvTexto.trim().length > 0 || vacanteTexto.trim().length > 0;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-10 px-4 py-10 sm:py-14">
      <header className="flex flex-col gap-3">
        <h1 className="font-heading text-4xl font-bold leading-[1.05] tracking-tight text-foreground sm:text-5xl">
          Tu CV, afinado para la vacante que quieres<span className="text-coral" aria-hidden="true">.</span>
        </h1>
        <p className="max-w-xl text-base leading-relaxed text-muted-foreground">
          Proporciona tu CV y la descripción de la vacante: CV Optimizer detecta los requisitos, estima
          tu compatibilidad y propone mejoras de redacción respaldadas por la evidencia de tu
          documento. Sin inventar nada.
        </p>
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
          onCambiar={setModalidad}
          panelArchivo={<CargaArchivo archivo={archivo} onCambiar={setArchivo} />}
          panelTexto={
            <EditorTexto
              etiqueta="Texto de tu CV"
              valor={cvTexto}
              onCambiar={setCvTexto}
              limite={LIMITE_CV}
              filas={12}
              placeholder={"Pega aquí el texto completo de tu CV…\n\nIncluye tu experiencia, formación, habilidades e idiomas."}
              descripcion="Pega el contenido de tu CV tal como está: podrás corregirlo antes de analizar en la versión conectada."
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
          onCambiar={setVacanteTexto}
          limite={LIMITE_VACANTE}
          filas={8}
          placeholder="Pega aquí la descripción completa de la oferta laboral: responsabilidades, requisitos, tecnologías y lo que pida la empresa."
          descripcion="La publicación de la vacante contra la que se comparará tu CV."
        />
      </section>

      <AvisoPrivacidad />

      <AccionesEntrada tieneDatos={tieneDatos} />
    </div>
  );
}