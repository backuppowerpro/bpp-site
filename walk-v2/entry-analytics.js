/* Privacy-safe analytics for Quote Walk and customer money documents.
 * Range funnel facts come from server-owned journey records, never from a
 * browser analytics claim. Other events use an anonymous browser ID. */
(function () {
  'use strict';

  var CAPTURE_URL = '/api/analytics';
  var STORAGE_KEY = 'bpp:analytics:id';
  var pageDistinctId = '';
  var SERVER_OWNED_RANGE_EVENTS = new Set([
    'walk_v2_range_presented',
    'walk_v2_range_accepted_view',
    'walk_v2_range_accepted_lead',
    'walk_v2_range_non_yes_reason_saved'
  ]);
  var SAFE_KEYS = new Set([
    'edition', 'surface', 'document_variant', 'funnel', 'screen', 'blocker_count',
    'field', 'value', 'from', 'state', 'has_range', 'unsure_count',
    'journey_version', 'count', 'required_count', 'idx', 'role', 'kind',
    'entry_reason', 'connection_count', 'pricing_basis', 'status', 'method',
    'form', 'delivered', 'connection_status', 'variant', 'walk_entry',
    'walk_src', 'channel', 'action', 'seconds', 'seconds_open', 'outcome',
    'error_class', 'duration_bucket', 'suggestion_count', 'input_method',
    'trigger', 'rank', 'service_area_group', 'reason', 'traffic_scope',
    'device_class', 'referrer_class', 'environment', 'is_qa', 'qa_run_id'
  ]);
  var SLUG_KEYS = new Set([
    'edition', 'surface', 'document_variant', 'funnel', 'screen', 'field', 'value',
    'from', 'state', 'role', 'kind', 'entry_reason', 'pricing_basis',
    'method', 'form', 'connection_status', 'variant', 'walk_entry',
    'walk_src', 'channel', 'action', 'outcome', 'error_class',
    'duration_bucket', 'input_method', 'trigger', 'service_area_group', 'reason'
  ]);
  var OPERATIONAL_ENUMS = {
    duration_bucket: new Set(['under_250ms', '250_to_999ms', '1_to_2999ms', '3s_or_more']),
    input_method: new Set(['typed', 'paste', 'autofill_or_unknown', 'unknown']),
    trigger: new Set(['typing', 'focus', 'submit_backfill', 'formatted_address_recovery', 'unknown']),
    service_area_group: new Set(['authorized', 'other_sc', 'out_of_state', 'unknown']),
    reason: new Set(['manual_escape', 'complete_unselected']),
    traffic_scope: new Set(['production', 'qa', 'preview', 'synthetic']),
    environment: new Set(['production', 'qa', 'preview', 'test']),
    device_class: new Set(['mobile', 'desktop']),
    referrer_class: new Set(['direct', 'same_site', 'search', 'social', 'referral'])
  };

  // Controlled analytics fields are projected per event. Submitted text is never a category.
  var ANALYTICS_SCREEN_RULE = { enum: ["unknown", "landing", "location", "connection", "distance",
    "generator_needed", "incomplete", "range", "photos", "photos-later", "thankyou", "contact",
    "recovery", "guided_connection", "guided_location", "guided_distance", "guided_contact",
    "guided_estimate_contact", "guided_recovery", "guided_range", "guided_photos",
    "guided_photos-later", "guided_thankyou", "guided_outlet", "help", "guided_help", "guided_budget-estimate", "guided_budget-exit"] };
  var ANALYTICS_TIME_RULE = { enum: [10, 30, 60, 120, 300] };
  var ANALYTICS_COMMON = {
  walk_revision: { enum: [2] },
    surface: { enum: ["quote_walk", "proposal", "invoice", "receipt", "website"] },
    document_variant: { enum: ["default", "comp", "v4"] },
    funnel: { enum: ["walkv2"] },
    channel: { enum: ["direct", "meta", "google", "google_profile", "organic", "social", "referral", "local",
      "neighbor", "get-quote", "lsa", "press_1", "tv"] },
    walk_entry: { enum: ["direct", "home", "city", "paid"] },
    walk_src: { enum: ["none", "home", "meta", "google", "lp", "quote", "city-hub",
      "city_boiling-springs", "city_clemson", "city_duncan", "city_easley", "city_fountain-inn",
      "city_greenville", "city_greer", "city_inman", "city_mauldin", "city_pickens",
      "city_simpsonville", "city_spartanburg", "city_taylors"] },
    traffic_scope: { enum: ["production", "qa", "preview", "synthetic"] },
    environment: { enum: ["production", "qa", "preview", "test"] },
    is_qa: { boolean: true },
    device_class: { enum: ["mobile", "desktop"] },
    referrer_class: { enum: ["direct", "same_site", "search", "social", "referral"] },
  };
  var ANALYTICS_SCHEMAS = {
    "$pageview": {},
    "walk_v2_funnel_progress": {
    at_step: { enum: ["landing","outlet","panel","distance","price","budget_exit","photos","details","received","help","recovery"], required: true },
    checkpoint: { enum: ["exit","guide","decision","success","paused"], required: true },
    seen_before: { enum: ["unknown","first_observed","recent","same_day","1_to_7_days","8_to_30_days","over_30_days"], required: true },
    back_moves: { integer: [0,100], required: true },
    repeat_steps: { integer: [0,100], required: true },
    answer_changes: { integer: [0,100], required: true },
    landing_s: { integer: [0,1800], required: true },
    outlet_s: { integer: [0,1800], required: true },
    panel_s: { integer: [0,1800], required: true },
    distance_s: { integer: [0,1800], required: true },
    price_s: { integer: [0,1800], required: true },
    photos_s: { integer: [0,1800], required: true },
    details_s: { integer: [0,1800], required: true },
    help_s: { integer: [0,1800], required: true },
    received_s: { integer: [0,1800], required: true },
    ready_speed: { enum: ["under_1s","1_to_3s","3s_plus","unknown"], required: true },
  },
  // First-party signals are deliberately coarse. No contact field, document link or photo metadata.
  "walk_v2_funnel_landing_summary": {
    depth_pct: { enum: [0,25,50,75,90,100], required: true },
    scrolled_pct: { enum: [0,25,50,75,90,100], required: true },
    active_time: { enum: ["under_5s","5_to_14s","15_to_29s","30_to_59s","60s_plus"], required: true },
    load_speed: { enum: ["under_1s","1_to_3s","3s_plus","unknown"], required: true },
    reason: { enum: ["start","hidden","leave"], required: true },
  },
  "walk_v2_funnel_guide_clicked": {
    placement: { enum: ["outside_budget","confirmation","price","recovery","other"], required: true },
    after_no: { boolean: true, required: true },
    offer_no: { integer: [1, 2147483647] },
    low_cents: { integer: [100, 2500000] },
    high_cents: { integer: [100, 2500000] },
    price_kind: { enum: ["range","fixed","starting_at"] },
  },
  "walk_v2_funnel_step_pause": {
    question: { enum: ["landing","outlet","panel","distance","price","photos","details"], required: true },
  },
  "walk_v2_funnel_receipt_seen": {
    path_kind: { enum: ["submitted","reopened"], required: true },
  },
  "walk_v2_funnel_friction": {
    reason: { enum: ["price_retry","photo_save","photo_remove","photo_read","photo_retry","submit_unsent","submit_uncertain","submit_rejected","saved_handoff_failed","receipt_load_failed","too_many_tries","expired","service_area","recovery_retry","repeated_choice","repeat_submit"], required: true },
  },
  "walk_v2_funnel_estimate_view": {
    previous_step: { enum: ["landing","outlet","panel","distance","price","budget_exit","photos","details","received","help","recovery"] },
    prior_seconds: { integer: [0,1800] },
    movement: { enum: ["first","back","forward","side"] },
    visible_step: { enum: ["outlet","panel","distance","price","budget_exit","photos","details"] },
    offer_no: { integer: [1, 2147483647] },
    low_cents: { integer: [100, 2500000] },
    high_cents: { integer: [100, 2500000] },
    price_kind: { enum: ["range","fixed","starting_at"] },
      estimate_type: { enum: ["fixed", "range", "starting_at"], required: true },
    },
    "walk_v2_funnel_estimate_error": {},
    "walk_v2_start_offer_shown": {},
    "walk_v2_start_activated": {
      placement: { enum: ["hero", "story", "closing"], required: true },
    },
    "walk_v2_first_question_shown": {},
    "walk_v2_funnel_budget_tap": {
    offer_no: { integer: [1, 2147483647] },
    low_cents: { integer: [100, 2500000] },
    high_cents: { integer: [100, 2500000] },
    price_kind: { enum: ["range","fixed","starting_at"] },
      decision: { enum: ["fits", "outside_budget"], required: true },
    },
    "walk_v2_funnel_choice_tap": {
      choice_key: { enum: ["outlet_30_selected", "outlet_30_cleared", "outlet_50_selected", "outlet_50_cleared",
        "panel_garage", "panel_basement", "panel_outside", "panel_closet", "panel_laundry_room",
        "panel_somewhere_else", "panel_more_than_one_panel", "panel_not_sure",
        "distance_about_5", "distance_5_10", "distance_10_20", "distance_20_40",
        "distance_over_40", "distance_not_sure"], required: true },
    },
    "walk_v2_funnel_request_confirmed": {},
    "walk_v2_owner_test_classified": {},
    "walk_v2_hero_shown": {
    visible_step: { enum: ["landing"] },
    previous_step: { enum: ["outlet","panel","distance","price","budget_exit","photos","details","received","help","recovery"] },
    prior_seconds: { integer: [0,1800] },
    movement: { enum: ["first","back","forward","side"] },
      variant: { enum: ["guided-outlet-v4"] },
    },
    "walk_v2_screen_view": {
    previous_step: { enum: ["landing","outlet","panel","distance","price","budget_exit","photos","details","received","help","recovery"] },
    prior_seconds: { integer: [0,1800] },
    movement: { enum: ["first","back","forward","side"] },
    visible_step: { enum: ["outlet","panel","distance","price","budget_exit","photos","details"] },
      screen: ANALYTICS_SCREEN_RULE,
      blocker_count: { integer: [0, 4] },
      entry_reason: { enum: ["no_generator", "no_compatible_generator_connection"] },
    },
    "walk_v2_confirm_tap": {
      field: { enum: ["panel_room", "distance_band", "connection_status"] },
      connection_count: { integer: [0, 2] },
      pricing_basis: { enum: ["30A", "50A", "30", "50"], optionalNull: true },
    },
    "walk_v2_back_tap": {
      from: { enum: ["location", "connection", "distance"] },
    },
    "walk_v2_return_link_copied": {
      screen: { enum: ["incomplete", "range", "guided_outlet"] },
    },
    "walk_v2_address_lookup_result": {
      outcome: { enum: ["success", "empty", "timeout", "http_error", "network_error"] },
      duration_bucket: { enum: ["under_250ms", "250_to_999ms", "1_to_2999ms", "3s_or_more"] },
      suggestion_count: { integer: [0, 5] },
      input_method: { enum: ["typed", "paste", "autofill_or_unknown", "unknown"] },
      trigger: { enum: ["typing", "focus", "submit_backfill", "formatted_address_recovery", "unknown"] },
    },
    "walk_v2_address_suggestion_selected": {
      rank: { integer: [1, 5] },
      service_area_group: { enum: ["authorized", "other_sc", "out_of_state", "unknown"] },
      input_method: { enum: ["typed", "paste", "autofill_or_unknown", "unknown"] },
    },
    "walk_v2_address_fallback_used": {
      reason: { enum: ["manual_escape", "complete_unselected"] },
      input_method: { enum: ["typed", "paste", "autofill_or_unknown", "unknown"] },
    },
    "walk_v2_form_started": {},
    "walk_v2_consent_checked": {},
    "walk_v2_sms_reminder_shown": {
      source: { enum: ["pre_submit_reminder"], required: true },
      version: { enum: ["bpp-pre-submit-sms-2026-10-16-v1"], required: true },
    },
    "walk_v2_sms_reminder_decided": {
      source: { enum: ["pre_submit_reminder"], required: true },
      version: { enum: ["bpp-pre-submit-sms-2026-10-16-v1"], required: true },
      decision: { enum: ["allow", "continue_without_texts"], required: true },
    },
    "walk_v2_sms_reminder_dismissed": {
      source: { enum: ["pre_submit_reminder"], required: true },
      version: { enum: ["bpp-pre-submit-sms-2026-10-16-v1"], required: true },
    },
    "walk_v2_generator_needed_return_tap": {},
    "walk_v2_generator_needed_back_tap": {},
    "walk_v2_price_shown": {
      state: { enum: ["range"] },
      has_range: { boolean: true },
    },
    "lead_submit_failed": {
      status: { integer: [0, 599] },
      method: { enum: ["fetch", "xhr", "xhr-threw"] },
      form: { enum: ["neighbor", "lsa", "landing_comp"] },
    },
    "walk_v2_photo_uploaded": {
      kind: { enum: ["image", "video"] },
    },
    "walk_v2_photo_upload_failed": {
      kind: { enum: ["image", "video"] },
    },
    "walk_v2_photo_replaced": {
      kind: { enum: ["image", "video"] },
    },
    "walk_v2_photo_replace_failed": {
      kind: { enum: ["image", "video"] },
    },
    "save_for_later_opened": {
      screen: ANALYTICS_SCREEN_RULE,
    },
    "share_invoked": {
      screen: ANALYTICS_SCREEN_RULE,
    },
    "share_cancelled_or_unavailable": {
      screen: ANALYTICS_SCREEN_RULE,
    },
    "share_failed": {
      screen: ANALYTICS_SCREEN_RULE,
    },
    "copy_link_succeeded": {
      screen: ANALYTICS_SCREEN_RULE,
    },
    "copy_link_failed": {
      screen: ANALYTICS_SCREEN_RULE,
    },
    "proposal_viewed": {},
    "proposal_scrolled_to_bottom": {},
    "proposal_time_on_page": {
      seconds: ANALYTICS_TIME_RULE,
    },
    "proposal_action_clicked": {
      action: { enum: ["recovery_text", "recovery_call", "decline", "accept_or_pay"] },
    },
    "invoice_viewed": {},
    "invoice_scrolled_to_bottom": {},
    "invoice_time_on_page": {
      seconds: ANALYTICS_TIME_RULE,
    },
    "invoice_action_clicked": {
      action: { enum: ["recovery_text", "recovery_call", "checkout", "checkout_bank", "checkout_card"] },
    },
    "receipt_viewed": {},
    "receipt_scrolled_to_bottom": {},
    "receipt_time_on_page": {
      seconds: ANALYTICS_TIME_RULE,
    },
    "receipt_action_clicked": {
      action: { enum: ["recovery_text", "recovery_call", "download", "print"] },
    },
    "power_guide_viewed": {},
    "power_guide_download_clicked": { edition: { enum: ["color", "bw"] } },
    "walk_v2_analytics_smoke": {},
  };
  var ANALYTICS_CONFIRM_PAIRS = {
    panel_room: ["garage", "basement", "outside", "closet", "laundry", "other", "more_than_one_panel",
      "not_sure"],
    distance_band: ["about_5", "5_10", "10_20", "20_40", "over_40", "not_sure"],
    connection_status: ["confirmed_30", "confirmed_50", "pending_access",
      "no_compatible_generator_connection", "no_generator"],
  };
  var ANALYTICS_SAFE_PATHS = ["/power-guide/", "/power-guide/index.html", "/__qa__/analytics-smoke", "/invoice", "/invoice-comp",
    "/invoice-comp.html", "/invoice-v4", "/invoice-v4.html", "/invoice.html", "/proposal",
    "/proposal-comp", "/proposal-comp.html", "/proposal.html", "/receipt", "/receipt-comp",
    "/receipt-comp.html", "/receipt.html", "/walk-v2/", "/walk-v2/connection",
    "/walk-v2/connection.html", "/walk-v2/connection/", "/walk-v2/distance", "/walk-v2/distance.html",
    "/walk-v2/distance/", "/walk-v2/generator-needed", "/walk-v2/generator-needed.html",
    "/walk-v2/generator-needed/", "/walk-v2/incomplete", "/walk-v2/incomplete.html",
    "/walk-v2/incomplete/", "/walk-v2/index.html", "/walk-v2/location", "/walk-v2/location.html",
    "/walk-v2/location/", "/walk-v2/outlet", "/walk-v2/outlet.html", "/walk-v2/outlet/",
    "/walk-v2/photos", "/walk-v2/photos-later", "/walk-v2/photos-later.html", "/walk-v2/photos-later/",
    "/walk-v2/photos.html", "/walk-v2/photos/", "/walk-v2/range", "/walk-v2/range.html",
    "/walk-v2/range/", "/walk-v2/thankyou", "/walk-v2/thankyou.html", "/walk-v2/thankyou/"];
  var ANALYTICS_QA_RUN_LABELS = ["privacy-contract-001", "qa-range-contract-001", "private-run"];
  function projectAnalyticsEvent(event, input, origin) {
    if (typeof event !== 'string' || !Object.prototype.hasOwnProperty.call(ANALYTICS_SCHEMAS, event)) return null;
    var schema = ANALYTICS_SCHEMAS[event];
  var milestone = {
    walk_v2_funnel_step_pause: 'paused', walk_v2_funnel_guide_clicked: 'guide',
    walk_v2_funnel_budget_tap: 'decision', walk_v2_funnel_receipt_seen: 'success'
  }[event];
  if (milestone && input.checkpoint !== undefined) {
    if (input.checkpoint !== milestone) return null;
    schema = Object.assign({}, schema, ANALYTICS_SCHEMAS.walk_v2_funnel_progress);
  } else if (event === 'walk_v2_funnel_progress' && input.checkpoint !== 'exit') return null;
    var output = {};
    if (typeof input.distinct_id !== 'string') return null;
    var identity = input.distinct_id;
    var uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
    var ordinary = uuid.test(identity) || /^anon-[a-z0-9]{8,12}-[a-z0-9]{1,12}$/i.test(identity);
    var smoke = event === 'walk_v2_analytics_smoke' && identity.indexOf('analytics-smoke-') === 0 && uuid.test(identity.slice(16));
    if (!ordinary && !smoke) return null;
    var path = input.$pathname;
    if (ANALYTICS_SAFE_PATHS.indexOf(path) === -1 || input.$current_url !== origin + path) return null;
    if (["walk_v2_start_offer_shown", "walk_v2_start_activated", "walk_v2_first_question_shown"].indexOf(event) !== -1 && path !== '/walk-v2/' && path !== '/walk-v2/index.html') return null;
    output.distinct_id = identity;
    output.$pathname = path;
    output.$current_url = origin + path;
    output.$process_person_profile = false;
      // One short-lived random visit ID only on the public Quote Walk, never a contact ID.
      if ((path === '/walk-v2/' || path === '/walk-v2/index.html') && uuid.test(input.visit_id || '')) {
        output.visit_id = input.visit_id;
      }
    if (input.field !== undefined || input.value !== undefined) {
      if (event !== 'walk_v2_confirm_tap' || typeof input.field !== 'string' || typeof input.value !== 'string'
          || !Object.prototype.hasOwnProperty.call(ANALYTICS_CONFIRM_PAIRS, input.field)
          || ANALYTICS_CONFIRM_PAIRS[input.field].indexOf(input.value) === -1) return null;
      output.field = input.field;
      output.value = input.value;
    }
    var keys = Object.keys(ANALYTICS_COMMON).concat(Object.keys(schema));
    for (var index = 0; index < keys.length; index += 1) {
      var key = keys[index];
      if (key === 'field') continue;
      var value = input[key];
      var rule = ANALYTICS_COMMON[key] || schema[key];
      if (value === undefined) { if (rule.required === true) return null; else continue; }
      if (value === null && rule.optionalNull === true) continue;
      var valid = rule.enum ? rule.enum.indexOf(value) !== -1
        : rule.integer ? Number.isInteger(value) && value >= rule.integer[0] && value <= rule.integer[1]
          : rule.boolean ? typeof value === 'boolean' : false;
      if (!valid) {
        // These entry labels originate in query attribution. Unknown labels are omitted.
        if (['channel', 'walk_entry', 'walk_src'].indexOf(key) !== -1) continue;
        return null;
      }
      output[key] = value;
    }
    // Older pages may omit the entire offer tuple. Never accept a half, reversed or hidden range.
  if (event === 'walk_v2_funnel_guide_clicked' || event === 'walk_v2_funnel_budget_tap' || event === 'walk_v2_funnel_estimate_view') {
    var offer = ['price_kind','low_cents','high_cents','offer_no'].some(function (key) { return output[key] !== undefined; });
    if (offer) {
      if (!output.price_kind || !output.low_cents || !output.offer_no) return null;
      if (output.price_kind === 'starting_at' ? output.high_cents !== undefined : !output.high_cents) return null;
      if (output.price_kind === 'range' && !(output.low_cents < output.high_cents)) return null;
      if (output.price_kind === 'fixed' && output.low_cents !== output.high_cents) return null;
      if (output.estimate_type && output.price_kind !== output.estimate_type) return null;
    }
    if (event === 'walk_v2_funnel_guide_clicked' && (output.after_no !== (output.placement === 'outside_budget' && offer) || (offer && !output.after_no))) return null;
  }
  if (event === 'walk_v2_funnel_landing_summary' && output.scrolled_pct > output.depth_pct) return null;
  var runId = input.qa_run_id;
    if (input.is_qa === true && typeof runId === 'string'
        && (uuid.test(runId) || /^live-readonly-[0-9]{13}$/.test(runId)
          || ANALYTICS_QA_RUN_LABELS.indexOf(runId) !== -1)) output.qa_run_id = runId;
    return output;
  }

  function privacyBlocked() {
    return navigator.globalPrivacyControl === true
      || [navigator.doNotTrack, window.doNotTrack, navigator.msDoNotTrack].some(function (value) {
        var dnt = String(value || '').trim().toLowerCase();
        return dnt === '1' || dnt === 'yes';
      });
  }

  function analyticsTestMode() {
    try {
      return new URLSearchParams(window.location.search || '').get('analytics_test') === '1';
    } catch (_) {
      return false;
    }
  }

  function randomId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    return 'anon-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 14);
  }

  function distinctId() {
    if (privacyBlocked() || analyticsTestMode()) return '';
    if (pageDistinctId) return pageDistinctId;
    try {
      var saved = localStorage.getItem(STORAGE_KEY);
      if (/^(?:[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}|anon-[a-z0-9]{8,12}-[a-z0-9]{1,12})$/i.test(saved || '')) pageDistinctId = saved;
    } catch (_) {}
    if (!pageDistinctId) {
      pageDistinctId = randomId();
      try { localStorage.setItem(STORAGE_KEY, pageDistinctId); } catch (_) {}
    }
    return pageDistinctId;
  }

  function safeString(value) {
    var text = String(value || '').slice(0, 64);
    if (!/^[a-zA-Z0-9_.:/ -]{1,64}$/.test(text)) return '';
    if (/@/.test(text) || (text.match(/\d/g) || []).length >= 6) return '';
    if (/^\d+\s+.*\b(?:street|road|drive|lane|avenue|court|highway|boulevard|circle|way)\b/i.test(text)) return '';
    return text;
  }

  function safeProps(input) {
    var output = {};
    Object.keys(input || {}).forEach(function (key) {
      if (!SAFE_KEYS.has(key)) return;
      var value = input[key];
      if (OPERATIONAL_ENUMS[key]) {
        if (OPERATIONAL_ENUMS[key].has(value)) output[key] = value;
      } else if (key === 'suggestion_count') {
        if (Number.isInteger(value) && value >= 0 && value <= 5) output[key] = value;
      } else if (key === 'rank') {
        if (Number.isInteger(value) && value >= 1 && value <= 5) output[key] = value;
      } else if (key === 'qa_run_id') {
        if (/^[a-zA-Z0-9_-]{8,80}$/.test(String(value || ''))) output[key] = String(value);
      } else if (typeof value === 'boolean') {
        output[key] = value;
      } else if (typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 1000000) {
        output[key] = value;
      } else if (SLUG_KEYS.has(key)) {
        var clean = safeString(value);
        if (clean) output[key] = clean;
      }
    });
    return output;
  }

  function surfaceContext() {
    var path = window.location.pathname || '/';
    var filename = path.split('/').pop() || 'index.html';
    var surface = path.indexOf('/walk-v2/') === 0 ? 'quote_walk'
      : filename.indexOf('proposal') === 0 ? 'proposal'
        : filename.indexOf('invoice') === 0 ? 'invoice'
          : filename.indexOf('receipt') === 0 ? 'receipt' : 'website';
    var variant = /-comp\.html$/.test(filename) ? 'comp'
      : /-v4\.html$/.test(filename) ? 'v4' : 'default';
    return { surface: surface, document_variant: variant };
  }

  function ownerTestMode() {
    if (window.__BPP_OWNER_TEST === true) return true;
    try { return sessionStorage.getItem('bpp:owner-test') === '1'; } catch (_) { return false; }
  }

  function setOwnerTestMode(isTest) {
    try {
      if (isTest === true) sessionStorage.setItem('bpp:owner-test', '1');
      else sessionStorage.removeItem('bpp:owner-test');
    } catch (_) {}
    window.__BPP_OWNER_TEST = isTest === true;
    if (isTest === true) capture('walk_v2_owner_test_classified');
  }

  function trafficScope() {
    if (ownerTestMode()) return 'synthetic';
    var params = new URLSearchParams(window.location.search || '');
    if (params.get('analytics_test') === '1' || params.get('preview') === '1') return 'synthetic';
    var host = String(window.location.hostname || '').toLowerCase();
    if (host === 'backuppowerpro.com' || host === 'www.backuppowerpro.com') return 'production';
    if (host === 'qa.backuppowerpro.com' || host.indexOf('bpp-qa-site.pages.dev') !== -1) return 'qa';
    return 'preview';
  }

  function deviceClass() {
    var width = Number(window.innerWidth || document.documentElement.clientWidth || 0);
    return width > 0 && width <= 767 ? 'mobile' : 'desktop';
  }

  function referrerClass() {
    if (!document.referrer) return 'direct';
    try {
      var host = new URL(document.referrer).hostname.toLowerCase();
      var current = String(window.location.hostname || '').toLowerCase();
      if (host === current || host === 'backuppowerpro.com' || host === 'www.backuppowerpro.com') return 'same_site';
      if (/^(?:www\.)?(?:google|bing|yahoo|duckduckgo)\./.test(host)) return 'search';
      if (/(?:facebook|instagram|threads|tiktok|linkedin|youtube)\./.test(host)) return 'social';
      return 'referral';
    } catch (_) {
      return 'referral';
    }
  }

  var visitCache = null;
  var VISIT_IDLE_MS = 30 * 60 * 1000;
  function gapSinceLastVisit(now) {
    try {
      var previous = Number(localStorage.getItem('bpp:walk:analytics:last-seen:v1'));
      if (previous < 0 || previous > now || !Number.isFinite(previous)) return 'unknown';
      localStorage.setItem('bpp:walk:analytics:last-seen:v1',String(now));
      if (!previous) return 'first_observed';
      var gap = now - previous;
      return gap < VISIT_IDLE_MS ? 'recent' : gap < 86400000 ? 'same_day' : gap < 8*86400000 ?
        '1_to_7_days' : gap < 31*86400000 ? '8_to_30_days' : 'over_30_days';
    } catch (_) { return 'unknown'; }
  }
  function quoteWalkVisitId() {
    if (typeof crypto === 'undefined' || typeof crypto.randomUUID !== 'function') return '';
    var now = Date.now();
    var key = 'bpp:walk:analytics-visit:v1';
    var visit = visitCache;
    try { visit = JSON.parse(sessionStorage.getItem(key) || 'null') || visit; } catch (_) {}
    if (!visit || !/^[a-f0-9-]{36}$/i.test(visit.id || '') ||
        !Number.isFinite(visit.at) || now < visit.at || now - visit.at >= VISIT_IDLE_MS) {
      visit = { id: crypto.randomUUID(), at: now, seen_before: gapSinceLastVisit(now) };
    }
    visit.at = now;
    visitCache = visit;
    try { sessionStorage.setItem(key, JSON.stringify(visit)); } catch (_) {}
    return visit.id;
  }

  // Keep the profile distinct from paid Google links and ordinary search.
  function measuredChannel() {
    var result = safeString(window.__WALK_CHANNEL || '');
    if (result !== 'organic') return result;
    var url = new URLSearchParams(location.search);
    var unique = ['utm_source','utm_medium','utm_campaign'].every(function (key) {
      return url.getAll(key).length === 1;
    });
    if (unique && url.get('utm_source') === 'google' && url.get('utm_medium') === 'organic' &&
        url.get('utm_campaign') === 'business_profile' && url.getAll('src').length <= 1 &&
        !Array.from(url.keys()).some(function (k) {
          return /^(?:t|preview|analytics_test|gclid|gbraid|wbraid|fbclid)$/i.test(k) ||
            (k !== k.toLowerCase() && /^(?:src|utm_source|utm_medium|utm_campaign)$/i.test(k));
        }) && (!url.get('src') || url.get('src') === 'home')) return 'google_profile';
    return result;
  }
  function baseProperties() {
    var path = window.location.pathname || '/';
    var context = surfaceContext();
    var scope = trafficScope();
    var base = {
      distinct_id: distinctId(),
      $process_person_profile: false,
      $current_url: (window.location.origin || '') + path,
      $pathname: path,
      surface: context.surface,
      document_variant: context.document_variant,
      channel: measuredChannel(),
      walk_entry: safeString(window.__WALK_ENTRY || ''),
      walk_src: safeString(window.__WALK_SRC || ''),
      traffic_scope: scope,
      environment: scope === 'synthetic' ? 'test' : scope,
      is_qa: scope !== 'production',
      device_class: deviceClass(),
      referrer_class: referrerClass()
    };
    if (path === '/walk-v2/' || path === '/walk-v2/index.html') { base.visit_id = quoteWalkVisitId(); base.walk_revision = 2; }
    if (scope === 'synthetic') {
      var runId = new URLSearchParams(window.location.search || '').get('qa_run_id') || '';
      if (/^[a-zA-Z0-9_-]{8,80}$/.test(runId)) base.qa_run_id = runId;
    }
    return base;
  }

  // The gateway still enforces 30 requests per IP per minute. Keep room for the
  // decision, guide and save even when someone navigates quickly or reloads.
  // Store a counter only. Backtracks and changed answers remain in the summaries.
  var telemetryMinute = -1, telemetryCount = 0, repeatedSignals = new Set();
  function admitWalkSignal(event, fields, retry) {
    if (fields.$pathname !== '/walk-v2/' && fields.$pathname !== '/walk-v2/index.html') return true;
    var minute = Math.floor(Date.now() / 60000), key = 'bpp:walk:analytics-count:v1';
    if (telemetryMinute !== minute) {
      telemetryMinute = minute;
      telemetryCount = 0;
      repeatedSignals.clear();
    }
    try {
      var saved = JSON.parse(sessionStorage.getItem(key) || 'null');
      if (saved && saved.minute === minute && Number.isInteger(saved.count) && saved.count >= 0 && saved.count <= 30) {
        telemetryCount = Math.max(telemetryCount, saved.count);
      }
    } catch (_) {}
    if (!retry) {
      var signal = '';
      if (event === 'walk_v2_first_question_shown') signal = event;
      if (event === 'walk_v2_screen_view') signal = event + '/' + fields.screen + '/' + fields.movement;
      if (event === 'walk_v2_funnel_choice_tap') signal = event + '/' + fields.choice_key;
      if (signal && repeatedSignals.has(signal)) return false;
      if (signal) repeatedSignals.add(signal);
    }
    var outcome = /^(?:walk_v2_owner_test_classified|walk_v2_funnel_(?:request_confirmed|receipt_seen|guide_clicked))$/.test(event);
    // Reserve the next request for the decision after an admitted price.
    // Leave the last two requests for the guide or a saved request and its receipt.
    var answer = event === 'walk_v2_funnel_budget_tap';
    if (event === 'walk_v2_funnel_friction' && fields.reason === 'receipt_load_failed') outcome = true;
    var decision = event === '$pageview' || /^walk_v2_(?:consent_checked|sms_reminder_(?:shown|decided|dismissed)|funnel_(?:estimate_view|estimate_error|friction))$/.test(event);
    var checkpoint = /^(?:walk_v2_(?:photo_uploaded|price_shown)|walk_v2_funnel_(?:progress|step_pause|landing_summary))$/.test(event);
    if (telemetryCount >= (outcome ? 30 : answer ? 28 : decision ? 27 : checkpoint ? 24 : 22)) return false;
    telemetryCount += 1;
    try { sessionStorage.setItem(key,JSON.stringify({minute:minute,count:telemetryCount})); } catch (_) {}
    return true;
  }

  function capture(event, properties) {
    if (privacyBlocked() || analyticsTestMode()) return false;
    if (!/^\$pageview$|^[a-z][a-z0-9_]{2,80}$/.test(String(event || ''))) return false;
    if (SERVER_OWNED_RANGE_EVENTS.has(event)) return false;
    var projected = projectAnalyticsEvent(event, Object.assign({}, properties || {}, baseProperties()), window.location.origin || '');
    if (!projected || !admitWalkSignal(event, projected, false)) return false;
    var payload = {
      event: event,
      uuid: typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID()
        : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (char) {
          var n = Math.floor(Math.random() * 16);
          return (char === 'x' ? n : ((n & 3) | 8)).toString(16);
        }),
      timestamp: new Date().toISOString(),
      properties: projected
    };
    function send(attempt) {
      if (privacyBlocked() || analyticsTestMode()) return;
      if (attempt && !admitWalkSignal(event, projected, true)) return;
      try { Promise.resolve(fetch(CAPTURE_URL, {
        method: 'POST',
        mode: 'same-origin',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })).then(function (response) {
        if (attempt === 0 && (response.status === 429 || response.status >= 500)) {
          setTimeout(function () { send(1); }, response.status === 429 ? 60000 : 1000);
        }
      }).catch(function () {
        if (attempt === 0) setTimeout(function () { send(1); }, 1000);
      }); } catch (_) {
        if (attempt === 0) setTimeout(function () { send(1); }, 1000);
      }
    }
    send(0);
    return true;
  }

  function moneyAction(surface, text, href) {
    if (/^sms:/i.test(href)) return 'recovery_text';
    if (/^tel:/i.test(href)) return 'recovery_call';
    if (surface === 'proposal') {
      if (/decline|reject|not interested/.test(text)) return 'decline';
      if (/approve|accept|pay|lock in/.test(text)) return 'accept_or_pay';
    }
    if (surface === 'invoice' && /pay|checkout|continue to stripe/.test(text)) {
      if (/bank|ach/.test(text)) return 'checkout_bank';
      if (/card|credit|debit/.test(text)) return 'checkout_card';
      return 'checkout';
    }
    if (surface === 'receipt') {
      if (/download|save.*pdf/.test(text)) return 'download';
      if (/print/.test(text)) return 'print';
    }
    return '';
  }

  function startMoneyDocumentTracking(surface) {
    capture(surface + '_viewed');
    [10, 30, 60, 120, 300].forEach(function (seconds) {
      setTimeout(function () { capture(surface + '_time_on_page', { seconds: seconds }); }, seconds * 1000);
    });

    var bottomSeen = false;
    window.addEventListener('scroll', function () {
      if (bottomSeen) return;
      var page = document.documentElement;
      if (!page.scrollHeight || (page.scrollTop + page.clientHeight) / page.scrollHeight <= 0.9) return;
      bottomSeen = true;
      capture(surface + '_scrolled_to_bottom');
    }, { passive: true });

    document.addEventListener('click', function (event) {
      var target = event.target && typeof event.target.closest === 'function'
        ? event.target.closest('button, a') : null;
      if (!target) return;
      var action = moneyAction(
        surface,
        String(target.textContent || '').trim().toLowerCase(),
        String(target.getAttribute('href') || '')
      );
      if (action) capture(surface + '_action_clicked', { action: action });
    }, { capture: true });
  }

  // On the interactive page, tie observations to a visible step. Never read form values.
  var progressObserver = null;
  function watchProgress() {
    if (!/^\/walk-v2\/(?:index\.html)?$/.test(location.pathname) ||
        new URLSearchParams(location.search).get('preview') === '1' ||
        privacyBlocked() || analyticsTestMode()) return null;
    var landing = document.querySelector('[data-readiness-landing]');
    if (!landing) return null;
    var lastPrice = null, lastDecline = null, handoff = false;
    var highest = 0, depth = 0, lastSent = '', started = false;
    var step = '', elapsed = 0, last = 0, landingTime = 0, picker = false;
    var pauses = new Set(), friction = new Set(), pending = null;
    var accepted = false, landingReported = false, scheduled = 0, lastChoice = '', lastChoiceAt = 0, lastSubmit = 0;
    var clock = function () { return performance.now(); };
    var order = ['landing','outlet','panel','distance','price','budget_exit','photos','details','received'];
    var timed = order.filter(function (s) { return s !== 'budget_exit'; }).concat('help');
    var historyKey = 'bpp:walk:analytics:progress:v1', totals = {}, pathSteps = new Set();
    var previousStep = '', switches = 0, revisits = 0, changes = 0, lastTouch = clock();
    var snapshotId = '', noteKey = '', initialPosition = '', choices = {}, pageInFocus = true;
    var previousElapsed = 0, direction = 'first';
    function safeCount(x, maximum) { return Number.isFinite(x) ? Math.max(0,Math.min(maximum, Math.floor(x))) : 0; }
    var dayClock = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'
    });
    var accountingDay = dayClock.format(Date.now());
    function rollDay() {
      var today = dayClock.format(Date.now());
      if (accountingDay === today) return;
      // Carry the visit, permissions and price forward. A new day starts with no accumulated time.
      accountingDay = today;
      totals = {}; pathSteps.clear(); choices = {}; switches = 0; revisits = 0; changes = 0;
      previousStep = ''; previousElapsed = 0; noteKey = ''; direction = 'first';
      if (initialPosition) pathSteps.add(initialPosition);
      highest = 0; depth = 0; landingTime = 0; lastSent = ''; started = false;
      pauses.clear(); friction.clear(); elapsed = 0; last = 0;
      lastChoice = ''; lastChoiceAt = 0; lastSubmit = 0;
    }
    function recover() {
      if (privacyBlocked() || analyticsTestMode()) return;
      rollDay();
      var key = quoteWalkVisitId();
      if (!key || key === snapshotId) return;
      snapshotId = key;
      // No observation, pending action or decision belongs to the next visit.
      lastPrice = null; lastDecline = null; handoff = false; accepted = false;
      highest = 0; depth = 0; lastSent = ''; started = false; landingReported = false;
      step = ''; elapsed = 0; last = 0; landingTime = 0; picker = false;
      pauses.clear(); friction.clear(); pending = null;
      lastChoice = ''; lastChoiceAt = 0; lastSubmit = 0; direction = 'first';
      totals = {}; pathSteps.clear(); choices = {}; switches = 0; revisits = 0; changes = 0;
      previousStep = ''; previousElapsed = 0; initialPosition = ''; noteKey = '';
      try {
        var r = JSON.parse(sessionStorage.getItem(historyKey));
        if (!r || r.visit !== key || r.day !== accountingDay) return;
        timed.forEach(function (t) { totals[t] = safeCount(r[t+'_s'],1800)*1000; });
        order.forEach(function (t) { if (r.seen && r.seen[t] === true) pathSteps.add(t); });
        switches = safeCount(r.back_moves,100);
        revisits = safeCount(r.repeat_steps,100);
        changes = safeCount(r.answer_changes,100);
      } catch (_) {}
    }
    function snapshot(why) {
      if (!snapshotId || !initialPosition || privacyBlocked() || analyticsTestMode()) return;
      if (needsVisit()) return;
      rollDay();
      var values = { at_step:initialPosition, checkpoint:why, seen_before:visitCache.seen_before || 'unknown',
        back_moves:safeCount(switches,100), repeat_steps:safeCount(revisits,100), answer_changes:safeCount(changes,100), ready_speed:readyTime() };
      timed.forEach(function (t) { values[t+'_s'] = safeCount((totals[t] || 0)/1000,1800); });
      var key = JSON.stringify(Object.assign({},values,{checkpoint:null}));
      if (key === noteKey && why === 'exit') return;
      noteKey = key;
      try {
        var seen = {};
        pathSteps.forEach(function (t) { seen[t] = true; });
        sessionStorage.setItem(historyKey, JSON.stringify(Object.assign({visit:snapshotId, day:accountingDay, seen:seen}, values)));
      } catch (_) {}
      if (why === 'exit') capture('walk_v2_funnel_progress',values);
      return values;
    }
    function advance(current) {
      if (!current || initialPosition === current) return;
      var prev = initialPosition;
      previousStep = prev;
      previousElapsed = safeCount(elapsed/1000,1800);
      initialPosition = current;
      direction = !prev ? 'first' : (order.indexOf(current) < 0 || order.indexOf(prev) < 0) ? 'side' :
        order.indexOf(current) < order.indexOf(prev) ? 'back' : 'forward';
      if (direction === 'back') switches++;
      if (pathSteps.has(current) && order.includes(current)) revisits++;
      pathSteps.add(current);
      elapsed = 0;
    }
    function needsVisit() {
      if (!snapshotId || !visitCache || visitCache.id !== snapshotId) return true;
      var gap = Date.now() - visitCache.at;
      return gap < 0 || gap >= VISIT_IDLE_MS;
    }
    function touch() {
      if (privacyBlocked() || analyticsTestMode()) return;
      rollDay();
      if (needsVisit() || clock()-lastTouch >= VISIT_IDLE_MS) {
        recover(); last = 0;
      } else if (Date.now() - visitCache.at >= 30000) {
        quoteWalkVisitId();
      }
      lastTouch = clock();
    }
    ['pointerdown','touchstart','input','keydown','wheel'].forEach(function (type) {
      document.addEventListener(type, touch, {capture:true,passive:true});
    });
    window.addEventListener('blur', function () { pageInFocus = false; last = 0; });
    recover();
    function active() { return document.visibilityState === 'visible' && !privacyBlocked() && !analyticsTestMode(); }
    function visible(node) {
      if (!node || !node.isConnected || node.closest('[hidden],[inert],[aria-hidden="true"]')) return false;
      var rect = node.getBoundingClientRect();
      return rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth && rect.width > 1 && rect.height > 1;
    }
    function landingOn() { return document.body && document.body.dataset.activeScreen === 'landing' && visible(landing); }
    function mark(value) {
      return [100,90,75,50,25,0].find(function (n) { return value >= n; }) || 0;
    }
    function measure() {
      if (!active() || !landingOn()) return;
      var r = landing.getBoundingClientRect(), remaining = Math.max(0, r.height-innerHeight);
      highest = Math.max(highest, mark(100 * (innerHeight-r.top + 1) / r.height));
      depth = Math.max(depth, remaining ? mark(100 * Math.max(0,-r.top + 1) / remaining) : 0);
    }
    function readyTime() {
      var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
      var t = nav && nav.domContentLoadedEventEnd;
      return !t ? 'unknown' : t < 1000 ? 'under_1s' : t < 3000 ? '1_to_3s' : '3s_plus';
    }
    function finishLanding(reason) {
      rollDay();
      measure();
      if (needsVisit() || (!highest && !landingTime && !landingOn())) return;
      var seconds = landingTime / 1000, band = seconds < 5 ? 'under_5s' : seconds < 15 ? '5_to_14s' :
        seconds < 30 ? '15_to_29s' : seconds < 60 ? '30_to_59s' : '60s_plus';
      var sig = highest + ':' + depth + ':' + band;
      if ((sig === lastSent && reason !== 'start') || started) return;
      if (reason === 'start') started = true;
      lastSent = sig;
      capture('walk_v2_funnel_landing_summary', { depth_pct: highest, scrolled_pct: depth,
        active_time: band, load_speed: readyTime(), reason: reason });
    }
    function question() {
      if (landingOn()) return 'landing';
      var box = document.querySelector('.guided-screen[data-screen]:not([hidden])');
      if (!visible(box)) return '';
      var screen = box.dataset.screen;
      if (screen === 'contact') {
        if (visible(box.querySelector('.guided-received-title'))) return 'received';
        if (visible(box.querySelector('[data-contact-card]'))) return 'details';
        if (visible(box.querySelector('[data-initial-panel-photo]'))) return 'photos';
        return '';
      }
      if (screen === 'budget-estimate') return visible(box.querySelector('[data-budget-estimate-price]')) ? 'price' : '';
      return ({ connection:'outlet', location:'panel', distance:'distance', 'budget-exit':'budget_exit',
        help:'help', recovery:'recovery' })[screen] || '';
    }
    function note(reason) {
      // A network reply can fail after the customer has switched tabs.
      // Only actual screen observations depend on document visibility.
      if (privacyBlocked() || analyticsTestMode() || friction.has(reason)) return;
      if (document.visibilityState !== 'visible' &&
          !/^(?:receipt_load_failed|saved_handoff_failed|photo_save|photo_remove|photo_read|submit_unsent|submit_uncertain|submit_rejected|expired|too_many_tries|service_area)$/.test(reason)) return;
      friction.add(reason);
      capture('walk_v2_funnel_friction', { reason: reason });
    }
    function tick() {
      var now = clock(), current = active() ? question() : '';
      var blocked = picker || !active() || visible(document.querySelector('dialog[open],[role="dialog"]:not([hidden]):not([aria-hidden="true"])'));
      var busy = document.querySelector('.guided-screen:not([hidden]) [aria-busy="true"]:not([hidden])');
      if (!active() || needsVisit()) { last = 0; return; }
      rollDay();
      if (current !== step) {
        if (current === 'landing' && initialPosition && initialPosition !== 'landing') {
          started = false;
          lastSent = '';
        }
        advance(current); last = 0; step = current;
        if (current && current !== 'landing') landingReported = false;
      }
      if (current === 'landing' && !landingReported && pageInFocus && !blocked &&
          visible(landing.querySelector('.rl-hero'))) {
        landingReported = true;
        capture('walk_v2_hero_shown', { variant: 'guided-outlet-v4', visible_step: 'landing',
          movement: direction, previous_step: previousStep || undefined, prior_seconds: previousElapsed });
      }
      if (!step || !pageInFocus || now-lastTouch > 90000 || blocked || visible(busy)) { last = 0; return; }
      var inc = last ? Math.min(1250, Math.max(0, now-last)) : 0;
      last = now;
      elapsed += inc;
      if (timed.indexOf(step)!==-1) totals[step] = (totals[step] || 0)+inc;
      if (step === 'landing') { landingTime += inc; measure(); }
      if (step === 'received' && !accepted) {
        accepted = true;
        capture('walk_v2_funnel_receipt_seen', Object.assign({ path_kind: handoff ? 'submitted' : 'reopened' },snapshot('success')));
      }
      if (elapsed >= 30000 && !pauses.has(step) && ['landing','outlet','panel','distance','price','photos','details'].indexOf(step) !== -1) {
        pauses.add(step);
        capture('walk_v2_funnel_step_pause', Object.assign({ question: step },snapshot('paused')));
      }
    }
    function visibleFrame() {
      if (scheduled) return;
      scheduled = requestAnimationFrame(function () {
        scheduled = 0;
        try {
          tick();
          if (pending && active()) {
            var visibleNow = question(), expected = pending.question;
            if (visibleNow && expected === visibleNow) {
              var event = pending;
              pending = null;
              capture(event.event, Object.assign({}, event.props, { visible_step: visibleNow, previous_step: previousStep || undefined, prior_seconds: previousElapsed, movement: direction }));
            }
          }
        } catch (_) {}
      });
    }
    function observe(event, info) {
      if (privacyBlocked() || analyticsTestMode()) return true;
      if (needsVisit()) recover();
      rollDay();
      if (event === 'walk_v2_funnel_estimate_view') {
        lastPrice = info;
        lastDecline = null;
      }
      if (event === 'walk_v2_funnel_budget_tap') {
        tick();
        if (!lastPrice || !lastPrice.offer_no || lastPrice.offer_no !== info.offer_no) {
          info = { decision: info.decision };
        }
        lastDecline = info.decision === 'outside_budget' && info.offer_no ? info : null;
        capture(event, Object.assign({}, info, snapshot('decision')));
        return true;
      }
      if (event === 'walk_v2_funnel_request_confirmed') handoff = true;
      if (event === 'walk_v2_funnel_friction') { note(info.reason); return true; }
      if (event === 'walk_v2_start_activated') { tick(); finishLanding('start'); }
      if (event === 'walk_v2_funnel_choice_tap') {
        var group = (info.choice_key || '').split('_')[0];
        // Both outlet sizes may be selected together. Only undoing a size is a change.
        if (group === 'outlet' ? /_cleared$/.test(info.choice_key) :
            choices[group] && choices[group] !== info.choice_key) changes++;
        choices[group] = info.choice_key;
        if (info.choice_key === lastChoice && clock()-lastChoiceAt < 500) note('repeated_choice');
        lastChoice = info.choice_key; lastChoiceAt = clock();
      }
      if (event === 'walk_v2_screen_view' || event === 'walk_v2_funnel_estimate_view') {
        var requested = event === 'walk_v2_funnel_estimate_view' ? 'price' :
          ({guided_connection:'outlet', guided_location:'panel', guided_distance:'distance',
            guided_contact:'details', guided_estimate_contact:'photos', 'guided_budget-exit':'budget_exit'})[info.screen];
        if (requested) {
          pending = { event:event, props:info, question:requested };
          visibleFrame();
          return true;
        }
        pending = null;
        visibleFrame();
      }
      return false;
    }
    document.addEventListener('click', function (e) {
      if (!e.isTrusted || !active() || !e.target.closest) return;
      if (e.target.closest('input[type="file"]')) picker = true;
      var button = e.target.closest('[data-cta]');
      if (button && !button.disabled) {
        if (lastSubmit && clock()-lastSubmit < 700) note('repeat_submit');
        lastSubmit = clock();
      }
    }, true);
    function guideClick(e) {
      try {
        if (!e.isTrusted || !active() || !e.target.closest || (e.type === 'auxclick' && e.button !== 1)) return;
        var link = e.target.closest('a[href]');
        if (!visible(link)) return;
        var destination = new URL(link.href, location.origin);
        if ((destination.origin !== location.origin && destination.origin !== 'https://backuppowerpro.com') || destination.pathname !== '/generator-guide/') return;
        var placement = link.closest('[data-screen="budget-exit"]') ? 'outside_budget' :
          link.closest('[data-estimate-confirmation]') ? 'confirmation' : link.closest('[data-screen="recovery"]') ?
          'recovery' : link.closest('[data-budget-content],.guided-estimate-card') ? 'price' : 'other';
        tick();
        var prior = placement === 'outside_budget' && lastDecline && lastDecline.offer_no;
        capture('walk_v2_funnel_guide_clicked', Object.assign({}, prior ? lastDecline : {},
          { placement: placement, after_no: !!prior }, snapshot('guide')));
      } catch (_) {}
    }
    document.addEventListener('click', guideClick, true);
    document.addEventListener('auxclick', guideClick, true);
    ['change','cancel'].forEach(function (kind) {
      document.addEventListener(kind, function (e) { if (e.target.type === 'file') { picker = false; last = 0; } }, true);
    });
    window.addEventListener('focus', function () { pageInFocus = true; touch(); picker = false; last = 0; visibleFrame(); });
    window.addEventListener('scroll', visibleFrame, { passive:true });
    window.addEventListener('resize', visibleFrame, { passive:true });
    window.addEventListener('pageshow', visibleFrame);
    document.addEventListener('visibilitychange', function () {
      last = 0;
      if (document.hidden) { if (step === 'landing') finishLanding('hidden'); snapshot('exit'); }
      else { touch(); visibleFrame(); }
    });
    window.addEventListener('pagehide', function () { if (step === 'landing') finishLanding('leave'); snapshot('exit'); });
    // One local timer while the page is open. No heartbeat or polling requests.
    setInterval(function () { if (!document.hidden) visibleFrame(); }, 1000);
    visibleFrame();
    return observe;
  }

  window.BPPAnalytics = Object.freeze({ capture: capture, setOwnerTestMode: setOwnerTestMode,
    currentVisit: function () {
      if (privacyBlocked() || analyticsTestMode() || !/^\/walk-v2\/(?:index\.html)?$/.test(location.pathname)) return '';
      return quoteWalkVisitId();
    },
    anonymousId: function () { return privacyBlocked() || analyticsTestMode() ? '' : distinctId(); } });
  window.addEventListener('bpp:walk-event', function (event) {
    var detail = event && event.detail || {};
    try {
      if (!progressObserver && document.body) progressObserver = watchProgress();
      if (progressObserver && progressObserver(detail.event, detail)) return;
    } catch (_) {}
    capture(detail.event, detail);
  });

  function ready() {
    if (new URLSearchParams(window.location.search).get('preview') === '1') return;
    var context = surfaceContext();
    try { if (!progressObserver) progressObserver = watchProgress(); } catch (_) {}
    capture('$pageview', context);
    if (context.surface === 'proposal' || context.surface === 'invoice' || context.surface === 'receipt') {
      startMoneyDocumentTracking(context.surface);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, { once: true });
  else ready();
})();
