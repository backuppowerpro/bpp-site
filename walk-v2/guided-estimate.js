/* One current server estimate and one deliberate proposal-interest action. */
(function () {
  'use strict';
  var SCOPE = {
    installation: ['Generator connection installation', 'Installation matched to your panel, including breaker wiring, testing, and cleanup.'],
    metal_outdoor_connection_box: ['Outdoor connection box', 'A permanent, weather-rated outdoor connection for your portable generator.'],
    heavy_duty_compatible_cord: ['Matching generator cord', 'A factory-made cord matched to your generator and connection box.'],
    system_walkthrough: ['Practice before you need it', 'We show you how to connect your portable generator and select circuits within its capacity. We offer to test the system with you.'],
    panel_guide: ['Steps where you need them', 'A step-by-step sticker stays inside your panel for outages.'],
    permit_and_required_inspection: ['Permit and inspection handled', 'We handle the application, permit fee, inspection scheduling, and follow-through.'],
    one_year_workmanship_support: ['One-year workmanship support', 'If an issue comes from our installation work during the first year, we return and correct it at no charge.']
  };
  function offer(snapshot) {
    var row = (snapshot.scope_rows || []).find(function (item) { return item.key === 'one_year_workmanship_support'; });
    return row && row.offer_policy;
  }
  function coverage(snapshot) {
    var policy = offer(snapshot);
    if (!policy) return '1-year workmanship support';
    if (policy.guarantee_title === 'One-year parts and workmanship guarantee' &&
        policy.guarantee_text === 'The parts we supply for your connection and our installation workmanship are guaranteed for one year.') {
      return '1 year on our parts & labor';
    }
    return [policy.guarantee_title, policy.guarantee_text].filter(Boolean).join('. ');
  }

  // Reuse the price screen icons and the BPP app's flash outline.
  function includedIcon(name) {
    var definitions = {
      home: [["path", {"d": "M3 10 12 3l9 7v11h-6v-7H9v7H3Z"}]],
      permit: [["rect", {"x": "5", "y": "3", "width": "14", "height": "18", "rx": "1"}], ["path", {"d": "M8 8h8M8 12h8M8 16h5"}]],
      book: [["path", {"d": "M256 160c16-63.16 76.43-95.41 208-96a15.94 15.94 0 0 1 16 16v288a16 16 0 0 1-16 16c-128 0-177.45 25.81-208 64-30.37-38-80-64-208-64-9.88 0-16-8.05-16-17.93V80a15.94 15.94 0 0 1 16-16c131.57.59 192 32.84 208 96M256 160v288", "fill": "none", "stroke": "currentColor", "stroke-linecap": "round", "stroke-linejoin": "round", "stroke-width": "32px"}]],
      shield: [["path", {"d": "m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6Z"}], ["path", {"d": "m8 12 3 3 5-6"}]],
      power: [["path", {"d": "M315.27 33 96 304h128l-31.51 173.23a2.36 2.36 0 0 0 2.33 2.77h0a2.36 2.36 0 0 0 1.89-.95L416 208H288l31.66-173.25a2.45 2.45 0 0 0-2.44-2.75h0a2.42 2.42 0 0 0-1.95 1", "fill": "none", "stroke": "currentColor", "stroke-linecap": "round", "stroke-linejoin": "round", "stroke-width": "32px"}]]
    };
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', name === 'power' || name === 'book' ? '0 0 512 512' : '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    definitions[name].forEach(function (part) {
      var node = document.createElementNS('http://www.w3.org/2000/svg', part[0]);
      Object.keys(part[1]).forEach(function (att) { node.setAttribute(att, part[1][att]); });
      svg.appendChild(node);
    });
    return svg;
  }

  function money(cents) { return '$' + Math.round(cents / 100).toLocaleString('en-US'); }
  function summary(snapshot) {
    var rows = snapshot && Array.isArray(snapshot.scope_rows) ? snapshot.scope_rows : [];
    function included(key) { return rows.filter(function (row) { return row && row.key === key; }).length === 1 && rows.some(function (row) { return row && row.key === key && row.included === true; }); }
    var parts = [];
    if (snapshot && snapshot.cord_included === true && included('heavy_duty_compatible_cord')) parts.push('matching generator cord');
    if (included('permit_and_required_inspection')) parts.push('permit and required inspection');
    if (included('system_walkthrough')) parts.push('a system walkthrough');
    if (!parts.length) return '';
    var text = parts.length === 1 ? parts[0] : parts.length === 2 ? parts.join(' and ') : parts.slice(0, -1).join(', ') + ', and ' + parts[parts.length - 1];
    return text.charAt(0).toUpperCase() + text.slice(1) + (parts.length === 1 && parts[0] !== 'permit and required inspection' ? ' is included.' : ' are included.');
  }
  function accepted(state) { return Boolean(state.accepted_range_snapshot_id && state.current_range_snapshot && state.accepted_range_snapshot_id === state.current_range_snapshot.snapshot_id); }
  function usable(snapshot) {
    if (!snapshot || snapshot.status !== 'available' || !Number.isInteger(snapshot.low_cents) || snapshot.low_cents <= 0 || !Number.isInteger(snapshot.high_cents) || snapshot.high_cents < snapshot.low_cents) return false;
    var context = snapshot.pricing_context;
    if (snapshot.calculator_version !== 'quote_walk_catalog_1' || !context || context.low_cents !== snapshot.low_cents || context.high_cents !== snapshot.high_cents || ['starting_at', 'single', 'bounded'].indexOf(context.estimate_kind) === -1) return false;
    var policy = offer(snapshot);
    if (policy && (policy.version !== 'generator-home-connection-2026-09-15' || typeof policy.guarantee_title !== 'string' || typeof policy.guarantee_text !== 'string' || policy.name !== 'BPP Generator Home Connection')) return false;
    var rows = snapshot.scope_rows || [];
    return snapshot.cord_included === true && rows.length === Object.keys(SCOPE).length && new Set(rows.map(function (row) { return row.key; })).size === rows.length && rows.every(function (row) { return SCOPE[row.key] && row.included === true; });
  }
  function element(tag, text, className) {
    var node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function cards(snapshot, state, options) {
    if (!usable(snapshot)) throw new Error('invalid_estimate');
    var estimate = element('section', '', 'guided-estimate-card guided-estimate-summary');
    estimate.setAttribute('aria-label', 'Your price');
    estimate.appendChild(element('h1', 'Your price'));
    var starting = snapshot.pricing_context.estimate_kind === 'starting_at';
    var amount = (starting ? 'Starting at ' : '') + money(snapshot.low_cents) + (!starting && snapshot.high_cents !== snapshot.low_cents ? ' to ' + money(snapshot.high_cents) : '');
    var priceRow = element('div', '', 'guided-range-price-row');
    priceRow.appendChild(element('div', amount, 'guided-amount'));
    var basis = String(snapshot.pricing_basis || '').replace('A', '');
    priceRow.appendChild(element('p', basis + ' Amp recommended connection', 'guided-range-basis'));
    estimate.appendChild(priceRow);
    estimate.appendChild(element('p', 'This price is based on your answers. We’ll review your photos and confirm your price in a firm proposal. You decide whether to proceed after reviewing it.', 'guided-range-caption guided-range-explanation'));
    var openingGuide = typeof document.querySelector === 'function' && document.querySelector('[data-power-guide-opening]');
    var guideNote;
    if (openingGuide) {
      guideNote = openingGuide.cloneNode(true);
      guideNote.removeAttribute('data-power-guide-opening');
      guideNote.removeAttribute('data-power-guide-reveal');
      guideNote.classList.remove('power-guide-revealing');
      guideNote.classList.add('guided-power-guide-teaser');
    } else {
      guideNote = element('p', '', 'guided-power-guide-teaser');
      var guideLink = element('a', 'Your Guide to Home Generator Power', 'guided-link');
      guideLink.href = '/generator-guide/';
      guideNote.appendChild(guideLink);
      guideNote.appendChild(element('span', ' helps you plan your outage essentials.'));
    }
    guideNote.dataset.powerGuideTeaser = '';
    estimate.appendChild(guideNote);
    if (state.panel_inventory_status === 'multiple_unsure_main') estimate.appendChild(element('p', "Panel arrangement still needs Key's review.", 'guided-range-condition'));
    if (starting) estimate.appendChild(element('p', 'This starting price allows for 45 feet of wiring. Key will review your longer route and ask for measurements if needed before preparing your proposal.', 'guided-range-condition'));
    
    var scope = element('section', '', 'guided-range-included guided-range-card guided-scope-always-visible');
    scope.appendChild(element('h2', 'What’s included'));
    var list = element('ul', '', 'bpp-included-list guided-scope-always-visible');
    list.setAttribute('role', 'list');
    function line(icon, keys, label) {
      var row = element('li');
      row.setAttribute('data-scope-key', keys[0]);
      if (icon === 'power') row.setAttribute('data-scope-detail', 'power_transfer');
      row.setAttribute('data-scope-keys', keys.join(' '));
      row.appendChild(includedIcon(icon));
      row.appendChild(element('span', label));
      list.appendChild(row);
    }
    line('power', ['metal_outdoor_connection_box'], 'Outdoor inlet & safety interlock');
    line('home', ['installation', 'heavy_duty_compatible_cord'], 'Installation & matching cord');
    line('permit', ['permit_and_required_inspection'], 'Permit fee & inspection');
    line('book', ['system_walkthrough', 'panel_guide'], 'Walkthrough & panel guide');
    line('shield', ['one_year_workmanship_support'], coverage(snapshot));
    scope.appendChild(list);

    return { estimate: estimate, scope: scope };
  }
  window.BPPGuidedEstimate = { alwaysVisibleScope: true, usable: usable, cards: cards, summary: summary, coverage: coverage };
})();
