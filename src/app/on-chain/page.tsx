import type { Metadata } from "next";
import { OnchainWorkbench } from "@/components/onchain-workbench";

export const metadata: Metadata = {
  title: "On-chain Guard"
};

export default function OnchainPage() {
  return <OnchainWorkbench />;
}
