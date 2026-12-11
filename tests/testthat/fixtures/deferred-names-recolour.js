const assert = require('assert'), fs = require('fs');
const source = fs.readFileSync(process.argv[2], 'utf8');
var views = {}, failures = [], singleIndexMap = 'cached', singleActive = null, D = null;
var pendingFetch = null;
function singleView(id) { return views[id]; }
function fetchCellNames() {
  return new Promise(function (resolve, reject) { pendingFetch = { resolve, reject }; });
}
function cellNamesResourceFailed(id, resource) { failures.push([id, resource.url]); }
function frameSubsetRows() { throw new Error('not used'); }
eval(source.slice(
  source.indexOf('  function fetchDeferredFrameCellNames('),
  source.indexOf('  function resolveFrameCellNames(')
));
function frame() {
  return { dataset_context: {}, data: {
    selection_key: ['', '', ''], selection_rows: new Int32Array([2, 0, 1]),
    grid_stream: {}, _pendingNamesResource: { url: 'names' }
  } };
}
// recolorSingle(): the view keeps its cells in a copy of its data.
function recolour(view) { view.data = Object.assign({}, view.data, { color: [1, 2, 3] }); }
(async function () {
  var view = views.v = frame(), keys = view.data.selection_key;
  fetchDeferredFrameCellNames('v', view);
  recolour(view);
  pendingFetch.resolve({ names: ['a', 'b', 'c'] });
  await new Promise(setImmediate);
  assert.deepStrictEqual(keys, ['c', 'a', 'b']);
  assert.strictEqual(view.data.selection_key, keys);
  assert.deepStrictEqual(view.data.grid_stream.names, ['a', 'b', 'c']);
  assert.strictEqual(singleIndexMap, null);

  // A failed download is still reported after a recolour.
  view = views.v = frame();
  fetchDeferredFrameCellNames('v', view);
  recolour(view);
  pendingFetch.reject(new Error('404'));
  await new Promise(setImmediate);
  assert.deepStrictEqual(failures, [['v', 'names']]);

  // A newer frame has keys of its own: the old names are not written into it.
  view = views.v = frame();
  fetchDeferredFrameCellNames('v', view);
  views.v = frame();
  pendingFetch.resolve({ names: ['a', 'b', 'c'] });
  await new Promise(setImmediate);
  assert.deepStrictEqual(views.v.data.selection_key, ['', '', '']);

  // A fault while filling the names in is not a failed download: the session
  // keeps its cell-name file, and the fault surfaces as it is.
  var surfaced = [];
  process.on('unhandledRejection', function (error) { surfaced.push(error.message); });
  view = views.v = frame();
  fetchDeferredFrameCellNames('v', view);
  pendingFetch.resolve({ get names() { throw new Error('fault'); } });
  await new Promise(setImmediate);
  await new Promise(setImmediate);
  assert.deepStrictEqual(failures, [['v', 'names']]);
  assert.deepStrictEqual(surfaced, ['fault']);
  console.log('PASS deferred cell names reach a recoloured grid');
})().catch(function (error) { console.error(error); process.exit(1); });
