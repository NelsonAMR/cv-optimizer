import { ShieldCheck } from "lucide-react";

/**
 * Aviso de privacidad (constitution.md: avisar antes de enviar texto a un
 * proveedor externo). Distingue las dos entregas de datos: el archivo se envía
 * solo a nuestro servidor para extraer el texto (nunca a OpenRouter ni a
 * terceros, y sin almacenarlo); el texto del CV y la vacante se envían a
 * OpenRouter y a un proveedor externo de IA únicamente al pulsar
 * «Analizar mi CV».
 */
export function AvisoPrivacidad() {
  return (
    <aside
      aria-label="Privacidad de tus datos"
      className="flex items-start gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4"
    >
      <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
      <p className="text-sm leading-relaxed text-foreground">
        <strong className="font-semibold">Privacidad.</strong> Al subir un archivo, se envía a
        nuestro servidor únicamente para extraer su texto: el archivo no se envía a OpenRouter ni a
        ningún tercero, y no lo guardamos. Al pulsar «Analizar mi CV», el texto de tu CV y la
        descripción de la vacante se envían a OpenRouter y a un proveedor externo de IA para
        realizar el análisis; la solicitud exige proveedores que no recopilen tus datos. Este sitio
        no guarda nada: no hay base de datos, cuentas ni historial.
      </p>
    </aside>
  );
}
