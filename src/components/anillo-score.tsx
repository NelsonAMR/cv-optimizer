/**
 * Anillo de progreso del puntaje estimado. Solo presentación: el valor lo
 * calcula el analyzer con su propia fórmula; aquí no se recalcula nada.
 */
export function AnilloScore({ score }: { score: number }) {
  const radio = 52;
  const circunferencia = Number((2 * Math.PI * radio).toFixed(2));
  const avance = Number((circunferencia * (1 - score / 100)).toFixed(2));

  return (
    <div className="relative size-32 shrink-0" role="img" aria-label={`Puntaje estimado: ${score} de 100`}>
      <svg viewBox="0 0 128 128" className="size-full -rotate-90" aria-hidden="true">
        <circle cx="64" cy="64" r={radio} fill="none" stroke="var(--muted)" strokeWidth="10" />
        <circle
          cx="64"
          cy="64"
          r={radio}
          fill="none"
          stroke="var(--primary)"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={circunferencia}
          strokeDashoffset={avance}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-heading text-4xl font-bold leading-none text-foreground">{score}</span>
        <span className="mt-1.5 text-xs text-muted-foreground">de 100</span>
      </div>
    </div>
  );
}