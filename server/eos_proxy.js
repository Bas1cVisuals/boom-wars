'use strict';
// Secure server-side Epic Online Services (EOS) configuration & OAuth2 PKCE token exchange.
// Never exposes EOS_CLIENT_SECRET to browsers or native clients.

const https = require('https');
const querystring = require('querystring');

const DEFAULT_EOS_PRODUCT_ID = '94c6566a8d4b483a87f3b22c329b7d71';
const DEFAULT_EOS_SANDBOX_ID = 'fa8acbb45fca4582a5bda89db63a8ef6';
const DEFAULT_EOS_DEPLOYMENT_ID = '66557efbecfc43298a0bf830bf0c00a1';

function readEosEnv() {
  const productId = process.env.EOS_PRODUCT_ID || DEFAULT_EOS_PRODUCT_ID;
  const sandboxId = process.env.EOS_SANDBOX_ID || DEFAULT_EOS_SANDBOX_ID;
  const deploymentId = process.env.EOS_DEPLOYMENT_ID || DEFAULT_EOS_DEPLOYMENT_ID;
  const clientId = process.env.EOS_CLIENT_ID || '';
  const clientSecret = process.env.EOS_CLIENT_SECRET || '';
  const redirectUri = process.env.EOS_REDIRECT_URI || '';
  return {
    configured: !!(productId && sandboxId && deploymentId && clientId && clientSecret),
    productId,
    sandboxId,
    deploymentId,
    clientId,
    clientSecret,
    redirectUri
  };
}

function getPublicEosConfig() {
  const e = readEosEnv();
  return {
    configured: e.configured,
    productId: e.productId,
    sandboxId: e.sandboxId,
    deploymentId: e.deploymentId,
    clientId: e.configured ? e.clientId : '',
    redirectUri: e.configured ? e.redirectUri : '',
    reason: e.configured ? '' : 'Product/Sandbox/Deployment IDs are wired. Set EOS_CLIENT_ID and EOS_CLIENT_SECRET in your server environment to enable Epic Sign-In.'
  };
}

function postEpicToken(bodyObj, clientId, clientSecret) {
  return new Promise((resolve, reject) => {
    const payload = querystring.stringify(bodyObj);
    const auth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const req = https.request({
      hostname: 'api.epicgames.dev',
      path: '/epic/oauth/v2/token',
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(payload),
        'Authorization': `Basic ${auth}`
      },
      timeout: 8000
    }, res => {
      let data = '';
      res.on('data', chunk => { if (data.length < 65536) data += chunk; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode || 500, json: JSON.parse(data) });
        } catch (_) {
          reject(new Error('Invalid response from Epic OAuth endpoint'));
        }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('Epic OAuth request timed out')); });
    req.write(payload);
    req.end();
  });
}

async function handleEosTokenExchange(body, res) {
  const e = readEosEnv();
  if (!e.configured) {
    res.writeHead(503, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Epic Online Services is not configured on this server.' }));
    return;
  }
  const code = String((body && body.code) || '').trim();
  const codeVerifier = String((body && body.codeVerifier) || '').trim();
  const redirectUri = String((body && body.redirectUri) || e.redirectUri || '').trim();
  if (!code || !codeVerifier || code.length > 512 || codeVerifier.length > 256) {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Invalid OAuth code or PKCE verifier.' }));
    return;
  }
  try {
    const out = await postEpicToken({
      grant_type: 'authorization_code',
      deployment_id: e.deploymentId,
      code,
      code_verifier: codeVerifier,
      redirect_uri: redirectUri
    }, e.clientId, e.clientSecret);
    if (out.status >= 400 || !out.json.access_token) {
      res.writeHead(out.status || 401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: out.json.error_description || out.json.error || 'Epic authentication denied.' }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({
      accountId: out.json.account_id || 'epic-user',
      displayName: out.json.display_name || out.json.account_id || 'EPIC PLAYER',
      expiresIn: out.json.expires_in || 3600
    }));
  } catch (err) {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: err.message || 'Epic OAuth exchange error.' }));
  }
}

module.exports = { getPublicEosConfig, handleEosTokenExchange };
