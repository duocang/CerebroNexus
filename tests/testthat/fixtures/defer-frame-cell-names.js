const assert = require('assert'), fs = require('fs');
const source = fs.readFileSync(process.argv[2], 'utf8');
eval(source.slice(
  source.indexOf('  function expandRowRange(rows) {'),
  source.indexOf('  function fetchDeferredFrameCellNames(')
));
function frame(extra) {
  return { id: 'spatial_projection', dataset_identity: 'A', data: Object.assign({
    selection_index: { kind: 'range', start: 10, length: 4 },
    cell_names_resource: { url: 'names' }
  }, extra) };
}
// One section below 4096 cells: its colours are aligned by barcode, so its
// names are resolved before it paints.
assert.strictEqual(deferFrameCellNames(frame({})), null);
assert.strictEqual(deferFrameCellNames(frame({ panels: [{}] })), null);
// A streaming grid paints by position at once and names its cells later.
var grid = deferFrameCellNames(frame({ grid_stream: { rows: 4 } }));
assert.deepStrictEqual(grid.data.selection_key, ['', '', '', '']);
assert.deepStrictEqual(Array.from(grid.data.selection_rows), [10, 11, 12, 13]);
assert.deepStrictEqual(grid.data._pendingNamesResource, { url: 'names' });
assert.strictEqual(grid.data.selection_index, undefined);
console.log('PASS only a streaming grid defers its cell names');
