"use client";

import React, { useEffect, useState } from "react";
import { Volume2 } from "lucide-react";
import { fetchProtectedFileBlobUrl } from "@/lib/api";

interface ProtectedAttachmentProps {
  storedName: string | null;
  mime: string | null;
}

/**
 * Fetches user-isolated attachments using `Authorization: Bearer <token>`
 * and renders them via ephemeral in-memory Blob URLs so raw URLs cannot be accessed by others.
 */
export default function ProtectedAttachment({
  storedName,
  mime,
}: ProtectedAttachmentProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!storedName || !mime) return;
    let active = true;
    let createdUrl: string | null = null;

    fetchProtectedFileBlobUrl(storedName)
      .then((url) => {
        if (!active) {
          URL.revokeObjectURL(url);
          return;
        }
        createdUrl = url;
        setBlobUrl(url);
      })
      .catch(() => {
        setBlobUrl(null);
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [storedName, mime]);

  if (!storedName || !mime || !blobUrl) return null;

  if (mime.startsWith("image/")) {
    return (
      <div className="pt-1">
        <img
          src={blobUrl}
          alt="添付した写真メモ"
          className="max-h-52 rounded-2xl border border-slate-200"
        />
      </div>
    );
  }

  if (mime.startsWith("audio/")) {
    return (
      <div className="pt-1 space-y-1.5">
        <div className="text-xs font-medium text-[#2A6F68] flex items-center gap-1.5">
          <Volume2 className="w-3.5 h-3.5" />
          残した音声メモ
        </div>
        <audio controls preload="metadata" src={blobUrl} className="w-full h-9" />
      </div>
    );
  }

  if (mime === "application/pdf") {
    return (
      <div className="pt-1">
        <a
          href={blobUrl}
          target="_blank"
          rel="noreferrer"
          className="text-xs font-bold text-[#2A6F68] underline"
        >
          添付PDFを開く
        </a>
      </div>
    );
  }

  return null;
}
