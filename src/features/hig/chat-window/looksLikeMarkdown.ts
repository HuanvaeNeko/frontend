/**
 * 判断一条文本消息值不值得按 Markdown 渲染。返回 false 只代表「肯定是纯文本」，可以直接 pre-wrap 画出来，
 * 不用去加载 600 KB 的渲染器 chunk。
 *
 * 原则：渲染器才是权威，这里只识别「肯定是纯文本」的情况——拿不准就返回 true（多加载一次没关系，渲染错不行）。
 * 所以每条规则都按 CommonMark / GFM 真正会生效的形态来写，宁可漏判成 Markdown，也不把真语法判成纯文本。
 *
 * 中文聊天里常见的「像 Markdown 但不是」要避开：
 * - 颜文字 / 文件名里的下划线：`T_T`、`>_<`、`IMG_20260928_184012.png`、`snake_case`（CommonMark 本来就不给词中下划线加斜体）
 * - 乘法：`5*3`、`2*3*4=24`（`*` 前面是字母 / 数字时不当作斜体开头）
 * - 话题标签：`#话题#`、`#1`（`#` 后面没有空格就不是标题）
 * - 单独的 `>`、`>>`（后面没有正文就不是引用）
 * - 以 `- ` 开头的普通句子：只有一行 `- ` 开头不算列表，两行以上才算
 */

/** 一行里「有东西」的列表项：`- 事项`、`* 事项`、`+ 事项`（缩进 0-3 个空格，同 CommonMark） */
const BULLET_ITEM = /^ {0,3}[-*+][ \t]+(?=\S)/gm
/** GFM 任务列表项 `- [ ] 买牛奶` / `- [x] 完成`：一行也得按 Markdown 渲染（有复选框） */
const TASK_ITEM = /^ {0,3}[-*+][ \t]+\[[ xX]\]/m
/** 反斜杠转义的 ASCII 标点（`\_`、`\*`）：渲染器会原样画出来，不当语法。先换成占位符再匹配 */
const ESCAPED_PUNCTUATION = /\\[!-/:-@\[-`{-~]/g

/** 单条命中即返回 true 的规则；顺序无关，`name` 只用于测试报错时定位 */
const RULES: ReadonlyArray<{ name: string; pattern: RegExp }> = [
  // ``` 或 ~~~ 开头的代码围栏
  { name: '代码围栏', pattern: /^ {0,3}(?:```|~~~)/m },
  // 行内代码：成对的反引号。孤零零一个反引号不算
  { name: '行内代码', pattern: /`[^`\n]+`/ },
  // 链接 / 图片 `[文字](地址)`，CommonMark 要求 `](` 之间不能有空白
  { name: '链接', pattern: /!?\[[^\]\n]*\]\(/ },
  // 引用式链接 / 脚注定义 `[id]: https://…`
  { name: '引用式链接定义', pattern: /^ {0,3}\[[^\]\n]+\]:[ \t]+\S/m },
  // 裸链接：GFM 自动链接只认 `http(s)://`、`www.` 开头和邮箱；`huanvae.cn` 这种裸域名两边都不会变成链接，不用管
  { name: '裸链接', pattern: /(?:https?:\/\/|www\.)\S/i },
  { name: '邮箱', pattern: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/ },
  // 加粗 `**文字**`：两侧 `**` 都必须紧贴非空白
  { name: '加粗 **', pattern: /\*\*(?=[^\s*])[\s\S]*?[^\s*]\*\*/ },
  // 加粗 `__文字__`：`__` 外侧不能贴着字母 / 数字 / 汉字 / 下划线（`my__init` 这种标识符），和 CommonMark 的词中规则一致。
  // `__init__.py` 两侧恰好都是边界，CommonMark 真会渲染成粗体——渲染器是权威，交给它。
  { name: '加粗 __', pattern: /(?:^|[^\p{L}\p{N}_])__(?=\S)[\s\S]*?\S__(?![\p{L}\p{N}_])/u },
  // 斜体 `*文字*`：开头的 `*` 前面不能是字母 / 数字（`x*y*z`、`5*3*4` 当算式），后面必须紧贴非空白
  { name: '斜体 *', pattern: /(?:^|[^\p{L}\p{N}])\*(?=[^\s*])[^*\n]*?\S\*/u },
  // 斜体 `_文字_`：`_` 不能在词中（CommonMark 规则），所以 `T_T`、`IMG_2026…`、`snake_case` 都不会命中
  { name: '斜体 _', pattern: /(?:^|[^\p{L}\p{N}_])_(?=[^\s_])[^_\n]*?\S_(?![\p{L}\p{N}_])/u },
  // ATX 标题：`#` 后面必须有空白；`#话题#`、`#1` 不算
  { name: '标题', pattern: /^ {0,3}#{1,6}[ \t]+\S/m },
  // 有序列表 `1. 事项` / `1) 事项`：数字后面必须有空白，`1.5L`、`2026.1.1` 不算
  { name: '有序列表', pattern: /^ {0,3}\d{1,9}[.)][ \t]+\S/m },
  // 引用：`>` 后面有正文才算。`>` 单独一行、`>>`、颜文字 `>_<` 都不算；`>在吗`（没空格）CommonMark 也算引用，算上
  { name: '引用', pattern: /^ {0,3}(?:>[ \t]+\S|>\p{L})/mu },
  // 表格分隔行 `|---|---|`、`--- | ---`、`| :-: | ---:`
  { name: '表格', pattern: /^[ \t]*\|?(?:[ \t]*:?-+:?[ \t]*\|)+[ \t]*:?-+:?[ \t]*\|?[ \t]*$/m },
  // 删除线 `~~文字~~`（GFM）。`你好~`、`~~~` 这种单个 / 成空的波浪不算
  { name: '删除线', pattern: /~~(?=\S)[\s\S]*?\S~~/ },
  // 分隔线 `---` / `***` / `___`，以及 Setext 标题的下划线 `=====`：整行只有这些字符
  { name: '分隔线 / Setext 标题', pattern: /^ {0,3}(?:=+|-{3,}|\*{3,}|_{3,})[ \t]*$/m },
  // 公式（remark-math）：`$$…$$` 块级，或 `$…$` 行内——开头 `$` 后面、结尾 `$` 前面都得是非空白，结尾 `$` 后面不能是数字
  // （所以 `$5`、`$5 到 $10`、`US$5 / AU$6` 都是钱，不是公式）
  { name: '公式 $$', pattern: /\$\$[\s\S]*?\$\$/ },
  { name: '公式 $', pattern: /(?:^|[^\p{L}\p{N}$])\$(?=[^\s$])[\s\S]*?[^\s$]\$(?![\p{L}\p{N}])/u },
  // HTML 实体：`&amp;`、`&lt;`、`&#39;` 渲染器会解码，纯文本画出来会露出原文
  { name: 'HTML 实体', pattern: /&(?:[a-zA-Z][a-zA-Z0-9]*|#\d+|#x[0-9a-fA-F]+);/ },
]

/**
 * 文本里有没有 Markdown 语法。true = 应该交给渲染器（或拿不准）；false = 肯定是纯文本。
 * 空字符串按纯文本处理。
 */
export function looksLikeMarkdown(text: string): boolean {
  if (!text) return false
  const source = text.replace(ESCAPED_PUNCTUATION, '\u0000')
  if (TASK_ITEM.test(source)) return true
  // 无序列表：两行及以上 `- ` / `* ` / `+ ` 开头才算。聊天里「- 今天下雨了」只是一句破折号开头的话；
  // 但正文后面才冒出来的单独一行 `- xxx`（CommonMark 里列表可以打断段落）更像列表，交给渲染器
  const bullets = source.match(BULLET_ITEM)
  if (bullets && bullets.length >= 2) return true
  if (bullets && source.search(BULLET_ITEM) > 0) return true
  return RULES.some((rule) => rule.pattern.test(source))
}
