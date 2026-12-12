/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 天地图“浏览器端”应用 Key，用于国内地图瓦片与地名搜索 */
  readonly VITE_TIANDITU_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
