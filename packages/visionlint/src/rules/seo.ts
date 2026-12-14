import type { Finding, LayoutTree, Rule } from '../ir.js';

/**
 * SEO:页面在搜索结果里能不能被找到、被说清楚。
 *
 * 版面那套量的是「看着对不对」,这一族量的是**机器读不读得到**:
 * 标题多长(结果里会被截)、摘要有没有、canonical 指不指自己、
 * 分享卡片那一套齐不齐、结构化数据解不解得开。
 *
 * **长度不是洁癖** —— 标题超过结果页能显示的长度就被截,摘要也是。
 * 阈值给的是「常见的长度范围」,不是标准:短了没有信息,长了被切。
 */

/** 标题该有多长(字符)。中文标题按字符算,英文按字符也差不多。 */
const TITLE_MIN = 6;
const TITLE_MAX = 70;
/** 摘要:短了没信息,长了被切 */
const DESC_MIN = 30;
const DESC_MAX = 200;

function indexed(tree: LayoutTree): boolean {
  return !/noindex/i.test(tree.doc?.robots || '');
}

/** 标题:在不在、有没有信息量、会不会被切 */
export const seoTitle: Rule = {
  id: 'seo-title',
  level: 'warn',
  needs: [],
  channels: ['dom'],
  run(tree: LayoutTree): Finding[] {
    if (!indexed(tree)) return [];
    const t = (tree.doc?.title || '').trim();
    if (!t) {
      return [{ rule: 'seo-title', level: 'warn', message: '没有 <title> —— 搜索结果里只剩一条裸链接', nodes: [] }];
    }
    if (t.length > TITLE_MAX) {
      return [
        {
          rule: 'seo-title',
          level: 'warn',
          message: `<title> ${t.length} 个字符 —— 结果页放不下这么多,后面会被切`,
          nodes: [],
          detail: { length: t.length },
        },
      ];
    }
    if (t.length < TITLE_MIN) {
      return [
        {
          rule: 'seo-title',
          level: 'warn',
          message: `<title> 只有 ${t.length} 个字符 —— 几乎没有信息`,
          nodes: [],
          detail: { length: t.length },
        },
      ];
    }
    return [];
  },
};

/** 摘要:在不在、有没有信息量、会不会被切 */
export const seoDescription: Rule = {
  id: 'seo-description',
  level: 'warn',
  needs: [],
  channels: ['dom'],
  run(tree: LayoutTree): Finding[] {
    if (!indexed(tree)) return [];
    const d = (tree.doc?.description || '').trim();
    if (!d) {
      return [{ rule: 'seo-description', level: 'warn', message: '没有 meta description —— 摘要由搜索引擎自己猜', nodes: [] }];
    }
    if (d.length > DESC_MAX) {
      return [
        {
          rule: 'seo-description',
          level: 'warn',
          message: `meta description ${d.length} 个字符 —— 结果页放不下这么多`,
          nodes: [],
          detail: { length: d.length },
        },
      ];
    }
    if (d.length < DESC_MIN) {
      return [
        {
          rule: 'seo-description',
          level: 'warn',
          message: `meta description 只有 ${d.length} 个字符 —— 几乎没有信息`,
          nodes: [],
          detail: { length: d.length },
        },
      ];
    }
    return [];
  },
};

/** canonical:在不在、是不是绝对的、指不指自己 */
export const seoCanonical: Rule = {
  id: 'seo-canonical',
  level: 'warn',
  needs: [],
  channels: ['dom'],
  run(tree: LayoutTree): Finding[] {
    if (!indexed(tree)) return [];
    const c = (tree.doc?.canonical || '').trim();
    if (!c) {
      return [{ rule: 'seo-canonical', level: 'warn', message: '没有 canonical —— 同一个页面的几个 URL 会互相顶', nodes: [] }];
    }
    if (!/^https?:\/\//i.test(c)) {
      return [
        {
          rule: 'seo-canonical',
          level: 'warn',
          message: `canonical 不是绝对地址(${c})—— 搜索引擎要自己猜域名`,
          nodes: [],
          detail: { canonical: c },
        },
      ];
    }
    return [];
  },
};

/** 分享卡片那一套:og 与 twitter */
export const seoSocial: Rule = {
  id: 'seo-social',
  level: 'warn',
  needs: [],
  channels: ['dom'],
  run(tree: LayoutTree): Finding[] {
    if (!indexed(tree)) return [];
    const out: Finding[] = [];
    const og = tree.doc?.og || {};
    const tw = tree.doc?.twitter || {};
    for (const k of ['title', 'description', 'image', 'url'] as const) {
      if (!og[k]) out.push({ rule: 'seo-social', level: 'warn', message: `og:${k} 没有 —— 分享出去没有卡片`, nodes: [] });
    }
    if (!tw.card) out.push({ rule: 'seo-social', level: 'warn', message: 'twitter:card 没有 —— 分享到 X/Twitter 没有卡片', nodes: [] });
    // 分享平台不认 SVG 的图 —— 卡片就是空的
    if (og.image && /\.svg(\?|$)/i.test(og.image)) {
      out.push({
        rule: 'seo-social',
        level: 'warn',
        message: `og:image 是 SVG(${og.image})—— 分享平台不渲染 SVG,卡片会是空的`,
        nodes: [],
        detail: { image: og.image },
      });
    }
    return out;
  },
};

/** 结构化数据:解不解得开、有没有类型 */
export const seoJsonLd: Rule = {
  id: 'seo-jsonld',
  level: 'warn',
  needs: [],
  channels: ['dom'],
  run(tree: LayoutTree): Finding[] {
    if (!indexed(tree)) return [];
    const ld = tree.doc?.jsonLd;
    if (!ld) {
      return [{ rule: 'seo-jsonld', level: 'warn', message: '没有 JSON-LD —— 搜索引擎只能自己猜这一页是什么', nodes: [] }];
    }
    if (!ld.ok) {
      return [
        {
          rule: 'seo-jsonld',
          level: 'warn',
          message: `JSON-LD 解不开:${ld.error || '解析失败'}`,
          nodes: [],
        },
      ];
    }
    if (!ld.type) {
      return [{ rule: 'seo-jsonld', level: 'warn', message: 'JSON-LD 没有 @type —— 搜索引擎不知道这是什么东西', nodes: [] }];
    }
    return [];
  },
};

/** 标题层级:一个页面该只有一个 h1,还得有 */
export const seoHeading: Rule = {
  id: 'seo-heading',
  level: 'warn',
  needs: [],
  channels: ['dom'],
  run(tree: LayoutTree): Finding[] {
    if (!indexed(tree)) return [];
    const h1 = tree.doc?.h1;
    if (!h1 || h1.count === 0) {
      return [{ rule: 'seo-heading', level: 'warn', message: '页面没有 <h1> —— 主题是什么,机器只能猜', nodes: [] }];
    }
    if (h1.count > 1) {
      return [
        {
          rule: 'seo-heading',
          level: 'warn',
          message: `页面有 ${h1.count} 个 <h1> —— 主题不止一个`,
          nodes: [],
          detail: { count: h1.count },
        },
      ];
    }
    return [];
  },
};
