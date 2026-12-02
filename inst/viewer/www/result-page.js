// Stored-result pages (Most expressed genes, Enriched pathways): the heading's
// full-screen button and the subgroup rail of the overview. One delegated
// listener each, so buttons and rails drawn later by the server need no setup.
// Marker genes keeps its own page script.
(function () {
  'use strict';

  function buttons() {
    return document.querySelectorAll('[data-cerebro-fullscreen]');
  }
  function target(button) {
    return document.getElementById(button.getAttribute('data-cerebro-fullscreen'));
  }
  // Full screen of a page one of these buttons opened.
  function ownFullscreen() {
    var el = document.fullscreenElement;
    return !!el && !!el.id &&
      !!document.querySelector('[data-cerebro-fullscreen="' + el.id + '"]');
  }

  function sync() {
    if (!document.fullscreenEnabled) {
      document.documentElement.classList.add('cn-no-fullscreen');
      return;
    }
    buttons().forEach(function (button) {
      var on = !!document.fullscreenElement && document.fullscreenElement === target(button);
      button.setAttribute('aria-pressed', on ? 'true' : 'false');
      var icon = button.querySelector('i');
      if (icon) {
        icon.classList.toggle('fa-expand', !on);
        icon.classList.toggle('fa-compress', on);
      }
    });
  }

  function toggle(button) {
    var page = target(button);
    if (!page) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(function () {});
    } else if (page.requestFullscreen) {
      page.requestFullscreen().catch(function () {});
    }
  }

  function selectLevel(id, level) {
    var select = document.getElementById(id);
    if (!select) return;
    if (select.selectize) {
      select.selectize.setValue(level);
    } else if (window.jQuery) {
      jQuery(select).val(level).trigger('change');
    }
  }

  document.addEventListener('click', function (event) {
    var button = event.target.closest('[data-cerebro-fullscreen]');
    if (button) { toggle(button); return; }
    var level = event.target.closest('.cn-result-rail-btn');
    var rail = level && level.closest('.cn-result-rail[data-select]');
    if (!rail) return;
    rail.querySelectorAll('.cn-result-rail-btn').forEach(function (b) {
      b.classList.toggle('is-active', b === level);
      b.setAttribute('aria-pressed', b === level ? 'true' : 'false');
    });
    selectLevel(rail.getAttribute('data-select'), level.getAttribute('data-level'));
  });

  // Tables measure their columns again once the page has its new size.
  document.addEventListener('fullscreenchange', function () {
    sync();
    if (window.jQuery && jQuery.fn.dataTable) {
      setTimeout(function () {
        jQuery.fn.dataTable.tables({ visible: true, api: true }).columns.adjust();
      }, 0);
    }
  });
  sync();

  // Modals live outside the page, so they would open behind full screen.
  if (window.jQuery) {
    jQuery(document).on('show.bs.modal', function () {
      if (ownFullscreen()) document.exitFullscreen().catch(function () {});
    });
  }
})();
