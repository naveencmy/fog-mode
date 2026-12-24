import { App as CapApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle } from "@capacitor/haptics";
import { SplashScreen } from "@capacitor/splash-screen";
import { StatusBar, Style } from "@capacitor/status-bar";

let initialized = false;

/**
 * Initializes native Capacitor shell integrations (StatusBar, SplashScreen, App lifecycle).
 * Safe no-op when running in standard web browsers.
 */
export async function initNativeShell(): Promise<void> {
  if (initialized || !Capacitor.isNativePlatform()) return;
  initialized = true;

  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
    await StatusBar.setStyle({ style: Style.Dark });
    await StatusBar.setBackgroundColor({ color: "#0F172A" });
  } catch {
    // StatusBar unavailable on some webviews
  }

  try {
    await CapApp.addListener("appStateChange", ({ isActive }) => {
      window.dispatchEvent(
        new CustomEvent("fogline:app-state", { detail: { isActive } }),
      );
    });
  } catch {
    // App plugin listener fallback
  }

  // Hide splash screen smoothly once React has hydrated
  window.requestAnimationFrame(() => {
    void SplashScreen.hide({ fadeOutDuration: 220 }).catch(() => {});
  });
}

/**
 * Triggers subtle native haptic feedback on tab switches, camera locks, and sheet snaps.
 */
export function triggerHaptic(intensity: "light" | "medium" = "light"): void {
  if (!Capacitor.isNativePlatform()) return;
  void Haptics.impact({
    style: intensity === "medium" ? ImpactStyle.Medium : ImpactStyle.Light,
  }).catch(() => {});
}

