const assert = require('assert'), fs = require('fs');
const source = fs.readFileSync(process.argv[2], 'utf8');
var GENE_MODE = '__gene__', RGB_MODE = '__rgb__';
var colour = { levels: ['a', 'b', 'c'], values: new Int32Array([0, 1, 2, 0, 1, 2]) };
var split = { levels: ['x', 'y'], values: new Int32Array([0, 0, 0, 1, 1, 1]) };
var D = { n: 6, groups: { cluster: colour, sample: split } };
var spaceById = { main: {}, ref: { _splitRef: true } };
var hidden = new Set([0]), groupFilter = {}, dissolveThresh = null;
var allShownData = null, allShownMask = null;
function panelPctMask() { return null; }
function panelColorMode(p) { return p.mode; }
function fieldForMode() { return null; }
function catOf(mode) { return D.groups[mode]; }
function gpuFilterKey() { return Array.from(hidden).sort().join(','); }
// What visible() decides (the general scan).
var scans = 0;
function shown(i, p) {
  scans++;
  if (spaceById[p.spaceId]._splitRef) return true;
  return !hidden.has(catOf(p.mode).values[i]);
}
eval(source.slice(
  source.indexOf('  function shownState(p) {'),
  source.indexOf('  var GPU_MIN_CELLS')
));
var main = { spaceId: 'main', mode: 'cluster' };
// The reference panel coloured by the split column, and (Linked views with
// Colour by = Split by) one coloured by the very column the legend hides.
var ref = { spaceId: 'ref', mode: 'sample' };
var sameColumnRef = { spaceId: 'ref', mode: 'cluster' };
assert.strictEqual(shownState(main).count, 4);
assert.strictEqual(shownState(ref).count, 6);
assert.strictEqual(shownState(sameColumnRef).count, 6);
// It takes the all-shown mask instead of scanning every cell.
assert.strictEqual(scans, 0);
assert.strictEqual(shownState(ref).mask, allShownMask);
// The plain panel does not take the reference panel's all-shown mask either.
main._shownCache = null;
assert.strictEqual(shownState(main).count, 4);
assert.deepStrictEqual(Array.from(shownState(main).mask), [0, 1, 1, 0, 1, 1]);
console.log('PASS the split reference panel shows every cell while legend groups are hidden');
