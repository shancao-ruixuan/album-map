import type Supercluster from 'supercluster';
import type { PhotoItem } from '../types/photo';

export interface TrajectoryNode {
  id: string;
  lat: number;
  lng: number;
  /** 用于排序的代表时间：单张照片为 takenAt，聚合为封面缩略图的 takenAt */
  time: number;
}

export interface TrajectoryPoint2D {
  x: number;
  y: number;
}

export interface TrajectoryQuadraticSegment {
  from: TrajectoryPoint2D;
  control: TrajectoryPoint2D;
  to: TrajectoryPoint2D;
  length: number;
}

/** 全库聚合范围（非可视窗口裁剪） */
export const TRAJECTORY_GLOBAL_BBOX: [number, number, number, number] = [-180, -85, 180, 85];

/** 贝塞尔弯曲度：约为弦长的比例，接近迁徙飞线默认 0.2 */
export const TRAJECTORY_CURVENESS = 0.2;

/** 同时绘制流动拖尾的段数上限（仅影响动画，静态线仍全画） */
export const TRAJECTORY_ANIMATED_SEGMENT_LIMIT = 48;

const BEZIER_SAMPLE_STEPS = 24;

interface PhotoPointProps {
  photoId: string;
}

/** 按代表时间从早到晚排列；时间相同按 id，保证缩放前后顺序稳定 */
export function sortTrajectoryNodes(nodes: TrajectoryNode[]): TrajectoryNode[] {
  return [...nodes].sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));
}

export function quadBezierPoint(
  from: TrajectoryPoint2D,
  control: TrajectoryPoint2D,
  to: TrajectoryPoint2D,
  t: number
): TrajectoryPoint2D {
  const u = 1 - t;
  return {
    x: u * u * from.x + 2 * u * t * control.x + t * t * to.x,
    y: u * u * from.y + 2 * u * t * control.y + t * t * to.y,
  };
}

/** 二次贝塞尔近似弧长 */
export function approximateQuadBezierLength(
  from: TrajectoryPoint2D,
  control: TrajectoryPoint2D,
  to: TrajectoryPoint2D,
  steps = BEZIER_SAMPLE_STEPS
): number {
  let length = 0;
  let prev = from;
  for (let i = 1; i <= steps; i++) {
    const p = quadBezierPoint(from, control, to, i / steps);
    const dx = p.x - prev.x;
    const dy = p.y - prev.y;
    length += Math.hypot(dx, dy);
    prev = p;
  }
  return length;
}

/** 控制点取弦中点并向行进方向左侧抬起 */
export function quadraticControlPoint(
  from: TrajectoryPoint2D,
  to: TrajectoryPoint2D,
  curveness = TRAJECTORY_CURVENESS
): TrajectoryPoint2D {
  const mx = (from.x + to.x) / 2;
  const my = (from.y + to.y) / 2;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.5) {
    return { x: mx, y: my };
  }
  const bow = Math.min(len * curveness, len * 0.45);
  // 左侧法线：(-dy, dx)
  return {
    x: mx + (-dy / len) * bow,
    y: my + (dx / len) * bow,
  };
}

export function buildQuadraticSegments(points: TrajectoryPoint2D[]): TrajectoryQuadraticSegment[] {
  const segments: TrajectoryQuadraticSegment[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const from = points[i];
    const to = points[i + 1];
    const control = quadraticControlPoint(from, to);
    const length = approximateQuadBezierLength(from, control, to);
    if (length < 2) continue;
    segments.push({ from, control, to, length });
  }
  return segments;
}

/** 在整条轨迹上按弧长比例取点（0=起点，1=终点） */
export function pointAlongTrajectory(
  segments: TrajectoryQuadraticSegment[],
  totalLength: number,
  ratio: number
): { segmentIndex: number; t: number; point: TrajectoryPoint2D } | null {
  if (segments.length === 0 || totalLength <= 0) return null;
  let target = Math.max(0, Math.min(1, ratio)) * totalLength;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (target <= seg.length) {
      return {
        segmentIndex: i,
        t: seg.length > 0 ? target / seg.length : 0,
        point: quadBezierPoint(seg.from, seg.control, seg.to, seg.length > 0 ? target / seg.length : 0),
      };
    }
    target -= seg.length;
  }
  const last = segments[segments.length - 1];
  return {
    segmentIndex: segments.length - 1,
    t: 1,
    point: last.to,
  };
}

export function collectTrajectoryNodes(
  supercluster: Supercluster<PhotoPointProps>,
  photoMapById: Map<string, PhotoItem>,
  bbox: [number, number, number, number] = TRAJECTORY_GLOBAL_BBOX,
  zoom: number
): TrajectoryNode[] {
  const nodes: TrajectoryNode[] = [];
  const features = supercluster.getClusters(bbox, zoom);

  for (const feature of features) {
    const [lng, lat] = feature.geometry.coordinates;
    const props = feature.properties as
      | (Supercluster.ClusterProperties & { cluster: true })
      | (PhotoPointProps & { cluster?: false });

    if ('cluster' in props && props.cluster) {
      const leafFeatures = supercluster.getLeaves(props.cluster_id, 3);
      const coverPhotos = leafFeatures
        .map((lf) => photoMapById.get(lf.properties.photoId))
        .filter((p): p is PhotoItem => Boolean(p))
        .sort((a, b) => b.takenAt - a.takenAt);
      if (coverPhotos.length === 0) continue;
      nodes.push({
        id: `c-${props.cluster_id}`,
        lat,
        lng,
        time: coverPhotos[0].takenAt,
      });
    } else {
      const photo = photoMapById.get(props.photoId);
      if (!photo || photo.lat === null || photo.lng === null) continue;
      nodes.push({
        id: photo.id,
        lat: photo.lat,
        lng: photo.lng,
        time: photo.takenAt,
      });
    }
  }

  return sortTrajectoryNodes(nodes);
}

function viewportRect(
  width: number,
  height: number,
  pad: number
): { minX: number; maxX: number; minY: number; maxY: number } {
  return {
    minX: -width * pad,
    maxX: width * (1 + pad),
    minY: -height * pad,
    maxY: height * (1 + pad),
  };
}

function pointInRect(
  x: number,
  y: number,
  rect: { minX: number; maxX: number; minY: number; maxY: number }
): boolean {
  return x >= rect.minX && x <= rect.maxX && y >= rect.minY && y <= rect.maxY;
}

/**
 * 段是否与扩展后的屏幕矩形相交（用于动画层）。
 * 不用「中点在屏内」：放大后长线段两端常在屏外，曲线穿过视野但 t=0.5 点可能落在屏外，会误跳过动画。
 */
export function segmentIntersectsViewport(
  segment: TrajectoryQuadraticSegment,
  width: number,
  height: number,
  pad = 0.35
): boolean {
  const rect = viewportRect(width, height, pad);
  const sampleTs = [0, 0.2, 0.4, 0.5, 0.6, 0.8, 1] as const;
  const points = sampleTs.map((t) =>
    quadBezierPoint(segment.from, segment.control, segment.to, t)
  );
  points.push(segment.control);

  if (points.some((p) => pointInRect(p.x, p.y, rect))) return true;

  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const segMinX = Math.min(...xs);
  const segMaxX = Math.max(...xs);
  const segMinY = Math.min(...ys);
  const segMaxY = Math.max(...ys);
  return !(
    segMaxX < rect.minX ||
    segMinX > rect.maxX ||
    segMaxY < rect.minY ||
    segMinY > rect.maxY
  );
}

/** @deprecated 使用 segmentIntersectsViewport */
export function segmentMidpointInViewport(
  segment: TrajectoryQuadraticSegment,
  width: number,
  height: number,
  pad = 0.35
): boolean {
  return segmentIntersectsViewport(segment, width, height, pad);
}