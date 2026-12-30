/**
 * Estado de la extracción del archivo del CV. Vive en FlujoAnalisis (dueño de
 * toda la sesión) y lo consumen los componentes de la entrada: la ficha del
 * archivo (carga, éxito, error) y el editor del texto extraído.
 */
export type EstadoExtraccion =
  | { fase: "inactiva" }
  | { fase: "extrayendo" }
  | { fase: "completada"; excedeLimite: boolean; totalCaracteres: number }
  | { fase: "error"; mensaje: string };
