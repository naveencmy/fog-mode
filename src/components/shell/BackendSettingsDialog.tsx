import { Server } from "lucide-react";
import { useState, type FormEvent } from "react";
import { getApiBaseUrl, setRuntimeApiBaseUrl } from "@/api/client";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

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
  const [url, setUrl] = useState(() => getApiBaseUrl());
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = url.trim();
    if (trimmed && !/^https?:\/\//i.test(trimmed)) {
      setValidationError("Enter a valid http:// or https:// API base URL.");
      return;
    }
    setValidationError(null);
    setRuntimeApiBaseUrl(trimmed);
    onSaved(trimmed.replace(/\/+$/, ""));
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <div className="flex items-center gap-2">
            <Server className="h-4 w-4 text-accent" aria-hidden="true" />
            <DialogTitle>Backend API Endpoint</DialogTitle>
          </div>
          <DialogDescription>
            Configure the public Kernelraise backend base URL (or set{" "}
            <code className="rounded bg-secondary px-1 py-0.5 font-mono text-xs text-primary">
              VITE_API_BASE_URL
            </code>{" "}
            in Amplify environment variables). Never enter AWS credentials here.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSave} className="mt-4 flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="api-base-url-input" className="font-mono text-xs font-medium text-muted-foreground uppercase">
              API Base URL
            </label>
            <input
              id="api-base-url-input"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://api.example.execute-api.region.amazonaws.com/prod"
              className="min-h-11 w-full rounded-[8px] border border-input bg-secondary px-3.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
            />
            {validationError ? (
              <p role="alert" className="text-xs text-destructive">
                {validationError}
              </p>
            ) : null}
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm">
              Save Endpoint
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
