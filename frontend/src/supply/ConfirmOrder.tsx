import { useLanguage } from "../language";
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
  const { t } = useLanguage();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={trigger}
        className={label === "Cancel remaining" ? "danger" : ""}
        disabled={disabled}
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        {t(label)}
      </button>
      <dialog ref={dialog} aria-labelledby={id} onClose={() => trigger.current?.focus()}>
        <h3 id={id}>{t(question)}</h3>
        <div className="actions">
          <button className="quiet" onClick={() => dialog.current?.close()}>
            {t("Go back")}
          </button>
          <button
            className={label === "Cancel remaining" ? "danger" : ""}
            disabled={disabled}
            onClick={() => {
              dialog.current?.close();
              confirm();
            }}
          >
            {t(label)}
          </button>
        </div>
      </dialog>
    </>
  );
}
