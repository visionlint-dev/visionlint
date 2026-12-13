// Performance logs and measurement data, as JSON lines.
//
// One JSON object per line in the console: a log collector can pick them
// up, a human can read them, a bug report can quote them.
//
// Two kinds of line, and both matter. The timings say how long it took; the
// data says what was measured. A bug report without the measurement is a
// rumour — with it, the bug can be reproduced.

const records = [];

/** Which run the lines belong to. Zero means "before any run". */
let currentRun = 0;

/** Every line is one JSON object, and nothing else goes to the console. */
function emit(event, fields) {
  const record = {
    ts: new Date().toISOString(),
    app: 'vlint.playground',
    event,
    run: currentRun || undefined,
    ...fields,
  };
  records.push(record);
  let line;
  try {
    line = JSON.stringify(record);
  } catch (err) {
    line = JSON.stringify({ ...record, event: 'unserialisable', error: String(err) });
  }
  console.info(line);
  return record;
}

/**
 * Start a run. Everything after it belongs to this number, so a log
 * collector can group the lines back into the runs they came from.
 */
export function beginRun(fields = {}) {
  currentRun += 1;
  return emit('run', { ...fields });
}

/**
 * Start a timer; the returned function logs the elapsed time.
 *
 *   const done = timer('lint');
 *   const report = lint(tree, cfg, url);
 *   done({ findings: report.findings.length });
 */
export function timer(name, fields = {}) {
  const t0 = performance.now();
  return (extra = {}) =>
    emit('phase', { name, ms: round(performance.now() - t0), ...fields, ...extra });
}

/** The machine: without it, timings from two browsers cannot be compared. */
export function env(fields = {}) {
  return emit('env', {
    ua: navigator.userAgent,
    cores: navigator.hardwareConcurrency ?? null,
    memory: navigator.deviceMemory ?? null,
    dpr: window.devicePixelRatio,
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    ...fields,
  });
}

/** The measurement: counts, kinds, findings — the things a bug is made of. */
export function data(name, payload) {
  return emit('data', { name, ...payload });
}

/** The whole run in one line. */
export function summary(fields = {}) {
  return emit('summary', fields);
}

/** Every line so far — for whoever drives this page from the outside. */
export function perfRecords() {
  return records;
}

/** How many nodes of each kind the tree holds. */
export function kindCounts(nodes) {
  const counts = {};
  for (const n of nodes) counts[n.kind] = (counts[n.kind] ?? 0) + 1;
  return counts;
}

function round(v) {
  return Math.round(v * 1000) / 1000;
}
