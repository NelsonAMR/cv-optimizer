import { ShieldCheck } from "lucide-react";

/**
 * Aviso de privacidad (constitution.md: avisar antes de enviar texto a un
 * proveedor externo). Describe el funcionamiento futuro de la versión
 * conectada; la demo actual no envía ningún dato a ningún proveedor externo.
 */
export function AvisoPrivacidad() {
  return (
    <aside
      aria-label="Privacidad de tus datos"
      className="flex items-start gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4"
    >
      <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
      <p className="text-sm leading-relaxed text-foreground">
        <strong className="font-semibold">Privacidad.</strong> En la versión conectada, el texto de tu
        CV y la descripción de la vacante se enviarán a OpenRouter y a un proveedor externo de IA para
        realizar el análisis. Esta versión todavía no está conectada: ahora mismo no se envía ningún
        dato a ningún proveedor externo y todo lo que introduzcas permanece en tu navegador.
      </p>
    </aside>
  );
}