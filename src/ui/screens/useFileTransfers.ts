import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { ProjectNode } from "@/engine";
import { pickProjectDirectory } from "@/platform/runtime";
import { transferProjectItems } from "@/platform/desktopService";
import { toast } from "sonner";

export type PendingTransfer = { sources: string[]; destination: string; copy: boolean };

/** Pointer gestures coexist with Tauri's native external drop handler on Windows. */
export function useFileTransfers({
  root,
  enabled,
  active,
  container,
  refresh,
}: {
  root: string | undefined;
  enabled: boolean;
  active: boolean;
  container: RefObject<HTMLDivElement | null>;
  refresh: () => Promise<void>;
}) {
  const [pending, setPending] = useState<PendingTransfer | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [hovered, setHovered] = useState<string | null>(null);
  const gesture = useRef<{ path: string; x: number; y: number; started: boolean } | null>(null);
  const suppressClick = useRef(false);
  const folderAt = useCallback(
    (x: number, y: number) => {
      const element = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-drop-folder]");
      return element && container.current?.contains(element)
        ? (element.dataset["dropFolder"] ?? null)
        : null;
    },
    [container],
  );
  const start = useCallback(
    (event: ReactPointerEvent, node: ProjectNode) => {
      suppressClick.current = false;
      if (
        !enabled ||
        !active ||
        busyRef.current ||
        pending ||
        node.path === root ||
        event.button !== 0
      )
        return;
      gesture.current = { path: node.path, x: event.clientX, y: event.clientY, started: false };
    },
    [enabled, active, pending, root],
  );
  const consumeClick = useCallback(() => {
    const skip = suppressClick.current;
    suppressClick.current = false;
    return skip;
  }, []);
  useEffect(() => {
    if (!enabled || !active) {
      gesture.current = null;
      setHovered(null);
      setPending(null);
      return;
    }
    const move = (event: PointerEvent) => {
      const current = gesture.current;
      if (!current) return;
      if (Math.hypot(event.clientX - current.x, event.clientY - current.y) > 6)
        current.started = true;
      if (current.started) {
        event.preventDefault();
        setHovered(folderAt(event.clientX, event.clientY));
      }
    };
    const up = (event: PointerEvent) => {
      const current = gesture.current;
      gesture.current = null;
      setHovered(null);
      if (!current?.started) return;
      suppressClick.current = true;
      const destination = folderAt(event.clientX, event.clientY);
      if (destination) setPending({ sources: [current.path], destination, copy: false });
    };
    const cancel = () => {
      gesture.current = null;
      setHovered(null);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancel();
    };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key);
    window.addEventListener("blur", cancel);
    return () => {
      cancel();
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key);
      window.removeEventListener("blur", cancel);
    };
  }, [enabled, active, folderAt]);
  useEffect(() => {
    if (!enabled || !active || pending || busy) return;
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    void import("@tauri-apps/api/webview")
      .then(async ({ getCurrentWebview }) => {
        const stop = await getCurrentWebview().onDragDropEvent(({ payload }) => {
          if (cancelled || busyRef.current) return;
          if (payload.type === "leave") {
            setHovered(null);
            return;
          }
          const destination = folderAt(
            payload.position.x / window.devicePixelRatio,
            payload.position.y / window.devicePixelRatio,
          );
          setHovered(destination);
          if (payload.type === "drop") {
            setHovered(null);
            if (destination && payload.paths.length)
              setPending({ sources: payload.paths, destination, copy: true });
          }
        });
        if (cancelled) stop();
        else unlisten = stop;
      })
      .catch(() => {
        if (!cancelled) toast.error("Could not listen for external file drops.");
      });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [enabled, active, pending, busy, folderAt]);
  const chooseDestination = useCallback(
    async (source: string) => {
      if (!enabled || busyRef.current || source === root) return;
      try {
        const destination = await pickProjectDirectory();
        if (destination) setPending({ sources: [source], destination, copy: false });
      } catch {
        toast.error("Could not choose the destination folder.");
      }
    },
    [enabled, root],
  );
  const confirm = async () => {
    if (!root || !enabled || !pending || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await transferProjectItems(root, pending.sources, pending.destination, pending.copy);
      toast.success(pending.copy ? "Items copied into the project" : "Item moved");
    } catch (error) {
      toast.error(
        typeof error === "string"
          ? error
          : error instanceof Error
            ? error.message
            : "Transfer failed. No existing files were overwritten.",
      );
    } finally {
      setPending(null);
      // Even a partially completed batch must be reflected by the canonical full analysis.
      await refresh().finally(() => {
        busyRef.current = false;
        setBusy(false);
      });
    }
  };
  return { pending, setPending, busy, hovered, start, consumeClick, chooseDestination, confirm };
}
