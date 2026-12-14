import type { Finding, LayoutTree, Rule } from '../ir.js';

/**
 * 无障碍:读屏软件能不能把这页读明白。
 *
 * 这一族量的不是「版面好不好看」,是**信息读不读得到**:
 * 一个没有名字的按钮,读屏只会念「按钮」;一个没有 label 的输入框,
 * 念出来的是「编辑」—— 用户不知道那是搜图标还是写 id。
 *
 * 名字的算法是**简算**:aria-label → aria-labelledby → 文本内容 → title → 图标的 alt。
 * 真正的算法还多得多(图标按钮、兄弟节点引用……),但简算已经能抓住
 * 「这个名字真的没有」这种硬缺陷 ✓
 */

/** 可点却没有名字 —— 读屏念不出这是什么 */
export const a11yName: Rule = {
  id: 'a11y-name',
  level: 'warn',
  needs: ['semantics'],
  channels: ['dom'],
  run(tree: LayoutTree): Finding[] {
    const out: Finding[] = [];
    for (const n of tree.nodes) {
      if (!n.isControl) continue;
      if (n.accName !== undefined && n.accName.trim() !== '') continue;
      // 装饰性的控件(aria-hidden)不算
      out.push({
        rule: 'a11y-name',
        level: 'warn',
        message: `「${n.sel || n.kind}」没有可访问名 —— 读屏念不出这是什么`,
        nodes: [n.index],
        detail: { sel: n.sel },
      });
    }
    return out;
  },
};

/** 表单控件没有 label —— 读屏念不出这一格是干什么的 */
export const a11yField: Rule = {
  id: 'a11y-field',
  level: 'warn',
  needs: ['semantics'],
  channels: ['dom'],
  run(tree: LayoutTree): Finding[] {
    const out: Finding[] = [];
    for (const n of tree.nodes) {
      if (!n.isField) continue;
      if (n.labelled) continue;
      out.push({
        rule: 'a11y-field',
        level: 'warn',
        message: `「${n.sel || n.kind}」没有 label —— 读屏念不出这一格是干什么的`,
        nodes: [n.index],
        detail: { sel: n.sel },
      });
    }
    return out;
  },
};
