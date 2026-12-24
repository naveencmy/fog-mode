# FogLine — Product & System Architecture

> **Predictive Indian Railways Winter Fog & Connection Risk Platform**  
> Web (`https://fog-line.amplify.app/`), Android APK (`com.fogline.app`), and iOS (`Capacitor`)

---

## 1. Product Overview & Commuter Mission

**FogLine** helps Indian Railways passengers answer one question in under two seconds:  
*"Will I make my connecting train at the interchange station before winter fog slows us down—and if not, what is my best backup?"*

### Core Capabilities
- **Dual Live Train Tracking:** Simultaneously tracks **Train 1 (Inbound)** and **Train 2 (Connecting)** on a dark/satellite Leaflet rail radar, snapping coordinates strictly onto OpenStreetMap `railway=rail` polylines (`snapToPolyline`).
- **Real-Time IST Block-Section Resolver:** Computes each train's exact active section (`prevStation → nextStation`) from live backend telemetry (`< 5 min` fresh) or real-time IST timetable + delay interpolation (`resolveTrainLiveState`), with zero simulation loops.
- **Hyper-Local Per-Train Weather:** Queries Open-Meteo visibility, temperature, humidity, and wind independently at each train's snapped `(lat, lng)` on a 2-decimal (`~1.1 km`) grid with 7-minute TTL caching and `> 2 km` movement re-fetching.
- **Plain-Language Connection Cockpit:** Consolidates the vertical `OrderTracking` transfer timeline, interactive **"What happens if fog gets worse?"** scenario slider, swipeable Q&A deck, and **Standby Recovery** options inside a single unified companion cockpit.
- **Interactive 3D Junction Story:** Renders an isometric Three.js / React Three Fiber (`<JunctionStationStory />`) station + elevated metro viaduct + urban skyline preview showing Normal Transfer vs. Missed Train Fallback.
- **Native Android & iOS Apps (Capacitor):** Packaged with native StatusBar, SplashScreen, Haptics, App lifecycle listeners, and `env(safe-area-inset-*)` mobile ergonomics.

---

## 2. System Architecture Diagram

Open [architecture-diagram.html](./architecture-diagram.html) in any browser for the interactive vector schematic.

### Layer Breakdown

| Layer | Components | Responsibility |
|---|---|---|
| **1. Client Edge (Web & Capacitor)** | `React 19 + Vite + TypeScript`, `Leaflet + CARTO + OpenRailwayMap`, `Three.js / R3F`, `Capacitor 9` | Dual-train live radar, snap-to-rail projection, 3D station story, unified cockpit, offline/stale resilience |
| **2. AWS Serverless Core (`ap-south-1`)** | `Amazon API Gateway (HTTP API)`, `AWS Lambda (RiskEngineFunction, Python 3.12)`, `Amazon DynamoDB`, `AWS Systems Manager Parameter Store` | Journey resolution, delay/buffer & fog risk scoring, recovery ranking, persistent state, `$0/mo` parameter config |
| **3. External Rail & Weather Feeds** | `Open-Meteo Forecast API`, `Overpass API (OSM railway=rail)`, `Nominatim (accept-language=en)`, `NTES / Rail Telemetry` | Real-time visibility/fog metrics, mainline track geometry, English locality names, live train status |

---

## 3. Live Train Tracking & Snap-to-Rail Data Pipeline

```
Backend Telemetry / Schedule
        │
        ▼
resolveTrainLiveState(train, nowMs)
  ├─ Fresh GPS (< 5 min & > 1 km from hub) ──► Use live (lat, lng, speedKmh)
  └─ Schedule + Delay (IST Date.now())    ──► Clamp t ∈ [0, 1] along prevStop → nextStop
        │
        ▼
fetchRailSegmentsNear(0.1° tile) ──► Overpass API (mainline railway=rail[!"service"])
        │
        ▼
snapToPolyline(point, segments)  ──► Orthogonal projection + segment tangent bearing
        │
        ├──► RealRailMap (rAF 450ms easing, followMode: fit | t1 | t2 | free)
        └──► Per-Train Weather & Locality (2-decimal grid, 7-min TTL, >2 km refresh)
```

### Key Guarantees
1. **No Off-Track Drift:** Every interpolated point is projected orthogonally onto the nearest mainline `railway=rail` segment; overlapping markers at the same station separate only their `top`/`bottom` label pills.
2. **No Camera Snap-Back:** `followMode` is stored in a `useRef` (`followModeRef`) alongside React state. Polling ticks only call `map.panTo(targetPos)` when `followMode` is `'t1'` or `'t2'`, and manual `dragstart`/`zoomstart` switches cleanly to `'free'`.
3. **Zero Shared Weather State:** Each `HyperLocalWeather` response is tagged with `coordKey` (`"lat.toFixed(2),lng.toFixed(2)"`) so `T1` and `T2` never share weather readings across distinct grid cells.

---

## 4. Backend Serverless Architecture (`ap-south-1`)

- **API Routes (`backend/template.yaml`):**
  - `POST /evaluate-trip` — Evaluates connection buffer, platform walk penalty, mobility multiplier, and fog risk.
  - `POST /resolve-journey` — Resolves train pair metadata, route stops, and hub coordinates.
  - `GET /trips` & `GET /stations` — Serves monitored corridors and Indian Railways hub catalog.
  - `POST /v1/suggestions/recovery` & `POST /recovery` — Returns ranked alternate departures (always HTTP `200` with standby payload when no alternate is needed, eliminating `404` noise).
- **Zero-Cost Configuration (`secrets_client.py`):** Reads `/fog-mode/prod/*` from **AWS Systems Manager Parameter Store (Standard tier)** with module-level caching across warm Lambda invocations.

---

## 5. Mobile & Capacitor Native Architecture

- **Bundle ID & Name:** `com.fogline.app` (`FogLine`), `webDir: "dist"`.
- **Native Plugins:**
  - `@capacitor/status-bar`: Solid `#0F172A` bar with `overlaysWebView: false` and `Style.Dark`.
  - `@capacitor/splash-screen`: `#F4FAFC` glacier splash with `FogLine` lockup, hidden smoothly after React hydration.
  - `@capacitor/haptics`: Light tactile feedback on tab switches, camera locks (`Fit Both` / `Follow T1` / `Follow T2`), and bottom sheet snaps (`Peek` / `Half` / `Full`).
  - `@capacitor/app`: Broadcasts `appStateChange` to pause background intervals when backgrounded.
- **Android Build Output:** `frontend/android/app/build/outputs/apk/debug/app-debug.apk` (`compileSdkVersion = 36`, `targetSdkVersion = 35`, `minSdkVersion = 23`, Java 17 compatible).

---

## 6. Architectural Decision Records (ADRs)

| ADR | Decision | Rationale |
|---|---|---|
| **ADR-01** | Replace AWS Secrets Manager with SSM Parameter Store Standard | Eliminates `$0.40/secret/mo` + API charges while retaining KMS `SecureString` encryption for `RAIL_API_KEY`. |
| **ADR-02** | Return HTTP `200` standby payload on `/recovery` when no alternates exist | Prevents client/DevTools `404` error noise on `SAFE` connections. |
| **ADR-03** | Client-side `snapToPolyline` against Overpass `railway=rail[!"service"]` | Keeps markers strictly on passenger mainlines without storing gigabytes of Indian Railways track geometry in Lambda. |
| **ADR-04** | `capacitor.config.json` over `.ts` | Avoids `@capacitor/cli`'s TypeScript CommonJS loader conflict with TypeScript 7.0.2. |

