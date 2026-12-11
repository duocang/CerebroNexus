const assert = require('assert'), fs = require('fs');
const source = fs.readFileSync(process.argv[2], 'utf8');
var sent = [], auxRequests = 0, views = {}, singleIndexMap = null, pendingFetch = null;
var Shiny = { setInputValue: function (name, value) { sent.push(value); } };
var singleActive = 'spatial_projection', D = null;
function requestSingleAux() { auxRequests++; }
function singleView(id) { return views[id]; }
function fetchCellNames() {
  return new Promise(function (resolve) { pendingFetch = resolve; });
}
function cellNamesResourceFailed() {}
function frameSubsetRows() { throw new Error('not used'); }
eval(source.slice(
  source.indexOf('  var cardCell = null;'),
  source.indexOf('  function cardCoordRows()')
));
eval(source.slice(
  source.indexOf('  function fetchDeferredFrameCellNames('),
  source.indexOf('  function resolveFrameCellNames(')
));
(async function () {
  // A streaming grid whose names are still '' placeholders.
  var keys = ['', '', ''];
  var view = views.spatial_projection = { dataset_context: {}, data: {
    selection_key: keys, selection_rows: new Int32Array([0, 1, 2]),
    grid_stream: {}, _pendingNamesResource: { url: 'names' }
  } };
  D = { cells: keys, dataset_context: {} };
  fetchDeferredFrameCellNames('spatial_projection', view);
  // Details opened on the second cell: nothing goes to the server yet.
  cardCell = 1;
  requestCardMetadata();
  assert.strictEqual(sent.length, 0);
  assert.strictEqual(auxRequests, 0);
  // The names come in: the card asks for its cell by name.
  pendingFetch({ names: ['a', 'b', 'c'] });
  await new Promise(setImmediate);
  assert.strictEqual(sent.length, 1);
  assert.strictEqual(sent[0].cell, 'b');
  assert.strictEqual(sent[0].client_index, 1);
  console.log('PASS a Details card opened before the cell names asks once they arrive');
})().catch(function (error) { console.error(error); process.exit(1); });
