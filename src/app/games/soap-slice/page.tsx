import type { Metadata } from "next";
import { getGameBySlug } from "@/games-registry";
import { SoapSliceGame } from "./SoapSliceGame";

const meta = getGameBySlug("soap-slice");

export const metadata: Metadata = {
  title: `${meta?.title ?? "Soap Slice"} | ai-game`,
  description: meta?.description,
};

export default function SoapSlicePage() {
  return <SoapSliceGame />;
}
