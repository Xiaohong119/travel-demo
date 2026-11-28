/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

// 高德JS API（动态加载，仅声明用到的最小面）
interface AMapMap {
  add(overlay: unknown): void;
}
interface AMapMarkerOptions {
  position: [number, number];
  title?: string;
}
declare global {
  interface Window {
    AMap?: {
      Map: new (container: string | HTMLElement, opts: { zoom: number; center: [number, number] }) => AMapMap;
      Marker: new (opts: AMapMarkerOptions) => unknown;
      Polyline: new (opts: { path: [number, number][]; strokeColor: string; strokeWeight: number; strokeOpacity: number; showDir?: boolean }) => unknown;
    };
  }
}

export {};

