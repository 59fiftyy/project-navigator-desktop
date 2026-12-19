import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Controls, ControlButton } from "@xyflow/react";
import { Maximize, Minimize } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { isDesktopRuntime } from "@/platform/runtime";
import { setWindowFullscreen } from "@/platform/desktopService";
import { cn } from "@/lib/utils";

const FullscreenContext = createContext({ active: false, busy: false, toggle: () => {} });

/** Keep the graph mounted while expanding the native window or browser fullscreen element. */
export function GraphWorkspace({ children, enabled }: { children: ReactNode; enabled: boolean }) {
  const element = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const restoreNative = useRef<boolean | null>(null);

  const toggle = async () => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    try {
      if (isDesktopRuntime()) {
        if (active) {
          await setWindowFullscreen(restoreNative.current ?? false);
          restoreNative.current = null;
          setActive(false);
        } else {
          restoreNative.current = await setWindowFullscreen(true);
          setActive(true);
        }
      } else if (document.fullscreenElement === element.current) {
        await document.exitFullscreen();
      } else {
        await element.current?.requestFullscreen();
      }
    } catch {
      toast.error("Could not change full screen. Please try again.");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };

  useEffect(() => {
    const changed = () => setActive(document.fullscreenElement === element.current);
    document.addEventListener("fullscreenchange", changed);
    return () => {
      document.removeEventListener("fullscreenchange", changed);
      if (restoreNative.current !== null)
        void setWindowFullscreen(restoreNative.current).catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && isDesktopRuntime()) {
        event.preventDefault();
        void toggle();
      }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  });

  return (
    <FullscreenContext.Provider value={{ active, busy, toggle: () => void toggle() }}>
      <div
        ref={element}
        data-testid="graph-workspace"
        className={cn(
          "flex min-h-0 flex-1 flex-col bg-background",
          active && "fixed inset-0 z-[60] h-screen w-screen",
        )}
      >
        {active && enabled ? (
          <div className="flex shrink-0 items-center justify-between border-b border-border bg-surface px-6 py-2">
            <span className="text-xs text-muted-foreground">Press Esc to exit full screen</span>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void toggle()}>
              <Minimize className="size-4" />
              Exit full screen
            </Button>
          </div>
        ) : null}
        {children}
      </div>
    </FullscreenContext.Provider>
  );
}

export function GraphControls() {
  const { active, busy, toggle } = useContext(FullscreenContext);
  const Icon = active ? Minimize : Maximize;
  const label = active ? "Exit full screen" : "Full screen";
  return (
    <Controls showInteractive={false}>
      <ControlButton title={label} aria-label={label} disabled={busy} onClick={toggle}>
        <Icon className="size-4" />
      </ControlButton>
    </Controls>
  );
}
