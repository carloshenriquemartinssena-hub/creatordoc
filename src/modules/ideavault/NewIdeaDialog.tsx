import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { qk, useInvalidate } from "@/app/queries";
import { navigate, useRoute } from "@/app/router";
import { useSession } from "@/app/session-context";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { AutoTextarea, Input, Label, inputClass } from "@/components/ui/Field";
import { Kbd, MOD } from "@/components/ui/Kbd";
import { TagInput } from "@/components/ui/TagInput";
import { errorMessage, toast } from "@/components/ui/Toast";
import { createIdea, listCategories, listTags } from "@/services/repos/ideas";
import { cn } from "@/lib/cn";

export function NewIdeaDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const session = useSession();
  const invalidate = useInvalidate();
  const route = useRoute();
  const titleRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const { data: categories = [] } = useQuery({
    queryKey: [...qk.ideas, "categories"],
    queryFn: () => listCategories(session),
    enabled: open,
  });
  const { data: allTags = [] } = useQuery({
    queryKey: [...qk.ideas, "tags"],
    queryFn: () => listTags(session),
    enabled: open,
  });

  useEffect(() => {
    if (open) {
      setTitle("");
      setDescription("");
      setCategory("");
      setTags([]);
      setError(null);
    }
  }, [open]);

  async function submit() {
    if (!title.trim()) {
      setError("Dê um título à ideia.");
      titleRef.current?.focus();
      return;
    }
    setSaving(true);
    try {
      const id = await createIdea(session, { title, description, category, tags });
      await invalidate("ideas", "activities", "stats");
      toast.ok("Ideia criada");
      onClose();
      if (route.module === "ideavault") navigate({ module: "ideavault", item: id });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Nova ideia"
      width={540}
      footer={
        <>
          <span className="mr-auto flex items-center gap-1.5 text-xs text-ink-faint max-md:hidden">
            <Kbd>{MOD}</Kbd>
            <Kbd>Enter</Kbd> para criar
          </span>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={submit} disabled={saving}>
            Criar ideia
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void submit();
          }
        }}
        className="space-y-4"
      >
        <div>
          <input
            ref={titleRef}
            data-autofocus
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setError(null);
            }}
            aria-label="Título da ideia"
            aria-invalid={!!error}
            placeholder="Sobre o que é a ideia?"
            className="w-full bg-transparent text-[18px] font-semibold text-ink outline-none placeholder:font-normal placeholder:text-ink-faint"
          />
          {error && (
            <p role="alert" className="mt-1.5 text-xs text-danger">
              {error}
            </p>
          )}
        </div>
        <AutoTextarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Descreva o ângulo, o gancho ou o formato (opcional)"
          minRows={3}
          aria-label="Descrição"
        />
        <div className="grid grid-cols-2 gap-3 border-t border-line pt-4">
          <div>
            <Label htmlFor="new-idea-category">Categoria</Label>
            <Input
              id="new-idea-category"
              list="new-idea-categories"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Ex.: Tutorial, Review, Vlog"
            />
            <datalist id="new-idea-categories">
              {categories.map((c) => (
                <option key={c.name} value={c.name} />
              ))}
            </datalist>
          </div>
          <div>
            <Label>Tags</Label>
            <TagInput
              value={tags}
              onChange={setTags}
              suggestions={allTags.map((t) => t.name)}
              className={cn(inputClass, "h-auto min-h-[30px] py-1")}
            />
          </div>
        </div>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
