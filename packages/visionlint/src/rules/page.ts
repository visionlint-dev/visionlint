import type { Finding, LayoutTree, Rule } from '../ir.js';

/**
 * 页面级:搜索引擎先看的几样。
 *
 * 这些不是元素,是**整个文档的属性** —— title / description / canonical / lang。
 * 它们缺了,页面画得再好也进不了结果:标题没有,搜索结果里就只是一条链接;
 * 没有 canonical,同一页的多个 URL 会互相顶掉。
 *
 * 一条一件 —— 缺什么说什么,别把四件事揉成一条「SEO 不合格」。
 */

/** 没有 title —— 搜索结果里只有一条裸链接 */
/** 这一页要不要进索引 —— robots:noindex 的不用 */
function indexed(tree: LayoutTree): boolean {
  return !/noindex/i.test(tree.doc?.robots || '');
}

export const pageTitle: Rule = {
  id: 'page-title',
  level: 'warn',
  needs: [],
  channels: ['dom'],
  run(tree: LayoutTree): Finding[] {
    if (!indexed(tree)) return [];
    if (tree.doc?.title) return [];
    return [
      {
        rule: 'page-title',
        level: 'warn',
        message: '页面没有 <title> —— 搜索结果里只剩一条裸链接',
        nodes: [],
      },
    ];
  },
};

/** 没有 meta description —— 摘要由搜索引擎自己猜 */
export const pageDescription: Rule = {
  id: 'page-description',
  level: 'warn',
  needs: [],
  channels: ['dom'],
  run(tree: LayoutTree): Finding[] {
    if (!indexed(tree)) return [];
    if (tree.doc?.description) return [];
    return [
      {
        rule: 'page-description',
        level: 'warn',
        message: '页面没有 meta description —— 摘要由搜索引擎自己猜',
        nodes: [],
      },
    ];
  },
};

/** 没有 canonical —— 同一个页面的几个 URL 会互相顶 */
export const pageCanonical: Rule = {
  id: 'page-canonical',
  level: 'warn',
  needs: [],
  channels: ['dom'],
  run(tree: LayoutTree): Finding[] {
    if (!indexed(tree)) return [];
    if (tree.doc?.canonical) return [];
    return [
      {
        rule: 'page-canonical',
        level: 'warn',
        message: '页面没有 canonical —— 同一个页面的几个 URL 会互相顶',
        nodes: [],
      },
    ];
  },
};

/** 没有 lang —— 读屏软件不知道用什么语音念 */
export const pageLang: Rule = {
  id: 'page-lang',
  level: 'warn',
  needs: [],
  channels: ['dom'],
  run(tree: LayoutTree): Finding[] {
    if (tree.doc?.lang) return [];
    return [
      {
        rule: 'page-lang',
        level: 'warn',
        message: '<html> 没有 lang —— 读屏软件不知道用什么语音念',
        nodes: [],
      },
    ];
  },
};
