"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCheck, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function NotificationControls() {
  const [pending, setPending] = useState(false);
  const router = useRouter();
  async function markAll() {
    setPending(true);
    const response = await fetch("/api/notifications/read", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ all: true }) });
    setPending(false);
    if (!response.ok) { toast.error("Notifikasi belum dapat diperbarui."); return; }
    toast.success("Semua notifikasi ditandai sudah dibaca."); router.refresh();
  }
  return <div className="mb-3 flex justify-end"><Button variant="outline" size="sm" onClick={markAll} disabled={pending}>{pending ? <Loader2 size={15} className="animate-spin" /> : <CheckCheck size={15} />}Tandai semua dibaca</Button></div>;
}
