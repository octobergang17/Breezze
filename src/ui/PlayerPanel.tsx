import { useLayoutEffect, useRef, type ReactNode } from "react";

type Props = {
  label: string;
  className: string;
  drawer?: boolean;
  onDismiss: () => void;
  children: ReactNode;
};

export function PlayerPanel({ label, className, drawer, onDismiss, children }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const trigger = document.activeElement;
    const native = typeof dialog.showModal === "function";
    const siblings = Array.from(dialog.parentElement?.children ?? [])
      .filter((node): node is HTMLElement => node instanceof HTMLElement && node !== dialog && !node.inert);
    if (native) dialog.showModal();
    else {
      dialog.open = true;
      siblings.forEach(node => { node.inert = true; });
    }
    dialog.querySelector("button")?.focus();
    return () => {
      if (native) dialog.close();
      else siblings.forEach(node => { node.inert = false; });
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({preventScroll:true});
    };
  }, []);
  return <dialog ref={dialogRef} className={"player-panel " + (drawer ? "queue-drawer-shade" : "modal-shade")}
    aria-modal="true" aria-label={label}
    onCancel={event => { event.preventDefault(); onDismiss(); }}
    onKeyDown={event => {
      if (event.key === "Escape") {
        event.stopPropagation();
        event.preventDefault();
        onDismiss();
      }
    }}
    onClick={event => { if (event.target === event.currentTarget) onDismiss(); }}>
    <section className={className}>{children}</section>
  </dialog>;
}
