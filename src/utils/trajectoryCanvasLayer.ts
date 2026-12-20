import L from 'leaflet';
import {
  buildQuadraticSegments,
  segmentMidpointInViewport,
  type TrajectoryNode,
  type TrajectoryQuadraticSegment,
} from './trajectory';

/** 每段弧线各自循环流动的周期（毫秒） */
const SEGMENT_FLOW_PERIOD_MS = 2_600;
/** 段与段之间的相位错开，避免同步闪烁 */
const SEGMENT_FLOW_STAGGER_MS = 420;

const FLOW_DASH_MAIN: [number, number] = [14, 20];
const FLOW_DASH_GLOW: [number, number] = [8, 26];

/** 与 Leaflet Canvas Renderer 相同，给缩放动画留出边缘余量 */
const CANVAS_PADDING = 0.15;

type MapWithAnimFlag = L.Map & {
  _animatingZoom?: boolean;
  _getNewPixelOrigin: (center: L.LatLng, zoom: number) => L.Point;
};

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Leaflet 内置 CSS 缩放动画（滚轮/双击 ±），与 flyTo 的逐帧 _move 不同 */
function isCssZoomAnimating(map: L.Map | null): boolean {
  return Boolean(map && (map as MapWithAnimFlag)._animatingZoom);
}

function strokeQuadratic(
  ctx: CanvasRenderingContext2D,
  segment: TrajectoryQuadraticSegment
): void {
  ctx.beginPath();
  ctx.moveTo(segment.from.x, segment.from.y);
  ctx.quadraticCurveTo(segment.control.x, segment.control.y, segment.to.x, segment.to.y);
  ctx.stroke();
}

/** 单段弧线上的虚线流动（迁徙每线独立，非整路径单点） */
function drawSegmentFlow(
  ctx: CanvasRenderingContext2D,
  segment: TrajectoryQuadraticSegment,
  now: number,
  segmentIndex: number
): void {
  const phase =
    ((now + segmentIndex * SEGMENT_FLOW_STAGGER_MS) % SEGMENT_FLOW_PERIOD_MS) /
    SEGMENT_FLOW_PERIOD_MS;
  const dashTravel = phase * (FLOW_DASH_MAIN[0] + FLOW_DASH_MAIN[1] + FLOW_DASH_GLOW[0] + FLOW_DASH_GLOW[1]);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.setLineDash(FLOW_DASH_MAIN);
  ctx.lineDashOffset = -dashTravel;
  ctx.strokeStyle = 'rgba(90, 200, 255, 0.82)';
  ctx.lineWidth = 2.4;
  strokeQuadratic(ctx, segment);

  ctx.setLineDash(FLOW_DASH_GLOW);
  ctx.lineDashOffset = -dashTravel * 1.2;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 1.3;
  strokeQuadratic(ctx, segment);

  ctx.restore();
}

export interface TrajectoryCanvasLayerHandle {
  setTrajectory(nodes: TrajectoryNode[], active: boolean): void;
}

export function createTrajectoryCanvasLayer(
  paneName = 'trajectoryPane'
): L.Layer & TrajectoryCanvasLayerHandle {
  let map: L.Map | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let nodes: TrajectoryNode[] = [];
  let active = false;
  let rafId = 0;
  let reducedMotion = prefersReducedMotion();
  /** 上次完成重绘时的视野，供 zoomanim 按 Leaflet Renderer 公式变换 */
  let drawnCenter: L.LatLng | null = null;
  let drawnZoom: number | null = null;
  let canvasOrigin = L.point(0, 0);
  let canvasSize = L.point(0, 0);

  const cancelLoop = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const clearCanvas = () => {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  const paddedOrigin = (): L.Point => {
    if (!map) return L.point(0, 0);
    const size = map.getSize();
    return map.containerPointToLayerPoint(size.multiplyBy(-CANVAS_PADDING)).round();
  };

  const paddedSize = (): L.Point => {
    if (!map) return L.point(0, 0);
    return map.getSize().multiplyBy(1 + CANVAS_PADDING * 2).round();
  };

  const projectNodes = (): { x: number; y: number }[] => {
    if (!map) return [];
    return nodes.map((node) => {
      const lp = map!.latLngToLayerPoint([node.lat, node.lng]);
      return { x: lp.x - canvasOrigin.x, y: lp.y - canvasOrigin.y };
    });
  };

  const redraw = (now = performance.now()) => {
    if (!map || !canvas || !active || nodes.length < 2) {
      clearCanvas();
      return;
    }
    if (isCssZoomAnimating(map)) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = canvasSize.x > 0 ? canvasSize : paddedSize();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const points = projectNodes();
    const segments = buildQuadraticSegments(points);
    if (segments.length === 0) return;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.strokeStyle = 'rgba(0, 122, 255, 0.2)';
    ctx.lineWidth = 2.2;
    for (const segment of segments) {
      strokeQuadratic(ctx, segment);
    }

    ctx.strokeStyle = 'rgba(0, 122, 255, 0.38)';
    ctx.lineWidth = 1.1;
    for (const segment of segments) {
      strokeQuadratic(ctx, segment);
    }

    for (const p of points) {
      const nodeGlow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 12);
      nodeGlow.addColorStop(0, 'rgba(0, 122, 255, 0.32)');
      nodeGlow.addColorStop(1, 'rgba(0, 122, 255, 0)');
      ctx.fillStyle = nodeGlow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 12, 0, Math.PI * 2);
      ctx.fill();
    }

    drawnCenter = map.getCenter();
    drawnZoom = map.getZoom();

    if (reducedMotion) return;

    for (let i = 0; i < segments.length; i++) {
      const segment = segments[i];
      if (!segmentMidpointInViewport(segment, size.x, size.y, CANVAS_PADDING + 0.2)) continue;
      drawSegmentFlow(ctx, segment, now, i);
    }
  };

  const loop = (now: number) => {
    redraw(now);
    rafId = requestAnimationFrame(loop);
  };

  const startLoop = () => {
    if (rafId || reducedMotion) return;
    rafId = requestAnimationFrame(loop);
  };

  /**
   * 用 Leaflet setPosition（3D 下是 transform）把画布钉在当前视野。
   * 不能再用 left/top：缩放动画会改写 transform，平移后 left/top 非零就会和 transform 叠偏。
   */
  const syncCanvasPosition = () => {
    if (!map || !canvas || isCssZoomAnimating(map)) return;
    const size = paddedSize();
    const origin = paddedOrigin();
    canvasOrigin = origin;
    canvasSize = size;
    if (canvas.width !== size.x || canvas.height !== size.y) {
      canvas.width = size.x;
      canvas.height = size.y;
      canvas.style.width = `${size.x}px`;
      canvas.style.height = `${size.y}px`;
    }
    L.DomUtil.setPosition(canvas, origin);
  };

  const finalizeView = () => {
    syncCanvasPosition();
    redraw();
  };

  const onMove = () => {
    if (isCssZoomAnimating(map)) return;
    syncCanvasPosition();
    redraw();
  };

  /** 与 L.Renderer._updateTransform 相同：相对上次绘制时的中心/级别做缩放 */
  const onAnimZoom = (e: L.ZoomAnimEvent) => {
    if (!map || !canvas || drawnCenter == null || drawnZoom == null) return;
    const scale = map.getZoomScale(e.zoom, drawnZoom);
    const viewHalf = map.getSize().multiplyBy(0.5 + CANVAS_PADDING);
    const currentCenterPoint = map.project(drawnCenter, e.zoom);
    const topLeftOffset = viewHalf
      .multiplyBy(-scale)
      .add(currentCenterPoint)
      .subtract((map as MapWithAnimFlag)._getNewPixelOrigin(e.center, e.zoom));
    L.DomUtil.setTransform(canvas, topLeftOffset, scale);
  };

  const onResize = () => {
    if (isCssZoomAnimating(map)) return;
    finalizeView();
  };

  const layer = L.Layer.extend({
    onAdd(this: L.Layer, attachedMap: L.Map) {
      map = attachedMap;
      reducedMotion = prefersReducedMotion();
      const pane = map.getPane(paneName) ?? map.getPanes().overlayPane;
      canvas = L.DomUtil.create('canvas', 'photo-trajectory-canvas leaflet-zoom-animated') as HTMLCanvasElement;
      canvas.style.position = 'absolute';
      canvas.style.pointerEvents = 'none';
      pane.appendChild(canvas);

      map.on('move', onMove, this);
      map.on('resize', onResize, this);
      map.on('zoomanim', onAnimZoom, this);
      map.on('zoomend', finalizeView, this);
      map.on('moveend', finalizeView, this);
      map.on('viewreset', finalizeView, this);
      finalizeView();
      if (active) startLoop();
    },

    onRemove(this: L.Layer) {
      cancelLoop();
      if (map) {
        map.off('move', onMove, this);
        map.off('resize', onResize, this);
        map.off('zoomanim', onAnimZoom, this);
        map.off('zoomend', finalizeView, this);
        map.off('moveend', finalizeView, this);
        map.off('viewreset', finalizeView, this);
      }
      if (canvas?.parentNode) {
        canvas.parentNode.removeChild(canvas);
      }
      canvas = null;
      map = null;
    },
  });

  const instance = new layer() as L.Layer & TrajectoryCanvasLayerHandle;

  instance.setTrajectory = (nextNodes: TrajectoryNode[], nextActive: boolean) => {
    nodes = nextNodes;
    active = nextActive;
    if (!nextActive) {
      cancelLoop();
      clearCanvas();
      return;
    }
    if (map && isCssZoomAnimating(map)) {
      return;
    }
    finalizeView();
    if (map && !reducedMotion) {
      cancelLoop();
      startLoop();
    }
  };

  return instance;
}