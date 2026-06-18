import type { Metadata } from "next";
import { MarketScanner } from "@/components/market-scanner";

export const metadata: Metadata = {
  title: "Scanner"
};

export default function ScannerPage() {
  return <MarketScanner />;
}
