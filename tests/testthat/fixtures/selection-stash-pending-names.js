const assert = require('assert'), fs = require('fs');
const source = fs.readFileSync(process.argv[2], 'utf8');
var D, sel, singleIndexMap = null;
function singleIndex() {
  if (singleIndexMap) return singleIndexMap;
  singleIndexMap = new Map();
  D.cells.forEach(function (cell, i) { singleIndexMap.set(String(cell), i); });
  return singleIndexMap;
}
eval(source.slice(
  source.indexOf('  function selectedCellIds() {'),
  source.indexOf('  function selectedCellIndices() {')
));
var view = {};
// A grid whose names are still placeholders keeps its canonical rows.
D = { n: 3, cells: ['', '', ''], rows: new Int32Array([5, 6, 7]) };
sel = new Set([0, 2]);
stashSelection(view);
assert.deepStrictEqual(view.selection, []);
assert.deepStrictEqual(view.selectionRows, [5, 7]);
// A new frame of the same view (names still pending, rows in another order).
D = { n: 3, cells: ['', '', ''], rows: new Int32Array([7, 5, 6]) };
singleIndexMap = null;
var kept = restoreSelection(view);
assert.deepStrictEqual(Array.from(kept.sel).sort(), [0, 1]);
assert.strictEqual(kept.requested, 2);
// The placeholder names alone would have restored only the last cell.
assert.deepStrictEqual(Array.from(restoreSelection({ selection: ['', ''] }).sel), [2]);
// Every canonical row: a row is its own index.
D = { n: 4, cells: ['', '', '', ''], rows: 'all' };
sel = new Set([1, 3]);
stashSelection(view);
assert.deepStrictEqual(view.selectionRows, [1, 3]);
assert.deepStrictEqual(Array.from(restoreSelection(view).sel), [1, 3]);
// Named cells are kept by name, as before.
D = { n: 3, cells: ['a', 'b', 'c'], rows: new Int32Array([5, 6, 7]) };
singleIndexMap = null; sel = new Set([1]);
stashSelection(view);
assert.deepStrictEqual(view.selection, ['b']);
assert.strictEqual(view.selectionRows, null);
D = { n: 3, cells: ['c', 'b', 'a'], rows: new Int32Array([7, 6, 5]) };
singleIndexMap = null;
assert.deepStrictEqual(Array.from(restoreSelection(view).sel), [1]);
assert.strictEqual(restoreSelection({ selection: [] }), null);
console.log('PASS a selection made before the cell names arrive is kept by row');
