const assert = require('assert'), fs = require('fs');
const source = fs.readFileSync(process.argv[2], 'utf8');
var GENE_MODE = '__gene__', RGB_MODE = '__rgb__';
// Cells 2-5 belong to a section whose batch has not come yet (no group).
var colour = { levels: ['a', 'b'], values: new Int32Array([0, 1, -1, -1, -1, -1]) };
var D = { n: 6, groups: { cluster: colour } };
var spaceById = { s1: {}, s2: {} };
var hidden = new Set([0]), groupFilter = {}, dissolveThresh = null;
var allShownData = null, allShownMask = null;
var gridLive = { D: D, mode: 'cluster', rows: null, spaces: {}, data: { grid_stream: {} } };
function panelPctMask() { return null; }
function panelColorMode(p) { return p.mode; }
function fieldForMode() { return null; }
function catOf(mode) { return D.groups[mode]; }
function gpuFilterKey() { return Array.from(hidden).sort().join(','); }
function shown(i, p) { return !hidden.has(catOf(p.mode).values[i]); }
eval(source.slice(
  source.indexOf('  function shownState(p) {'),
  source.indexOf('  var GPU_MIN_CELLS')
));
// gridStreamPaint() as it is, with every helper it draws through a no-op.
const known = {
  get gridLive() { return gridLive; }, get D() { return D; },
  singleActive: 'spatial_projection', catOf: catOf, fieldForMode: fieldForMode,
  spaceById: spaceById, panels: [], gridStreamPending: () => false
};
const scope = new Proxy(known, {
  has: (target, name) => name !== 'part' && !(name in globalThis),
  get: (target, name) => name in target ? target[name] : function () {}
});
const body = source.slice(
  source.indexOf('  function gridStreamPaint(part) {'),
  source.indexOf('  function gridStreamSettle()')
);
const gridStreamPaint = new Function('scope',
  'with (scope) { ' + body + ' return gridStreamPaint; }')(scope);

var first = { spaceId: 's1', mode: 'cluster' };
assert.strictEqual(shownState(first).count, 5);
// The batch brings the section's groups, written into the same array.
gridStreamPaint({ id: 'spatial_projection', start: 2, count: 4, section: 's2',
  group_code: new Int32Array([0, 0, 1, 1]) });
assert.deepStrictEqual(Array.from(colour.values), [0, 1, 0, 0, 1, 1]);
var late = { spaceId: 's2', mode: 'cluster' };
assert.strictEqual(shownState(late).count, 3);
assert.deepStrictEqual(Array.from(shownState(late).mask), [0, 1, 0, 0, 1, 1]);
assert.strictEqual(shownState(first).count, 3);
console.log('PASS a streamed batch rebuilds the shared shown mask');
