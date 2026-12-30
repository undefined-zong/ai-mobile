/**
 * 把代码里写死、会发给模型的每一句抽出来 → src/generated/programTexts.json，预设编辑页点开程序块时逐句列出来改。
 * 从每个程序块填内容的地方（对象里叫这个 identifier 的字段、场景任务的 input）出发，顺着变量、函数、常量表往下找字面量；
 * 模板字符串里会变的地方写成〔名字〕。构建前自动跑（package.json 的 build / dev），所以加了新句子不会漏列。
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = resolve(web, '../..');
const require = createRequire(join(web, 'package.json'));
const { parse } = createRequire(require.resolve('vue'))('@vue/compiler-sfc');
const out = join(web, 'src/generated/programTexts.json');

const files = ['packages/shared/src', 'packages/ai/src', 'apps/hub/src', 'apps/web/src']
  .flatMap((d) => ts.sys.readDirectory(join(root, d), ['.ts', '.vue']))
  .filter((f) => !f.endsWith('.d.ts') && !/\/(mock|generated)\//.test(f));
// .vue 的 <script setup> 当成同名的 .vue.ts 读，行号不重要
const virtual = new Map();
for (const f of files.filter((x) => x.endsWith('.vue'))) {
  const { descriptor } = parse(readFileSync(f, 'utf8'), { filename: f });
  virtual.set(`${f}.ts`, descriptor.scriptSetup?.content ?? descriptor.script?.content ?? '');
}
const options = {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, allowImportingTsExtensions: true,
  noEmit: true, strict: true, skipLibCheck: true, noLib: false, lib: ['lib.es2023.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'], types: [], resolveJsonModule: false,
  baseUrl: web, paths: { '@/*': ['src/*'], '@app/shared': [join(root, 'packages/shared/src/index.ts')], '@app/ai': [join(root, 'packages/ai/src/index.ts')] },
};
const host = ts.createCompilerHost(options);
const read = host.readFile.bind(host);
const exists = host.fileExists.bind(host);
host.readFile = (f) => virtual.get(f) ?? read(f);
host.fileExists = (f) => virtual.has(f) || exists(f);
const source = host.getSourceFile.bind(host);
host.getSourceFile = (f, v, ...rest) => (virtual.has(f) ? ts.createSourceFile(f, virtual.get(f), v, true) : source(f, v, ...rest));
const program = ts.createProgram([...files.filter((f) => f.endsWith('.ts')), ...virtual.keys()], options, host);
const checker = program.getTypeChecker();
const mine = new Set([...files.filter((f) => f.endsWith('.ts')), ...virtual.keys()]);
const rel = (n) => relative(root, n.getSourceFile().fileName).replace(/\.vue\.ts$/, '.vue');

const CJK = /[\u3400-\u9fff]/;
const NAMES = [
  [/(^|\.)(userName|user|persona)(\.name)?$|persona(Of\(.*\))?\.name$|userName\.value$/, '你'],
  [/^(c|character|her\.value|member|ch|input\.character)\.name$|characterName$|^(name|char)$/, '角色'],
  [/pronoun/i, 'Ta'],
  [/^hint$|\.hint$/, '这一次的事'], [/timeZone|timezone/i, '时区'], [/weather/i, '天气'], [/weekday|WEEKDAY/i, '星期'],
  [/^time$|clock\(|hhmm|lineTime/i, '时间'], [/date|dayLabel|today/i, '日期'], [/place|loc\.name|where/i, '地点'], [/title/i, '标题'],
  [/minutes|Min\b/i, '分钟'], [/days\b/i, '天数'], [/\.length|count|size/i, '数量'], [/scene/i, '场景'], [/book/i, '书'], [/song|track|music/i, '歌'], [/\.join\(|\.map\(/, '列表'],
  [/content|text|body|description|blurb|note/i, '内容'], [/name|label/i, '名字'], [/price|amount|money|total/i, '金额'],
];
function holeName(expr, used) {
  const src = expr.getText().replace(/\s+/g, ' ');
  const base = NAMES.find(([re]) => re.test(src))?.[1] ?? '内容';
  // 同一个表达式出现两次是同一个会变的地方；不同的编号
  if (used.has(src)) return used.get(src);
  let name = base;
  for (let i = 2; [...used.values()].includes(name); i += 1) name = `${base}${i}`;
  used.set(src, name);
  return name;
}
function templateText(node) {
  const used = new Map();
  let s = node.head.text;
  for (const span of node.templateSpans) s += `〔${holeName(span.expression, used)}〕${span.literal.text}`;
  return s;
}

const SKIP_CALLEE = /(^|\.)(includes|startsWith|endsWith|indexOf|lastIndexOf|test|match|matchAll|split|replace|replaceAll|localeCompare|showToast|showConfirmDialog|warn|error|log|querySelector|getElementById|setItem|getItem|removeItem|push\w*Toast|toast)$/;
const SKIP_PROP = new Set(['source', 'why', 'reason', 'error', 'cue', 'toast', 'icon', 'denseNote', 'model', 'testid', 'desc_ui', 'tab', 'note_ui', 'onStep', 'warnings', 'warning']);
/** 不顺着往里找的函数：仓库（store）本身、弹提示、发请求、挑哪些聊天消息（里面的字是界面上的名字，不发给模型） */
const SKIP_DECL = /^use[A-Z]\w*$|^DEMO_|^(assembleForChat|assemblePrompt|assembleTaskPrompt|applyRegexScripts|parseControlTags|substituteMacros|noteProgramText|failureReason|sceneJson|sceneSay|sceneText|refreshRecall|prefetchRecall|recallFor|presetForUse|taskPreset|chatPresetFor|markerScope|messageModule|inHistoryScope|scopeMessages|isHistoryScope|isHistoryBlock|presetById|planWeek|planDay|errorReport|errorText|call|observe|homeOf|run\w*)$/;

/** 参数名是这些的才往调用处找：整段传进来的字 */
const STRINGY = new Set(['ask', 'desc', 'input', 'extra', 'lead', 'opening', 'about', 'hint', 'line', 'task']);
const SKIP_FILE = /agents\/(system|router)\.ts$|\/llm\/|services\/(starterWorld|ai|assets|hubSync|calendarSync)\.ts$|\/sync\/|\/utils\/time\.ts$|stores\/(ai|app|hub)\.ts$/;

/** 往数据类型的字段里写东西的地方：接口里的字段 → 哪些对象给它赋了值（上下文、输入这类拼提示词用的类型） */
const DATA_TYPE = /(Context|PromptInput|Signal|Snapshot|Repeat|Touchpoint|Agenda|ParallelEntry|SocialDay|CaptureDay|EscapeVideoView|EscapeDrawnView|SceneDef|Scene|RestActivity|PresetUse|SoupPuzzle)$/;
const writers = new Map();
/** 后来才接上去的字：list.push(…)、text += … 、text = …；和函数参数在各个调用处传的值 */
const appended = new Map();
const passed = new Map();
const note = (map, key, value) => {
  if (!key) return;
  if (!map.has(key)) map.set(key, new Set());
  map.get(key).add(value);
};
function indexWriters(sf) {
  const visit = (n) => {
    if (ts.isCallExpression(n)) {
      if (ts.isPropertyAccessExpression(n.expression) && ['push', 'unshift'].includes(n.expression.name.text) && ts.isIdentifier(n.expression.expression)) {
        const d = checker.getSymbolAtLocation(n.expression.expression)?.valueDeclaration;
        for (const a of n.arguments) note(appended, d, a);
      }
      const d = checker.getResolvedSignature(n)?.declaration;
      if (d && mine.has(d.getSourceFile().fileName)) n.arguments.forEach((a, i) => d.parameters[i] && note(passed, d.parameters[i], a));
    }
    if (ts.isBinaryExpression(n) && ts.isIdentifier(n.left) && [ts.SyntaxKind.EqualsToken, ts.SyntaxKind.PlusEqualsToken].includes(n.operatorToken.kind)) note(appended, checker.getSymbolAtLocation(n.left)?.valueDeclaration, n.right);
    if (ts.isObjectLiteralExpression(n)) {
      const t = checker.getContextualType(n);
      if (t) for (const p of n.properties) {
        const name = p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) ? p.name.text : null;
        const value = ts.isPropertyAssignment(p) ? p.initializer : ts.isShorthandPropertyAssignment(p) ? p.name : null;
        if (!name || !value) continue;
        const types = t.isUnion() ? t.types : [t];
        for (const x of types) {
          const d = x.getProperty?.(name)?.valueDeclaration;
          if (!d || !ts.isPropertySignature(d) || !ts.isInterfaceDeclaration(d.parent) || !DATA_TYPE.test(d.parent.name.text)) continue;
          if (!writers.has(d)) writers.set(d, new Set());
          writers.get(d).add(value);
        }
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
}

const trace = process.env.TRACE;
let traces = [];
function collect(roots) {
  const lines = new Map();
  const seen = new Set();
  const add = (text, t) => {
    const s = text.replace(/\r/g, '');
    if (!CJK.test(s.replace(/〔[^〔〕]*〕/g, ''))) return;
    if (!lines.has(s)) lines.set(s, t), trace && traces.push([path.join(' > '), s]);
  };
  const path = [];
  const follow = (symbol) => {
    const depth = path.length;
    const r = follow1(symbol);
    path.length = depth;
    return r;
  };
  const follow1 = (symbol) => {
    if (!symbol) return false;
    if (symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
    const d = symbol.valueDeclaration ?? symbol.declarations?.[0];
    // 数组、字符串自己的方法（join、map……）：字在前面那个对象里
    if (d && !mine.has(d.getSourceFile().fileName)) return false;
    // 调模型的结果、读写数据库、演示和起步用的内容：里面没有我们写给模型的话
    if (!d || !mine.has(d.getSourceFile().fileName) || SKIP_FILE.test(d.getSourceFile().fileName)) return true;
    if (seen.has(d)) return true;
    seen.add(d);
    const name = d.name && ts.isIdentifier(d.name) ? d.name.text : '';
    if (SKIP_DECL.test(name)) return true;
    path.push(`${rel(d).split('/').at(-1)}:${name}`);
    if (ts.isVariableDeclaration(d)) {
      if (d.initializer) walk(d.initializer);
      for (const w of appended.get(d) ?? []) walk(w);
      return true;
    }
    // 传进来的字（ask、desc 这种）：看各个调用处写的是什么
    if (ts.isParameter(d)) {
      const from = passed.get(d);
      if (from && STRINGY.has(name)) for (const w of from) walk(w);
      return true;
    }
    if (ts.isBindingElement(d)) {
      let p = d.parent;
      while (p && !ts.isVariableDeclaration(p) && !ts.isParameter(p)) p = p.parent;
      if (p && ts.isVariableDeclaration(p) && p.initializer) {
        // const { memory } = blocks：只顺着这一个字段，不带出整个对象
        const key = d.propertyName && ts.isIdentifier(d.propertyName) ? d.propertyName.text : name;
        const field = p.name === d.parent ? checker.getTypeAtLocation(p.initializer).getProperty(key) : undefined;
        if (!field || !follow(field)) walk(p.initializer);
      }
      return true;
    }
    if (ts.isFunctionDeclaration(d) || ts.isMethodDeclaration(d)) return d.body && walk(d.body), true;
    if (ts.isPropertyAssignment(d)) return walk(d.initializer), true;
    if (ts.isShorthandPropertyAssignment(d)) return follow(checker.getShorthandAssignmentValueSymbol(d)), true;
    if (ts.isPropertySignature(d)) {
      for (const each of symbol.declarations ?? [d]) for (const w of writers.get(each) ?? []) walk(w);
      return !!symbol.declarations?.some((each) => writers.get(each)?.size);
    }
    return true;
  };
  const walk = (n) => {
    if (!n || ts.isTypeNode(n)) return;
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return add(n.text, false);
    if (ts.isTemplateExpression(n)) {
      add(templateText(n), true);
      for (const s of n.templateSpans) walk(s.expression);
      return;
    }
    if (ts.isRegularExpressionLiteral(n) || ts.isThrowStatement(n)) return;
    if (ts.isBinaryExpression(n)) {
      const k = n.operatorToken.kind;
      const compare = [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken, ts.SyntaxKind.InKeyword].includes(k);
      if (compare) return;
      walk(n.left);
      walk(n.right);
      return;
    }
    if (ts.isConditionalExpression(n)) return walk(n.condition), walk(n.whenTrue), walk(n.whenFalse);
    if (ts.isNewExpression(n)) return /Error$/.test(n.expression.getText()) ? undefined : n.arguments?.forEach(walk);
    if (ts.isCallExpression(n)) {
      const callee = n.expression.getText();
      if (SKIP_CALLEE.test(callee)) return ts.isPropertyAccessExpression(n.expression) ? walk(n.expression.expression) : undefined;
      if (/^use[A-Z]\w*$/.test(callee)) return;
      walk(n.expression);
      n.arguments.forEach(walk);
      return;
    }
    if (ts.isPropertyAccessExpression(n)) {
      const known = follow(checker.getSymbolAtLocation(n.name));
      // 只是数据字段：看看这个对象是哪来的
      if (!known || !ts.isIdentifier(n.expression)) walk(n.expression);
      return;
    }
    if (ts.isIdentifier(n)) return void follow(checker.getSymbolAtLocation(n));
    if (ts.isPropertyAssignment(n)) {
      const name = ts.isIdentifier(n.name) || ts.isStringLiteral(n.name) ? n.name.text : '';
      if (ts.isComputedPropertyName(n.name)) walk(n.name.expression);
      return SKIP_PROP.has(name) ? undefined : walk(n.initializer);
    }
    if (ts.isShorthandPropertyAssignment(n)) return SKIP_PROP.has(n.name.text) ? undefined : void follow(checker.getShorthandAssignmentValueSymbol(n));
    if (ts.isElementAccessExpression(n)) return walk(n.expression), ts.isStringLiteral(n.argumentExpression) ? undefined : walk(n.argumentExpression);
    if (ts.isCaseClause(n)) return n.statements.forEach(walk);
    ts.forEachChild(n, walk);
  };
  roots.forEach(walk);
  return [...lines].map(([s, t]) => (t ? { s, t: 1 } : { s }));
}

// —— 每个程序块从哪里出发 ——
const presetDir = join(web, 'src/presets');
const presets = ts.sys.readDirectory(presetDir, ['.json']).map((f) => JSON.parse(readFileSync(f, 'utf8')));
const markers = new Set(presets.flatMap((p) => p.blocks.filter((b) => b.marker).map((b) => b.identifier)));
const triggers = new Set(presets.flatMap((p) => p.blocks.flatMap((b) => (b.triggers ?? []).flatMap((t) => t.split('+')))));
/** 名字太普通的几块：只认这些文件里填的 */
const PLAIN = new Set(['summary', 'memory', 'environment', 'home', 'study', 'scenario', 'proactive', 'sceneRules', 'userEconomy', 'charEconomy', 'piggyBank']);
const PLAIN_FILES = /services\/(prompt|economy|homeBlock|studyBlock|memoryBlocks)\.ts$|hub\/src\/generate\.ts$/;
const roots = new Map([...markers].map((m) => [m, new Set()]));
const scenes = new Map();
// 主动消息这一次要做的事：排期时写好、到点才填进来，从写它的地方出发
const find = (file, names) => {
  const sf = program.getSourceFile(join(root, file));
  const got = [];
  ts.forEachChild(sf, function visit(n) {
    if ((ts.isFunctionDeclaration(n) || ts.isVariableDeclaration(n)) && n.name && names.includes(n.name.getText(sf))) got.push(ts.isFunctionDeclaration(n) ? n.body : n.initializer);
    ts.forEachChild(n, visit);
  });
  if (got.length !== names.length) throw new Error(`gen-program-texts：${file} 里找不全 ${names.join('、')}`);
  return got;
};
for (const n of [...find('packages/shared/src/proactive.ts', ['PROACTIVE_HINTS', 'agendaHint']), ...find('apps/hub/src/generate.ts', ['quiet'])]) roots.get('proactive').add(n);
for (const f of ['packages/shared/src/proactive.ts', 'packages/shared/src/appUse.ts', 'apps/hub/src/appUse.ts', 'apps/hub/src/scheduler.ts']) {
  const sf = program.getSourceFile(join(root, f));
  if (!sf) continue;
  ts.forEachChild(sf, function visit(n) {
    // hint: `…`、add('followup', …, `…`)
    if (ts.isPropertyAssignment(n) && n.name.getText(sf) === 'hint') roots.get('proactive').add(n.initializer);
    if (ts.isCallExpression(n) && n.expression.getText(sf) === 'add' && n.arguments[3]) roots.get('proactive').add(n.arguments[3]);
    ts.forEachChild(n, visit);
  });
}
const isDecl = (f) => /types\/preset\.ts$|\/formats\.ts$|\/st\/preset\.ts$/.test(f);
for (const f of mine) indexWriters(program.getSourceFile(f));
for (const f of mine) {
  const sf = program.getSourceFile(f);
  if (isDecl(f) || /st\/(task|assemble|worldinfo)\.ts$/.test(f)) continue;
  const scene = /\/(scenes|components\/scene)\/.*\.vue\.ts$|stores\/(chat|decor\w*|mind|poke)\.ts$|services\/(mind|books|studyBlock|studyMoves|secondaryChat)\.ts$|components\/scene\/.*\.ts$/.test(f);
  const visit = (n) => {
    let name = null;
    let value = null;
    if (ts.isPropertyAssignment(n) && (ts.isIdentifier(n.name) || ts.isStringLiteral(n.name))) (name = n.name.text), (value = n.initializer);
    else if (ts.isShorthandPropertyAssignment(n)) (name = n.name.text), (value = n.name);
    else if (ts.isBinaryExpression(n) && [ts.SyntaxKind.EqualsToken, ts.SyntaxKind.PlusEqualsToken].includes(n.operatorToken.kind) && ts.isPropertyAccessExpression(n.left.kind === ts.SyntaxKind.NonNullExpression ? n.left.expression : n.left)) {
      let l = n.left;
      // app.sceneRules!.content += …
      if (l.name.text === 'content') l = ts.isNonNullExpression(l.expression) ? l.expression.expression : l.expression;
      if (ts.isPropertyAccessExpression(l)) (name = l.name.text), (value = n.right);
    }
    if (name && value && roots.has(name) && name !== 'sceneTask' && (!PLAIN.has(name) || PLAIN_FILES.test(f)) && !ts.isNumericLiteral(value)) roots.get(name).add(value);
    if (scene) {
      const addScene = (v) => {
        const key = rel(n);
        if (!scenes.has(key)) scenes.set(key, new Set());
        scenes.get(key).add(v);
      };
      if (name === 'input' && value && ts.isObjectLiteralExpression(n.parent)) addScene(value);
      if (ts.isCallExpression(n)) checker.getResolvedSignature(n)?.parameters.forEach((p, i) => p.name === 'input' && n.arguments[i] && addScene(n.arguments[i]));
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
}
// 聊天记录：消息里的卡片、图片、语音怎么写成字
for (const [file, names] of [['apps/web/src/services/prompt.ts', ['partToText', 'messageToText', 'toTurns']], ['packages/shared/src/proactiveContext.ts', ['partText', 'proactiveMessageText']]]) for (const n of find(file, names)) roots.get('chatHistory').add(n);

const result = { blocks: {}, scenes: [] };
for (const [id, set] of roots) {
  traces = [];
  const lines = collect([...set]);
  if (trace === id) for (const [p, l] of traces) console.log(p, '⇒', l.slice(0, 40).replace(/\n/g, '⏎'));
  if (lines.length) result.blocks[id] = lines;
}
const SCENE_NAME = /([A-Za-z]+?)(Scene|Game)?\.(vue|ts)$/;
for (const [file, set] of scenes) {
  traces = [];
  const lines = collect([...set]);
  if (trace && file.includes(trace)) for (const [p, l] of traces) console.log(p, '⇒', l.slice(0, 40).replace(/\n/g, '⏎'));
  if (!lines.length) continue;
  const text = (virtual.get(join(root, `${file}.ts`)) ?? readFileSync(join(root, file), 'utf8'));
  const tasks = [...new Set([...text.matchAll(/['"`]([a-z]+(?:-[a-z]+)+)['"`]/g)].map((m) => m[1]).filter((t) => triggers.has(t)))];
  result.scenes.push({ name: SCENE_NAME.exec(file)?.[1] ?? file, tasks, lines });
}
result.scenes.sort((a, b) => a.name.localeCompare(b.name));
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(result)}\n`);
const empty = [...markers].filter((m) => !result.blocks[m] && m !== 'sceneTask');
console.log(`程序块 ${Object.keys(result.blocks).length} 种、${Object.values(result.blocks).reduce((n, l) => n + l.length, 0)} 句；场景任务 ${result.scenes.length} 组、${result.scenes.reduce((n, l) => n + l.lines.length, 0)} 句`);
if (process.argv.includes('--audit')) {
  console.log('没有写死的字：', empty.join(' '));
  // 拼提示词的文件里、没被抽到的长句子：看看有没有漏的
  const got = new Set([...Object.values(result.blocks), ...result.scenes.map((x) => x.lines)].flat().map((x) => x.s));
  for (const f of mine) {
    if (!/packages\/ai\/src\/agents\/|packages\/shared\/src\/(?!types|formats|presetUses)|web\/src\/services\/(memoryBlocks|homeBlock|studyBlock|prompt|economy|parallel\w*|social|community|diary|ledger|academics|assistant|workshop|mind|consolidate|summary|myDay|studyMoves|studyNotes|studyProof|healthSchedule|recall|timeline)\.ts$|hub\/src\/generate/.test(f) || SKIP_FILE.test(f)) continue;
    ts.forEachChild(program.getSourceFile(f), function visit(n) {
      if (ts.isThrowStatement(n) || ts.isRegularExpressionLiteral(n) || ts.isTypeNode(n)) return;
      const t = ts.isTemplateExpression(n) ? templateText(n) : ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) ? n.text : '';
      if (CJK.test(t) && t.replace(/〔[^〔〕]*〕/g, '').length > 5 && !got.has(t)) console.log(`${rel(n)}:${n.getSourceFile().getLineAndCharacterOfPosition(n.getStart()).line + 1}  ${t.slice(0, 90).replace(/\n/g, '⏎')}`);
      ts.forEachChild(n, visit);
    });
  }
}
