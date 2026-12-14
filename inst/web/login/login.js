/* The sign-in page's behaviour (spec 7.4, SHL-109): presentation only. shinymanager
   still owns the check of the credentials and the way into the app. The button
   says "Signing in…" and cannot be pressed twice, a screen reader hears it, and
   once the form is gone a neutral screen stays until the app is there. */
(function () {
  function init() {
    var root = document.getElementById('auth-auth-mod');
    var button = document.getElementById('auth-go_auth');
    if (!root || !button || !window.jQuery) return;
    var $document = window.jQuery(document);
    var pending = false;
    var previousError = null;
    var submitted = false;

    function setPending(value) {
      pending = value;
      button.disabled = value;
      button.classList.toggle('is-signing-in', value);
      button.setAttribute('aria-busy', String(value));
      button.setAttribute('aria-label', value ? 'Signing in…' : 'Sign in');
      var status = document.getElementById('cnx-login-status');
      if (status) status.textContent = value ? 'Signing in…' : '';
    }

    // Covers the mouse, the keyboard and the provider's Enter-to-submit
    // binding: the second input event is stopped as well as the button.
    $document.on('shiny:inputchanged.cnxLogin', function (event) {
      if (event.name !== 'auth-go_auth' || !event.value) return;
      if (pending) {
        event.preventDefault();
        return;
      }
      previousError = document.getElementById('auth-msg_auth');
      submitted = true;
      window.addEventListener('beforeunload', showHandoff);
      setPending(true);
    });
    $document.on('shiny:disconnected.cnxLogin', function () {
      clearHandoff();
      setPending(false);
      button.disabled = true;
    });
    $document.on('shiny:connected.cnxLogin', function () {
      if (!pending) button.disabled = false;
    });

    // A provider can navigate directly or remove the form in place.
    function showHandoff() {
      if (submitted && !document.getElementById('cnx-login-handoff')) {
        var bridge = document.createElement('div');
        bridge.id = 'cnx-login-handoff';
        bridge.className = 'cnx-login-handoff';
        bridge.setAttribute('role', 'status');
        var copy = document.createElement('div');
        var brand = root.querySelector('.cnx-login-brand');
        if (brand) copy.appendChild(brand.cloneNode(true));
        var message = document.createElement('div');
        message.textContent = 'Opening workspace…';
        copy.appendChild(message);
        bridge.appendChild(copy);
        document.body.appendChild(bridge);
      }
    }
    function clearHandoff() {
      window.removeEventListener('beforeunload', showHandoff);
      var bridge = document.getElementById('cnx-login-handoff');
      if (bridge) bridge.remove();
      submitted = false;
    }
    window.addEventListener('pageshow', function (event) {
      if (!event.persisted || !submitted) return;
      clearHandoff();
      setPending(false);
    });

    var observer = new MutationObserver(function () {
      if (!root.isConnected) {
        showHandoff();
        observer.disconnect();
        $document.off('.cnxLogin');
        return;
      }
      var error = document.getElementById('auth-msg_auth');
      if (pending && error && error !== previousError) {
        clearHandoff();
        setPending(false);
        var field = document.getElementById('auth-user_pwd');
        if (field) field.focus();
      }
    });
    observer.observe(root.parentNode, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else init();
})();
