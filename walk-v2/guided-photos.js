/* Existing ending shell, with server-owned text receipts and no web uploader. */
(function () {
  'use strict';
  function nextSteps(view) {
    var preference = view.communication_preferences || {};
    var walk = view.quote_walk_v2 || {};
    var receipt = (walk.photo_review || {}).followup || {};
    var evidence = preference.sms_confirmation || {};
    var review = 'I’ll personally review your panel photo. You don’t need to send anything else right now.';
    // A missing or restricted contact record is never permission to promise a call or text.
    if (preference.contract !== 'bpp-project-contact-v1' || !walk.pre_read_id || preference.pre_read_id !== walk.pre_read_id ||
        !preference.recipient_phone || evidence.known_blocked !== false ||
        (view.contact_id && preference.contact_id !== view.contact_id) ||
        (view.phone && String(view.phone).replace(/\D/g, '').slice(-10) !== String(preference.recipient_phone).replace(/\D/g, '').slice(-10))) return review;
    if (preference.sms_consent === 'declined' && preference.sms_effective === false && evidence.effective_reason === 'not_selected') {
      return 'I’ll review your panel photo and call you as soon as I can to go over your installation.';
    }
    var follow = 'I’ll review your panel photo and follow up personally as soon as I can.';
    if (preference.sms_consent === 'granted' && preference.sms_effective === false && evidence.effective_reason === 'approval_pending') return follow;
    if (preference.sms_consent !== 'granted' || preference.sms_effective !== true || evidence.effective_reason !== 'current') return review;
    if (receipt.current !== true) return follow;
    if (receipt.status === 'sent') return 'I sent you a confirmation text. ' + follow;
    if (receipt.status === 'pending') return follow + ' If you get a confirmation text, you can reply there.';
    return follow;
  }

  function addPersonalGuide(container, element) {
    var link = container.querySelector('a.guided-received-guide-link');
    if (!link) {
      link = element('a', '', 'guided-received-guide-link');
      link.dataset.powerGuideDirect = '';
      container.appendChild(link);
    }
    link.href = '/generator-guide/';
    link.setAttribute('rel', 'noreferrer');
    link.className = 'guided-received-guide-link cta qw-primary-action';
    link.textContent = 'Open your free guide';
    var gift = element('p', 'As a thank-you, here’s my guide to choosing what to keep running in an outage.', 'guided-guide-gift');
    link.before(gift);
  }


  window.BPPGuidedPhotos = {
    textReplyOnly: true,
    inlineEstimate: true,
    mount: async function (ctx) {
      var element = ctx.element || BPPGuidedSaved.element;
      function render() {
        if (!ctx.guard()) return;
        var state = ctx.state(), review = ctx.review();
        var snapshot = state.current_range_snapshot || {};
        var accepted = Boolean(snapshot.status === 'available' && snapshot.snapshot_id && state.accepted_range_snapshot_id === snapshot.snapshot_id);
        var correction = review.current_correction;
        var activeCorrection = correction && !correction.resolved_at && !correction.response_submission_id;
        var guided = WALK.isGuidedJourney(ctx.view, ctx.token);
        var initialPanelSaved = state.initial_panel_photo_saved === true;
        var readiness = state.readiness || {};
        var legacyBlockers = state.blockers || readiness.input_blockers || [];
        var currentMedia = Array.isArray(state.media) && state.media.some(function (media) {
          return media && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(media.id || '')
            && /^trusted:media:[a-f0-9]{64}$/.test(media.receipt_key || '')
            && ['generator_connection', 'main_panel', 'panel_context', 'setup_photo'].indexOf(media.role) !== -1
            && Number.isSafeInteger(media.created_version) && media.created_version > 0 && media.created_version <= state.version
            && media.superseded_version == null;
        });
        var legacyPhotosSaved = !guided && accepted
          && readiness.ready_for_handoff === true && readiness.snapshot_id === snapshot.snapshot_id
          && readiness.journey_version === state.version && /^[a-f0-9]{64}$/.test(snapshot.scope_hash || '') && readiness.scope_hash === snapshot.scope_hash
          && currentMedia
          && !legacyBlockers.some(function (blocker) { return /_photo$/.test(String(blocker)); });
        var photosReady = !activeCorrection && (legacyPhotosSaved || review.manual_review_current === true || review.submission_current === true && review.latest_submission && review.newer_photo_draft !== true && review.packet_status === 'submitted');
        var legacyDelivery = !guided && accepted && state.handoff_recorded === true ? state.opener_delivery || {} : {};
        var followup = review.followup && review.followup.current === true ? review.followup
          : legacyDelivery.result === 'sent' && /^\d{4}$/.test(legacyDelivery.destination_last4 || '')
            ? { status: 'sent', phone_last4: legacyDelivery.destination_last4 } : {};
        var last4 = /^\d{4}$/.test(followup.phone_last4 || '') ? followup.phone_last4 : '';
        var destination = last4 ? 'the number ending in ' + last4 : 'your saved mobile number';
        var status = followup.status || 'unconfirmed';
        var currentDigits = String(ctx.view.phone || '').replace(/\D/g, '');
        var currentLast4 = /^1?\d{10}$/.test(currentDigits) ? currentDigits.slice(-4) : '';
        var numberChanged = Boolean(last4 && currentLast4 && last4 !== currentLast4);
        var complete = photosReady && (!legacyPhotosSaved || state.handoff_recorded === true);
        var compactEnding = guided && initialPanelSaved && !photosReady && !activeCorrection;
        var guideView = ctx.currentView ? ctx.currentView() : ctx.view;
        function contactOptions(target) {
          var from = element('p'); from.appendChild(element('span', 'Our texting number: '));
          var number = element('a', '(864) 863-7800', 'guided-link'); number.href = 'sms:+18648637800'; from.appendChild(number);
          if (guided && initialPanelSaved && !photosReady && !activeCorrection) {
            from.firstChild.remove(); number.textContent = 'Text Key (optional)'; number.className = 'guided-link qw-secondary-action';
            number.setAttribute('aria-label', 'Text Key at (864) 863-7800 (optional)');
          }
          target.appendChild(from);
          if (status !== 'sent' || numberChanged) {
            var edit = element('button', 'Check or change mobile number', 'guided-link'); edit.type = 'button';
            edit.onclick = function () { if (ctx.inlineEstimate && ctx.editDetails) ctx.editDetails(); else WALK.go('index.html', ctx.token, { edit: 'details' }); };
            target.appendChild(edit);
          }
        }
        // Current, fully accepted requests only. Preserve correction, number-change and older recovery flows.
        var minimalEnding = Boolean(compactEnding && !numberChanged && window.BPPEstimateTerminal && BPPEstimateTerminal.confirmed(guideView));
        ctx.content.setAttribute('data-confirmation-layout', minimalEnding ? 'minimal' : 'standard');
        if (minimalEnding) {
          var receiptCard = ctx.content;
          if (!ctx.inlineEstimate) {
            receiptCard = element('section', '', 'guided-range-card guided-saved-receipt');
            receiptCard.setAttribute('data-estimate-confirmation', '');
            receiptCard.setAttribute('data-confirmation-layout', 'minimal');
            ctx.content.replaceChildren(receiptCard);
          }
          var receivedHeading = element('h1', '', 'guided-received-title');
          var receivedCheck = element('span', '\u2713', 'guided-received-check'); receivedCheck.setAttribute('aria-hidden', 'true');
          receivedHeading.append(receivedCheck, element('span', 'Request received'));
          var receivedOwner = element('div', '', 'guided-received-owner');
          var portrait = element('img', '', 'guided-received-portrait');
          portrait.src = '/assets/images/key-owner-portrait-20261105-256.webp';
          portrait.alt = ''; portrait.width = 44; portrait.height = 44;
          portrait.addEventListener('error', function () { portrait.hidden = true; }, { once: true });
          var identity = element('div');
          identity.append(element('p', 'Key Goodson', 'guided-received-owner-name'), element('p', 'Owner & licensed electrician', 'guided-received-role'));
          receivedOwner.append(portrait, identity);
          var receivedFirstName = typeof ctx.acceptedFirstName === 'function' ? ctx.acceptedFirstName() : guideView.first_name;
          receivedFirstName = typeof receivedFirstName === 'string' ? receivedFirstName.trim() : '';
          var thanks = element('p', '', 'guided-received-next');
          thanks.append(element('strong', receivedFirstName ? 'Thanks, ' + receivedFirstName + '! ' : 'Thank you! '), document.createTextNode(nextSteps(guideView)));
          receiptCard.replaceChildren(receivedHeading, receivedOwner, thanks);
          var promotionalChoice = guideView.communication_preferences && guideView.communication_preferences.email_promotions_choice;
          var promotionsOnly = promotionalChoice && promotionalChoice.version === 'bpp-email-promotions-2026-11-11'
            && typeof promotionalChoice.promotions === 'boolean' && promotionalChoice.dispatch_enabled === false;
          var retiredGuide = guideView.quote_walk_v2.power_guide_delivery;
          var guideRetired = retiredGuide && retiredGuide.contract === 'bpp-power-guide-delivery-v1'
            && retiredGuide.status === 'unavailable' && retiredGuide.providerAccepted === false && retiredGuide.reason === 'guide_delivery_retired';
          var receivedGuideChoice = promotionsOnly || guideRetired ? false : ctx.guideChoice ? ctx.guideChoice() : undefined;
          if (window.BPPPowerGuideReceipt && typeof BPPPowerGuideReceipt.renderCompact === 'function') BPPPowerGuideReceipt.renderCompact(receiptCard, guideView, receivedGuideChoice);
          else if (receivedGuideChoice === true) {
            receiptCard.appendChild(element('p', 'Your guide email is not confirmed yet.', 'guided-received-guide'));
            var pendingGuideLink = element('a', 'View your guide', 'guided-link guided-received-guide-link'); pendingGuideLink.href = '/generator-guide/';
            receiptCard.appendChild(pendingGuideLink);
          }
          else if (receivedGuideChoice === false) {
            var receivedGuideLink = element('a', 'View your guide', 'guided-link guided-received-guide-link'); receivedGuideLink.href = '/generator-guide/';
            receiptCard.appendChild(receivedGuideLink);
          }
          addPersonalGuide(receiptCard, element);
          if (!ctx.inlineEstimate) {
            ctx.content.appendChild(BPPGuidedEstimate.cards(snapshot, state, { alwaysVisibleScope: true }).scope);
            contactOptions(ctx.content);
          }
          ctx.focus();
          return;
        }
        ctx.content.replaceChildren(element(ctx.inlineEstimate ? 'h2' : 'h1', activeCorrection ? 'Key needs another look at your setup' : complete ? "You're all set." : photosReady ? 'Your photos are saved.' : guided ? initialPanelSaved ? 'Your photo and details are received.' : 'Text one panel photo to start.' : accepted ? "Send your photos when you're ready." : 'Your saved setup needs photos.'));
        if (activeCorrection && correction.request_text) ctx.content.appendChild(element('p', String(correction.request_text)));
        var acceptanceMessage = accepted ? 'You accepted the price range. No payment is due now.' : 'Your answers are saved. Key still needs photos before completing the setup review.';
        if (compactEnding) ctx.content.appendChild(element('p', (accepted ? 'No further action is needed now. ' : 'You do not need to send it again. ') + acceptanceMessage, 'guided-panel-receipt'));
        else ctx.content.appendChild(element('p', acceptanceMessage));
        if (compactEnding) {
          var preferences = ctx.view.communication_preferences || {};
          ctx.content.appendChild(element('p', preferences.sms_effective === true ? 'Key will review your setup and text your firm price or any questions.' : 'Key will review your setup before preparing your firm price.', 'guided-review-expectation'));
          var packageCopy = window.BPPGuidedEstimate && typeof BPPGuidedEstimate.summary === 'function' ? BPPGuidedEstimate.summary(snapshot) : '';
          if (packageCopy && !ctx.inlineEstimate) ctx.content.appendChild(element('p', packageCopy, 'guided-package-summary'));
        }
        if (ctx.inlineEstimate) {
          if (window.BPPPowerGuideReceipt) BPPPowerGuideReceipt.render(ctx.content, guideView, ctx.guideChoice ? ctx.guideChoice() : undefined);
          else if (guideView.quote_walk_v2.power_guide_delivery && guideView.quote_walk_v2.power_guide_delivery.reason === 'guide_delivery_retired'
              && window.BPPEstimateTerminal && BPPEstimateTerminal.confirmed(guideView)) {
            var retiredGuideLink = element('a', 'View your guide', 'guided-link'); retiredGuideLink.href = '/generator-guide/';
            ctx.content.appendChild(retiredGuideLink);
          }
          else if (ctx.guideChoice && ctx.guideChoice() === true && window.BPPEstimateTerminal && BPPEstimateTerminal.confirmed(guideView)) {
            var guideFallback = element('p', 'Your guide email is not confirmed yet. ');
            var guideLink = element('a', 'View your guide', 'guided-link'); guideLink.href = '/generator-guide/';
            guideFallback.appendChild(guideLink); ctx.content.appendChild(guideFallback);
          }
        }
        var supportingContent = ctx.content;
        var message = status === 'sent' ? 'Check your messages at ' + destination + '.'
          : status === 'pending' ? 'The photo request is still pending for ' + destination + '.'
          : status === 'unavailable' ? 'Text updates to ' + destination + ' are unavailable right now. Your request is still saved.'
          : 'Your request is saved. We could not confirm the text yet. Check your messages at ' + destination + '.';
        if (compactEnding) message = status === 'sent' ? 'A text was sent to ' + destination + '.'
          : status === 'pending' ? 'A text to ' + destination + ' is still pending.'
          : status === 'unavailable' ? 'Text updates to ' + destination + ' are unavailable right now. Your request is still saved.'
          : 'Your request is saved. The text to ' + destination + ' has not been confirmed yet.';
        if (compactEnding && preferences.sms_effective !== true && status !== 'sent') message = 'Your request is saved. Text updates are not enabled for your current contact preferences.';
        if (numberChanged) message += compactEnding && preferences.sms_effective !== true && status !== 'sent' ? ' Your saved mobile number now ends in ' + currentLast4 + '.' : ' That is your previous number. Your saved mobile number now ends in ' + currentLast4 + '.';
        supportingContent.appendChild(element('p', message));
        if (photosReady) ctx.content.appendChild(element('p', 'Your existing photos are saved for Key to review. You do not need to send them again.'));
        else if (!activeCorrection && guided && !initialPanelSaved) {
          ctx.content.appendChild(element('p', "Reply to Key's text with the panel photo he requested. If you don’t see a text, use the number below."));
        } else if (!guided) {
          ctx.content.appendChild(element('p', "Reply to Key's text with photos of the generator outlets and labels while it’s off and cool, your panel, and a wide view of the path to the new connection. If you don’t see a text, use the number below."));
        }
        if (!photosReady && !compactEnding) {
          ctx.content.appendChild(element('p', "Leave the cover and all screws in place. Don’t touch any wiring. Need help getting a photo? Tell Key."));
        }
        contactOptions(supportingContent);
        if (!compactEnding) ctx.content.appendChild(element('p', !photosReady && guided && !activeCorrection ? 'Key will check compatibility and review your price. He may ask for another view before preparing your firm proposal.' : 'Key will review your photos before preparing your firm proposal.', 'guided-review-expectation'));
        ctx.focus();
      }
      ctx.reload = async function () {
        if (ctx.busy) return;
        ctx.busy = true;
        try { await ctx.load(); render(); ctx.error(''); }
        catch (_) { ctx.error('Your saved request could not refresh. Reload to check the current next step.'); }
        finally { ctx.busy = false; }
      };
      render();
    }
  };
})();
