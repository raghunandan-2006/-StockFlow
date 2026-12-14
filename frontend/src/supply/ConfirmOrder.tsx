import { useId, useRef } from "react";

// F06/F22. Native modal isolation and Escape. The first action is always safe.
export function ConfirmOrder({
  label,
  question,
  disabled,
  confirm,
}: {
  label: string;
  question: string;
  disabled: boolean;
  confirm: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={trigger}
        disabled={disabled}
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        {label}
      </button>
      <dialog ref={dialog} aria-labelledby={id} onClose={() => trigger.current?.focus()}>
        <h3 id={id}>{question}</h3>
        <div className="actions">
          <button className="quiet" onClick={() => dialog.current?.close()}>
            Go back
          </button>
          <button
            disabled={disabled}
            onClick={() => {
              dialog.current?.close();
              confirm();
            }}
          >
            {label}
          </button>
        </div>
      </dialog>
    </>
  );
}
