import { useState } from "react";
import { FileUp, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useAddPupilsToClass } from "@/hooks/useClassOverview";
import { useClassStudents, useLinkPupilsToClass } from "@/hooks/useClasses";
import { useStudents } from "@/hooks/useStudents";
import { Checkbox } from "@/components/ui/checkbox";
import { fold } from "@/lib/classList";
import { isTextFile, parseNamesFromText, processFileWithAI } from "@/utils/nameParser";

interface Name {
  first: string;
  last: string;
}

/**
 * Add pupils to a class: pupils the teacher already has (ticked at once, from
 * other classes), or new ones from a list — pasted names, or a photo / PDF of
 * the class register read by the AI (extract-names). The teacher checks the
 * names before anything is saved.
 */
export function ImportPupilsDialog({
  classId,
  open,
  onOpenChange,
}: {
  classId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { toast } = useToast();
  const add = useAddPupilsToClass();
  const [text, setText] = useState("");
  const [names, setNames] = useState<Name[] | null>(null);
  const [reading, setReading] = useState(false);
  const { data: everyone = [] } = useStudents();
  const { data: inClass = [] } = useClassStudents(classId);
  const link = useLinkPupilsToClass();
  const [picked, setPicked] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const inClassIds = new Set((inClass as { id: string }[]).map((p) => p.id));
  const others = everyone
    .filter((p) => !inClassIds.has(p.id))
    .filter((p) => !search.trim() || fold(`${p.first_name} ${p.last_name}`).includes(fold(search.trim())))
    .sort((a, b) => a.last_name.localeCompare(b.last_name, "cs"));
  const hasOthers = everyone.some((p) => !inClassIds.has(p.id));

  const linkPicked = async () => {
    try {
      const count = await link.mutateAsync({ classId, studentIds: picked });
      toast({ title: `Do třídy přibylo ${count} ${count === 1 ? "žák" : count < 5 ? "žáci" : "žáků"}` });
      setPicked([]);
      close(false);
    } catch (e) {
      toast({ title: "Žáky se nepodařilo přidat", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };

  const close = (o: boolean) => {
    if (!o) {
      setNames(null);
      setText("");
    }
    onOpenChange(o);
  };

  const readFile = async (file: File) => {
    setReading(true);
    try {
      const found = isTextFile(file) ? parseNamesFromText(await file.text()) : await processFileWithAI(file);
      if (found.length === 0) throw new Error("V souboru se nepodařilo najít žádná jména.");
      setNames(found);
    } catch (e) {
      toast({ title: "Soubor se nepodařilo přečíst", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    } finally {
      setReading(false);
    }
  };

  const valid = (names ?? []).filter((n) => n.first.trim());

  const save = async () => {
    try {
      const count = await add.mutateAsync({
        classId,
        pupils: valid.map((n) => ({ first: n.first.trim(), last: n.last.trim() })),
      });
      toast({ title: `Přidáno ${count} žáků`, description: "Každý dostal přezdívku, pod kterou ho uvidí AI." });
      close(false);
    } catch (e) {
      toast({ title: "Žáky se nepodařilo přidat", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Přidat žáky</DialogTitle>
          <DialogDescription>
            Vyberte žáky, které už v aplikaci máte, nebo vložte seznam jmen či nahrajte fotku nebo PDF třídní listiny.
          </DialogDescription>
        </DialogHeader>

        {!names ? (
          <Tabs defaultValue={hasOthers ? "existing" : "text"}>
            <TabsList>
              {hasOthers && <TabsTrigger value="existing">Vaši žáci</TabsTrigger>}
              <TabsTrigger value="text">Vložit seznam</TabsTrigger>
              <TabsTrigger value="file">Nahrát soubor</TabsTrigger>
            </TabsList>
            {hasOthers && (
              <TabsContent value="existing" className="space-y-3">
                <Input aria-label="Hledat žáka" placeholder="Hledat žáka…" value={search} onChange={(e) => setSearch(e.target.value)} />
                <ul className="max-h-72 space-y-1 overflow-y-auto">
                  {others.map((p) => (
                    <li key={p.id}>
                      <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-accent">
                        <Checkbox
                          checked={picked.includes(p.id)}
                          onCheckedChange={(v) => setPicked((prev) => (v ? [...prev, p.id] : prev.filter((x) => x !== p.id)))}
                        />
                        {p.first_name} {p.last_name}
                      </label>
                    </li>
                  ))}
                  {others.length === 0 && <li className="px-2 text-sm text-muted-foreground">Nikoho takového nemáte.</li>}
                </ul>
                <div className="flex flex-wrap items-center gap-2">
                  <Button onClick={linkPicked} disabled={picked.length === 0 || link.isPending}>
                    {link.isPending && <Loader2 className="animate-spin" />}
                    Přidat vybrané ({picked.length})
                  </Button>
                  {others.length > 0 && (
                    <Button variant="ghost" onClick={() => setPicked(Array.from(new Set([...picked, ...others.map((p) => p.id)])))}>
                      Vybrat všechny
                    </Button>
                  )}
                </div>
              </TabsContent>
            )}
            <TabsContent value="text" className="space-y-3">
              <Textarea
                aria-label="Seznam jmen"
                className="min-h-[180px]"
                placeholder={"Adam Bílý\nEva Černá\n…"}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              <Button onClick={() => setNames(parseNamesFromText(text))} disabled={!text.trim()}>
                Pokračovat
              </Button>
            </TabsContent>
            <TabsContent value="file">
              <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground hover:border-input">
                {reading ? <Loader2 className="h-6 w-6 animate-spin" /> : <FileUp className="h-6 w-6" />}
                {reading ? "Čtu jména…" : "Fotka, PDF nebo textový soubor"}
                <input
                  type="file"
                  accept="image/*,application/pdf,.txt,.csv"
                  className="sr-only"
                  disabled={reading}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) readFile(f);
                    e.target.value = "";
                  }}
                />
              </label>
            </TabsContent>
          </Tabs>
        ) : (
          <div className="space-y-1.5">
            <p className="text-sm text-muted-foreground">Zkontrolujte jména ({valid.length}).</p>
            {names.map((n, i) => (
              <div key={i} className="flex items-center gap-2">
                <Input
                  aria-label="Jméno"
                  className="h-8"
                  value={n.first}
                  onChange={(e) => setNames(names.map((x, j) => (j === i ? { ...x, first: e.target.value } : x)))}
                />
                <Input
                  aria-label="Příjmení"
                  className="h-8"
                  value={n.last}
                  onChange={(e) => setNames(names.map((x, j) => (j === i ? { ...x, last: e.target.value } : x)))}
                />
                <Button variant="ghost" size="icon" title="Odebrat" onClick={() => setNames(names.filter((_, j) => j !== i))}>
                  <Trash2 />
                </Button>
              </div>
            ))}
          </div>
        )}

        {names && (
          <DialogFooter>
            <Button variant="ghost" onClick={() => setNames(null)}>
              Zpět
            </Button>
            <Button onClick={save} disabled={valid.length === 0 || add.isPending}>
              {add.isPending && <Loader2 className="animate-spin" />}
              Přidat {valid.length} {valid.length === 1 ? "žáka" : "žáků"}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
