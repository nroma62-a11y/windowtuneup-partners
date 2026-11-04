/**
 * GET /.netlify/functions/referral-info?ref=<share_code>   (PUBLIC)
 * Lets the public referral page greet the visitor ("Referred by Mike") and tailor its message to the
 * kind of partner. Returns only the partner's first name and type, and only for an active partner.
 */
const { clean, sb } = require('../lib/server');

const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' };

exports.handler = async (event) => {
  if (event.httpMethod !== 'GET') return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
  const ref = clean(event.queryStringParameters && event.queryStringParameters.ref, 80);
  if (!ref) return { statusCode: 400, headers, body: JSON.stringify({ error: 'Missing ref' }) };
  try {
    const rows = await sb(`/rest/v1/partners?share_code=eq.${encodeURIComponent(ref)}&role=eq.partner&active=eq.true&select=name,partner_type`);
    const p = Array.isArray(rows) ? rows[0] : null;
    if (!p) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };
    const first = String(p.name || '').trim().split(/\s+/)[0].slice(0, 40);
    return { statusCode: 200, headers, body: JSON.stringify({ first, type: p.partner_type || 'other' }) };
  } catch (e) {
    console.error('referral-info failed', e.message);
    return { statusCode: 500, headers, body: JSON.stringify({ error: 'Unavailable' }) };
  }
};
