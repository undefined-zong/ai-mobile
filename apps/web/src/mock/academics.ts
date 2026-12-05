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
      { id: 'p1', date: d(-2), title: '用 Baire 纲定理证明一致有界原理', from: 'Real Analysis · 讲义第 4 章' },
      { id: 'p2', date: d(-4), title: '紧度量空间上的连续函数一致连续', from: 'Real Analysis · Problem Set 5 第 3 题' },
      { id: 'p3', date: d(-7), title: 'Sylow 第一定理', from: 'Abstract Algebra · 自己重证了一遍' },
      { id: 'p4', date: d(-9), title: 'Heine–Borel：欧氏空间里的闭有界集是紧的', from: 'Topology · 期末 project 引理 2' },
    ],
  };
}
