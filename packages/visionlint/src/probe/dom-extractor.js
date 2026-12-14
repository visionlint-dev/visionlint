// The in-page probe.
//
// Runs inside a page, once, and returns every measurement we need.
// Collecting is not judging: this file makes no decisions, it only reports
// facts. Judging happens in the rules, against the IR.
//
// It takes the document and window it should measure, so the same probe
// works for the page in front of you and for a page inside an iframe.
//
// Two pieces of configuration come in as parameters:
//   panelSelectors       elements that count as overlay panels (a drawer that
//                         covers the content below it is design, not a bug)
//   offCanvasSelectors   containers parked outside the viewport when closed
//
// The engine must not know about any particular application's panels, so
// these arrive as parameters rather than being hardcoded here.

(function () {
  if (typeof window === 'undefined') return;
  if (window.__vlintCollect) return;

  window.__vlintCollect = function collect(doc, win, CONFIG) {

  CONFIG = CONFIG || {};

  const all = Array.from(doc.querySelectorAll('body *'));

  const styleOf = (el) => win.getComputedStyle(el);

  const rectOf = (el) => el.getBoundingClientRect();

  // 可访问名(简算):aria-label → aria-labelledby → 自己的文字
  const accNameOf = (el) => {
    const al = el.getAttribute('aria-label');
    if (al && al.trim()) return al.trim();
    const by = el.getAttribute('aria-labelledby');
    if (by) {
      const parts = by.split(/\s+/).map((id) => (document.getElementById(id) || {}).textContent || '');
      const t = parts.join(' ').trim();
      if (t) return t;
    }
    const own = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (own) return own;
    const title = el.getAttribute('title');
    if (title && title.trim()) return title.trim();
    const img = el.querySelector('img[alt]');
    if (img && img.getAttribute('alt').trim()) return img.getAttribute('alt').trim();
    return '';
  };

  // 表单控件有没有 label:for= / 包着 / aria-label / aria-labelledby
  const labelledOf = (el) => {
    if (el.getAttribute('aria-label') && el.getAttribute('aria-label').trim()) return true;
    if (el.getAttribute('aria-labelledby')) return true;
    if (el.id && document.querySelector('label[for="' + CSS.escape(el.id) + '"]')) return true;
    if (el.closest('label')) return true;
    return false;
  };

  const visible = (el) => {
    const cs = styleOf(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return null;
    if (Number(cs.opacity) < 0.05) return null;
    const r = rectOf(el);
    if (r.width < 1 || r.height < 1) return null;
    return { cs, r };
  };

  const visibleEls = [];
  for (const el of all) {
    const v = visible(el);
    if (v) visibleEls.push({ el, ...v });
  }

  // 祖先链每个元素重走一遍,大页上就是几万次 getComputedStyle —— 慢到出不来。
  // 答案是祖先链的函数,同一个祖先的答案一样,记下来就够。
  const scrollerCache = new Map();
  const inScroller = (el) => {
    if (scrollerCache.has(el)) return scrollerCache.get(el);
    const parent = el.parentElement;
    let res;
    if (!parent || parent === doc.body) {
      res = false;
    } else {
      const ox = styleOf(parent).overflowX;
      res = ox === 'auto' || ox === 'scroll' ? true : inScroller(parent);
    }
    scrollerCache.set(el, res);
    return res;
  };

  // Containers parked outside the viewport: an off-canvas drawer is not a
  // layout bug. Their subtree is skipped while they sit off-screen.
  const offCanvas = [];
  for (const sel of CONFIG.offCanvasSelectors || []) {
    for (const p of Array.from(doc.querySelectorAll(sel))) {
      const r = p.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      if (r.right <= 0 || r.left >= win.innerWidth || r.bottom <= 0 || r.top >= win.innerHeight) {
        offCanvas.push(p);
      }
    }
  }
  const insideOffCanvas = (el) => {
    let e = el.parentElement;
    while (e && e !== doc.body) {
      if (offCanvas.indexOf(e) !== -1) return true;
      e = e.parentElement;
    }
    return false;
  };

  // The off-canvas subtree is dropped before anything is numbered, so the
  // indices below line up with the IR. Numbering first and filtering later
  // would leave every parent pointing at the wrong node.
  const kept = visibleEls.filter((entry) => !insideOffCanvas(entry.el));

  const idx = new Map();
  kept.forEach((entry, i) => idx.set(entry.el, i));

  const panels = [];
  for (const sel of CONFIG.panelSelectors || []) {
    for (const p of Array.from(doc.querySelectorAll(sel))) {
      const i = idx.get(p);
      if (i === undefined) continue;
      panels.push({ index: i, rect: rectOf(p) });
    }
  }

  const ownText = (el) => {
    let t = '';
    for (const n of el.childNodes) if (n.nodeType === 3) t += n.textContent;
    return t.trim();
  };

  const parseColor = (str) => {
    if (!str) return null;
    const s = String(str).trim();
    let m = /^rgba?\(([^)]+)\)$/.exec(s);
    if (m) {
      const parts = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
      if (parts.length >= 3 && parts.slice(0, 3).every((v) => Number.isFinite(v))) {
        return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
      }
      return null;
    }
    // color-mix and friends compute to color(srgb r g b / a) with 0-1 channels
    m = /^color\(srgb\s+([^)]+)\)$/.exec(s);
    if (m) {
      const parts = m[1].split(/[\s/]+/).filter(Boolean).map(Number);
      if (parts.length >= 3) {
        return {
          r: Math.round(parts[0] * 255),
          g: Math.round(parts[1] * 255),
          b: Math.round(parts[2] * 255),
          a: parts.length > 3 ? parts[3] : 1,
        };
      }
      return null;
    }
    m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
    if (m) {
      const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
      return {
        r: parseInt(h.slice(0, 2), 16),
        g: parseInt(h.slice(2, 4), 16),
        b: parseInt(h.slice(4, 6), 16),
        a: 1,
      };
    }
    return null;
  };

  const kindOf = (el) => {
    const tag = el.tagName.toLowerCase();
    if (tag === 'button') return 'button';
    if (tag === 'a') return 'link';
    if (/^h[1-6]$/.test(tag)) return 'heading';
    if (tag === 'label') return 'label';
    if (tag === 'td' || tag === 'th') return 'cell';
    if (tag === 'img') return 'image';
    if (tag === 'svg') return 'group';
    if (el.namespaceURI === 'http://www.w3.org/2000/svg') {
      const n = el.localName;
      if (n === 'rect') return 'rect';
      if (n === 'path') return 'path';
      if (n === 'text') return 'text';
      if (n === 'image') return 'image';
      if (n === 'g' || n === 'svg') return 'group';
    }
    return 'unknown';
  };

  const els = kept.map((entry, i) => {
    const { el, cs, r } = entry;
    const own = ownText(el);
    const coveredBy = [];
    for (const p of panels) {
      if (
        r.left < p.rect.right &&
        r.right > p.rect.left &&
        r.top < p.rect.bottom &&
        r.bottom > p.rect.top
      ) {
        coveredBy.push(p.index);
      }
    }
    const parent = el.parentElement ? idx.get(el.parentElement) : undefined;

    return {
      index: i,
      parent: parent === undefined ? null : parent,
      kind: kindOf(el),
      id: el.id || '',
      sel:
        el.tagName.toLowerCase() +
        (el.id ? '#' + el.id : '') +
        (typeof el.className === 'string' && el.className.trim()
          ? '.' + el.className.trim().split(/\s+/).join('.')
          : ''),
      x: r.left,
      y: r.top,
      width: r.width,
      height: r.height,
      // Line boxes — where the text actually is.
      //
      // An inline element that wraps has a bounding box spanning the union
      // of its lines, which is not where the text is; overlap checks have to
      // look at the real line boxes.
      //
      // A **block** element is worse: its client rects are its own box, so a
      // short heading in a wide column reports as covering the whole column —
      // and then it "overlaps" a button pinned to the right. The text's own
      // boxes need a Range. (Found on x-cmd.com/iconbase/compose.)
      rects: (() => {
        const out = [];
        const add = (lr) => {
          if (lr.width < 1 || lr.height < 1) return;
          out.push({ x: lr.left, y: lr.top, width: lr.width, height: lr.height });
        };
        if (cs.display.startsWith('inline')) {
          for (const lr of el.getClientRects()) add(lr);
        } else {
          const range = doc.createRange();
          range.selectNodeContents(el);
          for (const lr of range.getClientRects()) add(lr);
        }
        return out;
      })(),
      text: own.slice(0, 80),
      len: own.length,
      fontSize: parseFloat(cs.fontSize) || undefined,
      fontWeight: Number(cs.fontWeight) || undefined,
      color: parseColor(cs.color) || undefined,
      background: parseColor(cs.backgroundColor) || undefined,
      opacity: Number(cs.opacity),
      position: cs.position,
      display: cs.display,
      overflowX: cs.overflowX,
      textOverflow: cs.textOverflow === 'ellipsis' ? 'ellipsis' : 'clip',
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      clickable: el.tagName === 'BUTTON' || el.tagName === 'A' || cs.cursor === 'pointer',
      isControl: el.tagName === 'BUTTON' || el.tagName === 'A' || el.getAttribute('role') === 'button',
      // 可访问名(简算版):aria-label → aria-labelledby → 文本内容。
      // 真正的可访问名算法很绕(还有 title / 图标 alt / 兄弟节点)——
      // 这里取能静态看出来的三样,够抓「读屏读不出这是什么」。
      accName: accNameOf(el),
      isField: el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA',
      labelled: labelledOf(el),
      inScroller: inScroller(el),
      coveredBy,
    };
  });

  // The page's own background. It is set on <body> or <html>, neither of
  // which is in the element list, and without it every piece of text looks
  // like it is floating on nothing.
  let pageBackground = null;
  for (const root of [doc.body, doc.documentElement]) {
    if (!root) continue;
    const c = parseColor(getComputedStyle(root).backgroundColor);
    if (c && c.a > 0) {
      pageBackground = c;
      break;
    }
  }

  // 页面级的东西:搜索引擎先看这几样,它们不在元素树里。
  const meta = (name) => {
    const m = doc.querySelector('meta[name="' + name + '"]');
    return m && m.getAttribute('content') ? m.getAttribute('content').trim() : undefined;
  };
  const prop = (name) => {
    const m = doc.querySelector('meta[property="' + name + '"]');
    return m && m.getAttribute('content') ? m.getAttribute('content').trim() : undefined;
  };
  const canon = doc.querySelector('link[rel=canonical]');
  const h1s = [...doc.querySelectorAll('h1')];
  // 结构化数据:第一段 JSON-LD,顺带看它解不解得开
  let jsonLd;
  const ldEl = doc.querySelector('script[type="application/ld+json"]');
  if (ldEl) {
    const raw = (ldEl.textContent || '').trim();
    try {
      const j = JSON.parse(raw);
      const first = Array.isArray(j['@graph']) ? j['@graph'][0] : j;
      jsonLd = {
        ok: true,
        type: first && first['@type'] ? String(first['@type']) : undefined,
        name: first && first.name ? String(first.name) : undefined,
        context: j['@context'] ? String(j['@context']) : undefined,
      };
    } catch (err) {
      jsonLd = { ok: false, error: String((err && err.message) || err) };
    }
  }
  const doc_ = {
    title: doc.title && doc.title.trim() ? doc.title.trim() : undefined,
    description: meta('description'),
    canonical: canon && canon.getAttribute('href') ? canon.getAttribute('href').trim() : undefined,
    lang: doc.documentElement.getAttribute('lang') || undefined,
    // robots:noindex 的页面不用管 canonical 那些 —— 它本来就不要进索引
    robots: meta('robots'),
    viewport: meta('viewport'),
    // 分享卡片那一套
    og: {
      title: prop('og:title'),
      description: prop('og:description'),
      image: prop('og:image'),
      type: prop('og:type'),
      url: prop('og:url'),
      imageWidth: prop('og:image:width'),
      imageHeight: prop('og:image:height'),
    },
    twitter: {
      card: meta('twitter:card'),
      title: meta('twitter:title'),
      image: meta('twitter:image'),
    },
    jsonLd,
    // 标题层级:一个页面该只有一个 h1
    h1: { count: h1s.length, text: h1s[0] ? h1s[0].textContent.trim().slice(0, 120) : undefined },
    // 多语言版本:每个都得指向自己
    hreflang: [...doc.querySelectorAll('link[rel=alternate][hreflang]')].map((l) => ({
      lang: l.getAttribute('hreflang'),
      href: l.getAttribute('href'),
    })),
  };

  return {
    viewport: { width: doc.documentElement.clientWidth, height: doc.documentElement.clientHeight },
    devicePixelRatio: win.devicePixelRatio || 1,
    bodyClass: doc.body ? doc.body.className : '',
    pageBackground,
    doc: doc_,
    // Which engine produced these numbers. Two machines on different Chrome
    // versions can legitimately disagree, and this is how you tell.
    userAgent: win.navigator ? win.navigator.userAgent : undefined,
    els,
  };
  };
})();
