import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { GRADE_GROUPS } from "@/constants/schoolYear";

/**
 * The class's grade (teacher's decision 18. 12. 2026): ZŠ 1.–9. třída,
 * víceleté gymnázium prima–oktáva, SŠ 1.–4. ročník. Tiny reads it for the
 * RVP stage and the pupils' age.
 */
export function GradeSelect({
  id,
  value,
  onChange,
  invalid,
}: {
  id?: string;
  value: string;
  onChange: (code: string) => void;
  /** Show the field as missing (the teacher tried to save without it). */
  invalid?: boolean;
}) {
  return (
    <Select value={value || undefined} onValueChange={onChange}>
      <SelectTrigger id={id} className={invalid ? "w-full max-w-xs border-destructive" : "w-full max-w-xs"} aria-invalid={invalid || undefined}>
        <SelectValue placeholder="Vyberte ročník" />
      </SelectTrigger>
      <SelectContent>
        {GRADE_GROUPS.map((g) => (
          <SelectGroup key={g.label}>
            <SelectLabel>{g.label}</SelectLabel>
            {g.grades.map((x) => (
              <SelectItem key={x.code} value={x.code}>
                {x.label}
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}
