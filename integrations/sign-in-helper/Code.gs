/**
 * Social Hub sign-in helper (Google Apps Script web app).
 *
 * GitHub finishes a sign-in only for a server that knows the app's private key.
 * The Social Hub is a public page and cannot keep one, so this script holds the
 * key in Script Properties and does that single step. It never stores or logs an
 * officer's access, and it never answers with the key.
 *
 * Setup and handoff: docs/operations/github-sign-in.md
 */
const OWNER = 'ASME-OSU';
const REPOSITORY = 'ASME-Social-Hub';
const REPOSITORY_ID = '1421383829';
const APP_NAME = 'ASME Social Hub';
const SITE = 'https://asme-osu.github.io/ASME-Social-Hub/';
// GitHub returns officers only to these pages. The second is the local preview.
const RETURN_PAGES = [SITE, 'http://localhost:4395/'];
const PERMISSIONS = { contents: 'write', actions: 'write' };
const SETUP_MINUTES = 60;

/** Run once from the editor. It logs the private ending of a link that is good for one hour. */
function startSetup() {
  const store = PropertiesService.getScriptProperties();
  if (store.getProperty('clientSecret')) {
    throw new Error('Sign-in is already set up. Run resetSetup first to replace it.');
  }
  const key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  store.setProperties({ setupKey: key, setupUntil: String(Date.now() + SETUP_MINUTES * 60000) });
  // The editor cannot see the published address, so it logs only the part to add.
  console.log('Within ' + SETUP_MINUTES + ' minutes, open the published web app address (it ends in /exec) with this added:\n?setup=' + key);
}

/** Forgets the saved app so a new one can be registered. Delete the old app on GitHub too. */
function resetSetup() {
  PropertiesService.getScriptProperties().deleteAllProperties();
  console.log('Cleared. Officers cannot sign in until setup is finished again.');
}

function doGet(e) {
  const query = (e && e.parameter) || {};
  if (query.setup) return setupPage_(query.setup);
  if (query.code && query.state) return finishSetup_(query.code, query.state);
  const store = PropertiesService.getScriptProperties();
  return page_('Social Hub sign-in helper', store.getProperty('clientSecret')
    ? '<p>Sign-in is set up. Officers sign in from the <a target="_top" href="' + SITE + '">Social Hub</a>.</p>'
    : '<p>Sign-in is not set up yet.</p>');
}

function doPost(e) {
  let request;
  try {
    request = JSON.parse(e.postData.contents);
  } catch (error) {
    return json_({ ok: false, reason: 'bad-request' });
  }
  const store = PropertiesService.getScriptProperties();
  const app = { id: store.getProperty('clientId'), secret: store.getProperty('clientSecret') };
  if (!app.id || !app.secret) return json_({ ok: false, reason: 'not-set-up' });
  try {
    if (request.action === 'sign-in') return json_(signIn_(app, request));
    if (request.action === 'renew') return json_(renew_(app, request));
    if (request.action === 'sign-out') return json_(signOut_(app, request));
  } catch (error) {
    // The error can quote the request, so only a fixed word goes back.
    return json_({ ok: false, reason: 'unavailable' });
  }
  return json_({ ok: false, reason: 'bad-request' });
}

function signIn_(app, request) {
  if (!text_(request.code, /^[\w-]{8,200}$/) || !text_(request.verifier, /^[\w.~-]{43,128}$/) ||
      RETURN_PAGES.indexOf(request.returnPage) < 0) return { ok: false, reason: 'bad-request' };
  return tokens_(app, {
    code: request.code,
    code_verifier: request.verifier,
    redirect_uri: request.returnPage,
    repository_id: REPOSITORY_ID
  });
}

function renew_(app, request) {
  if (!text_(request.renewal, /^ghr_[\w.-]{20,2000}$/)) return { ok: false, reason: 'bad-request' };
  return tokens_(app, { grant_type: 'refresh_token', refresh_token: request.renewal });
}

function signOut_(app, request) {
  if (!text_(request.token, /^ghu_[\w.-]{20,2000}$/)) return { ok: false, reason: 'bad-request' };
  const status = UrlFetchApp.fetch('https://api.github.com/applications/' + encodeURIComponent(app.id) + '/token', {
    method: 'delete',
    contentType: 'application/json',
    headers: { Accept: 'application/vnd.github+json', Authorization: 'Basic ' + Utilities.base64Encode(app.id + ':' + app.secret) },
    payload: JSON.stringify({ access_token: request.token }),
    muteHttpExceptions: true
  }).getResponseCode();
  // 404 and 422 mean GitHub had already ended it.
  return [204, 404, 422].indexOf(status) >= 0 ? { ok: true } : { ok: false, reason: 'unavailable' };
}

/** GitHub answers 200 with an "error" field when it refuses, so the body decides. */
function tokens_(app, fields) {
  const response = UrlFetchApp.fetch('https://github.com/login/oauth/access_token', {
    method: 'post',
    contentType: 'application/json',
    headers: { Accept: 'application/json' },
    payload: JSON.stringify(Object.assign({ client_id: app.id, client_secret: app.secret }, fields)),
    muteHttpExceptions: true
  });
  if (response.getResponseCode() !== 200) return { ok: false, reason: 'unavailable' };
  const body = JSON.parse(response.getContentText());
  if (body.error) {
    const ended = ['bad_verification_code', 'bad_refresh_token'].indexOf(body.error) >= 0;
    return { ok: false, reason: ended ? 'expired' : 'refused' };
  }
  if (!text_(body.access_token, /^[\w.-]{20,2000}$/)) return { ok: false, reason: 'unavailable' };
  return {
    ok: true,
    token: body.access_token,
    expiresIn: Number(body.expires_in) || null,
    renewal: body.refresh_token || null,
    renewalExpiresIn: Number(body.refresh_token_expires_in) || null
  };
}

function setupPage_(key) {
  if (!setupKeyIsGood_(key)) {
    return page_('This setup link has expired', '<p>Run <b>startSetup</b> in the script editor for a new link.</p>');
  }
  const manifest = {
    name: APP_NAME,
    description: 'Lets ASME at Ohio State officers sign in to the Social Hub and save campaigns.',
    url: SITE,
    hook_attributes: { url: SITE, active: false },
    redirect_url: serviceUrl_(),
    callback_urls: RETURN_PAGES,
    // A private app admits only organization members, and officers can be invited to the
    // repository without joining. GitHub still limits each person to their own access.
    public: true,
    default_permissions: PERMISSIONS,
    default_events: []
  };
  return page_('Set up Social Hub sign-in',
    '<p>GitHub will ask you to confirm one new app, owned by ' + OWNER + '. It can save campaigns and start the posting check in the repository you choose, and nothing else.</p>' +
    '<form method="post" target="_top" action="https://github.com/organizations/' + OWNER + '/settings/apps/new?state=' + encodeURIComponent(key) + '">' +
    '<input type="hidden" name="manifest" value="' + html_(JSON.stringify(manifest)) + '">' +
    '<button type="submit">Continue to GitHub</button></form>');
}

function finishSetup_(code, state) {
  if (!setupKeyIsGood_(state) || !text_(code, /^[\w-]{8,200}$/)) {
    return page_('This setup link has expired', '<p>Run <b>startSetup</b> in the script editor for a new link.</p>');
  }
  const response = UrlFetchApp.fetch('https://api.github.com/app-manifests/' + encodeURIComponent(code) + '/conversions', {
    method: 'post', headers: { Accept: 'application/vnd.github+json' }, muteHttpExceptions: true
  });
  if (response.getResponseCode() !== 201) {
    return page_('GitHub did not finish the setup', '<p>Run <b>startSetup</b> again for a new link. If an app named ' + APP_NAME + ' was created, delete it on GitHub first.</p>');
  }
  const app = JSON.parse(response.getContentText());
  if (!app.owner || app.owner.login !== OWNER) {
    return page_('That app belongs to a different account', '<p>It must be owned by ' + OWNER + '. Nothing was saved.</p>');
  }
  const store = PropertiesService.getScriptProperties();
  // GitHub also sends a signing key and a webhook secret. Sign-in needs neither, so they are dropped.
  store.setProperties({ clientId: app.client_id, clientSecret: app.client_secret });
  store.deleteProperty('setupKey');
  store.deleteProperty('setupUntil');
  return page_('One step left',
    '<p>GitHub sent the private key straight to this helper. Nobody has to copy it.</p>' +
    '<p>Now install the app, choosing <b>Only select repositories</b> and <b>' + REPOSITORY + '</b>.</p>' +
    '<p><a class="button" target="_top" href="https://github.com/organizations/' + OWNER + '/settings/apps/' + encodeURIComponent(app.slug) + '/installations">Install on ' + REPOSITORY + '</a></p>' +
    '<p>Client ID for <code>docs/sign-in-config.mjs</code> (public, safe to share): <code>' + html_(app.client_id) + '</code></p>');
}

function setupKeyIsGood_(key) {
  const store = PropertiesService.getScriptProperties();
  const saved = store.getProperty('setupKey');
  return !!saved && !store.getProperty('clientSecret') && key === saved && Date.now() < Number(store.getProperty('setupUntil'));
}

function serviceUrl_() {
  return ScriptApp.getService().getUrl().replace(/\/dev$/, '/exec');
}

function text_(value, pattern) {
  return typeof value === 'string' && pattern.test(value);
}

function html_(value) {
  return String(value).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; });
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function page_(title, body) {
  return HtmlService.createHtmlOutput(
    '<style>body{font:16px/1.6 system-ui,sans-serif;max-width:560px;margin:48px auto;padding:0 20px;color:#102840}h1{font-size:26px;line-height:1.25}' +
    'button,.button{display:inline-block;padding:12px 20px;border:0;border-radius:8px;background:#ba0c2f;color:#fff;font:600 16px system-ui,sans-serif;text-decoration:none;cursor:pointer}code{overflow-wrap:anywhere}</style>' +
    '<h1>' + title + '</h1>' + body).setTitle(title);
}
