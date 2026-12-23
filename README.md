# 照片地图（apple-photos-map）

类似苹果「照片 → 地图」的纯前端 Web 应用：把照片标记到地图上，照片多时自动折叠聚合。

## 在线预览

- **海外（Vercel）**：[https://apple-photos-map.vercel.app/](https://apple-photos-map.vercel.app/)
- **国内（腾讯云 CloudBase）**：[https://apple-map-zestful-bedbug-d8gmqfygo50179038.webapps.tcloudbase.com/](https://apple-map-zestful-bedbug-d8gmqfygo50179038.webapps.tcloudbase.com/)

## 功能

- **位置定位**：浏览器定位，地图上显示当前位置与精度圈
- **摄像头拍照**：调用摄像头拍照并绑定位置（失败时回退到系统相机）
- **照片上传**：支持多选、拖拽，自动读取 EXIF 的 GPS 和拍摄时间
- **标记位置**：EXIF 自动标点 / 当前定位 / 地图中心 / 地图点选 / 拖拽调整
- **折叠聚合**：照片多时合并为堆叠卡片并显示数量角标；三档折叠密度；可一键隐藏全部标记
- **地图风格**：标准 / 卫星 / 素雅 / 暗色
- **国内外自适应**：国内使用天地图（瓦片、搜索），海外使用 Esri 瓦片 + Nominatim 搜索
- **本地存储**：照片保存在浏览器 IndexedDB，不上传到任何服务器；首次打开会生成 18 张演示照片
- **ZIP 备份/恢复**：设置中可导出 `manifest.json` + 大图 ZIP，换设备或清缓存前可自行备份（见 `docs/BACKUP.md`）
- **城市足迹**：顶栏「足迹」按拍照位置高亮去过的地级市 / 直辖市（见 `docs/FOOTPRINT.md`）

## 技术栈

Vite 6 · React 18 · TypeScript · Tailwind CSS 3 · Leaflet · supercluster · exifr · idb

没有后端，不同设备/浏览器之间的数据互不共享。

## 快速开始

环境要求：Node.js 18+，推荐使用 [pnpm](https://pnpm.io/)（项目带有 `pnpm-lock.yaml`，npm 也可以）。

```bash
# 1. 安装依赖
pnpm install

# 2. 配置天地图 Key（可选，见下文）
cp .env.example .env
# 编辑 .env，填入 VITE_TIANDITU_KEY

# 3. 启动开发服务器
pnpm dev
```

浏览器打开 http://127.0.0.1:5173 即可。

> 不能直接双击 `index.html` 或用 Live Server 打开，源码是 TSX，需要 Vite 编译。

### 常用命令

| 命令 | 作用 |
|---|---|
| `pnpm dev` | 开发模式，热更新 |
| `pnpm build` | 类型检查并打包，输出到 `dist/` |
| `pnpm preview` | 本地预览打包后的生产版本 |

## 天地图 Key（国内地图）

国内网络下使用天地图作为地图和搜索数据源，需要一个 Key：

1. 到 [天地图控制台](https://console.tianditu.gov.cn/) 创建应用，类型选「**浏览器端**」
2. 把 Key 填进 `.env`：
   ```
   VITE_TIANDITU_KEY=你的key
   ```
3. 在天地图后台把访问域名加入白名单（本地开发的 `127.0.0.1`、`localhost` 以及线上域名）

说明：
- **不配置 Key 也能运行**，此时始终使用海外数据源（Esri + Nominatim），在国内网络下会比较慢。
- Key 在**构建时**写入前端 JS，修改后需要重新 `pnpm build`。
- 浏览器端 Key 对访问者可见，靠天地图的域名白名单保护。`.env` 已被 `.gitignore` 忽略，不要提交。

### 地图数据源如何选择

默认自动判断：手动设置 → 没有 Key 则海外 → 浏览器时区为中国大陆则国内 → 否则探测 Esri 是否可达，不可达则国内。

手动切换：

- 界面：右上角设置里的「地图数据源」（自动 / 国内 / 海外）
- URL：`?region=cn`、`?region=global`、`?region=auto`

## 定位与摄像头

浏览器要求 **HTTPS 或 localhost** 才能使用定位和摄像头。本地开发用 `127.0.0.1` / `localhost` 可以直接使用；上线后必须是 HTTPS。

## 目录结构

```
src/
├─ main.tsx              入口
├─ App.tsx               全局状态与业务编排
├─ components/           PhotoMap、TopBar、FloatingActions、ClusterDrawer、
│                        CameraModal、UploadModal、PhotoLightbox、Toast
├─ utils/                db（IndexedDB）、imageUtils（压缩/EXIF）、
│                        geocode（搜索/反查）、region（国内外判定）、demoPhotos
└─ types/photo.ts        数据类型
```

## 部署

构建产物是纯静态文件，可部署到任意静态托管（Vercel、腾讯云 CloudBase 静态托管、Nginx 等）。`vite.config.ts` 已设置 `base: './'`，可部署在子路径下。

当前预览地址：

- 海外：[https://apple-photos-map.vercel.app/](https://apple-photos-map.vercel.app/)
- 国内：[https://apple-map-zestful-bedbug-d8gmqfygo50179038.webapps.tcloudbase.com/](https://apple-map-zestful-bedbug-d8gmqfygo50179038.webapps.tcloudbase.com/)

```bash
pnpm build        # 生成 dist/
```

- **本地打包后上传 `dist/`**：Key 在本地打包时已经写入，托管平台不需要再配置。
- **平台自动构建（如 Vercel、CloudBase Git 构建）**：需要在平台的构建环境变量里设置 `VITE_TIANDITU_KEY`。

## 隐私与安全

- **照片只保存在你自己的浏览器里**（IndexedDB），应用没有后端，不会上传照片。清除浏览器数据会丢失照片，请自行备份。
- **EXIF 含有拍摄地点**：照片自带的 GPS 信息会被读取并显示在地图上。分享截图或演示前，请确认不会暴露家庭住址等敏感位置。
- **地图与搜索会请求第三方服务**：加载瓦片、搜索地名、坐标反查地名时，当前视野范围、搜索词和坐标会发给对应服务（国内为天地图，海外为 Esri 和 OpenStreetMap Nominatim），请参考它们各自的隐私政策。
- **不要提交密钥**：`.env` 已被 `.gitignore` 忽略。贡献代码时，请不要把自己的 Key 写进代码、文档或截图。
- 打包后的 JS 会包含 Key（浏览器端 Key 本来就是公开的），请用天地图后台的域名白名单限制可用域名。

## 注意事项

- 使用天地图需遵守其服务条款，保留署名；个人 Key 有每日调用配额。
- 使用 Nominatim 需遵守其[使用政策](https://operations.osmfoundation.org/policies/nominatim/)，不要高频批量请求。

