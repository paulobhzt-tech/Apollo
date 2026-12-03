import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { Maximize, Minus, Plus, RotateCcw, Scan } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { desktop, kv, type DesktopDisplayState } from "@/lib/desktop";

const levels = Array.from({ length: 26 }, (_, index) => 50 + index * 5);
const densities = { normal: "Automática", compact: "Compacto", spacious: "Confortável" } as const;
type Density = keyof typeof densities;
type PerformanceProfile = "auto" | "lite" | "standard";
type Preferences = { performance: PerformanceProfile; zoom: number | "auto"; density: Density; lowEffects: boolean; collapseShortcuts: boolean };
const storageKey = "apollo-display-preferences";
const defaults: Preferences = { performance: "auto", zoom: "auto", density: "normal", lowEffects: false, collapseShortcuts: true };

function readPreferences(): Preferences {
  try {
    const saved = JSON.parse(kv.get(storageKey) ?? localStorage.getItem(storageKey) ?? "null") as Partial<Preferences> | null;
    const zoom = saved?.zoom ?? Number(localStorage.getItem("apollo-display-zoom"));
    return {
      zoom: zoom === "auto" || levels.includes(zoom) ? zoom : defaults.zoom,
      density: saved?.density === "compact" || saved?.density === "spacious" ? saved.density : defaults.density,
      performance: saved?.performance === "lite" || saved?.performance === "standard" ? saved.performance : "auto",
      lowEffects: saved?.lowEffects === true,
      collapseShortcuts: saved?.collapseShortcuts !== false,
    };
  } catch {
    return defaults;
  }
}

const pwaQuery = "(display-mode: standalone), (display-mode: minimal-ui), (display-mode: window-controls-overlay)";
const touchQuery = "(pointer: coarse)";
function measureLayout() {
  const visual = window.visualViewport;
  return {
    width: window.innerWidth, height: window.innerHeight,
    visualWidth: visual?.width ?? window.innerWidth, visualHeight: visual?.height ?? window.innerHeight,
    pixelRatio: window.devicePixelRatio, visualScale: visual?.scale ?? 1,
    screenWidth: window.screen.availWidth, screenHeight: window.screen.availHeight,
    orientation: window.screen.orientation?.type,
    fullScreen: !!document.fullscreenElement,
    touch: window.matchMedia(touchQuery).matches,
    pwa: window.matchMedia(pwaQuery).matches || (navigator as Navigator & { standalone?: boolean }).standalone === true,
  };
}

const DisplayContext = createContext<{
  preferences: Preferences; actual: number; update: (value: Partial<Preferences>) => void;
  fullScreen: boolean; toggleFullScreen?: () => void;
} | null>(null);

export const useDisplayPreferences = () => useContext(DisplayContext);

export function DisplayPreferences({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState(readPreferences);
  const [layout, setLayout] = useState(measureLayout);
  const [native, setNative] = useState<DesktopDisplayState>();
  const [fullScreenError, setFullScreenError] = useState("");
  const bridge = desktop();
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const lite = preferences.performance === "lite" ||
    (preferences.performance === "auto" && ((memory !== undefined && memory <= 4) || window.matchMedia("(prefers-reduced-motion: reduce)").matches));
  const lowEffects = lite || preferences.lowEffects;
  const actual = preferences.zoom === "auto" ? 100 : preferences.zoom;
  const small = layout.width <= 1024 || layout.height < 720;
  const density = preferences.density === "normal" && preferences.zoom === "auto" && small ? "compact" : preferences.density;
  const workPane = (!layout.touch || !!bridge) && layout.width >= 700 && layout.height >= 450;
  const fullScreen = layout.fullScreen || native?.fullScreen === true;

  useEffect(() => {
    const sources = [window.matchMedia(touchQuery), window.matchMedia(pwaQuery)];
    let resolution: MediaQueryList | undefined;
    let frame = 0;
    const queue = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        setLayout(measureLayout());
        if (!resolution?.matches) {
          resolution?.removeEventListener("change", queue);
          resolution = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
          resolution.addEventListener("change", queue);
        }
      });
    };
    const root = new ResizeObserver(queue);
    root.observe(document.documentElement);
    window.addEventListener("resize", queue);
    window.visualViewport?.addEventListener("resize", queue);
    window.screen.orientation?.addEventListener("change", queue);
    document.addEventListener("fullscreenchange", queue);
    sources.forEach(source => source.addEventListener("change", queue));
    queue();
    return () => {
      root.disconnect();
      window.removeEventListener("resize", queue);
      window.visualViewport?.removeEventListener("resize", queue);
      window.screen.orientation?.removeEventListener("change", queue);
      document.removeEventListener("fullscreenchange", queue);
      sources.forEach(source => source.removeEventListener("change", queue));
      resolution?.removeEventListener("change", queue);
      cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    if (!bridge?.displayState) return;
    let disposed = false;
    let current = 0;
    const refresh = () => {
      const request = ++current;
      void bridge.displayState!().then(value => {
        if (!disposed && request === current) setNative(value);
      }).catch(() => {});
    };
    const unsubscribe = bridge.onDisplayChange?.(refresh);
    refresh();
    return () => { disposed = true; unsubscribe?.(); };
  }, [bridge]);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--apollo-display-zoom", `${actual}%`);
    root.dataset.apolloDensity = density;
    root.dataset.apolloLowEffects = String(lowEffects);
    root.dataset.apolloPerformance = lite ? "lite" : "standard";
    root.dataset.apolloViewport = workPane ? "work-pane" : "flow";
    root.dataset.apolloEnvironment = bridge ? "windows" : layout.pwa ? "pwa" : "browser";
    root.dataset.apolloWindow = fullScreen ? "fullscreen" : native?.maximized ? "maximized" : native ? "restored" : "browser";
  }, [actual, density, lowEffects, lite, workPane, bridge, layout.pwa, fullScreen, native]);

  const update = (value: Partial<Preferences>) => {
    const next = { ...preferences, ...value };
    setPreferences(next);
    setLayout(measureLayout());
    try { kv.set(storageKey, JSON.stringify(next)); } catch {
      // The active settings still work when storage is unavailable.
    }
  };

  const toggleFullScreen = bridge?.toggleFullScreen || document.fullscreenEnabled ? () => {
    setFullScreenError("");
    const operation = document.fullscreenElement ? document.exitFullscreen()
      : bridge?.toggleFullScreen ? bridge.toggleFullScreen() : document.documentElement.requestFullscreen();
    void operation.catch(() => setFullScreenError("Tela cheia indisponível neste ambiente."));
  } : undefined;

  return <DisplayContext.Provider value={{ preferences, actual, update, fullScreen, toggleFullScreen }}>
    {children}
    {fullScreenError && <span role="status" className="sr-only">{fullScreenError}</span>}
  </DisplayContext.Provider>;
}

export function DisplayMenu({ label = "Visualização", testId }: { label?: string; testId?: string }) {
  return <Popover>
    <PopoverTrigger render={<Button type="button" variant="ghost" size="sm" />} data-testid={testId}>
      {label}
    </PopoverTrigger>
    <PopoverContent align="end" className="w-[min(19rem,calc(100vw-1rem))] max-h-[min(24rem,var(--available-height,60dvh))] overflow-y-auto overscroll-contain">
      <DisplayControls />
    </PopoverContent>
  </Popover>;
}

export function DisplayControls() {
  const display = useDisplayPreferences();
  if (!display) return null;
  const { preferences, actual, update, fullScreen, toggleFullScreen } = display;
  return (
    <div role="group" aria-label="Visualização" className="flex min-w-0 flex-wrap items-center gap-1">
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Diminuir zoom" disabled={actual === 50} onClick={() => update({ zoom: actual - 5 })}><Minus /></Button>
      <select aria-label="Zoom da interface" value={preferences.zoom}
        className="min-h-9 max-w-full rounded-md border border-border bg-elevated px-1.5 text-xs text-foreground"
        onChange={event => update({ zoom: event.target.value === "auto" ? "auto" : Number(event.target.value) })}>
        <option value="auto">Ajustar automaticamente à tela</option>
        {levels.map(level => <option key={level} value={level}>{level}%</option>)}
      </select>
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Aumentar zoom" disabled={actual === 175} onClick={() => update({ zoom: actual + 5 })}><Plus /></Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Restaurar configuração padrão" onClick={() => update(defaults)}><RotateCcw /></Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Ajustar zoom à tela" aria-pressed={preferences.zoom === "auto"} onClick={() => update({ zoom: "auto" })}><Maximize /></Button>
      {toggleFullScreen && <Button type="button" variant="ghost" size="icon-sm" aria-label={fullScreen ? "Sair da tela cheia" : "Tela cheia"} aria-pressed={fullScreen} onClick={toggleFullScreen}><Scan /></Button>}
      <select aria-label="Densidade da interface" value={preferences.density}
        className="min-h-9 max-w-full rounded-md border border-border bg-elevated px-1.5 text-xs text-foreground"
        onChange={event => update({ density: event.target.value as Density })}>
        {Object.entries(densities).map(([density, label]) => <option key={density} value={density}>{label}</option>)}
      </select>
      <Button type="button" variant="ghost" size="sm" aria-pressed={preferences.collapseShortcuts}
        onClick={() => update({ collapseShortcuts: !preferences.collapseShortcuts })}>Recolher atalhos automaticamente</Button>
      <select aria-label="Perfil de desempenho" value={preferences.performance}
        className="min-h-9 max-w-full rounded-md border border-border bg-elevated px-1.5 text-xs text-foreground"
        onChange={event => update({ performance: event.target.value as PerformanceProfile })}>
        <option value="auto">Desempenho automático</option>
        <option value="lite">Apollo Lite</option>
        <option value="standard">Desempenho padrão</option>
      </select>
      <Button type="button" variant={preferences.lowEffects ? "secondary" : "ghost"} size="sm" aria-pressed={preferences.lowEffects}
        onClick={() => update({ lowEffects: !preferences.lowEffects })}>Reduzir efeitos</Button>
    </div>
  );
}
