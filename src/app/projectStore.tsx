import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";

import {
  loadProject,
  refreshProjectDocumentation,
  type EngineStage,
  type ProjectContext,
} from "@/engine";
import {
  getProjectFileSystem,
  isDesktopRuntime,
  pickProjectDirectory,
  DESKTOP_ONLY_MESSAGE,
} from "@/platform/runtime";
import { recordActivity } from "@/app/activityLog";
import {
  loadFileDragEnabled,
  saveFileDragEnabled,
  clearLastProjectPath,
  loadLastProjectPath,
  saveLastProjectPath,
} from "@/platform/projectStorage";

import { setFileDragEnabled } from "@/platform/desktopService";

export type AnalysisStatus = "idle" | "restoring" | "analyzing" | "ready" | "error";

interface ProjectState {
  status: AnalysisStatus;
  projectPath: string | null;
  context: ProjectContext | null;
  stage: EngineStage | null;
  error: string | null;
  desktop: boolean;
  fileDragEnabled: boolean;
  updateFileDragEnabled: (enabled: boolean) => Promise<void>;
  lastAnalyzedAt: Date | null;
  chooseProject: () => Promise<void>;
  openProject: (path: string) => Promise<void>;
  reanalyze: () => Promise<void>;
  writeProjectFile: (path: string, content: string) => Promise<void>;
  deleteProjectFile: (path: string) => Promise<void>;
  clearProject: () => Promise<void>;
}

const ProjectStateContext = createContext<ProjectState | null>(null);

function toMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "Unexpected error while analyzing the project.";
}

export function ProjectProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AnalysisStatus>("restoring");
  const [projectPath, setProjectPath] = useState<string | null>(null);
  const [context, setContext] = useState<ProjectContext | null>(null);
  const [stage, setStage] = useState<EngineStage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastAnalyzedAt, setLastAnalyzedAt] = useState<Date | null>(null);

  const desktop = useMemo(() => isDesktopRuntime(), []);
  const [fileDragEnabled, setDragEnabled] = useState(false);
  const updateFileDragEnabled = useCallback(async (enabled: boolean) => {
    await setFileDragEnabled(enabled);
    try {
      await saveFileDragEnabled(enabled);
    } catch (error) {
      await setFileDragEnabled(false);
      setDragEnabled(false);
      throw error;
    }
    setDragEnabled(enabled);
  }, []);
  useEffect(() => {
    let cancelled = false;
    if (desktop)
      void loadFileDragEnabled()
        .then(async (enabled) => {
          if (cancelled) return;
          await setFileDragEnabled(enabled);
          if (!cancelled) setDragEnabled(enabled);
        })
        .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [desktop]);
  const runId = useRef(0);
  const contextRef = useRef<ProjectContext | null>(null);

  useEffect(() => {
    contextRef.current = context;
  }, [context]);

  /** The one and only place the Atlas Engine is invoked. */
  const analyze = useCallback(async (path: string) => {
    const currentRun = ++runId.current;

    setStatus("analyzing");
    setStage("scan");
    setError(null);

    try {
      const fs = await getProjectFileSystem();
      const result = await loadProject(path, fs, {
        onStage: (next) => {
          if (runId.current === currentRun) setStage(next);
        },
      });

      if (runId.current !== currentRun) return;

      setContext(result);
      setStatus("ready");
      setStage("done");
      setLastAnalyzedAt(new Date());
    } catch (caught) {
      if (runId.current !== currentRun) return;
      setContext(null);
      setError(toMessage(caught));
      setStatus("error");
      setStage(null);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const stored = await loadLastProjectPath();

      if (cancelled) return;

      if (!stored) {
        setStatus("idle");
        return;
      }

      setProjectPath(stored);

      if (!isDesktopRuntime()) {
        setError(DESKTOP_ONLY_MESSAGE);
        setStatus("error");
        return;
      }

      await analyze(stored);
    })();

    return () => {
      cancelled = true;
    };
  }, [analyze]);

  const chooseProject = useCallback(async () => {
    try {
      const selected = await pickProjectDirectory();
      if (!selected) return;

      setProjectPath(selected);
      await saveLastProjectPath(selected);
      await analyze(selected);
    } catch (caught) {
      setError(toMessage(caught));
      setStatus("error");
    }
  }, [analyze]);

  /** Opens a known folder as the active project (used after a Git clone). */
  const openProject = useCallback(
    async (path: string) => {
      setProjectPath(path);
      await saveLastProjectPath(path);
      await analyze(path);
    },
    [analyze],
  );

  const reanalyze = useCallback(async () => {
    if (!projectPath) return;
    await analyze(projectPath);
  }, [analyze, projectPath]);

  /**
   * Writes a real file inside the project and refreshes only the
   * documentation-derived parts of the context. A full engine run is reserved
   * for the explicit "Re-analyze" action.
   */
  const writeProjectFile = useCallback(async (path: string, content: string) => {
    const fs = await getProjectFileSystem();
    await fs.writeFile(path, content);

    const root = contextRef.current?.project.path;
    if (root) {
      const name = path.split(/[\\/]/).pop() ?? path;
      recordActivity(root, { kind: "doc", title: `Saved ${name}` });
    }

    const current = contextRef.current;
    if (!current) return;

    const refreshed = await refreshProjectDocumentation(current, fs, path);

    if (contextRef.current === current) {
      setContext(refreshed);
    }
  }, []);

  /** Deletes a project file and refreshes documentation context without a rescan. */
  const deleteProjectFile = useCallback(async (path: string) => {
    const fs = await getProjectFileSystem();
    if (!fs.deleteFile) throw new Error(DESKTOP_ONLY_MESSAGE);
    await fs.deleteFile(path);

    const current = contextRef.current;
    if (!current) return;
    const name = path.split(/[\\/]/).pop() ?? path;
    recordActivity(current.project.path, { kind: "doc", title: `Deleted ${name}` });

    const refreshed = await refreshProjectDocumentation(current, fs, undefined, path);
    if (contextRef.current === current) setContext(refreshed);
  }, []);

  const clearProject = useCallback(async () => {
    runId.current++;
    await clearLastProjectPath();
    setProjectPath(null);
    setContext(null);
    setError(null);
    setStage(null);
    setLastAnalyzedAt(null);
    setStatus("idle");
  }, []);

  const value = useMemo<ProjectState>(
    () => ({
      status,
      projectPath,
      context,
      stage,
      error,
      desktop,
      fileDragEnabled,
      updateFileDragEnabled,
      lastAnalyzedAt,
      chooseProject,
      openProject,
      reanalyze,
      clearProject,
      writeProjectFile,
      deleteProjectFile,
    }),
    [
      status,
      projectPath,
      context,
      stage,
      error,
      desktop,
      fileDragEnabled,
      updateFileDragEnabled,
      lastAnalyzedAt,
      chooseProject,
      openProject,
      reanalyze,
      clearProject,
      writeProjectFile,
      deleteProjectFile,
    ],
  );

  return <ProjectStateContext.Provider value={value}>{children}</ProjectStateContext.Provider>;
}

export function useProject(): ProjectState {
  const value = useContext(ProjectStateContext);
  if (!value) {
    throw new Error("useProject must be used inside <ProjectProvider>");
  }
  return value;
}

/** Narrowed accessor for screens that require an analyzed project. */
export function useProjectContext(): ProjectContext {
  const { context } = useProject();
  if (!context) {
    throw new Error("Project context is not available yet");
  }
  return context;
}
