"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { updateProductSettingAction } from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { ProductSettings } from "@/lib/settings/product-settings";

function useSave() {
  const [pending, start] = useTransition();
  const router = useRouter();
  const save = (input: unknown, after?: () => void) =>
    start(async () => {
      const result = await updateProductSettingAction(input);
      if (result.ok) {
        toast.success(result.message);
        after?.();
        router.refresh();
      } else toast.error(result.error);
    });
  return { pending, save };
}

function Toggle({
  id,
  label,
  help,
  checked,
  settingKey,
}: {
  id: string;
  label: string;
  help: string;
  checked: boolean;
  settingKey: "signups_open" | "ai_paused" | "push_paused";
}) {
  const { pending, save } = useSave();
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <Label htmlFor={id} className="block font-normal">
        <span className="block font-medium">{label}</span>
        <span className="mt-0.5 block text-[13px] text-muted-foreground">{help}</span>
      </Label>
      <div className="flex items-center gap-2">
        {pending && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden />}
        <Switch id={id} checked={checked} disabled={pending} onCheckedChange={(value) => save({ key: settingKey, value })} />
      </div>
    </div>
  );
}

export function SettingsSwitches({ settings }: { settings: ProductSettings }) {
  return (
    <div className="divide-y">
      <Toggle
        id="set-signups"
        settingKey="signups_open"
        checked={settings.signupsOpen}
        label="New sign-ups open"
        help="When off, FinSight's sign-up form refuses new accounts with a short explanation; existing accounts still sign in. To block sign-ups completely, also turn off new sign-ups in Supabase → Authentication."
      />
      <Toggle
        id="set-ai"
        settingKey="ai_paused"
        checked={settings.aiPaused}
        label="Pause the AI analyst"
        help="Stops every AI request at once, whatever the server's AI setting. Nothing is billed while paused."
      />
      <Toggle
        id="set-push"
        settingKey="push_paused"
        checked={settings.pushPaused}
        label="Pause phone notifications"
        help="Reminders still reach the in-app inbox; nothing is pushed to phones while paused."
      />
    </div>
  );
}

export function BannerForm({ banner }: { banner: ProductSettings["announcementBanner"] }) {
  const [enabled, setEnabled] = useState(banner.enabled);
  const [message, setMessage] = useState(banner.message);
  const [tone, setTone] = useState(banner.tone);
  const { pending, save } = useSave();

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (enabled && !message.trim()) {
          toast.error("Write the banner text first, or switch the banner off.");
          return;
        }
        save({ key: "announcement_banner", value: { enabled, message: message.trim(), tone } });
      }}
    >
      <div className="flex items-center justify-between gap-4">
        <Label htmlFor="banner-on" className="font-medium">
          Show a banner at the top of the app
        </Label>
        <Switch id="banner-on" checked={enabled} onCheckedChange={setEnabled} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="banner-text">Banner text</Label>
        <Textarea
          id="banner-text"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={280}
          rows={2}
          placeholder="For example: Planned maintenance on Sunday 10:00–10:30."
        />
        <p className="text-xs text-muted-foreground">{message.length}/280</p>
      </div>
      <fieldset className="flex gap-4 text-sm">
        <legend className="mb-1.5 text-sm font-medium">Style</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="banner-tone" checked={tone === "info"} onChange={() => setTone("info")} />
          Information
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="banner-tone" checked={tone === "warning"} onChange={() => setTone("warning")} />
          Warning
        </label>
      </fieldset>
      <Button type="submit" disabled={pending}>
        {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
        Save banner
      </Button>
    </form>
  );
}
