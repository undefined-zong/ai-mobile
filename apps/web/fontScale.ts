/**
 * 字号调节（我的 → 外观 → 字号）：App 里的字号几乎都写死成 px（样式表里一千多处、UnoCSS 的 text-[12px] 一千多处），
 * 构建时把每一处 font-size 改写成乘上 <html> 上的 --font-scale（stores/appearance.ts 按设置写，默认 1）。
 * vite.config.ts 用它改样式表（自己的 .css、.vue 里的 <style>、Vant 的样式），uno.config.ts 用它改 UnoCSS 生成的类。
 *
 * - 只改 font-size；px、var(...)（Vant 的 --van-font-size-md 这类，值是 px）会改；em、%、inherit 这类本来就跟着父元素走，
 *   calc(...) 这类算出来的也不改
 * - 28px 以上的大字（计时数字、大号 emoji、游戏标题）不改：放大了会撑破排好的版面；放大后也不超过 28px
 * - 带 vw / vh 的（min(13.5px, 3.4vw)、clamp(...)）已经跟着屏幕变，不改
 * - 输入框（input、textarea、select、Vant 的输入框）不缩小：iOS 上小于 16px 聚焦时会自己放大页面
 * - 某一块不想跟着变：在它上面写 --font-scale: 1
 */

/** 放大后最大到多少 px；本身就比这大的字不改 */
export const FONT_SCALE_CAP = 28;

const V = 'var(--font-scale)';
const SKIP = /^(?:inherit|initial|unset|revert|revert-layer|smaller|larger|xx-small|x-small|small|medium|large|x-large|xx-large|xxx-large)$/i;
const FORM_CONTROL = /\b(?:input|textarea|select)\b|van-field__control|van-stepper__input/;

/**
 * 把一条 font-size 的值改写成跟着 --font-scale 变的；不该改的原样返回。
 * selector 是这条规则的选择器（用来认输入框），UnoCSS 的类一律当成普通文字。
 */
export function scaleFontSize(value: string, selector = ''): string {
  const important = /\s*!important\s*$/i.exec(value)?.[0] ?? '';
  const v = value.slice(0, value.length - important.length).trim();
  if (!v || SKIP.test(v) || v.includes('--font-scale') || /\d(?:vw|vh|vmin|vmax|dvh|svh|lvh|cqw|cqh|cqi)\b/i.test(v)) return value;

  const px = /^(-?\d*\.?\d+)px$/i.exec(v);
  let out: string;
  if (px) {
    const n = Number(px[1]);
    if (!(n > 0) || n >= FONT_SCALE_CAP) return value;
    out = `calc(${v} * ${V})`;
    // 调到最大（140%，stores/appearance.ts 的 FONT_SCALE_RANGE）会超过 28px 的，封顶
    if (n * 1.4 > FONT_SCALE_CAP) out = `min(${out}, ${FONT_SCALE_CAP}px)`;
  } else if (/^var\(--[\w-]+\)$/.test(v)) {
    // 值在变量里，构建时不知道多大：大于 28px 的照旧，小的放大到最多 28px
    out = `min(calc(${v} * ${V}), max(${v}, ${FONT_SCALE_CAP}px))`;
  } else {
    return value;
  }
  if (FORM_CONTROL.test(selector)) out = `max(${v}, ${out})`;
  return out + important;
}

/** PostCSS 插件（给 vite.config.ts 的 css.postcss.plugins） */
export function postcssFontScale() {
  return {
    postcssPlugin: 'font-scale',
    Declaration: {
      'font-size'(decl: { value: string; parent?: { type?: string; selector?: string } }) {
        const selector = decl.parent?.type === 'rule' ? (decl.parent.selector ?? '') : '';
        const next = scaleFontSize(decl.value, selector);
        if (next !== decl.value) decl.value = next;
      },
    },
  };
}
postcssFontScale.postcss = true;
