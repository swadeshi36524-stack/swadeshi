/* ==========================================================================
   Swadeshi Natural Products — shared behaviour for informational pages
   (About Us / Achievements / Our Goals): mobile drawer + category list.
   ========================================================================== */
(function () {
  'use strict';

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[ch];
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    // ---- Mobile drawer ----
    var drawer = document.getElementById('ipDrawer');
    var openBtn = document.getElementById('ipMenuBtn');
    var closeBtn = document.getElementById('ipMenuClose');
    var overlay = document.getElementById('ipDrawerOverlay');

    function openDrawer() {
      if (!drawer) return;
      drawer.classList.add('open');
      drawer.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
    }
    function closeDrawer() {
      if (!drawer) return;
      drawer.classList.remove('open');
      drawer.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
    }

    openBtn && openBtn.addEventListener('click', openDrawer);
    closeBtn && closeBtn.addEventListener('click', closeDrawer);
    overlay && overlay.addEventListener('click', closeDrawer);

    // ---- Collapsible "Categories" section ----
    var catToggle = document.getElementById('ipCatToggle');
    var catLinks = document.getElementById('ipCatLinks');
    if (catToggle && catLinks) {
      catToggle.addEventListener('click', function () {
        var open = catLinks.classList.toggle('open');
        catToggle.classList.toggle('open', open);
        catToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    }

    // ---- Categories (loaded from the live API so admin changes flow through) ----
    if (catLinks) {
      var base = (window.APP_CONFIG && window.APP_CONFIG.apiBase) || '';
      fetch(base + '/api/categories?_=' + Date.now(), { cache: 'no-store' })
        .then(function (res) { return res.ok ? res.json() : Promise.reject(new Error('Failed to load categories')); })
        .then(function (list) {
          if (!Array.isArray(list)) return;
          var items = list.filter(function (cat) { return cat && cat.active !== false; });
          catLinks.innerHTML = '<a href="/all-items">All Items</a>' + items.map(function (cat) {
            var label = escapeHtml(cat.label || cat.id);
            return '<a href="/all-items">' + label + '</a>';
          }).join('');
        })
        .catch(function () { /* leave the section empty if the API is unavailable */ });
    }
  });
}());
