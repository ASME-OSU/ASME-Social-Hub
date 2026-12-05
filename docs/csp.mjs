// Content-Security-Policy shared by every Social Hub page. Data from officers, imported
// issues and the external calendar feed is escaped when rendered; this policy is the
// second layer, so a missed escape cannot run script (the dashboard can hold a
// repository token in memory). Inline styles stay allowed: flyer previews use them.
export const INDEX_INLINE_SCRIPT_HASH="'sha256-ISD/huq//Pnp9n5ZS79fKCQZ9NjW3ZZVfrHEGmb4daE='";
export function contentSecurityPolicy({origins=[],scriptHashes=[]}={}) {
  const extra=origins.filter(Boolean).join(' ');
  return [
    `default-src 'self'${extra?' '+extra:''}`,
    `script-src 'self'${extra?' '+extra:''}${scriptHashes.length?' '+scriptHashes.join(' '):''}`,
    `style-src 'self'${extra?' '+extra:''} 'unsafe-inline'`,
    "img-src 'self' data: blob: https:",
    `font-src 'self'${extra?' '+extra:''} data:`,
    "connect-src 'self' https://api.github.com",
    "frame-src 'self' blob:",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}
export const cspMeta=options=>`<meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy(options)}">`;
