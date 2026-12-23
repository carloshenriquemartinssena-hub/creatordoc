import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { qk } from "@/app/queries";
import { useApp } from "@/app/session-context";
import { Button, IconButton } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { errorMessage, toast } from "@/components/ui/Toast";
import { zonedDate } from "@/lib/zoned";
import { isAndroidApp, isDesktop, native } from "@/services/native";
import { getProfile } from "@/services/repos/profile";
import { defaultRecapMonth, monthOf, monthRecap, previousMonth } from "@/services/repos/recap";
import { drawRecap, monthTitle } from "./recapCard";

function nextMonth(m: string): string {
  const [y, mo] = m.split("-").map(Number);
  return mo === 12 ? `${y! + 1}-01` : `${y}-${String(mo! + 1).padStart(2, "0")}`;
}

function base64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** "Meu mês no IMUNIXX": the card, a month switch and Save. */
export function RecapDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { session } = useApp();
  const today = zonedDate(session.now(), session.tz());
  const [month, setMonth] = useState(() => defaultRecapMonth(today));
  const canvas = useRef<HTMLCanvasElement>(null);
  const [url, setUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const profile = useQuery({ queryKey: qk.profile, queryFn: () => getProfile(session), enabled: open });
  const recap = useQuery({ queryKey: ["recap", month], queryFn: () => monthRecap(session, month), enabled: open });

  useEffect(() => {
    if (!open || !recap.data || !profile.data || !canvas.current) return;
    let alive = true;
    void drawRecap(canvas.current, recap.data, profile.data).then(() => {
      if (alive && canvas.current) setUrl(canvas.current.toDataURL("image/png"));
    });
    return () => {
      alive = false;
    };
  }, [open, recap.data, profile.data]);

  async function save() {
    if (!canvas.current) return;
    setSaving(true);
    try {
      const blob = await new Promise<Blob>((res, rej) => canvas.current!.toBlob((b) => (b ? res(b) : rej(new Error("Falha ao gerar a imagem."))), "image/png"));
      const name = `meu-mes-imunixx-${month}.png`;
      if (isDesktop) {
        const dir = isAndroidApp ? null : await native.pickFolder();
        if (!isAndroidApp && !dir) return;
        const where = await native.exportImages(dir, "IMUNIXX", [{ name, data: base64(await blob.arrayBuffer()) }]);
        toast.ok(isAndroidApp ? "Cartão salvo na galeria. É só postar nos stories!" : `Cartão salvo em ${where}`);
      } else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
        toast.ok("Cartão baixado. É só postar nos stories!");
      }
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  const current = monthOf(today);
  return (
    <Dialog open={open} onClose={onClose} title="Meu mês no IMUNIXX" description="Um cartão no tamanho dos stories, com os seus números reais do mês." width={460}>
      <div className="flex items-center justify-center gap-2">
        <IconButton label="Mês anterior" onClick={() => setMonth(previousMonth(month))}>
          <ChevronLeft size={16} />
        </IconButton>
        <span className="w-[160px] text-center text-sm font-medium">{monthTitle(month)}</span>
        <IconButton label="Próximo mês" onClick={() => setMonth(nextMonth(month))} disabled={month >= current}>
          <ChevronRight size={16} />
        </IconButton>
      </div>
      <canvas ref={canvas} className="hidden" />
      <div className="mx-auto mt-3 aspect-[9/16] w-full max-w-[300px] overflow-hidden rounded-[18px] bg-raised shadow-float">
        {url && <img src={url} alt={`Cartão do mês de ${monthTitle(month)}`} className="size-full" />}
      </div>
      {profile.data && !profile.data.avatar && (
        <p className="mt-3 text-center text-xs text-ink-faint">Dica: coloque a sua foto em Configurações → Perfil do criador para ela aparecer no cartão.</p>
      )}
      <div className="mt-4 flex justify-end">
        <Button variant="primary" onClick={() => void save()} disabled={saving || !url}>
          <Download size={14} /> {saving ? "Salvando…" : "Salvar imagem"}
        </Button>
      </div>
    </Dialog>
  );
}
