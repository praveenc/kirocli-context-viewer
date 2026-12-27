// One tooltip for the whole page. An element asks for it with data-tip, on hover and on keyboard focus.
import { useEffect, useRef, type JSX } from "react";

export function Tooltip(): JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tt = ref.current!;
    let on: Element | null = null;
    const hide = (): void => {
      on?.removeAttribute("aria-describedby");
      on = null;
      tt.classList.remove("on");
    };
    const show = (el: Element): void => {
      hide();
      on = el;
      tt.textContent = el.getAttribute("data-tip");
      el.setAttribute("aria-describedby", tt.id);
      tt.classList.add("on");
      const r = el.getBoundingClientRect();
      const x = Math.max(8, Math.min(innerWidth - tt.offsetWidth - 8, r.left + r.width / 2 - tt.offsetWidth / 2));
      const below = r.bottom + 8;
      tt.style.left = `${x}px`;
      tt.style.top = `${below + tt.offsetHeight > innerHeight - 8 ? Math.max(8, r.top - tt.offsetHeight - 8) : below}px`;
    };
    const tipOf = (e: globalThis.Event): Element | null => {
      const el = e.target instanceof Element ? e.target.closest("[data-tip]") : null;
      return el?.getAttribute("data-tip") ? el : null;
    };
    const over = (e: globalThis.Event): void => {
      const el = tipOf(e);
      if (!el) hide();
      else if (el !== on) show(el);
    };
    const focus = (e: globalThis.Event): void => {
      const el = tipOf(e);
      if (el && (e.target as Element).matches(":focus-visible")) show(el);
      else hide();
    };
    const key = (e: KeyboardEvent): void => {
      if (e.key === "Escape") hide();
    };
    document.addEventListener("pointerover", over);
    document.addEventListener("focusin", focus);
    document.addEventListener("pointerdown", hide);
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", hide, { passive: true, capture: true });
    return () => {
      document.removeEventListener("pointerover", over);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("pointerdown", hide);
      document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", hide, { capture: true });
    };
  }, []);
  return <div ref={ref} id="tooltip" className="tooltip" role="tooltip" />;
}
