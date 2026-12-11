// A rule that ships with the docs as an example.
//
//   vlint check ./design.svg --rules ./examples/rules
//
// The whole contract is `defineRule`. A rule is a pure function from the
// collected tree to findings — no filesystem, no clock, no globals — so the
// same rule runs in the terminal, in a worker and in a browser.

import { defineRule } from 'visionlint';

export default defineRule({
  id: 'safe-margin',
  level: 'warn',
  // nothing special is needed from the channel, so it runs everywhere
  needs: [],
  channels: ['svg', 'dom'],

  run(tree, cfg) {
    const margin = cfg.safeMargin ?? 16;
    const findings = [];

    for (const n of tree.nodes) {
      if (!n.text || !n.text.trim()) continue;

      const gaps = [
        n.rect.x,
        n.rect.y,
        tree.canvas.width - (n.rect.x + n.rect.width),
        tree.canvas.height - (n.rect.y + n.rect.height),
      ];
      const closest = Math.min(...gaps);

      if (closest >= margin) continue;

      findings.push({
        rule: 'safe-margin',
        level: 'warn',
        message: `「${n.text.trim().slice(0, 20)}」离画布边只有 ${Math.round(closest)}px`,
        nodes: [n.index],
        detail: { closest: Math.round(closest), margin },
        guidelines: [{ kind: 'outline', rect: n.rect, color: 'bad' }],
      });
    }

    return findings;
  },
});
