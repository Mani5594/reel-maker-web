/** An on/off switch (role="switch") with an optional visible label. */
export function Switch({ checked, onChange, label, disabled = false, title }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean; title?: string }) {
  return (
    <label className={`switch-row ${disabled ? "disabled" : ""}`} title={title}>
      <span>{label}</span>
      <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} className={`switch ${checked ? "on" : ""}`} onClick={() => onChange(!checked)}>
        <i />
      </button>
    </label>
  );
}
