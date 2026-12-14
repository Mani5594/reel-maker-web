/** Material Symbols (Outlined), served from the local font package. */
export function Icon({ name, className = "", fill = false }: { name: string; className?: string; fill?: boolean }) {
  return <span className={`ms ${fill ? "fill" : ""} ${className}`} aria-hidden="true">{name}</span>;
}
