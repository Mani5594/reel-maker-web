import { Icon } from "./Icon";

/** The message under an invalid field. Pair with `aria-invalid` and `aria-describedby={id}` on the input. */
export function FieldError({ id, children }: { id: string; children: React.ReactNode }) {
  return <span id={id} className="field-error" role="alert"><Icon name="error" />{children}</span>;
}

/** A dismissable error for a failed action such as an upload. Long messages scroll, line breaks are kept. */
export function ErrorBox({ text, onDismiss }: { text: string; onDismiss: () => void }) {
  return (
    <div className="error-box" role="alert">
      <Icon name="error" />
      <span className="mono">{text}</span>
      <button className="mini-btn" onClick={onDismiss}>Dismiss</button>
    </div>
  );
}
