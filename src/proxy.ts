import { NextResponse } from 'next/server';

// Keep Isaac's asynchronous in-memory API available locally. Hosted requests use
// /api/audit, which completes its work before the serverless response ends.
export function proxy() {
  if (process.env.VERCEL === '1') return NextResponse.json({ error: {
    code: 'USE_HOSTED_AUDIT', message: 'Use POST /api/audit for the integrated hosted prototype.',
  } }, { status: 503 });
  return NextResponse.next();
}
export const config = { matcher: ['/api/scans/:path*'] };
