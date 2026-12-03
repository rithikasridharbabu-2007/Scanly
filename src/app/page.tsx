import { Suspense } from "react";
import { scannerDisconnected } from "../../lib/hosting";
import ScanlyAuditor from "../components/scanly-auditor";

type Props = { searchParams: Promise<{ scan?: string | string[] }> };
async function InitialReport({ searchParams }: Props) {
  const { scan } = await searchParams;
  return <ScanlyAuditor scannerUnavailable={scannerDisconnected()} initialScanId={typeof scan === "string" ? scan : undefined} />;
}
export default function Home(props: Props) {
  return <Suspense fallback={<main className="p-8" role="status">Loading Scanly…</main>}><InitialReport {...props} /></Suspense>;
}
