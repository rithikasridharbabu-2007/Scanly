import { NextResponse } from 'next/server';
import { runHostedScan } from '../../../../lib/accessibility/hosted-runner';
import { parsePublicUrl } from '../../../../lib/accessibility/public-url';

export const runtime = 'nodejs';
export const maxDuration = 75;

export async function POST(request: Request) {
  let url: string;
  try {
    const body = await request.json();
    url = parsePublicUrl(body?.url).href;
  } catch (error) {
    return NextResponse.json({ error: { code: 'INVALID_URL', message: error instanceof Error ? error.message : 'Enter a valid public URL.' } }, { status: 400 });
  }
  try {
    const result = await runHostedScan(url);
    return NextResponse.json({ source: 'live', result }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Scanly audit failed:', error instanceof Error ? error.message : 'Unknown error');
    return NextResponse.json({ error: { code: 'SCAN_UNAVAILABLE', message: 'The page could not be checked within this prototype’s scan limits. Try its final public URL or choose Sample demo.' } }, { status: 503 });
  }
}
