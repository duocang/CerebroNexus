const assert = require('assert'), fs = require('fs');
const source = fs.readFileSync(process.argv[2], 'utf8');
const body = source.slice(
  source.indexOf('  function draw(p, shownMask, shownCount) {'),
  source.indexOf('  function strokeOutline(')
);
const STOP = new Error('stop');
const calls = [];
const space = { _imgDeferred: true };
const known = {
  spaceById: { s1: space },
  isSpatialSpace: () => true,
  // loadSpaceImage() decides whether the panel shows a picture.
  loadSpaceImage(sp) { calls.push('load'); sp._imgState = { show: true }; },
  pointSizeOf() {
    calls.push(space._imgState ? 'size with picture' : 'size without picture');
    throw STOP;
  }
};
// Every other helper draw() calls is a no-op.
const scope = new Proxy(known, {
  has: (target, name) => name !== 'p' && name !== 'shownMask' && name !== 'shownCount' &&
    !(name in globalThis && name !== 'draw'),
  get: (target, name) => name in target ? target[name] : function () {}
});
const draw = new Function('scope', 'with (scope) { ' + body + ' return draw; }')(scope);
try {
  draw({ spaceId: 's1', ok: new Uint8Array(1) });
} catch (error) {
  if (error !== STOP) throw error;
}
assert.deepStrictEqual(calls, ['load', 'size with picture']);
assert.strictEqual(space._imgDeferred, false);
console.log('PASS a deferred grid picture is asked for before the point size');
