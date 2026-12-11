const assert = require('assert'), fs = require('fs');
const source = fs.readFileSync(process.argv[2], 'utf8');
const body = source.slice(
  source.indexOf('  function loadSpaceImage(space, onDone) {'),
  source.indexOf('  // After on-stage panels have painted')
);
const images = [];
const known = {
  imgToken: 0,
  imgStates: {},
  currentImage: () => ({ uri: 'picture.png', id: 'picture' }),
  decodedImageKey: () => null,
  Image: function () { images.push(this); }
};
// Every other helper loadSpaceImage() calls is a no-op.
const scope = new Proxy(known, {
  has: (target, name) => !(name in globalThis),
  get: (target, name) => name in target ? target[name] : function () {}
});
const loadSpaceImage = new Function('scope', 'with (scope) { ' + body + ' return loadSpaceImage; }')(scope);
const space = { id: 's1' };
loadSpaceImage(space);
loadSpaceImage(space);
assert.strictEqual(images.length, 2);
// The first request fails after the second one started.
images[0].onerror();
assert.strictEqual(space._imgFailed, false);
images[1].onerror();
assert.strictEqual(space._imgFailed, true);
console.log('PASS a superseded picture that fails does not mark the newer one failed');
