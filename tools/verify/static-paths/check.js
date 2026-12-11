// S-12 page side: fetches from the static paths and records what came back.
(function () {
  var results = [];
  var out = document.getElementById("out");
  var prefix = null;
  var unregistered = null;

  function show() {
    out.textContent = JSON.stringify(results, null, 1);
  }
  function hdrs(r) {
    var h = {};
    ["cache-control", "x-cnx-test", "content-length", "content-encoding",
     "content-type", "last-modified", "etag", "accept-ranges", "content-range"]
      .forEach(function (k) { h[k] = r.headers.get(k); });
    return h;
  }
  function add(name, extra) {
    var o = { name: name };
    for (var k in extra) o[k] = extra[k];
    results.push(o);
    show();
    return o;
  }
  async function get(name, url, opts) {
    var t0 = performance.now();
    try {
      var r = await fetch(url, opts || {});
      var buf = await r.arrayBuffer();
      return add(name, {
        url: url, status: r.status, bytes: buf.byteLength,
        ms: Math.round(performance.now() - t0), headers: hdrs(r)
      });
    } catch (e) {
      return add(name, { url: url, error: String(e) });
    }
  }
  function transferSize(url) {
    var e = performance.getEntriesByType("resource").filter(function (x) {
      return x.name.indexOf(url) >= 0;
    });
    return e.map(function (x) { return x.transferSize; });
  }

  async function run() {
    var big = await get("plain big.bin (10 MB)", "plain/big.bin?run=1");
    // timing: 5 uncached fetches of the 10 MB file, with and without Content-Encoding: identity
    for (var kind of ["plain", "ident"]) {
      var ms = [];
      for (var k = 0; k < 5; k++) {
        var r = await get("timing " + kind + " " + k, kind + "/big.bin?t=" + kind + k, { cache: "no-store" });
        ms.push(r.ms);
      }
      ms.sort(function (a, b) { return a - b; });
      add("timing " + kind + " median ms (5, no-store)", { median: ms[2], all: ms });
    }
    await get("plain big.bin again (same URL)", "plain/big.bin?run=1");
    add("transferSize of the two requests above", { transferSize: transferSize("plain/big.bin?run=1") });
    await get("range bytes=100-199", "plain/big.bin?run=2", { headers: { Range: "bytes=100-199" } });
    var lm = big.headers && big.headers["last-modified"];
    var et = big.headers && big.headers["etag"];
    if (lm) await get("If-Modified-Since", "plain/big.bin?run=3", { cache: "no-store", headers: { "If-Modified-Since": lm } });
    if (et) await get("If-None-Match", "plain/big.bin?run=4", { cache: "no-store", headers: { "If-None-Match": et } });
    await get("missing file (404 baseline)", "plain/nope.bin");
    var gz = await get("gz arr.bin.gz (Content-Encoding: gzip)", "gz/arr.bin.gz");
    add("gz decoded length expected 1000000", { ok: gz.bytes === 1000000 });
    if (prefix) {
      await get("session prefix, registered", prefix + "/token.bin");
      if (location.search.indexOf("keep=1") < 0) {
        Shiny.setInputValue("unregister", Date.now());
        await new Promise(function (res) {
          var t = setInterval(function () { if (unregistered) { clearInterval(t); res(); } }, 50);
        });
        await get("session prefix, after removeStaticPath", prefix + "/token.bin?after=1", { cache: "no-store" });
      }
    } else {
      add("session prefix", { error: "no prefix message" });
    }
    window.__results = results;
    window.__done = true;
    Shiny.setInputValue("results", results);
    show();
  }

  Shiny.addCustomMessageHandler("cnx_session_prefix", function (m) {
    prefix = m.registered ? m.prefix : null;
    run();
  });
  Shiny.addCustomMessageHandler("cnx_unregistered", function (m) { unregistered = m.prefix; });
})();
