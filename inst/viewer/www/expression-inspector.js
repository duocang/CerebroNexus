// The expression inspector beside the Gene expression plot (gene_expression/
// UI.R, out_inspector.R). Collapsed by default; its toggle opens it for the
// rest of the browser session. Opening and closing slide the plot like the
// sidebar does (window.cerebroSlide in motion.js, 'cerebro:sidebar-move'), so the canvas follows
// cheaply and resizes once when the slide has landed. Card collapse is kept
// here, by card, across the server re-rendering the cards.
(function () {
  "use strict";
  if (window.cerebroExpressionInspector) return;
  window.cerebroExpressionInspector = true;

  var KEY = "cerebro.expressionInspector";
  var collapsedCards = {};
  var endTimer = 0;
  var moving = false;

  function split() {
    return document.querySelector(".cn-ge-split");
  }
  function remember(open) {
    try {
      window.sessionStorage.setItem(KEY, open ? "open" : "closed");
    } catch (e) { /* storage blocked: the panel just starts collapsed */ }
  }
  function remembered() {
    try {
      return window.sessionStorage.getItem(KEY) === "open";
    } catch (e) {
      return false;
    }
  }
  function matches(query) {
    return !!(window.matchMedia && window.matchMedia(query).matches);
  }
  function send(name, value) {
    if (window.Shiny && typeof window.Shiny.setInputValue === "function") {
      window.Shiny.setInputValue(name, value, { priority: "event" });
    }
  }
  // motion.js's counted slide: the sidebar and this panel moving at once
  // announce one start and one end.
  function slide() {
    return window.cerebroSlide || { start: function () {}, end: function () {} };
  }
  function slideEnd() {
    window.clearTimeout(endTimer);
    endTimer = 0;
    if (!moving) return;
    moving = false;
    slide().end();
  }
  function slideStart() {
    if (!moving) {
      moving = true;
      slide().start();
    }
    window.clearTimeout(endTimer);
    // transitionend can be missed (a tab in the background): the slide is
    // over after its duration in any case.
    endTimer = window.setTimeout(slideEnd, 450);
  }

  function setOpen(open, instant) {
    var el = split();
    if (!el) return;
    var toggle = el.querySelector(".cn-ge-inspector-toggle");
    var body = el.querySelector(".cn-ge-inspector-body");
    if (el.classList.contains("is-open") !== open) {
      // Beside the plot and in view: the plot narrows or widens with a slide.
      var slides = !instant && el.offsetParent !== null &&
        !matches("(prefers-reduced-motion: reduce)") && !matches("(max-width: 991px)");
      if (slides) slideStart();
      el.classList.toggle("is-open", open);
    }
    if (toggle) {
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      toggle.title = open ? "Hide expression inspector" : "Show expression inspector";
    }
    if (body) {
      if (open) body.removeAttribute("inert");
      else body.setAttribute("inert", "");
    }
  }

  // Cards the user collapsed stay collapsed when the server sends new cards
  // (another gene, another grouping).
  function applyCard(card) {
    var key = card.getAttribute("data-card");
    var collapsed = !!collapsedCards[key];
    card.classList.toggle("is-collapsed", collapsed);
    var head = card.querySelector(".cn-insp-card-head");
    if (head) head.setAttribute("aria-expanded", collapsed ? "false" : "true");
  }
  function applyCards(scope) {
    var cards = (scope || document).querySelectorAll(".cn-insp-card[data-card]");
    for (var i = 0; i < cards.length; i++) applyCard(cards[i]);
  }

  document.addEventListener("click", function (event) {
    var target = event.target;
    if (!target || typeof target.closest !== "function") return;
    var toggle = target.closest(".cn-ge-inspector-toggle");
    if (toggle) {
      var open = !split().classList.contains("is-open");
      setOpen(open, false);
      remember(open);
      send("expression_inspector_open", open);
      return;
    }
    var head = target.closest(".cn-insp-card-head");
    if (head) {
      var card = head.closest(".cn-insp-card[data-card]");
      if (!card) return;
      collapsedCards[card.getAttribute("data-card")] = !card.classList.contains("is-collapsed");
      applyCard(card);
      return;
    }
    var chip = target.closest(".cn-insp-gene[data-gene]");
    if (chip && !chip.disabled && !chip.classList.contains("is-active")) {
      var chips = chip.parentNode.querySelectorAll(".cn-insp-gene");
      for (var i = 0; i < chips.length; i++) {
        var active = chips[i] === chip;
        chips[i].classList.toggle("is-active", active);
        if (!chips[i].disabled) chips[i].setAttribute("aria-pressed", active ? "true" : "false");
      }
      send("expression_inspector_gene", chip.getAttribute("data-gene"));
    }
  });

  document.addEventListener("transitionend", function (event) {
    if (event.propertyName === "width" && event.target &&
        event.target.id === "expression_inspector") {
      slideEnd();
    }
  });

  function watchCards() {
    var output = document.getElementById("expression_inspector_UI");
    if (!output || output.dataset.inspectorObserved) return;
    output.dataset.inspectorObserved = "true";
    // Runs before the new cards are painted, so a collapsed card never
    // flashes open.
    new MutationObserver(function () { applyCards(output); })
      .observe(output, { childList: true, subtree: true });
  }

  function init() {
    watchCards();
    if (remembered()) setOpen(true, true);
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  // A panel restored open asks the server for its cards once connected.
  function connected() {
    var el = split();
    if (el && el.classList.contains("is-open")) send("expression_inspector_open", true);
  }
  if (window.jQuery) {
    window.jQuery(document).on("shiny:connected", connected);
  }
  if (window.Shiny && window.Shiny.shinyapp && window.Shiny.shinyapp.isConnected &&
      window.Shiny.shinyapp.isConnected()) {
    connected();
  }
}());
