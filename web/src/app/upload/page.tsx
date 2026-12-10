import type { Metadata } from "next";
import Link from "next/link";

import { Upload } from "@/components/upload";

export const metadata: Metadata = { title: "Upload a scan to Scandrop" };

export default function UploadPage() {
  return (
    <div className="paper min-h-dvh px-4 py-16 md:py-24">
      <main className="mx-auto max-w-[36rem] space-y-6 rounded-xl border bg-card p-6 md:p-10">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" className="h-6 w-6" />
          Scandrop
        </Link>
        <div className="space-y-3">
          <h1 className="text-3xl font-medium leading-tight tracking-[-0.03em]">Upload a scan</h1>
          <p className="leading-relaxed text-muted-foreground">
            Choose a .glb file under 100 MB. It&apos;s deleted as soon as it&apos;s measured. The room&apos;s outline and furniture sizes are kept for up to 7 days, and anyone with the link can see them.
          </p>
        </div>
        <Upload />
      </main>
    </div>
  );
}
