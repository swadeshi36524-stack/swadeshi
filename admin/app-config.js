/**
 * ============================================================
 * Swadeshi Natural Products — App Config
 * ============================================================
 *
 * This file handles static frontend portal configuration and host detection.
 * It is loaded by all storefront and admin pages.
 */
(function (root) {
  'use strict';

  var hostname = typeof location !== 'undefined' ? location.hostname.toLowerCase() : '';
  var isLocal = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === 'owner.localhost';

  // Rules for determining portal mode
  var MODE = 'customer'; // Default to customer portal
  if (hostname === 'owner.swadeshinatural.com' || hostname === 'owner.localhost') {
    MODE = 'owner';
  }

  // apiBase & storefrontUrl resolution.
  //
  // The admin console must talk to the SAME origin it is served from
  // (owner.swadeshinatural.com). That origin proxies /api/* to the API server
  // and the API only accepts admin requests whose Host is the owner host, and
  // the admin session is a host-scoped cookie. Pointing admin calls at the
  // api.swadeshinatural.com host directly made them fail in production
  // (Host mismatch → "Not found", or no session cookie → "Unauthorized"),
  // while localhost worked because the admin pages and the API share one origin.
  var API_BASE = typeof location !== 'undefined' ? location.origin : 'https://api.swadeshinatural.com';
  var STOREFRONT_URL = isLocal && typeof location !== 'undefined' ? location.origin : 'https://www.swadeshinatural.com';

  var MODES = Object.freeze({ CUSTOMER: 'customer', OWNER: 'owner' });

  root.APP_CONFIG = Object.freeze({
    mode: MODE,
    apiBase: API_BASE,
    storefrontUrl: STOREFRONT_URL,
    MODES: MODES,
    isCustomer: function () { return MODE === MODES.CUSTOMER; },
    isOwner:    function () { return MODE === MODES.OWNER; },
    setMode: function () {
      console.warn('[APP_CONFIG] Mode is host-controlled and cannot be changed dynamically.');
    }
  });

  console.info('[APP_CONFIG] Loaded frontend config -> mode: ' + MODE + ', apiBase: ' + API_BASE + ', storefrontUrl: ' + STOREFRONT_URL);
}(typeof window !== 'undefined' ? window : this));