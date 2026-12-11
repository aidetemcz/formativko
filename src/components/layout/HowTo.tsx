import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { HowToContext } from "./howToContext";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/**
 * "Jak na to": the formative cycle in three questions and the teacher's path
 * through version 3 (zadání v3 kap. 1), each step with a link to where it
 * happens. The menu entry and every page's help open it.
 */
const CYCLE = [
  {
    title: "Kam žák směřuje",
    text: "Ke každé lekci patří jeden výukový cíl a jedno kritérium hodnocení. Žák ho dostane ve své verzi i se škálou (J, Č, T, Ú, na střední škole Eduvia), aby věděl, jak vypadá dobrý výsledek.",
  },
  {
    title: "Kde je teď",
    text: "V hodině zaznamenáváte důkazy o učení a úroveň u jednotlivých kritérií. Žáci se sami ohodnotí na propustce, papírové nebo online přes QR kód, a pošlou fotku své práce.",
  },
  {
    title: "Jak se tam dostane",
    text: "Z důkazů a úrovní vidíte cestu učení každého žáka a připravíte slovní hodnocení. Popisuje, co už žák zvládá, a naznačuje další krok. Text vždy zkontrolujete a schválíte vy.",
  },
];

const PATH: { title: string; text: string; to: string; link: string }[] = [
  {
    title: "Naplánujte lekce",
    text: "Nahrajte tematický plán nebo svou část ŠVP a řekněte, kolik lekcí chcete. Tiny navrhne cíle podle Nové taxonomie, ke každému jedno kritérium se škálou a průběh hodiny.",
    to: "/lekce/novy-plan",
    link: "Naplánovat lekce",
  },
  {
    title: "Upravte a přiřaďte třídě",
    text: "Lekce žijí v knihovně. Upravte je, uložte a přiřaďte třídě. Jednu lekci můžete učit ve více třídách.",
    to: "/lekce",
    link: "Knihovna lekcí",
  },
  {
    title: "Individualizujte",
    text: "V detailu lekce na jedno kliknutí vzniknou vlastní cíle a kritéria pro žáky, kteří potřebují větší podporu nebo vítají náročnější zadání. Schvalujete je vy.",
    to: "/lekce",
    link: "Vybrat lekci",
  },
  {
    title: "Vytiskněte",
    text: "Propustky (každý žák vlastní, s přezdívkou a QR kódem), knihu pokroku, hodnoticí arch a mapu ostrůvků na nástěnku.",
    to: "/tisk/kniha",
    link: "Kniha pokroku",
  },
  {
    title: "Zaznamenávejte v hodině",
    text: "Úrovně u kritérií, fotky, hlasové poznámky s přepisem a text. Žáci se přes QR ohodnotí a nahrají fotku své práce.",
    to: "/tridy",
    link: "Vybrat třídu",
  },
  {
    title: "Schvalte, co přišlo",
    text: "Všechno, co přečte AI nebo pošle žák, čeká ve frontě Ke schválení. Opravíte návrh a schválíte, klidně všechno najednou.",
    to: "/dukazy?tab=ke-schvaleni",
    link: "Ke schválení",
  },
  {
    title: "Sledujte cestu učení",
    text: "Profil žáka ukazuje, co rozvíjel, co už zvládá a kde se může posunout.",
    to: "/tridy",
    link: "Třídy a žáci",
  },
  {
    title: "Napište hodnocení",
    text: "Z důkazů a úrovní vznikne slovní hodnocení. Rádce ho zkontroluje podle metodiky, vy ho upravíte a schválíte.",
    to: "/hodnoceni",
    link: "Hodnocení",
  },
];

function Steps({ steps, onNavigate }: { steps: { title: string; text: string; to?: string; link?: string }[]; onNavigate: () => void }) {
  return (
    <ol className="space-y-4">
      {steps.map((step, i) => (
        <li key={step.title} className="flex gap-3">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-medium text-brand-strong">
            {i + 1}
          </span>
          <div>
            <p className="font-medium">{step.title}</p>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{step.text}</p>
            {step.to && (
              <Link to={step.to} onClick={onNavigate} className="mt-1 inline-flex items-center gap-1 text-sm font-medium hover:underline">
                {step.link}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function HowToProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"cesta" | "cyklus">("cesta");
  return (
    <HowToContext.Provider value={() => setOpen(true)}>
      {children}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Jak na to</DialogTitle>
            <DialogDescription>Cesta od tematického plánu ke slovnímu hodnocení a tři otázky, kolem kterých je postavená.</DialogDescription>
          </DialogHeader>
          <div className="flex gap-1 border-b" role="tablist">
            {(
              [
                ["cesta", "Cesta v aplikaci"],
                ["cyklus", "Formativní cyklus"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={cn(
                  "-mb-px border-b-2 px-3 py-2 text-sm",
                  tab === id ? "border-foreground font-medium" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <Steps steps={tab === "cesta" ? PATH : CYCLE} onNavigate={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </HowToContext.Provider>
  );
}
