import { useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** An HTML tooltip (wraps long text, stays inside the window) instead of the native `title`. */
export function HoverTip({ content, disabled = false, children }: { content: ReactNode; disabled?: boolean; children: (props: { onMouseEnter: () => void; onMouseLeave: () => void; ref: React.RefObject<HTMLDivElement> }) => ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<number>();
  const [pos, setPos] = useState<{ left: number; width: number; top: number } | null>(null);

  const show = () => {
    if (disabled) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const r = ref.current?.getBoundingClientRect();
      if (!r) return;
      // Full width of the sidebar the row lives in.
      const side = ref.current?.closest('aside')?.getBoundingClientRect();
      const left = side ? side.left + 8 : r.left;
      const width = side ? side.width - 16 : 320;
      setPos({ left, width, top: r.bottom + 4 });
    }, 350);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    setPos(null);
  };

  return (
    <>
      {children({ onMouseEnter: show, onMouseLeave: hide, ref })}
      {pos &&
        createPortal(
          <div
            role="tooltip"
            style={{ left: pos.left, top: pos.top, width: pos.width }}
            className="pointer-events-none fixed z-[100] rounded-lg border border-border bg-secondary px-3 py-2 text-xs leading-snug text-foreground shadow-xl"
          >
            {content}
          </div>,
          document.body,
        )}
    </>
  );
}
