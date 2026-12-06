/**
 * 心理页的插画（设计文档 §9.20）：粗描边、平涂，全部手写的 SVG（120×120），没有外部图片。
 * 描边颜色、粗细由外面的 <svg> 统一给（MindArt.vue），这里不写描边的就跟着外面；不要描边的写 stroke="none"。
 * 吉祥物是一只奶白色的小猫。
 */

const INK = '#2b2a26';

/** 小猫的头（中心 cx, cy，半宽 r），eyes：happy 弯弯眼 / dot 圆点眼 / sleepy 闭眼 */
export function catHead(cx: number, cy: number, r: number, eyes: 'happy' | 'dot' | 'sleepy' = 'happy', blush = true): string {
  const e = r * 0.42;
  const ey = cy - r * 0.05;
  const eye =
    eyes === 'dot'
      ? `<circle cx="${cx - e}" cy="${ey}" r="${r * 0.09}" fill="${INK}" stroke="none"/><circle cx="${cx + e}" cy="${ey}" r="${r * 0.09}" fill="${INK}" stroke="none"/>`
      : eyes === 'sleepy'
        ? `<path d="M${cx - e - r * 0.14} ${ey} q${r * 0.14} ${r * 0.12} ${r * 0.28} 0" fill="none" stroke-width="2.4"/><path d="M${cx + e - r * 0.14} ${ey} q${r * 0.14} ${r * 0.12} ${r * 0.28} 0" fill="none" stroke-width="2.4"/>`
        : `<path d="M${cx - e - r * 0.14} ${ey + r * 0.04} q${r * 0.14} -${r * 0.16} ${r * 0.28} 0" fill="none" stroke-width="2.4"/><path d="M${cx + e - r * 0.14} ${ey + r * 0.04} q${r * 0.14} -${r * 0.16} ${r * 0.28} 0" fill="none" stroke-width="2.4"/>`;
  const cheeks = blush
    ? `<ellipse cx="${cx - r * 0.62}" cy="${cy + r * 0.2}" rx="${r * 0.16}" ry="${r * 0.09}" fill="#f6b3a8" stroke="none"/><ellipse cx="${cx + r * 0.62}" cy="${cy + r * 0.2}" rx="${r * 0.16}" ry="${r * 0.09}" fill="#f6b3a8" stroke="none"/>`
    : '';
  return `
    <path d="M${cx - r * 0.92} ${cy - r * 0.2} L${cx - r * 0.78} ${cy - r * 1.02} L${cx - r * 0.3} ${cy - r * 0.72} Q${cx} ${cy - r * 0.82} ${cx + r * 0.3} ${cy - r * 0.72} L${cx + r * 0.78} ${cy - r * 1.02} L${cx + r * 0.92} ${cy - r * 0.2} Q${cx + r * 1.02} ${cy + r * 0.62} ${cx} ${cy + r * 0.66} Q${cx - r * 1.02} ${cy + r * 0.62} ${cx - r * 0.92} ${cy - r * 0.2}Z" fill="#fffdf7"/>
    <path d="M${cx - r * 0.74} ${cy - r * 0.42} L${cx - r * 0.7} ${cy - r * 0.82} L${cx - r * 0.44} ${cy - r * 0.64}Z" fill="#f6b3a8" stroke="none"/>
    <path d="M${cx + r * 0.74} ${cy - r * 0.42} L${cx + r * 0.7} ${cy - r * 0.82} L${cx + r * 0.44} ${cy - r * 0.64}Z" fill="#f6b3a8" stroke="none"/>
    ${eye}${cheeks}
    <path d="M${cx - r * 0.08} ${cy + r * 0.12} L${cx + r * 0.08} ${cy + r * 0.12} L${cx} ${cy + r * 0.22}Z" fill="#f29f8f" stroke-width="1.6"/>
    <path d="M${cx} ${cy + r * 0.22} q-${r * 0.1} ${r * 0.14} -${r * 0.2} ${r * 0.06} M${cx} ${cy + r * 0.22} q${r * 0.1} ${r * 0.14} ${r * 0.2} ${r * 0.06}" fill="none" stroke-width="1.8"/>`;
}

const sparkle = (x: number, y: number, s: number, fill: string) =>
  `<path d="M${x} ${y - s} Q${x + s * 0.18} ${y - s * 0.18} ${x + s} ${y} Q${x + s * 0.18} ${y + s * 0.18} ${x} ${y + s} Q${x - s * 0.18} ${y + s * 0.18} ${x - s} ${y} Q${x - s * 0.18} ${y - s * 0.18} ${x} ${y - s}Z" fill="${fill}" stroke-width="1.8"/>`;

export const ART: Record<string, string> = {
  umbrella: `
    <g transform="rotate(-18 60 64)">
      <path d="M12 64 Q60 2 108 64 Q96 55 84 64 Q72 55 60 64 Q48 55 36 64 Q24 55 12 64Z" fill="#b9a6ec"/>
      <path d="M36 64 Q42 24 60 14 Q78 24 84 64 Q72 55 60 64 Q48 55 36 64Z" fill="#fffdf7"/>
      <path d="M60 14 L60 100 Q60 110 68 109 Q76 108 75 99" fill="none" stroke-width="3.4"/>
      <circle cx="60" cy="11" r="3.4" fill="${INK}"/>
    </g>
    <circle cx="96" cy="22" r="6" fill="#fbe08b" stroke-width="2.2"/>
    <path d="M96 10 v-4 M96 34 v4 M84 22 h-4 M108 22 h4 M88 14 l-3 -3 M104 30 l3 3 M104 14 l3 -3 M88 30 l-3 3" stroke="#f0b93a" stroke-width="2.2"/>`,
  hobby: `
    <path d="M44 56 Q42 42 44 32" fill="none"/>
    <path d="M44 40 Q30 26 20 36 Q30 46 44 40Z" fill="#8fcf6b"/>
    <path d="M44 36 Q56 22 68 30 Q58 42 44 36Z" fill="#8fcf6b"/>
    <path d="M24 56 H64 L60 90 H28Z" fill="#e2895b"/>
    <rect x="21" y="52" width="46" height="10" rx="4" fill="#ee9d6e"/>
    <path d="M56 74 Q58 62 76 62 Q100 62 102 74 Q104 86 88 86 Q84 86 82 82 Q78 78 72 84 Q60 90 56 74Z" fill="#f3d9a4"/>
    <circle cx="70" cy="70" r="3.6" fill="#f29f7f" stroke-width="1.8"/>
    <circle cx="82" cy="67" r="3.6" fill="#8fcf6b" stroke-width="1.8"/>
    <circle cx="93" cy="72" r="3.6" fill="#9cc7e8" stroke-width="1.8"/>
    <path d="M60 96 L92 84 L110 96 L78 108Z" fill="#d9604f"/>
    <path d="M60 96 L60 101 L78 113 L110 101 L110 96" fill="#fffdf7"/>
    <path d="M66 96 L92 87" fill="none" stroke="#fbe4da" stroke-width="2.4"/>`,
  chest: `
    <path d="M18 62 H100 V98 Q100 104 94 104 H24 Q18 104 18 98Z" fill="#b9773f"/>
    <path d="M18 76 H100 M18 90 H100" fill="none" stroke-width="2.4"/>
    <path d="M30 62 L46 40 Q50 36 60 40 L78 50 L86 62" fill="#fffdf7"/>
    <path d="M40 62 L52 46 L70 56 L74 62" fill="#f7ecd6"/>
    <path d="M22 60 L36 28 Q40 20 52 20 H90 Q104 20 104 34 L100 60" fill="#c98a4e"/>
    <path d="M36 28 Q50 34 52 50" fill="none" stroke-width="2.4"/>
    <circle cx="88" cy="94" r="2.6" fill="${INK}" stroke="none"/>
    <circle cx="30" cy="84" r="2.6" fill="${INK}" stroke="none"/>
    <rect x="54" y="72" width="12" height="12" rx="3" fill="#f6c94c"/>`,
  can: `
    <path d="M16 48 L30 44 L46 66 L40 70Z" fill="#f6c94c"/>
    <ellipse cx="18" cy="46" rx="8" ry="5" transform="rotate(-20 18 46)" fill="#f6c94c"/>
    <path d="M14 44 l2 1 M18 42 l1 2 M21 45 l-1 1" stroke-width="1.8"/>
    <path d="M40 46 Q40 38 66 38 Q92 38 92 46 V92 Q92 100 66 100 Q40 100 40 92Z" fill="#f6c94c"/>
    <ellipse cx="66" cy="46" rx="26" ry="8" fill="#fbe08b"/>
    <ellipse cx="66" cy="45" rx="12" ry="3.4" fill="#e9b52e"/>
    <path d="M90 52 Q112 50 108 72 Q104 86 90 84" fill="none" stroke-width="5"/>
    <path d="M90 52 Q112 50 108 72 Q104 86 90 84" fill="none" stroke="#f6c94c" stroke-width="2"/>
    <path d="M40 84 Q66 92 92 84" fill="none" stroke-width="2.4"/>
    <path d="M52 56 Q50 70 52 78" fill="none" stroke="#fffdf7" stroke-width="3"/>`,
  steps: `
    <path d="M22 48 Q18 30 34 26 Q50 24 50 42 Q50 60 40 70 Q30 72 22 48Z" fill="#e2c08d"/>
    <path d="M30 34 Q34 50 38 62 M38 30 Q42 44 44 54" fill="none" stroke-width="2"/>
    <path d="M66 70 Q62 52 78 48 Q94 46 94 64 Q94 82 84 92 Q74 94 66 70Z" fill="#e2c08d"/>
    <path d="M74 56 Q78 72 82 84 M82 52 Q86 66 88 76" fill="none" stroke-width="2"/>
    <circle cx="70" cy="24" r="3" fill="#c9c4b8" stroke-width="1.6"/>
    <circle cx="84" cy="30" r="2" fill="#e2895b" stroke="none"/>
    <circle cx="26" cy="90" r="2.2" fill="#e2c08d" stroke="none"/>
    <circle cx="38" cy="100" r="2.6" fill="#c9c4b8" stroke-width="1.4"/>
    ${sparkle(98, 30, 5, '#fffdf7')}
    ${sparkle(56, 102, 4.4, '#fffdf7')}`,
  jar: `
    <rect x="38" y="16" width="44" height="12" rx="4" fill="#dff0f7"/>
    <path d="M40 28 Q30 34 30 50 V96 Q30 106 42 106 H78 Q90 106 90 96 V50 Q90 34 80 28Z" fill="#eef8fb"/>
    <path d="M36 72 L48 64 L58 74 L46 80Z" fill="#f29f7f" stroke-width="2"/>
    <path d="M58 70 Q66 60 74 70 Q66 78 58 70Z" fill="#a8d672" stroke-width="2"/>
    <path d="M40 92 L52 84 L60 96 L48 100Z" fill="#f7d6a0" stroke-width="2"/>
    <path d="M62 88 Q70 78 80 86 Q74 98 62 88Z" fill="#f29f7f" stroke-width="2"/>
    <path d="M66 98 L80 94 L84 102 L70 104Z" fill="#a8d672" stroke-width="2"/>
    <path d="M38 54 Q38 44 46 40" fill="none" stroke="#fffdf7" stroke-width="3.4"/>`,
  lens: `
    <path d="M64 70 L94 100" stroke-width="13"/>
    <path d="M64 70 L94 100" stroke="#6b4a2e" stroke-width="7"/>
    <path d="M70 76 L76 82" stroke="#f6c94c" stroke-width="7"/>
    <circle cx="46" cy="50" r="30" fill="#f6c94c"/>
    <circle cx="46" cy="50" r="21" fill="#cfeaf6"/>
    <path d="M32 42 Q36 32 46 30" fill="none" stroke="#fffdf7" stroke-width="4"/>`,
  quill: `
    <path d="M100 14 Q60 22 46 60 L38 80 Q74 72 92 44 Q100 30 100 14Z" fill="#fffdf7"/>
    <path d="M100 14 Q72 44 40 78" fill="none" stroke-width="2.4"/>
    <path d="M62 44 L72 50 M56 54 L66 60 M80 30 L88 36" fill="none" stroke-width="1.8"/>
    <path d="M40 78 L30 88 L26 100 L36 96 L46 86Z" fill="#f6c94c"/>
    <path d="M26 100 L32 94" stroke-width="2"/>
    <circle cx="38" cy="86" r="3" fill="#b9a6ec" stroke-width="1.6"/>
    ${sparkle(26, 30, 6, '#fbe08b')}`,
  'cloud-cat': `
    <path d="M18 80 Q6 78 10 66 Q12 56 24 58 Q26 42 44 46 Q52 32 68 40 Q84 34 92 50 Q108 50 108 64 Q112 78 98 82 Q90 94 74 88 Q62 98 46 90 Q28 96 18 80Z" fill="#dceef9"/>
    <path d="M34 76 Q30 58 52 56 Q72 56 78 66 Q84 76 74 82 Q56 88 34 76Z" fill="#fffdf7"/>
    <path d="M30 70 Q18 64 22 58" fill="none" stroke-width="2.6"/>
    ${catHead(76, 54, 16, 'sleepy')}
    <path d="M44 80 q-2 6 4 6 M58 82 q-2 6 4 6" fill="none" stroke-width="2.4"/>`,
  'melon-cat': `
    <path d="M40 104 Q36 72 60 70 Q84 72 80 104Z" fill="#fffdf7"/>
    <path d="M48 104 v6 M72 104 v6" stroke-width="3"/>
    ${catHead(60, 50, 22, 'happy')}
    <circle cx="60" cy="88" r="15" fill="#6fbf5a"/>
    <path d="M52 76 Q48 88 52 100 M60 73 V103 M68 76 Q72 88 68 100" fill="none" stroke="#2f7a3a" stroke-width="2.4"/>
    <path d="M42 84 Q46 92 48 88 M78 84 Q74 92 72 88" fill="none" stroke-width="2.6"/>`,
  bubbles: `
    <circle cx="50" cy="52" r="34" fill="#e8f6fb"/>
    <path d="M28 40 Q32 26 46 22" fill="none" stroke="#fffdf7" stroke-width="5"/>
    <path d="M78 64 Q74 80 60 84" fill="none" stroke="#f6c94c" stroke-width="2.4"/>
    <path d="M70 30 Q80 40 82 52" fill="none" stroke="#a8d672" stroke-width="2.4"/>
    <path d="M24 70 Q30 80 40 84" fill="none" stroke="#f29f7f" stroke-width="2.4"/>
    <circle cx="90" cy="92" r="14" fill="#e8f6fb"/>
    <path d="M82 86 Q84 80 90 79" fill="none" stroke="#fffdf7" stroke-width="3"/>
    <path d="M98 98 Q94 104 88 104" fill="none" stroke="#9cc7e8" stroke-width="2"/>`,
  flame: `
    <ellipse cx="60" cy="106" rx="22" ry="4" fill="#cdeee4" stroke="none"/>
    <path d="M60 14 Q64 28 58 34 Q76 40 84 62 Q92 88 70 102 Q60 106 50 102 Q28 92 34 66 Q36 52 46 44 Q46 58 54 62 Q48 40 60 14Z" fill="#5fd3b5"/>
    <path d="M60 52 Q74 64 72 82 Q70 96 60 98 Q48 96 48 84 Q48 72 56 70 Q54 60 60 52Z" fill="#a9ecd9"/>
    <path d="M58 10 Q62 4 60 0" fill="none" stroke-width="2.2"/>`,
  box: `
    <path d="M22 44 L74 30 L102 46 L50 62Z" fill="#e6ddc9"/>
    <path d="M22 44 L50 62 L50 106 L22 88Z" fill="#d4c8ad"/>
    <path d="M50 62 L102 46 L102 92 L50 106Z" fill="#f4efe2"/>
    <path d="M36 40 L88 54 L88 64 L36 50Z" fill="#c99a5e"/>
    <path d="M60 70 q4 -6 8 0 q-4 8 -8 0Z M70 66 q4 -6 8 0 q-4 8 -8 0Z" fill="#f08a52" stroke="none"/>
    <path d="M76 82 l2 2 M84 76 l2 2 M80 92 l2 2 M90 86 l2 2" stroke="#f08a52" stroke-width="2.4"/>`,
  drop: `
    <path d="M60 10 Q30 52 30 76 Q30 104 60 106 Q90 104 90 76 Q90 52 60 10Z" fill="#a9e3dc"/>
    <path d="M32 80 Q44 66 58 76 Q72 86 88 72 Q90 100 62 104 Q36 104 32 80Z" fill="#7cc8de"/>
    <path d="M40 92 Q52 82 64 90 Q76 98 86 88 Q78 104 60 104 Q46 102 40 92Z" fill="#8f9ee6"/>
    <path d="M44 56 Q48 44 54 38" fill="none" stroke="#fffdf7" stroke-width="4"/>`,
  senses: `
    <circle cx="60" cy="26" r="16" fill="#9cc7e8"/>
    <path d="M50 26 Q60 16 70 26 Q60 36 50 26Z" fill="#fffdf7" stroke-width="2"/><circle cx="60" cy="26" r="3" fill="${INK}" stroke="none"/>
    <circle cx="26" cy="54" r="16" fill="#f6c94c"/>
    <path d="M20 62 V50 Q20 47 22 47 Q24 47 24 50 V46 Q24 43 26 43 Q28 43 28 46 V48 Q28 45 30 45 Q32 45 32 48 V58 Q32 64 26 64 Q21 64 20 62Z" fill="#fffdf7" stroke-width="1.8"/>
    <circle cx="94" cy="54" r="16" fill="#a8d672"/>
    <path d="M88 52 Q88 44 95 44 Q102 44 102 52 Q102 58 96 60 Q95 64 92 64" fill="none" stroke-width="2.2"/>
    <circle cx="40" cy="92" r="16" fill="#b7a4e0"/>
    <path d="M40 82 Q38 94 34 96 Q38 100 40 98 Q42 100 46 96 Q42 94 40 82" fill="none" stroke-width="2.2"/>
    <circle cx="80" cy="92" r="16" fill="#f29f8f"/>
    <path d="M70 92 Q80 84 90 92 Q80 100 70 92Z" fill="#fffdf7" stroke-width="2"/><path d="M71 92 H89" stroke-width="1.6"/>`,
  'heart-pot': `
    <path d="M60 64 Q24 44 30 26 Q36 10 54 18 Q60 22 60 28 Q60 22 66 18 Q84 10 90 26 Q96 44 60 64Z" fill="#8fcf6b"/>
    <path d="M60 58 Q36 42 40 30 Q44 22 54 26 Q60 30 60 36 Q60 30 66 26 Q76 22 80 30 Q84 42 60 58Z" fill="#b7e39a" stroke="none"/>
    <path d="M38 64 H82 L78 102 Q78 106 74 106 H46 Q42 106 42 102Z" fill="#c9784a"/>
    <rect x="34" y="60" width="52" height="12" rx="5" fill="#d98a5a"/>`,
  'corner-cat': `
    <path d="M40 100 Q36 74 60 72 Q84 74 80 100Z" fill="#fffdf7"/>
    <path d="M42 80 Q26 70 18 76 M78 80 Q94 70 102 76" fill="none" stroke-width="3"/>
    ${catHead(60, 52, 22, 'happy')}
    <path d="M50 100 v6 M70 100 v6" stroke-width="3"/>
    ${sparkle(20, 36, 7, '#9cc7e8')}
    ${sparkle(100, 30, 6, '#f6c94c')}
    <circle cx="104" cy="98" r="5" fill="#a8d672" stroke-width="1.8"/>
    <circle cx="16" cy="96" r="4" fill="#f29f7f" stroke-width="1.8"/>`,
  // 散步计时里那只小猫（走路）
  'walk-cat': `
    <path d="M30 96 Q28 72 56 70 Q84 70 86 92 Q86 100 78 100 H38 Q30 100 30 96Z" fill="#fffdf7"/>
    <path d="M38 100 l-4 8 M52 100 l2 8 M68 100 l-2 8 M80 100 l4 8" stroke-width="3"/>
    <path d="M86 88 Q100 80 98 64" fill="none" stroke-width="3"/>
    ${catHead(44, 58, 20, 'dot')}`,
  // 首页角落里坐着的小猫
  'sit-cat': `
    <path d="M36 104 Q30 74 60 72 Q90 74 84 104Z" fill="#fffdf7"/>
    <path d="M84 98 Q104 96 100 78" fill="none" stroke-width="3"/>
    <path d="M48 104 q0 -10 6 -10 M72 104 q0 -10 -6 -10" fill="none" stroke-width="2.4"/>
    ${catHead(60, 50, 24, 'dot')}`,
  // AI 心理咨询入口：对话气泡
  talk: `
    <path d="M14 28 Q14 16 26 16 H74 Q86 16 86 28 V54 Q86 66 74 66 H44 L28 80 L32 66 H26 Q14 66 14 54Z" fill="#fffdf7"/>
    <path d="M28 34 H70 M28 46 H58" fill="none" stroke-width="2.6"/>
    <path d="M56 64 Q56 54 66 54 H98 Q108 54 108 64 V86 Q108 96 98 96 H94 L98 108 L82 96 H66 Q56 96 56 86Z" fill="#f6c94c"/>
    <circle cx="70" cy="75" r="3" fill="${INK}" stroke="none"/><circle cx="82" cy="75" r="3" fill="${INK}" stroke="none"/><circle cx="94" cy="75" r="3" fill="${INK}" stroke="none"/>`,
};

/** 心情：五张小猫脸，按心情变表情和底色 */
export function moodFace(mood: string, color: string): string {
  const head = (eyes: string, mouth: string, extra = '') => `
    <circle cx="60" cy="60" r="54" fill="${color}" stroke="none"/>
    <path d="M22 54 L26 20 L46 34 Q60 30 74 34 L94 20 L98 54 Q102 92 60 94 Q18 92 22 54Z" fill="#fffdf7"/>
    <path d="M30 38 L30 26 L40 33Z M90 38 L90 26 L80 33Z" fill="#f6b3a8" stroke="none"/>
    ${eyes}${mouth}${extra}
    <path d="M57 66 H63 L60 70Z" fill="#f29f8f" stroke-width="1.6"/>`;
  const dots = `<circle cx="44" cy="58" r="4" fill="${INK}" stroke="none"/><circle cx="76" cy="58" r="4" fill="${INK}" stroke="none"/>`;
  const blush = `<ellipse cx="34" cy="70" rx="7" ry="4" fill="#f6b3a8" stroke="none"/><ellipse cx="86" cy="70" rx="7" ry="4" fill="#f6b3a8" stroke="none"/>`;
  switch (mood) {
    case 'great':
      return head(
        `<path d="M37 60 q7 -9 14 0 M69 60 q7 -9 14 0" fill="none"/>`,
        `<path d="M50 74 Q60 86 70 74Z" fill="#f29f8f"/>`,
        `${blush}${sparkle(100, 18, 7, '#fffdf7')}`,
      );
    case 'good':
      return head(dots, `<path d="M52 74 Q60 81 68 74" fill="none"/>`, blush);
    case 'okay':
      return head(dots, `<path d="M52 77 H68" fill="none"/>`);
    case 'low':
      return head(
        `<path d="M38 56 L50 60 M82 56 L70 60" fill="none"/><circle cx="45" cy="62" r="3.4" fill="${INK}" stroke="none"/><circle cx="75" cy="62" r="3.4" fill="${INK}" stroke="none"/>`,
        `<path d="M52 80 Q60 74 68 80" fill="none"/>`,
      );
    default:
      return head(
        `<path d="M38 60 q6 -6 12 0 M70 60 q6 -6 12 0" fill="none"/>`,
        `<path d="M50 80 q5 -5 10 0 q5 5 10 0" fill="none"/>`,
        `<path d="M42 66 Q38 76 42 80 Q46 76 42 66Z M80 66 Q76 76 80 80 Q84 76 80 66Z" fill="#9cc7e8" stroke-width="1.6"/>`,
      );
  }
}

/** 抑郁日志的天色 */
export function skyIcon(key: string): string {
  const sun = (x: number, y: number, r: number) =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="#f6c94c"/><path d="M${x} ${y - r - 6} v-6 M${x} ${y + r + 6} v6 M${x - r - 6} ${y} h-6 M${x + r + 6} ${y} h6 M${x - r - 2} ${y - r - 2} l-5 -5 M${x + r + 2} ${y + r + 2} l5 5 M${x + r + 2} ${y - r - 2} l5 -5 M${x - r - 2} ${y + r + 2} l-5 5" stroke="#f0b93a"/>`;
  const cloud = (fill: string, dy = 0) =>
    `<path d="M26 ${84 + dy} Q12 ${84 + dy} 14 ${70 + dy} Q16 ${58 + dy} 30 ${60 + dy} Q34 ${44 + dy} 52 ${46 + dy} Q60 ${34 + dy} 76 ${42 + dy} Q92 ${40 + dy} 96 ${56 + dy} Q110 ${58 + dy} 108 ${72 + dy} Q106 ${84 + dy} 92 ${84 + dy}Z" fill="${fill}"/>`;
  switch (key) {
    case 'sunny':
      return sun(60, 60, 22);
    case 'partly':
      return `${sun(44, 44, 16)}${cloud('#fffdf7', 10)}`;
    case 'cloudy':
      return cloud('#dcdbd3', 0);
    case 'rain':
      return `${cloud('#c9d3dd', -12)}<path d="M40 86 l-4 10 M60 86 l-4 10 M80 86 l-4 10" stroke="#7cb3dc" stroke-width="3.4"/>`;
    default:
      return `${cloud('#8f8a9e', -14)}<path d="M34 84 l-5 12 M50 84 l-5 12 M84 84 l-5 12 M98 84 l-5 12" stroke="#7cb3dc" stroke-width="3.4"/><path d="M66 78 L56 96 H66 L60 112 L78 90 H68 L74 78Z" fill="#f6c94c" stroke-width="2.2"/>`;
  }
}

/** 焦虑记录：心里的浪 */
export function waveIcon(key: string): string {
  const sea = (d: string, fill = '#9cc7e8') => `<path d="${d} V108 H8Z" fill="${fill}"/>`;
  switch (key) {
    case 'calm':
      return `${sea('M8 72 H112')}<path d="M24 86 H44 M64 94 H92" stroke="#fffdf7" stroke-width="3"/>`;
    case 'ripple':
      return `${sea('M8 72 Q20 64 32 72 Q44 80 56 72 Q68 64 80 72 Q92 80 104 72 L112 72')}`;
    case 'swell':
      return `${sea('M8 76 Q26 52 44 72 Q62 90 80 64 Q98 44 112 64')}<path d="M80 64 Q92 58 96 66" fill="none" stroke="#fffdf7" stroke-width="3"/>`;
    case 'big':
      return `${sea('M8 84 Q30 80 44 60 Q58 30 84 34 Q104 38 100 56 Q92 50 84 56 Q96 62 112 60', '#7cb3dc')}<path d="M70 40 Q84 34 94 44" fill="none" stroke="#fffdf7" stroke-width="3"/>`;
    default:
      return `<path d="M20 34 Q10 34 12 24 Q14 14 26 18 Q32 6 48 12 Q60 4 70 16 Q86 12 88 26 Q98 30 92 38Z" fill="#8f8a9e"/><path d="M58 40 L50 54 H58 L52 66 L68 50 H60 L66 40Z" fill="#f6c94c" stroke-width="2"/>${sea('M8 92 Q24 70 38 74 Q48 42 74 48 Q100 54 96 76 Q88 68 80 74 Q96 82 112 76', '#6e8fc4')}`;
  }
}
