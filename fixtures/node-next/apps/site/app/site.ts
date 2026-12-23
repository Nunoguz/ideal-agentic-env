import type { Metadata } from "next";

export const ORIGIN = "https://habitly.example";

export function pageMetadata(path: string, title: string, description: string): Metadata {
  return { title, description, alternates: { canonical: `${ORIGIN}${path}` }, openGraph: { title, description, url: `${ORIGIN}${path}`, images: [`${ORIGIN}/share.svg`] } };
}
