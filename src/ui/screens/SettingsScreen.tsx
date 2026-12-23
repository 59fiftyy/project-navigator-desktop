import { useEffect, useState } from "react";
import { FolderOpen, RotateCw, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { useProject } from "@/app/projectStore";
import { documentationCount } from "@/app/projectInsights";
import { ENGINE_STAGES } from "@/engine";
import { ScreenHeader } from "@/ui/layout/ScreenHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog";
import {
  uninstallAvailability,
  uninstallApplication,
  type UninstallAvailability,
} from "@/platform/desktopService";

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-6 py-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="break-all text-right font-mono text-xs text-foreground/90">{value}</span>
    </div>
  );
}

export function SettingsScreen() {
  const {
    fileDragEnabled,
    updateFileDragEnabled,
    context,
    projectPath,
    desktop,
    lastAnalyzedAt,
    chooseProject,
    reanalyze,
    clearProject,
  } = useProject();
  const [installation, setInstallation] = useState<UninstallAvailability | null>(null);
  const [savingDrag, setSavingDrag] = useState(false);
  const [uninstalling, setUninstalling] = useState(false);
  useEffect(() => {
    let cancelled = false;
    if (desktop)
      void uninstallAvailability()
        .then((value) => {
          if (!cancelled) setInstallation(value);
        })
        .catch(() => {
          if (!cancelled)
            setInstallation({
              available: false,
              explanation:
                "Could not check the installation. Use your system's application manager to remove Atlas.",
            });
        });
    return () => {
      cancelled = true;
    };
  }, [desktop]);

  const uninstall = async () => {
    if (uninstalling || !installation?.available) return;
    setUninstalling(true);
    try {
      await uninstallApplication();
    } catch (error) {
      toast.error(
        typeof error === "string"
          ? error
          : error instanceof Error
            ? error.message
            : "Could not start the uninstaller.",
      );
    } finally {
      setUninstalling(false);
    }
  };

  return (
    <div className="pb-12">
      <ScreenHeader title="Settings" description="Project and runtime information" />

      <div className="max-w-2xl space-y-5 px-8 py-6">
        <Card className="gap-3 py-5">
          <CardHeader className="px-5">
            <CardTitle className="text-sm font-medium">Project Map file transfers</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 px-5">
            <div className="flex items-center justify-between gap-4">
              <label htmlFor="file-drag" className="text-sm">
                Enable file drag &amp; drop in Project Map
              </label>
              <Switch
                id="file-drag"
                checked={fileDragEnabled}
                disabled={!desktop || savingDrag}
                onCheckedChange={(enabled) => {
                  setSavingDrag(true);
                  void updateFileDragEnabled(enabled)
                    .catch(() =>
                      toast.error("Could not save file transfer settings. Transfers are disabled."),
                    )
                    .finally(() => setSavingDrag(false));
                }}
              />
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Off by default. Drag an item onto a folder in File Tree to move it. Drop external
              items onto a folder to copy them into the project. Every transfer asks for
              confirmation and never replaces existing files. Use Move to folder to choose a
              destination outside the project. Moves between disks may be refused safely.
            </p>
            {!desktop ? (
              <p className="text-xs text-muted-foreground">Available only in the desktop app.</p>
            ) : null}
          </CardContent>
        </Card>
        <Card className="gap-3 py-5">
          <CardHeader className="px-5">
            <CardTitle className="text-sm font-medium">Application</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 px-5">
            <p className="text-sm leading-relaxed text-muted-foreground">
              {!desktop
                ? "Uninstall is available only in the installed desktop app, not the browser preview."
                : (installation?.explanation ?? "Checking installation…")}
            </p>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={!installation?.available || uninstalling}
                >
                  <Trash2 className="size-4" />
                  Uninstall Atlas
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Uninstall Atlas?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Atlas will close and open the Windows uninstaller. You can cancel there. This
                    action does not delete your project folders; review any removal options offered
                    by the uninstaller.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    onClick={() => void uninstall()}
                  >
                    Open uninstaller
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </CardContent>
        </Card>
        <Card className="gap-3 py-5">
          <CardHeader className="px-5">
            <CardTitle className="text-sm font-medium">Current project</CardTitle>
          </CardHeader>
          <CardContent className="px-5">
            <Row label="Name" value={context?.project.name ?? "—"} />
            <Row label="Path" value={projectPath ?? "—"} />
            <Row label="Type" value={context?.analysis.projectType ?? "—"} />
            <Row label="Files" value={String(context?.analysis.totalFiles ?? 0)} />
            <Row
              label="Documentation files"
              value={String(context ? documentationCount(context) : 0)}
            />
            <Row
              label="Last analyzed"
              value={lastAnalyzedAt ? lastAnalyzedAt.toLocaleString() : "—"}
            />

            <Separator className="my-4" />

            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => void chooseProject()}>
                <FolderOpen className="size-4" />
                Choose another project
              </Button>
              <Button size="sm" onClick={() => void reanalyze()} disabled={!projectPath}>
                <RotateCw className="size-4" />
                Re-analyze project
              </Button>
              <Button variant="ghost" size="sm" onClick={() => void clearProject()}>
                <X className="size-4" />
                Close project
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="gap-3 py-5">
          <CardHeader className="px-5">
            <CardTitle className="text-sm font-medium">Runtime</CardTitle>
          </CardHeader>
          <CardContent className="px-5">
            <Row label="Runtime" value={desktop ? "Tauri desktop" : "Browser preview"} />
            <Row label="Filesystem" value={desktop ? "Native (Rust commands)" : "Unavailable"} />
            <Row label="Engine stages" value={String(ENGINE_STAGES.length)} />

            <Separator className="my-4" />

            <div className="flex flex-wrap gap-1.5">
              {ENGINE_STAGES.map((stage) => (
                <Badge key={stage.id} variant="outline" className="text-xs">
                  {stage.label}
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
