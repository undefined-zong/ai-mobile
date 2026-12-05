import { shiftDate, type Academics } from '@app/shared';

/**
 * 学业的演示数据（设计文档 §9.19）：第一次打开时放进本机，之后和自己填的一样能改。
 * 日期按今天往后算，什么时候打开都对得上。
 */
export function demoAcademics(today: string): Academics {
  const d = (n: number) => shiftDate(today, n);
  return {
    goal: '举世闻名的数学家，还要很有钱',
    road: [
      { title: '第一年全 A', state: 'now' },
      { title: '资格考', state: 'later' },
      { title: '找到导师', state: 'later' },
      { title: '第一篇论文', state: 'later' },
      { title: '举世闻名', state: 'later' },
    ],
    courses: [
      {
        id: 'analysis',
        name: 'Real Analysis',
        items: [
          { id: 'ps5', title: 'Problem Set 5', scope: '第 1–6 题', due: d(-6), days: 2, progress: 1, done: true },
          {
            id: 'ps6',
            title: 'Problem Set 6',
            scope: '第 1–5 题',
            first: '证明：ℓ² 中每个有界序列都有弱收敛的子列。',
            ref: '讲义第 4 章 · p.87',
            due: d(9),
            days: 3,
            progress: 0.2,
          },
          { id: 'final', title: '期末考试', scope: '第 1–6 章', due: d(16), days: 5, progress: 0 },
        ],
      },
      {
        id: 'algebra',
        name: 'Abstract Algebra',
        items: [
          {
            id: 'ps7',
            title: 'Problem Set 7',
            scope: '第 1–6 题',
            first: '设 G 是 p 群，证明 G 的中心非平凡。',
            ref: 'Dummit & Foote 4.3',
            due: d(5),
            days: 3,
            progress: 0.1,
          },
          { id: 'final', title: '期末考试', scope: '群、环、模', due: d(18), days: 6, progress: 0 },
        ],
      },
      {
        id: 'topology',
        name: 'Topology',
        incomplete: true,
        items: [
          {
            id: 'project',
            title: '期末 project',
            scope: '基本群和覆叠空间，写成 12 页',
            first: '先把 S¹ 的基本群 ≅ ℤ 这一节的证明写完整。',
            ref: 'Hatcher 1.1',
            due: d(37),
            days: 10,
            progress: 0.3,
          },
        ],
      },
    ],
    proofs: [
      {
        id: 'p1',
        date: d(-2),
        title: '用 Baire 纲定理证明一致有界原理',
        from: 'Real Analysis · 讲义第 4 章',
        body: [
          '设 $X$ 是 Banach 空间，$\\{T_\\alpha\\} \\subset B(X, Y)$ 逐点有界：对每个 $x$，$\\sup_\\alpha \\|T_\\alpha x\\| < \\infty$。',
          '令 $E_n = \\{x : \\sup_\\alpha \\|T_\\alpha x\\| \\le n\\}$，每个 $E_n$ 是闭集（闭集的交），且 $X = \\bigcup_n E_n$。由 Baire 纲定理，某个 $E_N$ 含一个闭球 $\\overline{B}(x_0, r)$。',
          '对 $\\|x\\| \\le 1$，$x_0 + r x \\in E_N$，所以',
          '$$\\|T_\\alpha x\\| = \\tfrac{1}{r}\\|T_\\alpha(x_0 + r x) - T_\\alpha x_0\\| \\le \\tfrac{2N}{r}.$$',
          '于是 $\\sup_\\alpha \\|T_\\alpha\\| \\le 2N/r$。∎',
        ].join('\n\n'),
      },
      {
        id: 'p2',
        date: d(-4),
        title: '紧度量空间上的连续函数一致连续',
        from: 'Real Analysis · Problem Set 5 第 3 题',
        body: [
          '设 $(X,d)$ 紧，$f\\colon X \\to Y$ 连续，任取 $\\varepsilon > 0$。',
          '对每个 $x \\in X$ 取 $\\delta_x > 0$，使 $d(x,y) < \\delta_x$ 时 $d(f(x), f(y)) < \\varepsilon/2$。开球 $B(x, \\delta_x/2)$ 盖住 $X$，取有限子覆盖 $B(x_1, \\delta_1/2), \\dots, B(x_n, \\delta_n/2)$，令 $\\delta = \\min_i \\delta_i/2$。',
          '若 $d(x,y) < \\delta$，取 $i$ 使 $d(x, x_i) < \\delta_i/2$，则 $d(y, x_i) < \\delta + \\delta_i/2 \\le \\delta_i$，于是',
          '$$d(f(x), f(y)) \\le d(f(x), f(x_i)) + d(f(x_i), f(y)) < \\varepsilon.$$',
          '$\\delta$ 只和 $\\varepsilon$ 有关，所以 $f$ 一致连续。∎',
        ].join('\n\n'),
      },
      { id: 'p3', date: d(-7), title: 'Sylow 第一定理', from: 'Abstract Algebra · 自己重证了一遍' },
      { id: 'p4', date: d(-9), title: 'Heine–Borel：欧氏空间里的闭有界集是紧的', from: 'Topology · 期末 project 引理 2' },
    ],
  };
}
