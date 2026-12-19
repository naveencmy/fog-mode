import { Globe, Server } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { getApiBaseUrl, setRuntimeApiBaseUrl } from "@/api/client";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAppMode } from "@/context/AppModeContext";

export interface BackendSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (url: string) => void;
}

export function BackendSettingsDialog({
  open,
  onOpenChange,
  onSaved,
}: BackendSettingsDialogProps) {
  const { isOps } = useAppMode();
  const [url, setUrl] = useState(() => getApiBaseUrl());
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setUrl(getApiBaseUrl());
      setValidationError(null);
    }
  }, [open]);

  if (!isOps) {
    return null;
  }

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = url.trim();
    if (trimmed && !/^https?:\/\//i.test(trimmed)) {
      setValidationError("Enter a valid http:// or https:// service URL.");
      return;
    }
    setValidationError(null);
    setRuntimeApiBaseUrl(trimmed);
    onSaved(getApiBaseUrl());
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <div className="flex items-center gap-2">
            <Server className="h-4 w-4 text-[var(--action)]" aria-hidden="true" />
            <DialogTitle>
              {isOps ? "Backend API Endpoint" : "Connect live rail service"}
            </DialogTitle>
          </div>
          <DialogDescription>
            {isOps ? (
              <>
                Configure the public Kernelraise API Gateway base URL (or set{" "}
                <code className="rounded border border-[var(--border)] bg-[var(--surface-mist)] px-1.5 py-0.5 font-mono text-xs text-[var(--text)]">
                  VITE_API_BASE_URL
                </code>{" "}
                in Amplify environment variables). Never enter AWS credentials here.
              </>
            ) : (
              "Enter the Kernelraise service URL to activate live monitoring."
            )}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSave} className="mt-4 flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="api-base-url-input"
              className="text-xs font-semibold tracking-wide text-[var(--text-muted)]"
            >
              {isOps ? "API Base URL" : "Service URL"}
            </label>
            <div className="flex min-h-11 items-center gap-2.5 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-3.5 focus-within:border-[var(--accent)] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--ring)]">
              <Globe className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              <input
                id="api-base-url-input"
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder={
                  isOps
                    ? "https://api.example.execute-api.region.amazonaws.com/prod"
                    : "https://service.kernelraise.example.com"
                }
                className="w-full bg-transparent text-[15px] text-[var(--text)] placeholder:text-[var(--text-muted)] focus:outline-none sm:text-sm"
              />
            </div>
            {validationError ? (
              <p role="alert" className="text-xs text-[var(--kr-critical)]">
                {validationError}
              </p>
            ) : null}
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm">
              {isOps ? "Save Endpoint" : "Save Service URL"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
