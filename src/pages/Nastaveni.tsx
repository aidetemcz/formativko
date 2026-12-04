import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Camera, Loader2, LogOut, Trash2 } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { usePageTitle } from "@/hooks/usePageTitle";
import {
  SCHOOL_TYPE_LABELS,
  useProfile,
  useUpdateProfile,
  useUploadAvatar,
  type ProfilePatch,
  type SchoolType,
} from "@/hooks/useProfile";
import { useSubjects } from "@/hooks/useSubjects";
import { useClasses } from "@/hooks/useClasses";
import { PEDAGOGICAL_MODELS, getScale, type PedagogicalModel } from "@/constants/scales";
import { LENGTH_STEPS, TONE_STEPS, settingsFor } from "@/lib/evaluations";
import { LevelChip } from "@/components/shared/LevelChip";
import { TeacherAvatar } from "@/components/shared/TeacherAvatar";
import { cn } from "@/lib/utils";

type Draft = Required<Omit<ProfilePatch, "avatar_path">>;

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

/** One choice of a small set, as a row of buttons. */
function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
}) {
  return (
    <div>
      <p className="mb-1.5 text-sm font-medium">{label}</p>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={label}>
        {options.map(([v, text]) => (
          <Button
            key={v}
            type="button"
            size="sm"
            role="radio"
            aria-checked={value === v}
            variant={value === v ? "default" : "outline"}
            onClick={() => onChange(v)}
          >
            {text}
          </Button>
        ))}
      </div>
    </div>
  );
}

/** The teacher's profile and preferences (zadání v3 kap. 5.2). */
export default function Nastaveni() {
  usePageTitle("Profil a nastavení");
  const { profile, fullName } = useProfile();
  const update = useUpdateProfile();
  const upload = useUploadAvatar();
  const { data: subjects = [] } = useSubjects();
  const { data: classes = [] } = useClasses();
  const { signOut } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const fileInput = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<Draft | null>(null);

  useEffect(() => {
    if (!profile) return;
    const d = settingsFor("feedback", profile);
    setDraft({
      first_name: profile.first_name ?? "",
      last_name: profile.last_name ?? "",
      school: profile.school,
      school_types: profile.school_types,
      pedagogical_model: profile.pedagogical_model,
      taught_subject_ids: profile.taught_subject_ids,
      taught_class_ids: profile.taught_class_ids,
      evaluation_defaults: { tone: d.tone, length: d.length },
      evaluation_audience: profile.evaluation_audience,
      pupil_address: profile.pupil_address,
    });
  }, [profile]);

  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  const handleSignOut = async () => {
    await signOut();
    navigate("/login");
  };

  const save = async () => {
    if (!draft) return;
    try {
      await update.mutateAsync(draft);
      toast({ title: "Nastavení uloženo" });
    } catch (e) {
      toast({ title: "Nastavení se nepodařilo uložit", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };

  const pickPhoto = async (file: File | null) => {
    try {
      await upload.mutateAsync(file);
    } catch (e) {
      toast({ title: "Fotku se nepodařilo uložit", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };

  const model = PEDAGOGICAL_MODELS.find((m) => m.code === draft?.pedagogical_model) ?? PEDAGOGICAL_MODELS[0];
  const scale = getScale(model.scale);
  const sliders = [
    { key: "tone" as const, steps: TONE_STEPS, left: "Profesionální", right: "Přátelská" },
    { key: "length" as const, steps: LENGTH_STEPS, left: "Stručná", right: "Podrobná" },
  ];

  return (
    <AppLayout>
      <div className="mx-auto max-w-2xl pb-12">
        <PageHeader
          title="Profil a nastavení"
          actions={
            <Button variant="outline" onClick={handleSignOut}>
              <LogOut />
              Odhlásit se
            </Button>
          }
        />

        {!draft ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Načítám…
          </p>
        ) : (
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Učitel</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center gap-4">
                  <TeacherAvatar name={fullName} path={profile?.avatar_path} className="h-16 w-16 text-lg" />
                  <div className="flex flex-wrap gap-2">
                    <input
                      ref={fileInput}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      aria-label="Fotka učitele"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) pickPhoto(f);
                        e.target.value = "";
                      }}
                    />
                    <Button type="button" variant="outline" size="sm" disabled={upload.isPending} onClick={() => fileInput.current?.click()}>
                      {upload.isPending ? <Loader2 className="animate-spin" /> : <Camera />}
                      {profile?.avatar_path ? "Změnit fotku" : "Nahrát fotku"}
                    </Button>
                    {profile?.avatar_path && (
                      <Button type="button" variant="ghost" size="sm" disabled={upload.isPending} onClick={() => pickPhoto(null)}>
                        <Trash2 />
                        Odebrat
                      </Button>
                    )}
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="first-name">Jméno</Label>
                    <Input id="first-name" className="mt-1.5" value={draft.first_name} onChange={(e) => set({ first_name: e.target.value })} />
                  </div>
                  <div>
                    <Label htmlFor="last-name">Příjmení</Label>
                    <Input id="last-name" className="mt-1.5" value={draft.last_name} onChange={(e) => set({ last_name: e.target.value })} />
                  </div>
                </div>
                <div>
                  <Label htmlFor="school">Škola</Label>
                  <Input id="school" className="mt-1.5" value={draft.school} onChange={(e) => set({ school: e.target.value })} />
                </div>
                <div>
                  <p className="mb-1.5 text-sm font-medium">Typ školy</p>
                  <div className="flex flex-wrap gap-4">
                    {(Object.keys(SCHOOL_TYPE_LABELS) as SchoolType[]).map((t) => (
                      <label key={t} className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={draft.school_types.includes(t)}
                          onCheckedChange={() => set({ school_types: toggle(draft.school_types, t) })}
                        />
                        {SCHOOL_TYPE_LABELS[t]}
                      </label>
                    ))}
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">{profile?.email}</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Pedagogický model</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Pedagogický model">
                  {PEDAGOGICAL_MODELS.map((m) => (
                    <button
                      key={m.code}
                      type="button"
                      role="radio"
                      aria-checked={draft.pedagogical_model === m.code}
                      onClick={() => set({ pedagogical_model: m.code as PedagogicalModel })}
                      className={cn(
                        "rounded-xl border bg-card p-3 text-left transition-colors",
                        draft.pedagogical_model === m.code ? "border-primary ring-1 ring-primary" : "hover:bg-accent/50",
                      )}
                    >
                      <span className="block font-medium">{m.label}</span>
                      <span className="block text-sm text-muted-foreground">{m.hint}</span>
                    </button>
                  ))}
                </div>
                <ul className="space-y-2.5">
                  {scale.levels.map((l) => (
                    <li key={l.code} className="flex items-start gap-3 text-sm">
                      <LevelChip level={l.code} scale={scale.code} className="min-w-8" />
                      <span>
                        <span className="font-medium">{l.label}</span>
                        <span className="text-muted-foreground"> · „{l.pupil}“</span>
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-muted-foreground">
                  Škálu dostane každé nové kritérium. Lekce, které už kritéria mají, si svou škálu nechají.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Co učím</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-sm text-muted-foreground">Předvyplní se v generátoru lekcí.</p>
                {[
                  { title: "Předměty", items: subjects, key: "taught_subject_ids" as const, empty: "Zatím nemáte žádné předměty." },
                  { title: "Třídy", items: classes, key: "taught_class_ids" as const, empty: "Zatím nemáte žádné třídy." },
                ].map((group) => (
                  <div key={group.key}>
                    <p className="mb-1.5 text-sm font-medium">{group.title}</p>
                    {group.items.length === 0 ? (
                      <p className="text-sm text-muted-foreground">{group.empty}</p>
                    ) : (
                      <div className="flex flex-wrap gap-x-4 gap-y-2">
                        {group.items.map((item: { id: string; name: string }) => (
                          <label key={item.id} className="flex items-center gap-2 text-sm">
                            <Checkbox
                              checked={draft[group.key].includes(item.id)}
                              onCheckedChange={() => set({ [group.key]: toggle(draft[group.key], item.id) })}
                            />
                            {item.name}
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Slovní hodnocení a materiály</CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                <p className="text-sm text-muted-foreground">Výchozí nastavení; u každého hodnocení ho můžete změnit.</p>
                {sliders.map((s) => (
                  <div key={s.key}>
                    <div className="mb-2 flex justify-between text-xs text-muted-foreground">
                      <span>{s.left}</span>
                      <span>{s.right}</span>
                    </div>
                    <Slider
                      aria-label={`${s.left} až ${s.right}`}
                      min={0}
                      max={s.steps.length - 1}
                      step={1}
                      value={[Math.max(0, (s.steps as readonly string[]).indexOf(draft.evaluation_defaults[s.key] ?? ""))]}
                      onValueChange={([v]) => set({ evaluation_defaults: { ...draft.evaluation_defaults, [s.key]: s.steps[v] } })}
                    />
                  </div>
                ))}
                <Choice
                  label="Komu je text určen"
                  value={draft.evaluation_audience}
                  options={[
                    ["zak", "Žákovi"],
                    ["rodice", "Rodičům"],
                  ]}
                  onChange={(v) => set({ evaluation_audience: v })}
                />
                <Choice
                  label="Oslovení žáků v materiálech"
                  value={draft.pupil_address}
                  options={[
                    ["ty", "Tykání"],
                    ["vy", "Vykání"],
                  ]}
                  onChange={(v) => set({ pupil_address: v })}
                />
              </CardContent>
            </Card>

            <div className="flex justify-end">
              <Button onClick={save} disabled={update.isPending}>
                {update.isPending && <Loader2 className="animate-spin" />}
                Uložit nastavení
              </Button>
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
