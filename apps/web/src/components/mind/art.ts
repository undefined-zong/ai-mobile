/**
 * 心理页的插画（设计文档 §9.20）：粗描边、平涂，全部手写的 SVG（120×120），没有外部图片。
 * 描边颜色、粗细由外面的 <svg> 统一给（MindArt.vue），这里不写描边的就跟着外面；不要描边的写 stroke="none"。
 * 吉祥物是一只奶白色的小猫。
 *
 * 画法上的规矩：
 * - 同一个角色的头、身子、尾巴、腿用 merge() 拼成一个剪影，只描最外面一圈，拼接处一条线都没有；
 * - 物体之间只有前后遮挡：后面的先画，前面的盖上去，线头藏在前面那个的填充底下；
 * - 装在里面的东西（水滴里的浪、方框里的海）用裁切，边缘只剩容器那一条线。裁切的 id 写 __ID__，MindArt 换成每张自己的。
 */

const INK = '#2b2a26';
const CREAM = '#fffdf7';
const PINK = '#f6b3a8';
const NOSE = '#f29f8f';

const n = (v: number) => +v.toFixed(2);

/**
 * 几块拼成一个剪影：先画两倍粗的描边，再把所有填充盖上去，只剩最外面一圈线。
 * 第三项是 class：要动的那块（腿、尾巴）描边和填充两份都带上，跟着同一条动画一起动，剪影照样只有外面一圈。
 */
function merge(parts: [d: string, fill: string, cls?: string][], w = 3): string {
  const shapes = parts.map(([d, fill, cls]) => `<path d="${d}" fill="${fill}"${cls ? ` class="${cls}"` : ''}/>`).join('');
  return `<g stroke-width="${w * 2}">${shapes}</g><g stroke="none">${shapes}</g>`;
}

/** 小猫的头（中心 cx, cy，半宽 r）：圆脸两只耳朵，一条闭合的路径 */
export function catHeadPath(cx: number, cy: number, r: number): string {
  const p = (x: number, y: number) => `${n(cx + x * r)} ${n(cy + y * r)}`;
  return (
    `M${p(-0.96, 0)} L${p(-0.86, -0.96)} Q${p(-0.82, -1.06)} ${p(-0.72, -1.0)} L${p(-0.34, -0.72)} ` +
    `Q${p(0, -0.8)} ${p(0.34, -0.72)} L${p(0.72, -1.0)} Q${p(0.82, -1.06)} ${p(0.86, -0.96)} L${p(0.96, 0)} ` +
    `C${p(1.0, 0.5)} ${p(0.62, 0.74)} ${p(0, 0.74)} C${p(-0.62, 0.74)} ${p(-1.0, 0.5)} ${p(-0.96, 0)}Z`
  );
}

/** 小猫的五官和耳朵里的粉色（画在头的剪影上面）。eyes：happy 弯弯眼 / dot 圆点眼 / sleepy 闭着的眼 */
export function catFace(cx: number, cy: number, r: number, eyes: 'happy' | 'dot' | 'sleepy' = 'happy', blush = true): string {
  const p = (x: number, y: number) => `${n(cx + x * r)} ${n(cy + y * r)}`;
  const ears = `<path d="M${p(-0.76, -0.84)} L${p(-0.8, -0.42)} L${p(-0.48, -0.64)}Z M${p(0.76, -0.84)} L${p(0.8, -0.42)} L${p(0.48, -0.64)}Z" fill="${PINK}" stroke="none"/>`;
  const ew = Math.max(2, n(r * 0.11));
  const eye = (sx: number) => {
    const x = cx + sx * 0.4 * r;
    const y = cy + 0.02 * r;
    if (eyes === 'dot') return `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r * 0.09)}" fill="${INK}" stroke="none"/>`;
    const d = eyes === 'happy' ? -0.15 : 0.13;
    return `<path d="M${n(x - 0.13 * r)} ${n(y + (eyes === 'happy' ? 0.05 : 0) * r)} q${n(0.13 * r)} ${n(d * r)} ${n(0.26 * r)} 0" stroke-width="${ew}"/>`;
  };
  const cheeks = blush
    ? `<ellipse cx="${n(cx - 0.62 * r)}" cy="${n(cy + 0.28 * r)}" rx="${n(0.15 * r)}" ry="${n(0.085 * r)}" fill="${PINK}" stroke="none"/><ellipse cx="${n(cx + 0.62 * r)}" cy="${n(cy + 0.28 * r)}" rx="${n(0.15 * r)}" ry="${n(0.085 * r)}" fill="${PINK}" stroke="none"/>`
    : '';
  const fw = Math.max(1.4, n(r * 0.075));
  return (
    `${ears}${eye(-1)}${eye(1)}${cheeks}` +
    `<path d="M${p(-0.075, 0.17)} L${p(0.075, 0.17)} L${p(0, 0.26)}Z" fill="${NOSE}" stroke-width="${fw}"/>` +
    `<path d="M${p(0, 0.26)} q${n(-0.09 * r)} ${n(0.12 * r)} ${n(-0.19 * r)} ${n(0.05 * r)} M${p(0, 0.26)} q${n(0.09 * r)} ${n(0.12 * r)} ${n(0.19 * r)} ${n(0.05 * r)}" stroke-width="${fw}"/>`
  );
}

/** 四角星（点缀用，单独一个，不碰别的东西） */
const sparkle = (x: number, y: number, s: number, fill: string) =>
  `<path d="M${x} ${y - s} Q${n(x + s * 0.2)} ${n(y - s * 0.2)} ${x + s} ${y} Q${n(x + s * 0.2)} ${n(y + s * 0.2)} ${x} ${y + s} Q${n(x - s * 0.2)} ${n(y + s * 0.2)} ${x - s} ${y} Q${n(x - s * 0.2)} ${n(y - s * 0.2)} ${x} ${y - s}Z" fill="${fill}" stroke-width="2"/>`;

/** 一只猫爪（小椭圆） */
const paw = (x: number, y: number, rx = 5, ry = 4.2) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${CREAM}" stroke-width="2.6"/>`;

/** 一条腿：从髋（y=78，藏在身子里）垂到脚底（y=102），绕髋转着迈步 */
const leg = (x: number) => `M${x} 78 V98 Q${x} 102 ${x + 4.5} 102 Q${x + 9} 102 ${x + 9} 98 V78Z`;

/**
 * 侧身走路的小猫：远侧两条腿颜色深一点、单独描边，压在身子后面；近侧两条腿、身子、尾巴、头拼成一个剪影。
 * 对角的两条腿一组（近后 + 远前、远后 + 近前），一组着地往后蹬，另一组抬起往前迈。
 */
function walkCat(): string {
  const far = (x: number, cls: string) => `<path d="${leg(x)}" fill="#ece4d0" class="wc-leg ${cls}"/>`;
  return (
    far(45, 'wc-b') +
    far(77, 'wc-a') +
    merge([
      ['M30 68 C20 64 14 52 18 40 C19 36 24 36 24 40 C22 50 26 58 36 62Z', CREAM, 'wc-tail'],
      [leg(34), CREAM, 'wc-leg wc-a'],
      [leg(66), CREAM, 'wc-leg wc-b'],
      ['M28 72 C28 60 42 54 60 54 C78 54 90 60 90 72 C90 84 78 88 60 88 C42 88 28 84 28 72Z', CREAM],
      [catHeadPath(86, 51, 19), CREAM, 'wc-head'],
    ]) +
    `<g class="wc-head">${catFace(86, 51, 19, 'dot')}</g>`
  );
}

/** 一圈花瓣：圆周上 count 段往外鼓的弧（蒲公英的花头） */
export function scallop(cx: number, cy: number, r: number, bump: number, count: number, rot = 0): string {
  let d = '';
  for (let i = 0; i <= count; i++) {
    const a = rot + (i / count) * Math.PI * 2;
    const x = n(cx + r * Math.cos(a));
    const y = n(cy + r * Math.sin(a));
    if (i === 0) d += `M${x} ${y}`;
    else {
      const m = rot + ((i - 0.5) / count) * Math.PI * 2;
      d += ` Q${n(cx + (r + bump) * Math.cos(m))} ${n(cy + (r + bump) * Math.sin(m))} ${x} ${y}`;
    }
  }
  return `${d}Z`;
}

/** 黄色的蒲公英花头（两层花瓣，里面几道花瓣纹） */
export function dandelionHead(cx: number, cy: number, r: number): string {
  const lines = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    return `M${n(cx + r * 0.32 * Math.cos(a))} ${n(cy + r * 0.32 * Math.sin(a))} L${n(cx + r * 0.5 * Math.cos(a))} ${n(cy + r * 0.5 * Math.sin(a))}`;
  }).join(' ');
  return (
    `<path d="${scallop(cx, cy, r, r * 0.42, 14)}" fill="#f6c94c"/>` +
    `<path d="${scallop(cx, cy, r * 0.6, r * 0.32, 10, 0.3)}" fill="#fbd767" stroke-width="2.2"/>` +
    `<path d="${lines}" stroke="#e0a72a" stroke-width="2"/>`
  );
}

/** 专注计时器的表盘：红色的一块是剩下的时间（frac 0~1，从 12 点往逆时针铺） */
export function timerWedge(cx: number, cy: number, r: number, frac: number): string {
  const f = Math.max(0, Math.min(1, frac));
  if (f <= 0) return '';
  if (f >= 0.9999) return `<circle cx="${cx}" cy="${cy}" r="${r}"/>`;
  const a = f * Math.PI * 2;
  const x = n(cx - r * Math.sin(a));
  const y = n(cy - r * Math.cos(a));
  return `<path d="M${cx} ${cy} L${cx} ${cy - r} A${r} ${r} 0 ${f > 0.5 ? 1 : 0} 0 ${x} ${y}Z"/>`;
}

export const ART: Record<string, string> = {
  // 抑郁日志：一把撑开的伞，旁边一个小太阳
  umbrella: `
    <g transform="rotate(-14 60 62)">
      <path d="M60 58 V97 Q60 105 67 105 Q74 105 74 98" stroke-width="3.4"/>
      <path d="M60 19 V12"/>
      <path d="M14 58 C14 34 34 19 60 19 C86 19 106 34 106 58 Q94.5 50 83 58 Q71.5 50 60 58 Q48.5 50 37 58 Q25.5 50 14 58Z" fill="#c3b3ef"/>
      <path d="M37 58 Q39 31 60 19 Q81 31 83 58 Q71.5 50 60 58 Q48.5 50 37 58Z" fill="${CREAM}"/>
    </g>
    <circle cx="104" cy="16" r="6.5" fill="#fbd767" stroke-width="2.4"/>
    <path d="M104 5 V2 M104 27 V30 M93 16 H90 M115 16 H118 M96.5 8.5 L94.5 6.5 M111.5 23.5 L113.5 25.5 M111.5 8.5 L113.5 6.5" stroke="#f0b93a" stroke-width="2.4"/>`,

  // 愉快活动：一盆小苗和一块调色盘
  hobby: `
    <path d="M27 41 Q16 30 9 39 Q17 50 27 45" fill="#8fcf6b"/>
    <path d="M42 34 Q54 22 62 31 Q54 42 42 40" fill="#8fcf6b"/>
    <path d="M34 64 C34 52 34 44 42 36 M34 52 C32 48 30 46 27 44" stroke-width="3"/>
    <path d="M18 70 H50 L46 101 Q45.5 105 41.5 105 H26.5 Q22.5 105 22 101Z" fill="#e2895b"/>
    <rect x="15" y="62" width="38" height="11" rx="4" fill="#ee9d6e"/>
    <path d="M60 84 C58 66 76 56 92 60 C108 64 112 80 104 90 C97 99 88 92 83 97 C77 103 62 102 60 84Z" fill="#f3d9a4"/>
    <circle cx="75" cy="74" r="4.2" fill="#f29f7f" stroke-width="2"/>
    <circle cx="88" cy="70" r="4.2" fill="#8fcf6b" stroke-width="2"/>
    <circle cx="98" cy="80" r="4.2" fill="#9cc7e8" stroke-width="2"/>
    <circle cx="72" cy="88" r="4.2" fill="#b7a4e0" stroke-width="2"/>`,

  // 宝盒：一只合着盖的宝箱，上面闪两下
  chest: `
    <defs><clipPath id="__ID__c"><path d="M18 60 V50 Q18 32 38 30 H82 Q102 32 102 50 V98 Q102 104 96 104 H24 Q18 104 18 98Z"/></clipPath></defs>
    <path d="M18 60 H102 V98 Q102 104 96 104 H24 Q18 104 18 98Z" fill="#c98a4e"/>
    <path d="M18 60 V50 Q18 32 38 30 H82 Q102 32 102 50 V60Z" fill="#b9773f"/>
    <g clip-path="url(#__ID__c)">
      <path d="M18 82 H102" stroke-width="2.4"/>
      <path d="M32 20 V110 M88 20 V110" stroke="#8a5a2e" stroke-width="2.6"/>
    </g>
    <path d="M18 60 V50 Q18 32 38 30 H82 Q102 32 102 50 V98 Q102 104 96 104 H24 Q18 104 18 98Z M18 60 H102"/>
    <rect x="51" y="52" width="18" height="20" rx="4" fill="#f6c94c"/>
    <path d="M60 59 V65" stroke-width="2.6"/>
    ${sparkle(28, 15, 6, '#fbd767')}
    ${sparkle(94, 13, 5, CREAM)}`,

  // 关爱习惯：洒水壶，壶嘴洒出两滴水
  can: `
    <path d="M84 54 Q108 54 108 76 Q108 98 84 98 V90 Q100 90 100 76 Q100 62 84 62Z" fill="#f6c94c"/>
    <path d="M40 90 L18 58 L26 52 L42 76Z" fill="#f6c94c"/>
    <ellipse cx="20" cy="53" rx="9" ry="5.5" transform="rotate(-34 20 53)" fill="#fbd767"/>
    <path d="M36 50 H84 V96 Q84 104 76 104 H44 Q36 104 36 96Z" fill="#f6c94c"/>
    <rect x="33" y="44" width="54" height="10" rx="4" fill="#fbd767"/>
    <path d="M46 64 V86" stroke="${CREAM}" stroke-width="4"/>
    <path d="M10 70 Q7 75 10 77 Q13 75 10 70Z M18 78 Q15 83 18 85 Q21 83 18 78Z" fill="#9cc7e8" stroke-width="2"/>`,

  // 户外散步：一只运动鞋
  steps: `
    <defs><clipPath id="__ID__s"><path d="M18 92 Q14 72 26 64 L44 52 Q51 48 55 55 L62 66 Q74 72 92 74 Q107 76 106 92Z"/></clipPath></defs>
    <path d="M18 92 Q14 72 26 64 L44 52 Q51 48 55 55 L62 66 Q74 72 92 74 Q107 76 106 92Z" fill="#9cc7e8"/>
    <g clip-path="url(#__ID__s)">
      <path d="M47 62 L55 58 M52 69 L60 65 M58 75 L66 71" stroke-width="2.6"/>
      <path d="M30 84 Q52 74 80 84" stroke="${CREAM}" stroke-width="4"/>
      <path d="M86 75 Q93 84 92 92" stroke-width="2.6"/>
    </g>
    <path d="M12 92 H104 Q109 92 109 98 Q109 104 103 104 H17 Q11 104 11 98 Q11 92 12 92Z" fill="${CREAM}"/>
    <path d="M20 98 H100" stroke="#e2ddcd" stroke-width="2.4"/>`,

  // 感恩罐：玻璃罐里一张张叠好的纸条
  jar: `
    <defs><clipPath id="__ID__j"><path d="M41 28 Q31 34 31 48 V96 Q31 105 42 105 H78 Q89 105 89 96 V48 Q89 34 79 28Z"/></clipPath></defs>
    <path d="M41 28 Q31 34 31 48 V96 Q31 105 42 105 H78 Q89 105 89 96 V48 Q89 34 79 28Z" fill="#eaf6fa"/>
    <g clip-path="url(#__ID__j)" stroke-width="2.2">
      <rect x="35" y="90" width="15" height="11" rx="2.5" transform="rotate(-8 42 95)" fill="#f29f7f"/>
      <rect x="53" y="91" width="15" height="11" rx="2.5" transform="rotate(6 60 96)" fill="#fbd767"/>
      <rect x="71" y="89" width="14" height="11" rx="2.5" transform="rotate(-5 78 94)" fill="#a8d672"/>
      <rect x="44" y="76" width="15" height="11" rx="2.5" transform="rotate(10 51 81)" fill="#b7a4e0"/>
      <rect x="63" y="75" width="15" height="11" rx="2.5" transform="rotate(-9 70 80)" fill="#9cc7e8"/>
    </g>
    <path d="M38 50 Q38 40 45 36" stroke="${CREAM}" stroke-width="4"/>
    <rect x="37" y="15" width="46" height="14" rx="4" fill="#f0c27a"/>
    <path d="M45 22 H75" stroke="#d9a453" stroke-width="2.4"/>`,

  // 思维侦探：放大镜
  lens: `
    <path d="M66 72 L96 102" stroke-width="15"/>
    <path d="M66 72 L96 102" stroke="#7a5233" stroke-width="9"/>
    <path d="M68 74 L76 82" stroke="#f6c94c" stroke-width="9" stroke-linecap="butt"/>
    <circle cx="46" cy="50" r="31" fill="#f6c94c"/>
    <circle cx="46" cy="50" r="21" fill="#d7eef8"/>
    <path d="M33 43 Q37 33 47 31" stroke="${CREAM}" stroke-width="4.4"/>`,

  // 每日日记：一本日记和一支铅笔
  quill: `
    <rect x="26" y="20" width="58" height="86" rx="5" fill="${CREAM}"/>
    <rect x="20" y="14" width="58" height="86" rx="6" fill="#f29f8f"/>
    <path d="M30 14 V100" stroke-width="2.6"/>
    <rect x="40" y="30" width="28" height="16" rx="3" fill="${CREAM}" stroke-width="2.4"/>
    <path d="M45 38 H63" stroke-width="2.2"/>
    <path d="M54 76 C46 70 43 63 48 59 C51 57 54 59 54 62 C54 59 57 57 60 59 C65 63 62 70 54 76Z" fill="${CREAM}" stroke-width="2.4"/>
    <path d="M64 100 V111 L68 107 L72 111 V100" fill="#f6c94c" stroke-width="2.4"/>
    <rect x="91" y="22" width="12" height="12" rx="4" fill="#f29f8f"/>
    <path d="M91 34 H103 V86 H91Z" fill="#fbd767"/>
    <path d="M91 30 H103" stroke-width="2.4"/>
    <path d="M91 86 L97 103 L103 86Z" fill="#f3d9a4"/>
    <path d="M95 97.5 L97 103 L99 97.5Z" fill="${INK}" stroke-width="1.6"/>`,

  // 1 分钟呼吸：小猫趴在云上睡觉。外面带 .breathing 时跟着 --b（0 呼尽 → 1 吸满）呼吸：背拱起来、头跟着抬，呼气时鼻子前飘出两缕气（mind.css 的 bc- 规则）
  'cloud-cat': `
    <circle cx="23" cy="66" r="13" fill="#e7f3fb"/>
    <circle cx="99" cy="64" r="13" fill="#e7f3fb"/>
    <g class="bc-puff" stroke="#9cc7e8" stroke-width="2.4">
      <path d="M98 47 q2.5 -3 5 0 t5 0"/>
      <path d="M100 54 q2.5 -3 5 0 t5 0"/>
    </g>
    ${merge([
      ['M30 82 C28 66 42 57 60 57 C78 57 91 63 92 77 C93 85 88 89 80 89 H40 C34 89 30 87 30 82Z', CREAM, 'bc-body'],
      [catHeadPath(79, 52, 16), CREAM, 'bc-head'],
    ])}
    <g class="bc-head">${catFace(79, 52, 16, 'sleepy')}</g>
    <path d="M14 102 C6 102 4 91 11 87 C7 79 17 73 25 78 C29 71 41 71 45 78 C51 72 61 72 65 78 C71 72 83 72 87 78 C93 72 105 75 105 83 C113 83 116 96 108 100 C106 102 103 103 99 103 H18 C16 103 15 103 14 102Z" fill="#dceef9"/>
    <path d="M24 92 Q34 88 42 92 M70 94 Q80 90 88 94" stroke="${CREAM}" stroke-width="3"/>`,

  // 西瓜太极拳：小猫抱着西瓜站着
  'melon-cat': `
    ${merge([
      ['M45 100 V104 Q45 108 50 108 H54 Q58 108 58 104 V100Z', CREAM],
      ['M62 100 V104 Q62 108 66 108 H70 Q75 108 75 104 V100Z', CREAM],
      ['M40 101 C36 80 44 44 60 44 C76 44 84 80 80 101 C80 104 77 105 74 105 H46 C43 105 40 104 40 101Z', CREAM],
      ['M46 60 C36 64 32 76 38 84 C40 87 45 86 44 82 C40 76 42 68 50 66Z', CREAM],
      ['M74 60 C84 64 88 76 82 84 C80 87 75 86 76 82 C80 76 78 68 70 66Z', CREAM],
      [catHeadPath(60, 31, 20), CREAM],
    ])}
    ${catFace(60, 31, 20, 'happy')}
    <circle cx="60" cy="80" r="16" fill="#6fbf5a" stroke="none"/>
    <path d="M60 64 V96 M53 65.6 Q46 80 53 94.4 M67 65.6 Q74 80 67 94.4" stroke="#2f7a3a" stroke-width="2.4"/>
    <circle cx="60" cy="80" r="16"/>
    ${paw(45, 83, 5.4, 6.4)}
    ${paw(75, 83, 5.4, 6.4)}`,

  // 思绪清空：两个泡泡
  bubbles: `
    <circle cx="50" cy="52" r="34" fill="#e8f6fb"/>
    <path d="M28 40 Q32 26 46 22" stroke="${CREAM}" stroke-width="5"/>
    <path d="M80 60 Q78 76 64 84" stroke="#f6c94c" stroke-width="2.6"/>
    <path d="M70 26 Q80 34 83 46" stroke="#a8d672" stroke-width="2.6"/>
    <path d="M22 64 Q27 76 37 82" stroke="#f29f7f" stroke-width="2.6"/>
    <circle cx="94" cy="92" r="14" fill="#e8f6fb"/>
    <path d="M86 86 Q88 80 94 79" stroke="${CREAM}" stroke-width="3"/>
    <circle cx="20" cy="104" r="6" fill="#e8f6fb" stroke-width="2.4"/>`,

  // 冥想：一团安静的火苗
  flame: `
    <ellipse cx="60" cy="108" rx="24" ry="4.4" fill="#cdeee4" stroke="none"/>
    <path d="M60 12 C64 28 82 40 82 66 C82 88 72 102 60 102 C48 102 38 88 38 66 C38 52 46 44 50 36 C52 46 56 50 58 52 C56 38 56 26 60 12Z" fill="#5fd3b5"/>
    <path d="M60 50 C63 60 72 66 72 80 C72 91 67 96 60 96 C53 96 48 91 48 80 C48 70 56 64 60 50Z" fill="#a9ecd9" stroke-width="2.4"/>`,

  // 烦恼匣子：一只扣好的木匣
  box: `
    <rect x="20" y="48" width="80" height="58" rx="6" fill="#e9c99a"/>
    <rect x="14" y="32" width="92" height="22" rx="6" fill="#d9a865"/>
    <path d="M26 43 H94" stroke="#c48f4c" stroke-width="2.4"/>
    <rect x="51" y="46" width="18" height="18" rx="4" fill="#f6c94c"/>
    <circle cx="60" cy="55" r="2.6" fill="${INK}" stroke="none"/>
    <path d="M60 96 C51 90 47 84 50.5 80 C53 77.5 57.5 78 60 81.5 C62.5 78 67 77.5 69.5 80 C73 84 69 90 60 96Z" fill="#f29f8f" stroke-width="2.4"/>`,

  // 焦虑之旅：一滴水，里面两层浪
  drop: `
    <defs><clipPath id="__ID__d"><path d="M60 10 C60 10 30 48 30 74 C30 92 44 106 60 106 C76 106 90 92 90 74 C90 48 60 10 60 10Z"/></clipPath></defs>
    <path d="M60 10 C60 10 30 48 30 74 C30 92 44 106 60 106 C76 106 90 92 90 74 C90 48 60 10 60 10Z" fill="#b8e8e1" stroke="none"/>
    <g clip-path="url(#__ID__d)">
      <path d="M20 78 C32 68 44 68 56 76 C68 84 80 82 100 70 V120 H20Z" fill="#7cc8de"/>
      <path d="M20 94 C32 86 44 86 56 92 C68 98 82 96 100 88 V120 H20Z" fill="#8f9ee6"/>
    </g>
    <path d="M60 10 C60 10 30 48 30 74 C30 92 44 106 60 106 C76 106 90 92 90 74 C90 48 60 10 60 10Z"/>
    <path d="M44 58 Q47 46 54 38" stroke="${CREAM}" stroke-width="4"/>`,

  // 54321：五种感官（看、摸、听、闻、尝）
  senses: `
    <circle cx="60" cy="24" r="16" fill="#9cc7e8"/>
    <path d="M48 24 Q60 13 72 24 Q60 35 48 24Z" fill="${CREAM}" stroke-width="2.2"/>
    <circle cx="60" cy="24" r="4" fill="${INK}" stroke="none"/>
    <circle cx="24" cy="52" r="16" fill="#f6c94c"/>
    <path d="M18 62 V48 Q18 45.5 20 45.5 Q22 45.5 22 48 V44 Q22 41.5 24 41.5 Q26 41.5 26 44 V46 Q26 43.5 28 43.5 Q30 43.5 30 46 V52 L32 50 Q34 48.6 35 50.4 L30 60 Q28 63 24 63 H21 Q18 63 18 62Z" fill="${CREAM}" stroke-width="2"/>
    <circle cx="96" cy="52" r="16" fill="#a8d672"/>
    <path d="M90 52 C90 44 94 41 98 41 C103 41 105 45 105 49 C105 54 100 55 99 59 C98 62 96 63 93.5 62" fill="${CREAM}" stroke-width="2.2"/>
    <path d="M97 51 C97 48 99 47 100 48.5" stroke-width="2"/>
    <circle cx="38" cy="92" r="16" fill="#b7a4e0"/>
    <path d="M38 82 C37 88 32 94 32 97 C32 100 35 101 38 99.5 C41 101 44 100 44 97 C44 94 39 88 38 82Z" fill="${CREAM}" stroke-width="2"/>
    <circle cx="82" cy="92" r="16" fill="#f29f8f"/>
    <path d="M72 89 Q82 84 92 89 Q82 101 72 89Z" fill="${CREAM}" stroke-width="2"/>
    <path d="M78 93 Q82 97 86 93" fill="#e2687a" stroke-width="1.8"/>`,

  // 焦虑记录：花盆里长出一颗心形的叶子
  'heart-pot': `
    <path d="M60 64 V44" stroke-width="3"/>
    <path d="M60 56 C54 52 46 54 44 60 C50 64 56 62 60 58" fill="#8fcf6b" stroke-width="2.6"/>
    <path d="M60 46 C50 38 34 32 34 20 C34 12 42 8 49 11 C54 13 58 17 60 22 C62 17 66 13 71 11 C78 8 86 12 86 20 C86 32 70 38 60 46Z" fill="#8fcf6b"/>
    <path d="M60 38 C52 32 42 28 42 21 C42 17 46 15 50 17 C54 19 58 24 60 28 C62 24 66 19 70 17 C74 15 78 17 78 21 C78 28 68 32 60 38Z" fill="#b7e39a" stroke="none"/>
    <path d="M38 72 H82 L78 102 Q77.5 106 73.5 106 H46.5 Q42.5 106 42 102Z" fill="#c9784a"/>
    <rect x="34" y="62" width="52" height="12" rx="5" fill="#d98a5a"/>`,

  // 安心角落：小猫坐在软垫上，捧着一杯热饮
  'corner-cat': `
    <path d="M12 98 C12 88 30 84 60 84 C90 84 108 88 108 98 C108 107 90 110 60 110 C30 110 12 107 12 98Z" fill="#f4c7a1"/>
    ${merge([
      ['M78 99 C94 103 104 95 100 85 C99 81 94 82 95 86 C97 92 90 95 80 94Z', CREAM],
      ['M38 99 C34 76 44 49 60 49 C76 49 86 76 82 99 C82 102 79 103 76 103 H44 C41 103 38 102 38 99Z', CREAM],
      [catHeadPath(60, 37, 21), CREAM],
    ])}
    ${catFace(60, 37, 21, 'happy')}
    <path d="M70 73 C79 73 79 82 70 82" stroke-width="3"/>
    <rect x="48" y="70" width="22" height="20" rx="4" fill="#9cc7e8"/>
    <path d="M59 85 C55 82 53.5 79 55.5 77.5 C57 76.6 58.5 77.4 59 78.6 C59.5 77.4 61 76.6 62.5 77.5 C64.5 79 63 82 59 85Z" fill="${NOSE}" stroke="none"/>
    ${paw(49, 90)}
    ${paw(69, 90)}
    ${sparkle(18, 30, 6, '#9cc7e8')}
    ${sparkle(102, 26, 5.5, '#fbd767')}`,

  // 关于我：墙上挂着一面椭圆的金框，框里是小猫的半身像
  'mirror-cat': `
    <defs><clipPath id="__ID__m"><ellipse cx="60" cy="68" rx="27" ry="35"/></clipPath></defs>
    <path d="M44 32 L60 13 L76 32" stroke-width="2.6"/>
    <ellipse cx="60" cy="68" rx="39" ry="47" fill="#f0c27a"/>
    <ellipse cx="60" cy="68" rx="33" ry="41" fill="#c98a4e" stroke-width="2.4"/>
    <ellipse cx="60" cy="68" rx="27" ry="35" fill="#e3f2e4"/>
    <g clip-path="url(#__ID__m)">
      ${merge([
        ['M30 112 C30 94 42 84 60 84 C78 84 90 94 90 112Z', CREAM],
        [catHeadPath(60, 66, 17), CREAM],
      ])}
      ${catFace(60, 66, 17, 'dot')}
    </g>
    <ellipse cx="60" cy="68" rx="27" ry="35"/>
    <path d="M40 48 Q42 40 48 36" stroke="${CREAM}" stroke-width="3.4"/>
    <circle cx="60" cy="12" r="4" fill="#f08a52" stroke-width="2.4"/>
    ${sparkle(103, 30, 6, '#fbd767')}`,

  // 专注计时器：一只红色的计时器，红的那块是还剩的时间
  timer: `
    <rect x="55" y="15" width="10" height="11" fill="#f6c94c"/>
    <rect x="47" y="8" width="26" height="10" rx="4" fill="#f6c94c"/>
    <path d="M88 36 L97 27" stroke-width="8"/>
    <path d="M88 36 L97 27" stroke="#f6c94c" stroke-width="3"/>
    <circle cx="60" cy="68" r="44" fill="#e0626a"/>
    <circle cx="60" cy="68" r="34" fill="${CREAM}"/>
    <g fill="#f28b8b" stroke-width="2.6">${timerWedge(60, 68, 34, 0.4)}</g>
    <circle cx="60" cy="68" r="34"/>
    <path d="M60 38 V42 M90 68 H86 M60 98 V94 M30 68 H34" stroke-width="2.6"/>
    <circle cx="60" cy="68" r="6" fill="${CREAM}" stroke-width="2.6"/>`,

  // 自豪的蒲公英：一朵开着的黄蒲公英，底下两片锯齿叶子
  dandelion: `
    <path d="M61 64 Q56 88 61 112" stroke-width="7.4"/>
    <path d="M61 64 Q56 88 61 112" stroke="#6fbf5a" stroke-width="3"/>
    <path d="M60 110 Q50 106 44 98 L49 97 Q42 92 39 85 L45 86 Q39 79 38 71 Q50 78 54 88 Q58 98 60 110Z" fill="#6fbf5a" stroke-width="2.6"/>
    <path d="M62 110 Q72 106 78 98 L73 97 Q80 92 83 85 L77 86 Q83 79 84 71 Q72 78 68 88 Q64 98 62 110Z" fill="#6fbf5a" stroke-width="2.6"/>
    ${dandelionHead(60, 40, 24)}
    ${sparkle(101, 18, 5.5, CREAM)}`,

  // 亲爱的自己：一只拱顶的信插，里面插着几封信，前面一块口袋
  letters: `
    <defs><clipPath id="__ID__l"><path d="M26 106 V46 Q26 18 60 18 Q94 18 94 46 V106Z"/></clipPath></defs>
    <path d="M26 106 V46 Q26 18 60 18 Q94 18 94 46 V106Z" fill="#f4f0e6"/>
    <g clip-path="url(#__ID__l)">
      <path d="M20 40 L50 10 M20 62 L72 10 M28 76 L94 10 M50 76 L100 26" stroke="#e2ddcd" stroke-width="3"/>
      <rect x="31" y="44" width="24" height="40" rx="3" transform="rotate(-10 43 64)" fill="#7cb3dc" stroke-width="2.6"/>
      <rect x="66" y="42" width="20" height="40" rx="3" transform="rotate(9 76 62)" fill="#a8d672" stroke-width="2.6"/>
      <g transform="rotate(6 60 58)">
        <rect x="42" y="36" width="34" height="44" rx="3" fill="#f6c94c" stroke-width="2.6"/>
        <path d="M42 39 L59 56 L76 39" stroke-width="2.4"/>
      </g>
    </g>
    <path d="M26 106 V46 Q26 18 60 18 Q94 18 94 46 V106Z"/>
    <path d="M24 72 H96 V100 Q96 107 89 107 H31 Q24 107 24 100Z" fill="${CREAM}"/>
    <circle cx="60" cy="89" r="4" fill="#f08a52" stroke-width="2.4"/>`,

  // SMART 目标：一块靶子，正中一个勾，一支铅笔斜插过来
  target: `
    <circle cx="56" cy="66" r="44" fill="#fbf3d6"/>
    <circle cx="56" cy="66" r="35" fill="#3f6b48"/>
    <circle cx="56" cy="66" r="26" fill="#fbf3d6"/>
    <circle cx="56" cy="66" r="18" fill="#f08a52"/>
    <circle cx="56" cy="66" r="10.5" fill="${CREAM}" stroke-width="2.6"/>
    <path d="M51 66 L55 70 L62 61" stroke="#f08a52" stroke-width="3.4"/>
    <g transform="translate(86 36) rotate(45)">
      <path d="M-6 6 L0 18 L6 6Z" fill="#f3d9a4"/>
      <path d="M-2 14 L0 18 L2 14Z" fill="${INK}" stroke-width="1.6"/>
      <rect x="-6" y="-30" width="12" height="36" fill="#f6c94c"/>
      <path d="M-1.6 -28 V4" stroke="#e0a72a" stroke-width="2.2"/>
      <rect x="-6" y="-40" width="12" height="10" rx="3.5" fill="#f29f8f"/>
    </g>`,

  // 散步计时里那只小猫（侧身，朝右）。外面带 .walking 时迈腿走起来（mind.css 里的 wc- 动画）
  'walk-cat': walkCat(),

  // 心理首页角落里坐着的小猫
  'sit-cat':
    merge([
      ['M80 104 C98 106 106 94 100 80 C98 75 92 76 94 81 C98 92 92 98 80 97Z', CREAM],
      ['M36 106 C32 84 42 55 60 55 C78 55 88 84 84 106Z', CREAM],
      [catHeadPath(60, 42, 24), CREAM],
    ]) +
    catFace(60, 42, 24, 'dot') +
    `<path d="M52 106 V95 M68 106 V95" stroke-width="2.6"/>`,
};

/** 心情：五张小猫脸，按心情变表情和底色 */
export function moodFace(mood: string, color: string): string {
  const cx = 60;
  const cy = 66;
  const r = 40;
  const base = (eyes: string, mouth: string, extra = '', blush = true) =>
    `<circle cx="60" cy="60" r="56" fill="${color}" stroke="none"/>` +
    merge([[catHeadPath(cx, cy, r), CREAM]]) +
    `<path d="M29.6 32.4 L28 49.2 L40.8 40.4Z M90.4 32.4 L92 49.2 L79.2 40.4Z" fill="${PINK}" stroke="none"/>` +
    (blush ? `<ellipse cx="35.2" cy="77.2" rx="6.4" ry="3.6" fill="${PINK}" stroke="none"/><ellipse cx="84.8" cy="77.2" rx="6.4" ry="3.6" fill="${PINK}" stroke="none"/>` : '') +
    eyes +
    `<path d="M57 72.8 H63 L60 76.4Z" fill="${NOSE}" stroke-width="2"/>` +
    mouth +
    extra;
  const dots = (y = 66.8) => `<circle cx="44" cy="${y}" r="4" fill="${INK}" stroke="none"/><circle cx="76" cy="${y}" r="4" fill="${INK}" stroke="none"/>`;
  switch (mood) {
    case 'great':
      return base(`<path d="M38 68 q6 -8 12 0 M70 68 q6 -8 12 0"/>`, `<path d="M52 79 Q60 90 68 79Z" fill="${NOSE}" stroke-width="2.6"/>`, sparkle(60, 17, 6.5, CREAM));
    case 'good':
      return base(dots(), `<path d="M53 79 Q60 85 67 79"/>`);
    case 'okay':
      return base(dots(), `<path d="M54 81 H66"/>`, '', false);
    case 'low':
      return base(`${dots(68.5)}<path d="M37 61 L49 57 M83 61 L71 57"/>`, `<path d="M53 85 Q60 80 67 85"/>`, '', false);
    default:
      return base(
        `<path d="M38 64 L49 68 L38 72 M82 64 L71 68 L82 72" stroke-width="2.8"/>`,
        `<path d="M51 84 q4.5 -4 9 0 q4.5 4 9 0"/>`,
        `<path d="M42 74 C39 80 39 84 42 85 C45 84 45 80 42 74Z M78 74 C75 80 75 84 78 85 C81 84 81 80 78 74Z" fill="#9cc7e8" stroke-width="1.8"/>`,
        false,
      );
  }
}

/** 抑郁日志的天色 */
export function skyIcon(key: string): string {
  const sun = (x: number, y: number, r: number) =>
    `<path d="M${x} ${y - r - 5} v-6 M${x} ${y + r + 5} v6 M${x - r - 5} ${y} h-6 M${x + r + 5} ${y} h6 M${n(x - r * 0.78 - 3)} ${n(y - r * 0.78 - 3)} l-4 -4 M${n(x + r * 0.78 + 3)} ${n(y + r * 0.78 + 3)} l4 4 M${n(x + r * 0.78 + 3)} ${n(y - r * 0.78 - 3)} l4 -4 M${n(x - r * 0.78 - 3)} ${n(y + r * 0.78 + 3)} l-4 4" stroke="#f0b93a"/><circle cx="${x}" cy="${y}" r="${r}" fill="#f6c94c"/>`;
  const cloud = (fill: string, dy = 0) =>
    `<path d="M26 ${84 + dy} C14 ${84 + dy} 10 ${72 + dy} 18 ${66 + dy} C16 ${54 + dy} 30 ${48 + dy} 38 ${54 + dy} C42 ${40 + dy} 62 ${36 + dy} 70 ${48 + dy} C80 ${40 + dy} 96 ${46 + dy} 96 ${58 + dy} C108 ${58 + dy} 112 ${72 + dy} 104 ${80 + dy} C102 ${83 + dy} 98 ${84 + dy} 94 ${84 + dy}Z" fill="${fill}"/>`;
  const drop = (x: number, y: number) => `<path d="M${x} ${y} C${x - 3} ${y + 5} ${x - 4} ${y + 8} ${x} ${y + 10} C${x + 4} ${y + 8} ${x + 3} ${y + 5} ${x} ${y}Z" fill="#7cb3dc" stroke-width="2"/>`;
  switch (key) {
    case 'sunny':
      return sun(60, 60, 22);
    case 'partly':
      return `${sun(42, 42, 15)}${cloud(CREAM, 12)}`;
    case 'cloudy':
      return cloud('#dcdbd3', 0);
    case 'rain':
      return `${cloud('#c9d3dd', -14)}${drop(38, 82)}${drop(60, 90)}${drop(82, 82)}`;
    default:
      return `<path d="M64 68 L54 88 H64 L58 106 L78 82 H68 L74 68Z" fill="#f6c94c" stroke-width="2.6"/>${cloud('#8f8a9e', -16)}${drop(30, 80)}${drop(94, 80)}`;
  }
}

/** 焦虑记录：心里的浪（一块圆角方框里的海和天） */
export function waveIcon(key: string): string {
  const frame = 'M30 10 H90 Q110 10 110 30 V90 Q110 110 90 110 H30 Q10 110 10 90 V30 Q10 10 30 10Z';
  const sea = (edge: string, fill: string) => `<path d="${edge} V120 H0Z" fill="${fill}" stroke="none"/><path d="${edge}"/>`;
  const tile = (sky: string, inner: string) =>
    `<defs><clipPath id="__ID__w"><path d="${frame}"/></clipPath></defs>` +
    `<path d="${frame}" fill="${sky}" stroke="none"/>` +
    `<g clip-path="url(#__ID__w)">${inner}</g>` +
    `<path d="${frame}"/>`;
  switch (key) {
    case 'calm':
      return tile(
        '#eef6fb',
        `<circle cx="40" cy="40" r="10" fill="#fbd767"/>${sea('M0 70 H120', '#9cc7e8')}<path d="M28 86 H46 M64 96 H90" stroke="${CREAM}" stroke-width="3.4"/>`,
      );
    case 'ripple':
      return tile(
        '#eef6fb',
        `<path d="M70 42 C64 42 63 35 68 33 C69 27 77 26 80 31 C84 27 92 30 91 36 C95 37 95 42 91 42Z" fill="${CREAM}" stroke-width="2.4"/>${sea('M0 70 Q10 63 20 70 T40 70 T60 70 T80 70 T100 70 T120 70', '#9cc7e8')}<path d="M30 90 Q36 86 42 90 M70 98 Q76 94 82 98" stroke="${CREAM}" stroke-width="3"/>`,
      );
    case 'swell':
      return tile(
        '#eef6fb',
        `${sea('M0 74 C18 56 34 56 50 70 C64 82 78 82 92 66 C100 57 112 56 120 60', '#8cbde4')}<path d="M84 76 Q90 71 97 71" stroke="${CREAM}" stroke-width="3"/><path d="M26 94 Q34 90 42 94" stroke="${CREAM}" stroke-width="3"/>`,
      );
    case 'big':
      return tile(
        '#e6eef6',
        `${sea('M0 96 C18 92 28 78 36 60 C44 42 60 30 78 32 C92 34 98 44 94 52 C90 58 82 56 82 50 C76 54 78 64 90 66 C102 68 112 62 120 60', '#6fa6d6')}<path d="M52 44 Q64 34 78 36" stroke="${CREAM}" stroke-width="3.2"/>`,
      );
    default:
      return tile(
        '#d9dbe4',
        `<path d="M54 40 L46 58 H55 L49 76 L68 54 H59 L64 40Z" fill="#f6c94c" stroke-width="2.4"/>` +
          `<path d="M26 44 C16 44 14 32 24 30 C25 20 38 17 45 24 C51 14 68 16 70 27 C82 25 88 38 80 44Z" fill="#8f8a9e"/>` +
          sea('M0 82 C14 68 24 68 34 78 C44 62 60 58 70 72 C80 60 96 60 104 72 C110 68 116 68 120 70', '#5f7fb8'),
      );
  }
}
