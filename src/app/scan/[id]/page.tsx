import { scannerDisconnected } from "../../../../lib/hosting";
import ScanlyAuditor from "@/components/scanly-auditor";

export const instant = false;

export default async function SavedScanPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return <ScanlyAuditor scannerUnavailable={scannerDisconnected()} initialScanId={id} />;
}
