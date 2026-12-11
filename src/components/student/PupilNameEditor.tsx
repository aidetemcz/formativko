import { useState } from "react";
import { Check, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { getStudentDisplayName, isDuplicateNickname, useUpdateStudent, type Student } from "@/hooks/useStudents";

const TITLE = "text-3xl font-light md:text-[2.125rem] md:leading-tight";

/** The pupil's name as the page title; a click turns it into first and last name fields. */
export function PupilNameEditor({ student }: { student: Student }) {
  const update = useUpdateStudent();
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");

  const open = () => {
    setFirst(student.first_name);
    setLast(student.last_name);
    setEditing(true);
  };
  const save = async () => {
    if (!first.trim() || !last.trim()) return;
    try {
      await update.mutateAsync({ id: student.id, first_name: first.trim(), last_name: last.trim() });
      setEditing(false);
    } catch (e) {
      toast({ title: "Jméno se nepodařilo uložit", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") save();
    if (e.key === "Escape") setEditing(false);
  };

  if (!editing) {
    return (
      <h1 className={TITLE}>
        <button type="button" onClick={open} title="Upravit jméno a příjmení" className="rounded-md text-left hover:text-primary">
          {getStudentDisplayName(student)}
        </button>
      </h1>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input aria-label="Jméno" autoFocus className="w-44" value={first} onChange={(e) => setFirst(e.target.value)} onKeyDown={keys} />
      <Input aria-label="Příjmení" className="w-44" value={last} onChange={(e) => setLast(e.target.value)} onKeyDown={keys} />
      <Button size="icon" aria-label="Uložit jméno" onClick={save} disabled={!first.trim() || !last.trim() || update.isPending}>
        {update.isPending ? <Loader2 className="animate-spin" /> : <Check />}
      </Button>
      <Button size="icon" variant="ghost" aria-label="Zrušit" onClick={() => setEditing(false)}>
        <X />
      </Button>
    </div>
  );
}

/** The nickname line; a click on the nickname edits it (empty = the app makes up a new one). */
export function PupilNicknameEditor({ student }: { student: Student }) {
  const update = useUpdateStudent();
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");

  const save = async () => {
    try {
      // Left empty, the database generates a fresh nickname.
      await update.mutateAsync({ id: student.id, nickname: value.trim() });
      setEditing(false);
    } catch (e) {
      toast({
        title: "Přezdívku se nepodařilo uložit",
        description: isDuplicateNickname(e) ? "Tuto přezdívku už má jiný žák. Zvolte prosím jinou." : undefined,
        variant: "destructive",
      });
    }
  };

  return (
    <div className="text-sm text-muted-foreground">
      {editing ? (
        <span className="flex flex-wrap items-center gap-2">
          Přezdívka:
          <Input
            aria-label="Přezdívka"
            autoFocus
            className="h-8 w-56"
            placeholder="Prázdné = vymyslet novou"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") save();
              if (e.key === "Escape") setEditing(false);
            }}
          />
          <Button size="sm" onClick={save} disabled={update.isPending}>
            Uložit
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
            Zrušit
          </Button>
        </span>
      ) : (
        <>
          Přezdívka:{" "}
          <button
            type="button"
            title="Upravit přezdívku"
            className="font-medium text-foreground hover:text-primary"
            onClick={() => {
              setValue(student.nickname ?? "");
              setEditing(true);
            }}
          >
            {student.nickname || "doplnit"}
          </button>
        </>
      )}
      <span> · Pod přezdívkou žáka vidí AI. Jméno nikdy neopouští aplikaci.</span>
    </div>
  );
}
