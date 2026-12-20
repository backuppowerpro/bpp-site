// Private job-media references stay durable; authorized bytes live only in memory.
(function (root) {
  'use strict';
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const marker = /^bpp-private-media:v1:([0-9a-f-]+)$/i;
  const mimes = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf']);
  const live = new Set();
  let epoch = 0;
  let watchedAuth;
  let authSubscription;
  function parse(value) {
    if (typeof value !== 'string') return null;
    const match = marker.exec(value);
    return match && uuid.test(match[1]) ? match[1].toLowerCase() : null;
  }
  function clear() {
    epoch++;
    for (const url of live) root.URL.revokeObjectURL(url);
    live.clear();
    root.dispatchEvent?.(new root.CustomEvent('bpp-private-media-cleared'));
  }
  function watchAuth() {
    const auth = root.CRM?.__db?.auth;
    if (!auth || watchedAuth === auth) return;
    authSubscription?.unsubscribe?.();
    watchedAuth = auth;
    authSubscription = auth.onAuthStateChange?.((event) => {
      if (event !== 'INITIAL_SESSION') clear();
    })?.data?.subscription;
  }
  async function resolve(value, options = {}) {
    const mediaId = parse(value);
    if (!mediaId || !uuid.test(options.contactId || '')) throw new Error('Photo unavailable');
    const generation = epoch;
    let blob;
    if (options.installer) {
      const { endpoint, token, photoId } = options.installer;
      if (!uuid.test(photoId || '') || !token || typeof endpoint !== 'string') throw new Error('Photo unavailable');
      const response = await root.fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'read_private_media', token, contactId: options.contactId, photoId }),
        cache: 'no-store', credentials: 'omit', redirect: 'error', signal: options.signal,
      });
      if (!response.ok) throw new Error('Photo unavailable');
      blob = await response.blob();
    } else {
      watchAuth();
      const crm = root.CRM;
      if (!crm?.authed || !crm.__db?.auth?.getSession || !crm.__url || !crm.__anonKey) throw new Error('Photo unavailable');
      const session = await crm.__db.auth.getSession();
      const accessToken = session?.data?.session?.access_token;
      if (session.error || !accessToken || generation !== epoch || !crm.authed) throw new Error('Photo unavailable');
      // FunctionsClient decodes image/* as text. Binary fetch preserves bytes and
      // keeps the current operator token in headers, never in the media URL.
      const response = await root.fetch(crm.__url + '/functions/v1/get-recording', {
        method: 'POST', headers: { 'Content-Type': 'application/json', apikey: crm.__anonKey, Authorization: 'Bearer ' + accessToken },
        body: JSON.stringify({ action: 'read_private_media', contact_id: options.contactId, media_id: mediaId }),
        cache: 'no-store', credentials: 'omit', redirect: 'error', signal: options.signal,
      });
      if (!response.ok) throw new Error('Photo unavailable');
      blob = await response.blob();
    }
    if (generation !== epoch || options.signal?.aborted) throw new Error('Photo unavailable');
    if (!(blob instanceof root.Blob) || !blob.size || blob.size > 15 * 1024 * 1024 || !mimes.has(blob.type.toLowerCase())) throw new Error('Photo unavailable');
    const url = root.URL.createObjectURL(blob);
    live.add(url);
    return { url, release() { if (live.delete(url)) root.URL.revokeObjectURL(url); } };
  }
  function useSource(value, contactId) {
    const React = root.React;
    const privateRef = parse(value);
    const [result, setResult] = React.useState({ value: '', contactId: '', url: '', failed: false });
    const [retry, setRetry] = React.useState(0);
    React.useEffect(() => {
      if (!privateRef) return;
      let active = true;
      let held;
      const onClear = () => { if (active) setResult({ value, contactId, url: '', failed: true }); };
      const onReady = () => { if (active && root.CRM?.authed) setRetry(n => n + 1); };
      root.addEventListener('bpp-private-media-cleared', onClear);
      root.addEventListener('crm-data-ready', onReady);
      setResult({ value, contactId, url: '', failed: false });
      resolve(value, { contactId }).then(resource => {
        held = resource;
        if (active) setResult({ value, contactId, url: resource.url, failed: false });
        else resource.release();
      }).catch(() => { if (active) setResult({ value, contactId, url: '', failed: true }); });
      return () => {
        active = false; held?.release();
        root.removeEventListener('bpp-private-media-cleared', onClear);
        root.removeEventListener('crm-data-ready', onReady);
      };
    }, [value, contactId, retry]);
    if (!privateRef) {
      const safeValue = typeof value === 'string' ? value : '';
      return { url: safeValue.startsWith('bpp-private-media:') ? '' : safeValue, failed: !safeValue || safeValue.startsWith('bpp-private-media:') };
    }
    return result.value === value && result.contactId === contactId ? result : { url: '', failed: false };
  }
  const threadImageTypes = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/heic']);
  const legacyMmsPrefix = '/storage/v1/object/public/message-media/mms/';
  const legacyBucketPrefix = '/storage/v1/object/public/message-media/';
  function legacyObject(value) {
    if (!value || parse(value)) return false;
    try {
      return decodeURIComponent(new URL(value).pathname).replace(/\/{2,}/g, '/').startsWith(legacyBucketPrefix);
    } catch (_) { return false; }
  }
  // Never send an old URL to the reader. The service requires its frozen
  // row ID and the same contact, current source binding and sealed copy.
  function recordMedia(row) {
    if (!legacyObject(row?.url)) return row;
    return { ...row, url: uuid.test(row.id) ? 'bpp-private-media:v1:' + row.id : '',
      storage_path: null, thumbnailUrl: null };
  }
  function threadMmsPhoto(attachment, messageId) {
    const mimeType = String(attachment?.content_type || '').toLowerCase();
    if (!mimeType.startsWith('image/') || String(attachment?.message_id || '') !== String(messageId || '')) {
      return { kind: 'unavailable' };
    }
    let source;
    try { source = new URL(attachment.source_url); } catch (_) {}
    // The old path always made a public URL when a stored copy was supplied.
    // Authoritative photo rows now go only by ID; no source-URL downgrade.
    if (attachment.protected === true || attachment.storage_path || source?.pathname.startsWith(legacyMmsPrefix)) {
      if (!uuid.test(attachment.id || '') || !uuid.test(messageId || '') || !threadImageTypes.has(mimeType)
          || !Number.isInteger(attachment.size_bytes) || attachment.size_bytes < 1
          || attachment.size_bytes > 6 * 1024 * 1024) return { kind: 'unavailable' };
      return { kind: 'protected', id: attachment.id, messageId, mimeType, byteCount: attachment.size_bytes };
    }
    const host = source?.hostname.toLowerCase();
    if (source?.protocol === 'https:' && !source.username && !source.password && host !== 'api.twilio.com'
        && (host.endsWith('.twilio.com') || host.endsWith('.supabase.co'))) return { kind: 'external', url: source.href };
    return { kind: 'unavailable' };
  }

  function knownThreadMmsPublicURL(reference) {
    try {
      const url = new URL(reference);
      if (url.protocol !== 'https:') return false;
      const path = url.pathname;
      if (path.startsWith(legacyMmsPrefix)) return true;
      return decodeURIComponent(path).replace(/\/{2,}/g, '/').startsWith(legacyMmsPrefix);
    } catch (_) { return true; }
  }

  // Compact and Ionic use the same projection. Never query optimistic IDs,
  // synthetic activity rows, or a different contact's messages.
  function useThreadMmsManifest(contactId, messages) {
    const React = root.React;
    const [selection, setSelection] = React.useState(null);
    const [refresh, setRefresh] = React.useState(0);
    const idsKey = [...new Set((messages || []).filter(m => m.contact_id === contactId && uuid.test(m.id)
      && (m.kind === 'mms' || !m.kind || /^\[media:/i.test(m.body || ''))).map(m => m.id))].sort().join(',');
    React.useEffect(() => {
      const controller = new AbortController();
      const generation = epoch;
      const active = !!root.CRM?.authed;
      const reset = () => { controller.abort(); setSelection(null); };
      const ready = () => { if ((!active || controller.signal.aborted) && root.CRM?.authed) setRefresh(n => n + 1); };
      root.addEventListener('bpp-private-media-cleared', reset);
      root.addEventListener('crm-data-ready', ready);
      if (idsKey && uuid.test(contactId) && active) {
        watchAuth();
        root.CRM.loadThreadMmsManifest(contactId, idsKey.split(','), controller.signal).then(rows => {
          if (!controller.signal.aborted && generation === epoch) setSelection({ contactId, idsKey, rows });
        }).catch(() => { if (!controller.signal.aborted) setSelection(null); });
      } else setSelection(null);
      return () => {
        controller.abort();
        root.removeEventListener('bpp-private-media-cleared', reset);
        root.removeEventListener('crm-data-ready', ready);
      };
    }, [contactId, idsKey, refresh]);
    return root.CRM?.authed && selection?.contactId === contactId && selection?.idsKey === idsKey
      ? selection.rows : {};
  }

  async function resolveThreadMmsPhoto(photo, contactId, signal) {
    const generation = epoch;
    watchAuth();
    const crm = root.CRM;
    if (photo?.kind !== 'protected' || !uuid.test(contactId || '') || !crm?.authed
        || !crm.loadThreadMmsPhoto || signal?.aborted) throw new Error('Photo unavailable');
    const blob = await crm.loadThreadMmsPhoto(contactId, photo.id, { mimeType: photo.mimeType, byteCount: photo.byteCount, signal });
    if (generation !== epoch || root.CRM !== crm || !crm.authed || signal?.aborted
        || !(blob instanceof root.Blob) || blob.type !== photo.mimeType || blob.size !== photo.byteCount) throw new Error('Photo unavailable');
    const url = root.URL.createObjectURL(blob);
    live.add(url);
    return { url, release() { if (live.delete(url)) root.URL.revokeObjectURL(url); } };
  }

  function useThreadMmsSource(row, contactId, messageId) {
    const React = root.React;
    const photo = row ? threadMmsPhoto(row, messageId) : { kind: 'unavailable' };
    const key = photo.kind === 'protected' ? [contactId, photo.messageId, photo.id, photo.mimeType, photo.byteCount].join(':') : '';
    const [state, setState] = React.useState(null);
    const [reload, setReload] = React.useState(0);
    React.useEffect(() => {
      if (!key) return;
      const controller = new AbortController();
      let held;
      const onClear = () => { controller.abort(); held?.release(); setState({ key, url: '', failed: true }); };
      const onReady = () => { if (controller.signal.aborted && root.CRM?.authed) setReload(value => value + 1); };
      root.addEventListener('bpp-private-media-cleared', onClear);
      root.addEventListener('crm-data-ready', onReady);
      setState({ key, url: '', failed: false });
      resolveThreadMmsPhoto(photo, contactId, controller.signal).then(resource => {
        if (controller.signal.aborted) resource.release();
        else { held = resource; setState({ key, url: resource.url, failed: false }); }
      }).catch(() => { if (!controller.signal.aborted) setState({ key, url: '', failed: true }); });
      return () => {
        controller.abort();
        held?.release();
        root.removeEventListener('bpp-private-media-cleared', onClear);
        root.removeEventListener('crm-data-ready', onReady);
      };
    }, [key, reload]);
    if (photo.kind === 'external') return { url: photo.url, failed: false, restricted: false };
    if (!key) return { url: '', failed: true, restricted: false };
    return state?.key === key ? { ...state, restricted: true } : { url: '', failed: false, restricted: true };
  }

  function ThreadMmsViewer({ url, onClose }) {
    const h = root.React.createElement;
    const content = h('div', {
      role: 'dialog', 'aria-modal': true, 'aria-label': 'Texted photo',
      onKeyDown: event => { if (event.key === 'Escape') onClose(); },
      style: { position: 'fixed', inset: 0, zIndex: 4000, display: 'grid', placeItems: 'center', background: '#0b1f3bee' },
    }, h('button', {
      autoFocus: true, type: 'button', onClick: onClose,
      style: { position: 'absolute', top: 16, right: 16, minHeight: 44, padding: '0 14px' },
    }, 'Close photo'), h('img', {
      src: url, alt: 'Texted photo', style: { maxWidth: '95vw', maxHeight: '80vh', objectFit: 'contain' },
    }));
    return root.ReactDOM?.createPortal ? root.ReactDOM.createPortal(content, root.document.body) : content;
  }

  root.addEventListener?.('pagehide', clear);
  root.BPPPrivateMedia = Object.freeze({ parse, resolve, clear, useSource, threadMmsPhoto, knownThreadMmsPublicURL, useThreadMmsManifest, legacyObject, recordMedia,
    resolveThreadMmsPhoto, useThreadMmsSource, ThreadMmsViewer });
})(window);
