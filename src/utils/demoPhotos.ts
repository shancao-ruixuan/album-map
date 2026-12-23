import type { PhotoDraft } from '../types/photo';
import { dataUrlToBlob } from './blob';
import { demoCityFields } from './cityAdmin';

interface SceneSpec {
  id: string;
  title: string;
  note: string;
  placeName: string;
  lat: number;
  lng: number;
  daysAgo: number;
  cameraModel: string;
  isFavorite?: boolean;
  palette: {
    skyTop: string;
    skyMid: string;
    skyBottom: string;
    sunColor: string;
    sunY: number;
    sunX: number;
    horizonColor: string;
    foregroundColor: string;
    accentColor: string;
    style: 'skyline' | 'mountains' | 'beach' | 'lake' | 'temple' | 'street';
  };
}

const DEMO_SPECS: SceneSpec[] = [
  // 上海密集区域 (6张 — 展示苹果相册多图聚合折叠与逐级展开效果)
  {
    id: 'demo-sh-1',
    title: '外滩黄金时刻',
    note: '傍晚的黄浦江畔，微风拂面，对岸的摩天楼群渐渐亮起琥珀色灯光。',
    placeName: '上海市 · 外滩',
    lat: 31.2403,
    lng: 121.4906,
    daysAgo: 2,
    cameraModel: 'iPhone 16 Pro Max',
    isFavorite: true,
    palette: {
      skyTop: '#1c2b59',
      skyMid: '#7c4d7a',
      skyBottom: '#f4976c',
      sunColor: '#ffd79a',
      sunX: 0.68,
      sunY: 0.52,
      horizonColor: '#222b45',
      foregroundColor: '#13192b',
      accentColor: '#ffcf70',
      style: 'skyline',
    },
  },
  {
    id: 'demo-sh-2',
    title: '陆家嘴天际线',
    note: '从江边望向东方明珠与三件套，晚霞把云层染成了粉紫色。',
    placeName: '上海市 · 陆家嘴',
    lat: 31.2397,
    lng: 121.4998,
    daysAgo: 2,
    cameraModel: 'iPhone 16 Pro Max',
    palette: {
      skyTop: '#0f1b3d',
      skyMid: '#2d4b8c',
      skyBottom: '#6db3d9',
      sunColor: '#e8f5ff',
      sunX: 0.3,
      sunY: 0.28,
      horizonColor: '#1a2c50',
      foregroundColor: '#0e1729',
      accentColor: '#66e0ff',
      style: 'skyline',
    },
  },
  {
    id: 'demo-sh-3',
    title: '武康路梧桐午后',
    note: '阳光穿过法桐树叶洒在红砖老洋房上，空气里飘着咖啡香。',
    placeName: '上海市 · 武康路',
    lat: 31.2063,
    lng: 121.4368,
    daysAgo: 4,
    cameraModel: 'iPhone 16 Pro',
    isFavorite: true,
    palette: {
      skyTop: '#4a90c2',
      skyMid: '#98c7df',
      skyBottom: '#f7e1c1',
      sunColor: '#fff6d6',
      sunX: 0.76,
      sunY: 0.25,
      horizonColor: '#b56c49',
      foregroundColor: '#4e3529',
      accentColor: '#f6c86e',
      style: 'street',
    },
  },
  {
    id: 'demo-sh-4',
    title: '静安寺夜色',
    note: '金顶在深蓝夜空下格外耀眼，车水马龙化作流动的光轨。',
    placeName: '上海市 · 静安寺',
    lat: 31.2231,
    lng: 121.4457,
    daysAgo: 5,
    cameraModel: 'iPhone 16 Pro',
    palette: {
      skyTop: '#090f24',
      skyMid: '#18254f',
      skyBottom: '#3c3b6e',
      sunColor: '#ffd670',
      sunX: 0.5,
      sunY: 0.35,
      horizonColor: '#241e38',
      foregroundColor: '#12101f',
      accentColor: '#ffb703',
      style: 'temple',
    },
  },
  {
    id: 'demo-sh-5',
    title: '苏州河畔散步',
    note: '桥洞倒映在平静水面，老仓库改造的艺术空间很有氛围。',
    placeName: '上海市 · 苏州河',
    lat: 31.2442,
    lng: 121.4822,
    daysAgo: 6,
    cameraModel: 'iPhone 15 Pro',
    palette: {
      skyTop: '#2c5364',
      skyMid: '#6b9080',
      skyBottom: '#cce3de',
      sunColor: '#fff4d2',
      sunX: 0.42,
      sunY: 0.44,
      horizonColor: '#364958',
      foregroundColor: '#1f2d38',
      accentColor: '#f4a261',
      style: 'lake',
    },
  },
  {
    id: 'demo-sh-6',
    title: '豫园九曲桥灯会',
    note: '飞檐翘角与温暖灯笼倒映在池水中，江南韵味十足。',
    placeName: '上海市 · 豫园',
    lat: 31.2272,
    lng: 121.4921,
    daysAgo: 7,
    cameraModel: 'iPhone 16 Pro Max',
    palette: {
      skyTop: '#1a1423',
      skyMid: '#4c1d3d',
      skyBottom: '#c94c4c',
      sunColor: '#ffdd88',
      sunX: 0.52,
      sunY: 0.48,
      horizonColor: '#3d1c2e',
      foregroundColor: '#1f0e18',
      accentColor: '#ff9f1c',
      style: 'temple',
    },
  },

  // 杭州 (3张)
  {
    id: 'demo-hz-1',
    title: '西湖断桥残雪意境',
    note: '清晨的薄雾笼罩湖面，远山如黛，仿佛一幅水墨画。',
    placeName: '杭州市 · 西湖',
    lat: 30.2591,
    lng: 120.1512,
    daysAgo: 10,
    cameraModel: 'iPhone 16 Pro',
    isFavorite: true,
    palette: {
      skyTop: '#567c8d',
      skyMid: '#9db8c4',
      skyBottom: '#f2e9dc',
      sunColor: '#fff9e6',
      sunX: 0.35,
      sunY: 0.36,
      horizonColor: '#4a6b73',
      foregroundColor: '#273c42',
      accentColor: '#ffd166',
      style: 'lake',
    },
  },
  {
    id: 'demo-hz-2',
    title: '雷峰夕照',
    note: '落日熔金，塔影横斜在波光粼粼的西子湖上。',
    placeName: '杭州市 · 雷峰塔',
    lat: 30.2314,
    lng: 120.1489,
    daysAgo: 11,
    cameraModel: 'iPhone 16 Pro',
    palette: {
      skyTop: '#3d2c5e',
      skyMid: '#b5525c',
      skyBottom: '#f7b267',
      sunColor: '#ffe699',
      sunX: 0.62,
      sunY: 0.5,
      horizonColor: '#4c2b3c',
      foregroundColor: '#26141f',
      accentColor: '#ffca3a',
      style: 'temple',
    },
  },
  {
    id: 'demo-hz-3',
    title: '龙井茶园山色',
    note: '满眼翠绿层叠起伏，雨后的空气清新得让人想深呼吸。',
    placeName: '杭州市 · 龙井村',
    lat: 30.2225,
    lng: 120.1072,
    daysAgo: 12,
    cameraModel: 'iPhone 15 Pro',
    palette: {
      skyTop: '#3b82a6',
      skyMid: '#8ecae6',
      skyBottom: '#e3f4ec',
      sunColor: '#ffffff',
      sunX: 0.25,
      sunY: 0.24,
      horizonColor: '#3a7d5c',
      foregroundColor: '#1f4d36',
      accentColor: '#a7e8bd',
      style: 'mountains',
    },
  },

  // 北京 (4张)
  {
    id: 'demo-bj-1',
    title: '故宫角楼日落',
    note: '红墙黄瓦在夕阳余晖中熠熠生辉，护城河倒影对称绝美。',
    placeName: '北京市 · 故宫',
    lat: 39.9225,
    lng: 116.3972,
    daysAgo: 18,
    cameraModel: 'iPhone 16 Pro Max',
    isFavorite: true,
    palette: {
      skyTop: '#2b2d5c',
      skyMid: '#9c3d54',
      skyBottom: '#f2a65a',
      sunColor: '#ffe082',
      sunX: 0.7,
      sunY: 0.45,
      horizonColor: '#6b1d2f',
      foregroundColor: '#2c1118',
      accentColor: '#ffcb47',
      style: 'temple',
    },
  },
  {
    id: 'demo-bj-2',
    title: '景山万春亭俯瞰',
    note: '登上中轴线制高点，整个紫禁城的金色屋顶尽收眼底。',
    placeName: '北京市 · 景山公园',
    lat: 39.9255,
    lng: 116.3968,
    daysAgo: 18,
    cameraModel: 'iPhone 16 Pro Max',
    palette: {
      skyTop: '#1d4e89',
      skyMid: '#5a9bd4',
      skyBottom: '#f4d9b5',
      sunColor: '#fff4cc',
      sunX: 0.28,
      sunY: 0.3,
      horizonColor: '#8d5b3e',
      foregroundColor: '#3e2723',
      accentColor: '#f5b700',
      style: 'mountains',
    },
  },
  {
    id: 'demo-bj-3',
    title: '颐和园十七孔桥',
    note: '昆明湖面风平浪静，金光穿洞的季节令人沉醉。',
    placeName: '北京市 · 颐和园',
    lat: 39.9912,
    lng: 116.2755,
    daysAgo: 20,
    cameraModel: 'iPhone 15 Pro',
    palette: {
      skyTop: '#264653',
      skyMid: '#e76f51',
      skyBottom: '#f4a261',
      sunColor: '#ffe9a8',
      sunX: 0.52,
      sunY: 0.56,
      horizonColor: '#3d314a',
      foregroundColor: '#1d1a26',
      accentColor: '#ffb703',
      style: 'lake',
    },
  },
  {
    id: 'demo-bj-4',
    title: '什刹海夏夜微风',
    note: '柳树轻拂水面，胡同里传来吉他民谣声。',
    placeName: '北京市 · 什刹海',
    lat: 39.9401,
    lng: 116.3865,
    daysAgo: 21,
    cameraModel: 'iPhone 15 Pro',
    palette: {
      skyTop: '#101935',
      skyMid: '#263868',
      skyBottom: '#566999',
      sunColor: '#f2f7ff',
      sunX: 0.78,
      sunY: 0.26,
      horizonColor: '#1b2640',
      foregroundColor: '#0c1221',
      accentColor: '#ff758f',
      style: 'street',
    },
  },

  // 成都 (3张)
  {
    id: 'demo-cd-1',
    title: '太古里慢生活',
    note: '川西青瓦与现代玻璃幕墙融为一体，街角的竹影很惬意。',
    placeName: '成都市 · 太古里',
    lat: 30.6531,
    lng: 104.0815,
    daysAgo: 28,
    cameraModel: 'iPhone 16 Pro',
    palette: {
      skyTop: '#243b55',
      skyMid: '#486581',
      skyBottom: '#d9b99b',
      sunColor: '#ffefc2',
      sunX: 0.65,
      sunY: 0.38,
      horizonColor: '#334e68',
      foregroundColor: '#102a43',
      accentColor: '#ffb703',
      style: 'street',
    },
  },
  {
    id: 'demo-cd-2',
    title: '青城山幽谷',
    note: '云雾绕山腰，满山苍翠欲滴，真不愧青城天下幽。',
    placeName: '成都市 · 青城山',
    lat: 30.8995,
    lng: 103.5685,
    daysAgo: 30,
    cameraModel: 'iPhone 16 Pro',
    palette: {
      skyTop: '#31572c',
      skyMid: '#6b9080',
      skyBottom: '#dceae2',
      sunColor: '#f7fff7',
      sunX: 0.45,
      sunY: 0.3,
      horizonColor: '#2d6a4f',
      foregroundColor: '#1b4332',
      accentColor: '#b7e4c7',
      style: 'mountains',
    },
  },
  {
    id: 'demo-cd-3',
    title: '安顺廊桥夜影',
    note: '府南河上的古桥灯光倒映，晚风里带着火锅香气。',
    placeName: '成都市 · 安顺廊桥',
    lat: 30.6448,
    lng: 104.0894,
    daysAgo: 31,
    cameraModel: 'iPhone 15 Pro',
    palette: {
      skyTop: '#120d26',
      skyMid: '#2c1e4a',
      skyBottom: '#6a386b',
      sunColor: '#ffe0a3',
      sunX: 0.5,
      sunY: 0.46,
      horizonColor: '#251738',
      foregroundColor: '#120a1c',
      accentColor: '#ffaa00',
      style: 'lake',
    },
  },

  // 三亚 (2张)
  {
    id: 'demo-sy-1',
    title: '亚龙湾果冻海',
    note: '清澈见底的碧蓝海水与细软白沙，椰风海韵太治愈了。',
    placeName: '三亚市 · 亚龙湾',
    lat: 18.2022,
    lng: 109.6442,
    daysAgo: 42,
    cameraModel: 'iPhone 16 Pro Max',
    isFavorite: true,
    palette: {
      skyTop: '#0077b6',
      skyMid: '#48cae4',
      skyBottom: '#caf0f8',
      sunColor: '#fffde7',
      sunX: 0.75,
      sunY: 0.24,
      horizonColor: '#00b4d8',
      foregroundColor: '#e9c46a',
      accentColor: '#ffffff',
      style: 'beach',
    },
  },
  {
    id: 'demo-sy-2',
    title: '海棠湾椰林日落',
    note: '橘子海的浪漫，晚霞铺满了整个海平线。',
    placeName: '三亚市 · 海棠湾',
    lat: 18.3562,
    lng: 109.7428,
    daysAgo: 43,
    cameraModel: 'iPhone 16 Pro Max',
    palette: {
      skyTop: '#4a2040',
      skyMid: '#d94e67',
      skyBottom: '#ffbe76',
      sunColor: '#fff2b2',
      sunX: 0.5,
      sunY: 0.53,
      horizonColor: '#6d2e46',
      foregroundColor: '#2d1424',
      accentColor: '#ff9f43',
      style: 'beach',
    },
  },
];

function renderSceneToCanvas(spec: SceneSpec, width: number, height: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const p = spec.palette;
  const horizonY = height * 0.58;

  // Sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
  skyGrad.addColorStop(0, p.skyTop);
  skyGrad.addColorStop(0.55, p.skyMid);
  skyGrad.addColorStop(1, p.skyBottom);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, width, height);

  // Soft sun / moon glow
  const sx = width * p.sunX;
  const sy = height * p.sunY;
  const sunR = Math.min(width, height) * 0.11;
  const glow = ctx.createRadialGradient(sx, sy, sunR * 0.1, sx, sy, sunR * 3.4);
  glow.addColorStop(0, p.sunColor);
  glow.addColorStop(0.35, `${p.sunColor}88`);
  glow.addColorStop(1, `${p.sunColor}00`);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(sx, sy, sunR * 3.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = p.sunColor;
  ctx.beginPath();
  ctx.arc(sx, sy, sunR * 0.58, 0, Math.PI * 2);
  ctx.fill();

  // Subtle clouds
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  for (let i = 0; i < 4; i++) {
    const cx = width * (0.18 + i * 0.24);
    const cy = height * (0.2 + (i % 2) * 0.11);
    ctx.beginPath();
    ctx.ellipse(cx, cy, width * 0.14, height * 0.028, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Scene-specific midground & foreground
  if (p.style === 'skyline') {
    // Distant hills / water
    const waterGrad = ctx.createLinearGradient(0, horizonY, 0, height);
    waterGrad.addColorStop(0, p.horizonColor);
    waterGrad.addColorStop(1, p.foregroundColor);
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, horizonY, width, height - horizonY);

    // City towers
    ctx.fillStyle = p.horizonColor;
    const buildings = [
      [0.05, 0.14, 0.07],
      [0.13, 0.24, 0.06],
      [0.21, 0.18, 0.08],
      [0.31, 0.34, 0.07],
      [0.41, 0.42, 0.06],
      [0.50, 0.29, 0.08],
      [0.61, 0.37, 0.06],
      [0.70, 0.22, 0.07],
      [0.79, 0.28, 0.07],
      [0.88, 0.17, 0.08],
    ];
    for (const [bx, bh, bw] of buildings) {
      const x = bx * width;
      const w = bw * width;
      const h = bh * height;
      ctx.fillRect(x, horizonY - h, w, h + 4);
      // Glowing windows
      ctx.fillStyle = p.accentColor;
      ctx.globalAlpha = 0.65;
      for (let wy = horizonY - h + 12; wy < horizonY - 8; wy += 12) {
        for (let wx = x + 6; wx < x + w - 6; wx += 10) {
          if ((Math.round(wx + wy) % 3) !== 0) {
            ctx.fillRect(wx, wy, 4, 5);
          }
        }
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = p.horizonColor;
    }

    // Water shimmer reflection
    ctx.fillStyle = p.accentColor;
    for (let i = 0; i < 24; i++) {
      ctx.globalAlpha = 0.12 + (i % 4) * 0.07;
      const ry = horizonY + 12 + i * ((height - horizonY - 20) / 24);
      const rw = width * (0.08 + ((i * 19) % 10) * 0.025);
      const rx = ((i * 97) % 80) * 0.01 * width + width * 0.05;
      ctx.fillRect(rx, ry, rw, 2.5);
    }
    ctx.globalAlpha = 1;
  } else if (p.style === 'mountains') {
    const drawRidge = (baseY: number, amp: number, color: string, phase: number) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let x = 0; x <= width; x += 12) {
        const t = x / width;
        const y =
          baseY -
          Math.sin(t * Math.PI * 2.2 + phase) * amp -
          Math.cos(t * Math.PI * 4.7 + phase) * (amp * 0.42);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fill();
    };
    drawRidge(horizonY + 10, height * 0.16, `${p.horizonColor}bb`, 0.5);
    drawRidge(horizonY + height * 0.09, height * 0.13, p.horizonColor, 2.1);
    drawRidge(horizonY + height * 0.2, height * 0.09, p.foregroundColor, 3.8);
  } else if (p.style === 'beach') {
    // Ocean
    const seaGrad = ctx.createLinearGradient(0, horizonY, 0, height * 0.8);
    seaGrad.addColorStop(0, p.horizonColor);
    seaGrad.addColorStop(1, '#1a9cb8');
    ctx.fillStyle = seaGrad;
    ctx.fillRect(0, horizonY, width, height * 0.24);

    // Sun reflection on sea
    ctx.fillStyle = p.sunColor;
    ctx.globalAlpha = 0.4;
    for (let i = 0; i < 12; i++) {
      const y = horizonY + 8 + i * ((height * 0.2) / 12);
      const w = (18 + i * 10) * (width / 400);
      ctx.fillRect(sx - w / 2, y, w, 3);
    }
    ctx.globalAlpha = 1;

    // Sand curve
    ctx.fillStyle = p.foregroundColor;
    ctx.beginPath();
    ctx.moveTo(0, height * 0.77);
    ctx.quadraticCurveTo(width * 0.45, height * 0.72, width, height * 0.84);
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
    ctx.closePath();
    ctx.fill();

    // Sea foam
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, height * 0.77);
    ctx.quadraticCurveTo(width * 0.45, height * 0.72, width, height * 0.84);
    ctx.stroke();
  } else if (p.style === 'temple') {
    // Water / ground
    const grad = ctx.createLinearGradient(0, horizonY, 0, height);
    grad.addColorStop(0, p.horizonColor);
    grad.addColorStop(1, p.foregroundColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, horizonY, width, height - horizonY);

    // Pagoda silhouette
    const cx = width * 0.5;
    ctx.fillStyle = p.foregroundColor;
    for (let tier = 0; tier < 3; tier++) {
      const ty = horizonY - 26 - tier * (height * 0.1);
      const tw = width * (0.36 - tier * 0.08);
      const th = height * 0.065;
      ctx.beginPath();
      ctx.moveTo(cx - tw * 0.62, ty);
      ctx.quadraticCurveTo(cx, ty - th * 1.15, cx + tw * 0.62, ty);
      ctx.lineTo(cx + tw * 0.42, ty + th * 0.45);
      ctx.lineTo(cx - tw * 0.42, ty + th * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(cx - tw * 0.34, ty + th * 0.35, tw * 0.68, height * 0.075);
    }

    // Warm lanterns glow
    ctx.fillStyle = p.accentColor;
    for (const lx of [0.36, 0.5, 0.64]) {
      const gx = width * lx;
      const gy = horizonY - 12;
      const g = ctx.createRadialGradient(gx, gy, 1, gx, gy, width * 0.08);
      g.addColorStop(0, p.accentColor);
      g.addColorStop(1, 'rgba(255,180,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(gx, gy, width * 0.08, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (p.style === 'lake') {
    // Distant mountains
    ctx.fillStyle = `${p.horizonColor}aa`;
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    ctx.quadraticCurveTo(width * 0.25, horizonY - height * 0.17, width * 0.55, horizonY - height * 0.04);
    ctx.quadraticCurveTo(width * 0.8, horizonY - height * 0.14, width, horizonY);
    ctx.closePath();
    ctx.fill();

    // Lake reflection
    const lakeGrad = ctx.createLinearGradient(0, horizonY, 0, height);
    lakeGrad.addColorStop(0, p.skyBottom);
    lakeGrad.addColorStop(0.25, p.horizonColor);
    lakeGrad.addColorStop(1, p.foregroundColor);
    ctx.fillStyle = lakeGrad;
    ctx.fillRect(0, horizonY, width, height - horizonY);

    // Arched bridge
    ctx.strokeStyle = p.foregroundColor;
    ctx.lineWidth = Math.max(4, width * 0.015);
    ctx.beginPath();
    ctx.moveTo(width * 0.1, horizonY + 8);
    ctx.quadraticCurveTo(width * 0.5, horizonY - height * 0.09, width * 0.9, horizonY + 8);
    ctx.stroke();

    // Ripples
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 10; i++) {
      const y = horizonY + 18 + i * ((height - horizonY - 26) / 10);
      ctx.beginPath();
      ctx.moveTo(width * (0.15 + (i % 3) * 0.1), y);
      ctx.lineTo(width * (0.65 + (i % 2) * 0.15), y);
      ctx.stroke();
    }
  } else {
    // Street / architecture
    ctx.fillStyle = p.horizonColor;
    ctx.fillRect(0, horizonY, width, height - horizonY);
    // Perspective street buildings
    ctx.fillStyle = p.foregroundColor;
    ctx.beginPath();
    ctx.moveTo(0, height * 0.18);
    ctx.lineTo(width * 0.42, horizonY - 6);
    ctx.lineTo(width * 0.42, height);
    ctx.lineTo(0, height);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(width, height * 0.22);
    ctx.lineTo(width * 0.62, horizonY - 6);
    ctx.lineTo(width * 0.62, height);
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fill();

    // Warm street lights bokeh
    for (const [bx, by, br] of [
      [0.34, 0.56, 0.045],
      [0.68, 0.54, 0.05],
      [0.46, 0.62, 0.03],
      [0.57, 0.64, 0.035],
    ]) {
      const g = ctx.createRadialGradient(
        width * bx,
        height * by,
        1,
        width * bx,
        height * by,
        width * br
      );
      g.addColorStop(0, p.accentColor);
      g.addColorStop(1, 'rgba(255,200,100,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(width * bx, height * by, width * br, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Subtle cinematic vignette
  const vig = ctx.createRadialGradient(
    width / 2,
    height / 2,
    Math.min(width, height) * 0.3,
    width / 2,
    height / 2,
    Math.max(width, height) * 0.72
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  return canvas.toDataURL('image/jpeg', 0.88);
}

export function generateDemoPhotos(): PhotoDraft[] {
  const now = Date.now();
  return DEMO_SPECS.map((spec) => {
    const takenAt = now - spec.daysAgo * 24 * 60 * 60 * 1000 - Math.floor(Math.random() * 3600000);
    return {
      id: spec.id,
      title: spec.title,
      note: spec.note,
      placeName: spec.placeName,
      ...demoCityFields(spec.placeName),
      lat: spec.lat,
      lng: spec.lng,
      takenAt,
      createdAt: takenAt,
      source: 'demo',
      cameraModel: spec.cameraModel,
      hasExifGps: true,
      isFavorite: spec.isFavorite,
      thumbnail: renderSceneToCanvas(spec, 260, 260),
      imageBlob: dataUrlToBlob(renderSceneToCanvas(spec, 960, 720)),
    };
  });
}
