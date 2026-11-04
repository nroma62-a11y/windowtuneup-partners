import { formatPhone } from './format';

/**
 * Pulls name, phone, email and address out of pasted text: a contact card, an email signature,
 * a text message, "Name: …" style lines, or one comma-separated line. Anything left over on
 * extra lines becomes notes. Best effort: the person checks the fields before submitting.
 */
export type ParsedContact = { name: string; phone: string; email: string; address: string; notes: string };

const EMAIL = /[^\s@<>()"',;]+@[^\s@<>()"',;]+\.[a-z]{2,}/i;
const PHONE = /(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/;
const POSTAL = /\b[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z][ -]?\d[ABCEGHJ-NPRSTV-Z]\d\b/i;
const STREET = /\b(st|street|ave|avenue|rd|road|dr|drive|blvd|boulevard|cres|crescent|crt|court|cl|close|way|lane|ln|pl|place|terr|terrace|trail|tr|link|gate|green|hts|heights|pkwy|parkway|hwy|highway|bay|wynd|cove|point|pt|manor|landing|common|square|sq|circle|cir|grove|park)\b\.?/i;
const QUADRANT = /\b(nw|sw|ne|se)\b/i;
const PLACE = /\b(ab|alberta|edmonton|st\.? albert|sherwood park|spruce grove|stony plain|leduc|beaumont|fort saskatchewan|fort sask|devon|morinville|nisku|gibbons|bon accord|calmar|ardrossan|strathcona county|parkland county|canada)\b/i;
const LABEL = /^\s*(name|full name|customer|client|homeowner|contact|phone|cell|mobile|tel|telephone|phone number|email|e-mail|address|property|property address|location|notes?|issue|comments?)\s*[:\-–]\s*/i;

const clean = (s: string) => s.replace(/\s+/g, ' ').replace(/^[\s,;|•\-–]+|[\s,;|•\-–]+$/g, '').trim();
const GREETING = /^(hi|hey|hello|thanks|thank you|this is|regards|cheers|sent from)\b/i;
const looksLikeName = (s: string) => /^[A-Za-zÀ-ÿ'’.\- ]+$/.test(s) && s.split(' ').length <= 4 && s.length >= 2 && !PLACE.test(s) && !GREETING.test(s);
// A street address inside a sentence: "...lives at 9620 101 St Fort Saskatchewan"
const STREET_IN_TEXT = new RegExp(String.raw`\b(?:unit\s*\w+[,\s-]+)?\d{1,6}[a-z]?\s+(?:\d{1,3}(?:st|nd|rd|th)?\s+(?:st|street|ave|avenue)\b|(?:[A-Za-z][\w'.]*\s+){1,3}?${STREET.source})\.?(?:\s+(?:nw|sw|ne|se)\b)?(?:[\s,]+${PLACE.source})*(?:[\s,]+${POSTAL.source})?`, 'i');
const looksLikeStreet = (s: string) => (/^\s*(unit\s*\w+[,\s-]+|#?\d+[a-z]?\s*[-,]\s*)?\d+[a-z]?\s+\S/i.test(s) && (STREET.test(s) || QUADRANT.test(s) || /\d+\s+\d+\s*(st|ave)/i.test(s))) || POSTAL.test(s);
const looksLikeCity = (s: string) => PLACE.test(s) || POSTAL.test(s);
const titleCase = (s: string) => (s === s.toUpperCase() || s === s.toLowerCase() ? s.toLowerCase().replace(/(^|[\s'’-])\p{L}/gu, (m) => m.toUpperCase()) : s);

export function parseContact(raw: string): ParsedContact {
  const out: ParsedContact = { name: '', phone: '', email: '', address: '', notes: '' };
  const text = raw.replace(/\r/g, '').replace(/\t/g, '\n').trim();
  if (!text) return out;
  const multiline = text.includes('\n');
  // Lines, or for a single line, comma-separated parts ("Name, 12 Main St, Edmonton AB, phone").
  const chunks = (multiline ? text.split('\n') : text.split(/[,;|]/)).map((c) => c.trim()).filter(Boolean);

  const rest: string[] = [];
  for (const chunk of chunks) {
    const m = chunk.match(LABEL);
    if (m) {
      const label = m[1].toLowerCase(), value = clean(chunk.slice(m[0].length));
      if (!value) continue;
      if (/name|customer|client|homeowner|contact/.test(label) && !out.name) { out.name = value; continue; }
      if (/phone|cell|mobile|tel/.test(label) && !out.phone) { const p = value.match(PHONE); if (p) { out.phone = formatPhone(p[0]); continue; } }
      if (/mail/.test(label) && !out.email) { const e = value.match(EMAIL); if (e) { out.email = e[0].toLowerCase(); continue; } }
      if (/address|property|location/.test(label) && !out.address) { out.address = value; continue; }
      if (/note|issue|comment/.test(label)) { out.notes = out.notes ? `${out.notes} ${value}` : value; continue; }
    }
    rest.push(chunk);
  }

  // Email and phone can sit anywhere in a line; take them out of the text they're in.
  const remaining: string[] = [];
  for (let c of rest) {
    if (!out.email) { const e = c.match(EMAIL); if (e) { out.email = e[0].toLowerCase(); c = c.replace(e[0], ' '); } }
    if (!out.phone) { const p = c.match(PHONE); if (p) { out.phone = formatPhone(p[0]); c = c.replace(p[0], ' '); } }
    c = clean(c.replace(/\b(cell|mobile|phone|tel|email|e-mail)\b\s*[:\-]?/gi, ' '));
    if (c) remaining.push(c);
  }

  // Address: the first street-looking line, plus the city / province / postal code lines right after it.
  const used = new Set<number>();
  if (!out.address) {
    const start = remaining.findIndex(looksLikeStreet);
    if (start >= 0) {
      const parts = [remaining[start]]; used.add(start);
      for (let i = start + 1; i < remaining.length && looksLikeCity(remaining[i]) && !/^\s*\d/.test(remaining[i]); i++) { parts.push(remaining[i]); used.add(i); }
      out.address = parts.join(', ');
    } else {
      for (let i = 0; i < remaining.length && !out.address; i++) {
        const m = remaining[i].match(STREET_IN_TEXT);
        if (m) { out.address = m[0]; remaining[i] = clean(remaining[i].replace(m[0], ' ')); }
      }
    }
  }
  if (!out.name) {
    const i = remaining.findIndex((c, idx) => !used.has(idx) && looksLikeName(c));
    if (i >= 0) { out.name = titleCase(remaining[i]); used.add(i); }
  }
  if (multiline) {
    const extra = remaining.filter((c, idx) => !used.has(idx) && c.length > 2 && !looksLikeCity(c)).join(' ');
    if (extra) out.notes = out.notes ? `${out.notes} ${extra}` : extra;
  }
  out.name = clean(out.name).slice(0, 120);
  out.address = clean(out.address).slice(0, 250);
  out.notes = clean(out.notes).slice(0, 1000);
  return out;
}
