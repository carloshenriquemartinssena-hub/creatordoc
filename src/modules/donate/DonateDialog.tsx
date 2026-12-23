import { useQuery } from "@tanstack/react-query";
import { Check, Copy, Heart } from "lucide-react";
import { useState } from "react";
import { openDialog } from "@/app/actions";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/Toast";
import { donationPix } from "@/services/donation";

const useDonation = () => useQuery({ queryKey: ["donation"], queryFn: donationPix, staleTime: Infinity });

/** "Apoie o IMUNIXX" in the sidebar; hidden when this build has no Pix code. */
export function DonateButton() {
  const { data } = useDonation();
  if (!data) return null;
  return (
    <button
      type="button"
      onClick={() => openDialog("donate")}
      className="flex h-[30px] w-full items-center gap-2 rounded-ctl px-2 text-left text-[13px] text-ink-muted transition-colors hover:bg-hover hover:text-ink"
    >
      <Heart size={15} className="text-tally" aria-hidden />
      Apoie o IMUNIXX
    </button>
  );
}

/** The QR code to scan in the bank app, and the whole code to copy. */
export function DonateDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data } = useDonation();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.code);
      setCopied(true);
      toast.ok("Código Pix copiado. Cole no app do seu banco, em Pix copia e cola.");
    } catch {
      toast.error("Não deu para copiar. Selecione o código e copie à mão.");
    }
  };
  return (
    <Dialog
      open={open && !!data}
      onClose={() => {
        setCopied(false);
        onClose();
      }}
      title="Apoie o IMUNIXX"
      description="Gostou do IMUNIXX? Uma doação de qualquer valor ajuda a manter o app sem mensalidade e com novidades. O valor vai direto para o criador do app, pelo Pix."
      width={420}
    >
      {data && (
        <div className="grid justify-items-center gap-4">
          <div
            className="size-[220px] overflow-hidden rounded-md bg-white p-1 [&>svg]:h-full [&>svg]:w-full"
            role="img"
            aria-label="QR Code Pix para doação"
            // The SVG comes from the app's own core (qrcode crate), never from the network.
            dangerouslySetInnerHTML={{ __html: data.qrSvg.replace(/^<\?xml[^>]*>/, "") }}
          />
          <p className="text-center text-[13px] text-ink-muted">Abra o app do seu banco, escolha Pix e leia o QR Code, ou copie o código abaixo.</p>
          <textarea
            readOnly
            value={data.code}
            aria-label="Código Pix copia e cola"
            onFocus={(e) => e.currentTarget.select()}
            className="h-[72px] w-full resize-none rounded-md border border-line bg-canvas px-2 py-1.5 font-mono text-[11.5px] break-all text-ink-muted"
          />
          <Button data-autofocus variant="primary" icon={copied ? <Check size={14} /> : <Copy size={14} />} onClick={() => void copy()}>
            {copied ? "Código copiado" : "Copiar código Pix"}
          </Button>
        </div>
      )}
    </Dialog>
  );
}
