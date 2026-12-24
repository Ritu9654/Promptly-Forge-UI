import { useState, useEffect, useCallback, useRef } from "react";
import { Play, Loader2, ExternalLink, RefreshCw, Globe, Monitor, Server, Sparkles } from "lucide-react";
import { SandpackProvider, SandpackPreview, useSandpack } from "@codesandbox/sandpack-react";
import { Button } from "@/components/ui/button";
import { api, PREVIEW_URL_KEY } from "@/lib/api";
import { FileNode } from "@/lib/types";
import { useToast } from "@/hooks/use-toast";
import { RuntimeErrorAlert, RuntimeError } from "@/components/RuntimeErrorAlert";

type PreviewMode = "sandpack" | "k8s";

interface PreviewPanelProps {
  projectId: string;
  runtimeError: RuntimeError | null;
  onDismiss: () => void;
  onFix: (error: RuntimeError) => void;
  refreshTrigger?: number;
}

const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "build", ".next"]);
const BINARY_EXT_REGEX = /\.(png|jpe?g|gif|webp|ico|bmp|svg|woff2?|ttf|eot|otf|pdf|zip|mp4|webm|mp3|wav)$/i;

function flattenFilePaths(nodes: FileNode[]): string[] {
  const paths: string[] = [];
  for (const node of nodes) {
    if (!node || typeof node.name !== "string" || typeof node.path !== "string") continue;
    if (!node.path.trim() || SKIP_DIRS.has(node.name)) continue;
    if (node.type === "directory" && Array.isArray(node.children)) {
      paths.push(...flattenFilePaths(node.children));
    } else if (node.type === "file" && !BINARY_EXT_REGEX.test(node.path)) {
      paths.push(node.path);
    }
  }
  return paths;
}

function SandpackPreviewWithLoader() {
  const { sandpack } = useSandpack();
  const isBooting = sandpack.status === "initial" || sandpack.status === "idle";

  return (
    <div className="relative h-full w-full">
      <SandpackPreview
        style={{ height: "100%", width: "100%" }}
        showOpenInCodeSandbox={false}
        showRefreshButton
      />
      {isBooting && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-background/95 backdrop-blur-sm gap-4 p-6 text-center pointer-events-none">
          <div className="relative flex items-center justify-center w-14 h-14 rounded-2xl bg-primary/15 border border-primary/30">
            <Sparkles className="w-7 h-7 text-primary animate-pulse" />
          </div>
          <div className="space-y-1.5">
            <p className="text-sm font-semibold text-foreground flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-primary" />
              Preparing live preview...
            </p>
            <p className="text-xs text-muted-foreground max-w-xs">
              Bundling your React &amp; TypeScript components inside the browser sandbox.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export function PreviewPanel({ projectId, runtimeError, onDismiss, onFix, refreshTrigger = 0 }: PreviewPanelProps) {
  const defaultMode: PreviewMode =
    import.meta.env.VITE_PREVIEW_MODE === "k8s" ? "k8s" : "sandpack";

  const [mode, setMode] = useState<PreviewMode>(defaultMode);
  const [previewUrl, setPreviewUrl] = useState<string | null>(() => {
    return localStorage.getItem(PREVIEW_URL_KEY);
  });
  const [isDeploying, setIsDeploying] = useState(false);

  // Sandpack state
  const [sandpackFiles, setSandpackFiles] = useState<Record<string, string> | null>(null);
  const [sandpackDeps, setSandpackDeps] = useState<Record<string, string>>({
    "lucide-react": "latest",
  });
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [sandpackKey, setSandpackKey] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const { toast } = useToast();

  // Persist previewUrl for K8s mode
  useEffect(() => {
    if (previewUrl) {
      localStorage.setItem(PREVIEW_URL_KEY, previewUrl);
    }
  }, [previewUrl]);

  const loadSandpackFiles = useCallback(async () => {
    if (!projectId) return;
    setIsLoadingFiles(true);
    try {
      const tree = await api.getFiles(projectId);
      const paths = flattenFilePaths(tree);

      if (paths.length === 0) {
        setSandpackFiles(null);
        return;
      }

      const results = await Promise.allSettled(
        paths.map(async (path) => {
          const content = await api.getFileContent(projectId, path);
          return { path, content };
        })
      );

      const filesMap: Record<string, string> = {};
      for (const res of results) {
        if (
          res.status === "fulfilled" &&
          typeof res.value.path === "string" &&
          res.value.path.trim().length > 0 &&
          typeof res.value.content === "string"
        ) {
          const cleanPath = res.value.path.trim();
          const key = cleanPath.startsWith("/") ? cleanPath : `/${cleanPath}`;
          filesMap[key] = res.value.content;
        }
      }

      // Extract runtime dependencies if package.json exists (excluding heavy build-only tools)
      const deps: Record<string, string> = { "lucide-react": "latest" };
      const SKIP_DEPS = new Set(["react", "react-dom", "vite", "tailwindcss", "daisyui", "autoprefixer", "postcss"]);
      if (filesMap["/package.json"]) {
        try {
          const pkg = JSON.parse(filesMap["/package.json"]);
          if (pkg.dependencies && typeof pkg.dependencies === "object") {
            for (const [name, version] of Object.entries(pkg.dependencies)) {
              if (!SKIP_DEPS.has(name) && !name.startsWith("@vitejs/") && typeof version === "string") {
                deps[name] = version;
              }
            }
          }
        } catch {
          // Ignore invalid package.json
        }
      }

      // Remove generated package.json / bundler config files (keep src/* intact!)
      // Passing a custom /package.json without "main" crashes Sandpack with "Path must be a string. Received null"
      for (const key of Object.keys(filesMap)) {
        if (
          key === "/package.json" ||
          key === "/package-lock.json" ||
          /^\/tsconfig(\..*)?\.json$/i.test(key) ||
          /^\/vite\.config\./i.test(key) ||
          /^\/postcss\.config\./i.test(key) ||
          /^\/tailwind\.config\./i.test(key)
        ) {
          delete filesMap[key];
        }
      }

      // Ensure Sandpack has a valid entry if template files use /src/main.tsx or /src/App.tsx
      if (filesMap["/src/App.tsx"] && !filesMap["/App.tsx"]) {
        filesMap["/App.tsx"] = `export { default } from "./src/App";\n`;
      }

      setSandpackDeps(deps);
      setSandpackFiles(filesMap);
      setSandpackKey((k) => k + 1);
    } catch (error) {
      console.error("Failed to load files for Sandpack preview:", error);
      toast({
        title: "Preview failed",
        description: error instanceof Error ? error.message : "Could not load project files",
        variant: "destructive",
      });
    } finally {
      setIsLoadingFiles(false);
    }
  }, [projectId, toast]);

  // Auto-load files when entering Sandbox mode or after AI finishes streaming
  useEffect(() => {
    if (mode === "sandpack") {
      loadSandpackFiles();
    }
  }, [mode, refreshTrigger, loadSandpackFiles]);

  const handleDeploy = async () => {
    setIsDeploying(true);
    try {
      const response = await api.deploy(projectId);
      setPreviewUrl(response.previewUrl);
      toast({
        title: "Deployment successful",
        description: "Your Kubernetes preview is now ready",
      });
    } catch (error) {
      toast({
        title: "Deployment failed",
        description:
          error instanceof Error
            ? error.message
            : "Something went wrong. Check if Kubernetes & Redis are running.",
        variant: "destructive",
      });
    } finally {
      setIsDeploying(false);
    }
  };

  const handleRefresh = () => {
    if (mode === "sandpack") {
      loadSandpackFiles();
    } else if (iframeRef.current) {
      iframeRef.current.src = iframeRef.current.src;
    }
  };

  const hasEntry =
    sandpackFiles &&
    (sandpackFiles["/src/App.tsx"] || sandpackFiles["/App.tsx"] || sandpackFiles["/src/main.tsx"]);

  return (
    <div className="flex flex-col h-full bg-background">
      {/* Toolbar */}
      <div className="h-12 shrink-0 flex items-center gap-2 px-3 border-b border-border/50 bg-panel">
        <Button
          variant="ghost"
          size="icon"
          onClick={handleRefresh}
          disabled={mode === "sandpack" ? isLoadingFiles : !previewUrl}
          className="h-7 w-7 text-muted-foreground hover:text-foreground"
          title="Refresh Preview"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoadingFiles ? "animate-spin" : ""}`} />
        </Button>

        {/* Visible Mode Switcher: Sandbox (Sandpack) | K8s */}
        <div className="flex items-center p-0.5 rounded-md bg-muted/60 border border-border/50 shrink-0">
          <button
            type="button"
            onClick={() => setMode("sandpack")}
            className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition-colors ${
              mode === "sandpack"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
            title="In-browser Sandpack preview (zero server RAM)"
          >
            <Monitor className="w-3 h-3" />
            Sandbox
          </button>
          <button
            type="button"
            onClick={() => setMode("k8s")}
            className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition-colors ${
              mode === "k8s"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
            title="Kubernetes preview Pod deploy"
          >
            <Server className="w-3 h-3" />
            K8s
          </button>
        </div>

        {/* Status / URL Bar */}
        <div className="flex-1 flex items-center h-8 px-3 rounded-md bg-muted/50 text-xs text-muted-foreground min-w-0">
          <Globe className="w-3.5 h-3.5 mr-2 shrink-0" />
          <span className="truncate">
            {mode === "sandpack"
              ? isLoadingFiles
                ? "Loading project files from MinIO..."
                : `In-browser Sandbox · Project #${projectId}`
              : previewUrl || "Click 'Run Preview' to deploy Pod"}
          </span>
        </div>

        {/* Action Button */}
        {mode === "sandpack" ? (
          <Button
            onClick={loadSandpackFiles}
            disabled={isLoadingFiles}
            size="sm"
            className="h-7 px-3 bg-primary hover:bg-primary/90 text-xs font-medium shrink-0"
          >
            {isLoadingFiles ? (
              <>
                <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                Loading
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 mr-1" />
                Reload
              </>
            )}
          </Button>
        ) : (
          <div className="flex items-center gap-1 shrink-0">
            {previewUrl && (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => window.open(previewUrl, "_blank")}
                className="h-7 w-7 text-muted-foreground hover:text-foreground"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </Button>
            )}
            <Button
              onClick={handleDeploy}
              disabled={isDeploying}
              size="sm"
              className="h-7 px-3 bg-primary hover:bg-primary/90 text-xs font-medium"
            >
              {isDeploying ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                  Deploying
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 mr-1" />
                  Run Preview
                </>
              )}
            </Button>
          </div>
        )}
      </div>

      {/* Preview Body */}
      <div className="flex-1 relative min-h-0 overflow-hidden bg-background">
        {runtimeError && (
          <RuntimeErrorAlert
            error={runtimeError}
            onDismiss={onDismiss}
            onFix={onFix}
          />
        )}

        {mode === "sandpack" ? (
          isLoadingFiles ? (
            <div className="flex flex-col items-center justify-center h-full text-muted-foreground gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
              <p className="text-sm">Loading project files into Sandpack...</p>
            </div>
          ) : hasEntry ? (
            <div className="h-full w-full [&_.sp-wrapper]:h-full [&_.sp-layout]:h-full [&_.sp-stack]:h-full [&_.sp-preview]:h-full [&_.sp-preview-container]:h-full">
              <SandpackProvider
                key={sandpackKey}
                template="react-ts"
                theme="dark"
                files={sandpackFiles}
                customSetup={{
                  dependencies: sandpackDeps,
                }}
                options={{
                  externalResources: ["https://cdn.tailwindcss.com"],
                }}
              >
                <SandpackPreviewWithLoader />
              </SandpackProvider>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-muted-foreground gap-3 p-6 text-center">
              <Monitor className="w-10 h-10 opacity-40" />
              <p className="text-sm font-medium text-foreground">No previewable React files yet</p>
              <p className="text-xs max-w-sm">
                Ask the AI to build a React app, then click <strong>Reload</strong> to run it right inside your browser.
              </p>
            </div>
          )
        ) : previewUrl ? (
          <iframe
            ref={iframeRef}
            src={previewUrl}
            className="w-full h-full border-0 bg-white"
            title="Kubernetes Project Preview"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
          />
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-muted-foreground gap-3 p-6 text-center">
            <Server className="w-10 h-10 opacity-40" />
            <p className="text-sm font-medium text-foreground">Kubernetes Pod Preview</p>
            <p className="text-xs max-w-sm">
              Click <strong>Run Preview</strong> to deploy this project to an isolated Kubernetes Pod via Redis &amp; Shuttle Proxy.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
