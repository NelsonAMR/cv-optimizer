"use client";

import { useRef, useState, type DragEvent } from "react";
import { FileText, FileUp, Info, X } from "lucide-react";
import { Button } from "@/components/ui/button.tsx";

/** Límite de archivo (docs/product/MVP.md, sección Entrada). */
export const LIMITE_ARCHIVO = 5 * 1024 * 1024;

const EXTENSIONES = new Set([".pdf", ".docx"]);
const MIMES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

function extensionDe(nombre: string): string {
  const posicion = nombre.lastIndexOf(".");
  return posicion === -1 ? "" : nombre.slice(posicion).toLowerCase();
}

function formatearTamano(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toLocaleString("es", { maximumFractionDigits: 1 })} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString("es")} KB`;
}

/**
 * Validación razonable en el cliente (extensión, tipo MIME y tamaño). No
 * sustituye la validación futura en el servidor, y en esta etapa no se lee ni
 * se procesa el contenido del archivo: la extracción se habilitará después.
 */
function validar(candidato: File): string | null {
  if (!EXTENSIONES.has(extensionDe(candidato.name))) {
    return `«${candidato.name}» no es un PDF ni un DOCX. Elige uno de esos formatos.`;
  }
  if (candidato.type !== "" && !MIMES.has(candidato.type)) {
    return `El tipo de archivo («${candidato.type}») no corresponde a un PDF ni a un DOCX.`;
  }
  if (candidato.size > LIMITE_ARCHIVO) {
    return `El archivo pesa ${formatearTamano(candidato.size)} y supera el límite de 5 MB.`;
  }
  return null;
}

/** Carga del CV como archivo: explorador o arrastrar y soltar, con ficha del archivo. */
export function CargaArchivo({
  archivo,
  onCambiar,
}: {
  archivo: File | null;
  onCambiar: (archivo: File | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [arrastrando, setArrastrando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function seleccionar(lista: FileList | null) {
    const candidato = lista?.[0];
    if (!candidato) return;
    // Un archivo inválido no sustituye al válido que ya estuviera seleccionado.
    const fallo = validar(candidato);
    if (fallo !== null) {
      setError(fallo);
      return;
    }
    setError(null);
    onCambiar(candidato);
  }

  function alSoltar(evento: DragEvent<HTMLDivElement>) {
    evento.preventDefault();
    setArrastrando(false);
    seleccionar(evento.dataTransfer.files);
  }

  const extension = archivo === null ? "" : extensionDe(archivo.name);

  return (
    <div className="flex flex-col gap-3">
      {archivo === null ? (
        <div
          onDragOver={(evento) => {
            evento.preventDefault();
            setArrastrando(true);
          }}
          onDragLeave={(evento) => {
            // Solo se salió de verdad si el destino no es un hijo del dropzone
            // (pasar sobre el icono, el texto o el botón no apaga el resaltado).
            const destino = evento.relatedTarget;
            if (destino instanceof Node && evento.currentTarget.contains(destino)) return;
            setArrastrando(false);
          }}
          onDrop={alSoltar}
          className={
            arrastrando
              ? "flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-primary bg-primary/5 px-6 py-10 text-center"
              : "flex flex-col items-center gap-3 rounded-xl border-2 border-dashed border-border bg-muted/40 px-6 py-10 text-center transition-colors"
          }
        >
          <FileUp className="size-8 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">
            Arrastra aquí tu CV en PDF o DOCX (hasta 5 MB),
            <br />
            o selecciónalo desde tu equipo.
          </p>
          <Button onClick={() => inputRef.current?.click()}>Elegir archivo</Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
              <FileText className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground" title={archivo.name}>
                {archivo.name}
              </p>
              <p className="font-mono text-xs text-muted-foreground">
                {extension.replace(".", "").toUpperCase()} · {formatearTamano(archivo.size)}
              </p>
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => {
                onCambiar(null);
                setError(null);
              }}
              aria-label={`Quitar el archivo ${archivo.name}`}
            >
              <X />
            </Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              Todavía no se ha leído el contenido del archivo: la extracción del texto se
              habilitará en una siguiente etapa.
            </p>
            <Button variant="outline" size="sm" onClick={() => inputRef.current?.click()}>
              Sustituir archivo
            </Button>
          </div>
        </div>
      )}
      {error !== null && (
        <p role="alert" className="text-sm text-danger-text">
          {error}
        </p>
      )}
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        className="sr-only"
        onChange={(evento) => {
          seleccionar(evento.currentTarget.files);
          // Permite volver a elegir el mismo archivo tras quitarlo.
          evento.currentTarget.value = "";
        }}
      />
    </div>
  );
}