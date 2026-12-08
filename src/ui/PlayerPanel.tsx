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
    const focusable=()=>Array.from(dialog.querySelectorAll<HTMLElement>("button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]"))
      .filter(node=>node.tabIndex>=0&&!node.closest("[inert]")&&node.getClientRects().length>0);
    const trap=(event:KeyboardEvent)=>{
      if(native||event.key!=="Tab")return;
      const items=focusable(),first=items[0],last=items[items.length-1];
      if(!first){event.preventDefault();dialog.focus();return;}
      const focused=document.activeElement;
      if(!dialog.contains(focused)||(event.shiftKey?focused===first:focused===last)){
        event.preventDefault();(event.shiftKey?last:first).focus();
      }
    };
    dialog.addEventListener("keydown",trap);
    (focusable()[0]??dialog).focus();
    return () => {
      dialog.removeEventListener("keydown",trap);
      if (native) dialog.close();
      else siblings.forEach(node => { node.inert = false; });
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({preventScroll:true});
    };
  }, []);
  return <dialog ref={dialogRef} className={"player-panel " + (drawer ? "queue-drawer-shade" : "modal-shade")}
    aria-modal="true" aria-label={label} tabIndex={-1}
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
