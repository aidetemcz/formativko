import { Book, Camera, FileText, GraduationCap, HelpCircle, Lightbulb, PanelLeftClose, PanelLeftOpen, Settings } from "lucide-react";
import { usePendingCount } from "@/hooks/usePendingItems";
import { TinyLogo } from "@/components/shared/TinyLogo";
// The advisor creature without its glow and fireflies, cropped to its body.
import advisorImage from "@/assets/poradce.svg";
import { SidebarConversations } from "./SidebarConversations";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { NavLink } from "@/components/NavLink";
import { TeacherAvatar } from "@/components/shared/TeacherAvatar";
import { useProfile } from "@/hooks/useProfile";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { useOpenHowTo } from "./howToContext";

interface NavItem {
  title: string;
  url: string;
  icon: React.ComponentType<{ className?: string }>;
}

/**
 * The menu of the new version (zadání kap. 4.1). The welcome page with
 * TinyBuddy is reached through the logo and the chat icon at the top right,
 * not through a menu entry.
 */
const NAV_SECTIONS: { label: string; items: NavItem[] }[] = [
  {
    label: "Vaše výuka",
    items: [
      // v3 kap. 5.3: the lesson library replaces Předměty; plans stay reachable from it.
      { title: "Lekce", url: "/lekce", icon: Book },
      { title: "Třídy", url: "/tridy", icon: GraduationCap },
    ],
  },
  {
    label: "Hodnocení",
    items: [
      { title: "Důkazy o učení", url: "/dukazy", icon: Camera },
      { title: "Nápady", url: "/napady", icon: Lightbulb },
      { title: "Hodnocení", url: "/hodnoceni", icon: FileText },
    ],
  },
];

/** Each part of the menu is its own card on the page background. */
const BOX = "rounded-2xl bg-sidebar";

const LABEL = "px-4 text-xs font-semibold uppercase tracking-wider text-subtle";

const linkClasses =
  "flex h-auto items-center gap-3.5 rounded-xl px-4 py-2.5 text-[0.9375rem] text-sidebar-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground";
const activeClasses = "font-medium text-sidebar-primary [&_svg]:text-sidebar-primary";

export function AppSidebar() {
  const { state, toggleSidebar } = useSidebar();
  const collapsed = state === "collapsed";
  const { profile, displayName, fullName } = useProfile();
  const { data: pending = 0 } = usePendingCount();
  const openHowTo = useOpenHowTo();
  // Collapsed, every icon sits in the middle of its card.
  const link = cn(linkClasses, collapsed && "justify-center gap-0 px-0");

  return (
    <Sidebar collapsible="icon" variant="floating" className="border-r-0 p-4 pr-0">
      {/* Three boxes on the page background: the menu (ending under Hodnocení), help, and the profile. */}
      <div className={BOX}>
        {!collapsed && (
          <SidebarHeader className="h-24 justify-center px-6">
            {/* Logo and pill span the card, with the same margin on both sides. */}
            <Link to="/" title="Úvod" className="flex w-full items-start gap-2">
              <TinyLogo className="h-8 w-auto shrink-0" />
              {/* As on the sign-in page: as tall as the logo's "n" (y 76.1–200.05 of 259.84 in a 2rem logo). */}
              <span className="mt-[0.586rem] flex h-[0.954rem] flex-1 items-center justify-center whitespace-nowrap rounded-full bg-primary px-2 text-[0.6875rem] leading-none text-primary-foreground">
                Formativní modul
              </span>
            </Link>
          </SidebarHeader>
        )}

        <SidebarContent className={cn("flex-none gap-0 overflow-visible px-3 pb-3", collapsed && "px-1 pt-2")}>
          {NAV_SECTIONS.map((section) => (
            <SidebarGroup key={section.label}>
              <SidebarGroupLabel className={LABEL}>{section.label}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu className={cn("gap-1", collapsed && "items-center")}>
                  {section.items.map((item) => (
                    <SidebarMenuItem key={item.url}>
                      <SidebarMenuButton asChild tooltip={item.title} className="h-auto">
                        <NavLink to={item.url} className={link} activeClassName={activeClasses}>
                          <item.icon className="h-5 w-5 shrink-0" />
                          {!collapsed && <span>{item.title}</span>}
                          {!collapsed && item.url === "/dukazy" && pending > 0 && (
                            <span className="ml-auto rounded-full bg-primary px-2 text-xs font-bold text-primary-foreground" aria-label={`${pending} ke schválení`}>
                              {pending}
                            </span>
                          )}
                        </NavLink>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
          {!collapsed && <SidebarConversations labelClassName={cn(LABEL, "flex h-8 items-center")} />}
          {/* Collapsing lives at the foot of the menu, out of the way of the logo. */}
          <SidebarMenu className={cn("mt-2 border-t border-sidebar-border pt-2", collapsed && "items-center")}>
            <SidebarMenuItem>
              <SidebarMenuButton onClick={toggleSidebar} tooltip={collapsed ? "Rozbalit menu" : "Sbalit menu"} className={cn(link, "h-auto py-2 text-sm text-subtle")}>
                {collapsed ? <PanelLeftOpen className="h-5 w-5 shrink-0" /> : <PanelLeftClose className="h-5 w-5 shrink-0" />}
                {!collapsed && <span>Sbalit menu</span>}
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarContent>
      </div>

      <div className="flex-1" />

      <SidebarFooter className="gap-3 p-0">
        {collapsed ? (
          <SidebarMenu className={cn(BOX, "items-center p-1")}>
            <SidebarMenuItem>
              <SidebarMenuButton onClick={openHowTo} tooltip="Jak na to" className={link}>
                <HelpCircle className="h-5 w-5 shrink-0" />
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        ) : (
          // The creature stands two thirds of its height above the box.
          <div className={cn(BOX, "mt-24 px-5 pb-5 text-center")}>
            <img src={advisorImage} alt="" className="mx-auto -mt-[4.5rem] h-28 w-auto" />
            <p className="mt-1 text-[0.9375rem] text-foreground">Potřebujete poradit?</p>
            <p className="mt-1 text-sm leading-snug text-muted-foreground">Projděte si cestu aplikací krok za krokem.</p>
            <button type="button" onClick={openHowTo} className="mt-3 text-sm text-primary hover:underline">
              Jak na to
            </button>
          </div>
        )}
        <SidebarMenu className={cn(BOX, collapsed ? "items-center p-1" : "p-2")}>
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip="Profil a nastavení" className="h-auto group-data-[collapsible=icon]:!size-9 group-data-[collapsible=icon]:!p-0">
              <NavLink to="/nastaveni" className={cn(link, collapsed ? "py-1" : "px-2 py-2")} activeClassName={activeClasses}>
                <TeacherAvatar name={fullName || displayName} path={profile?.avatar_path} />
                {!collapsed && (
                  <>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-foreground">{fullName || displayName || "Profil"}</span>
                      {profile?.school && <span className="block truncate text-xs text-subtle">{profile.school}</span>}
                    </span>
                    <Settings className="h-4 w-4 shrink-0 text-subtle" />
                  </>
                )}
              </NavLink>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
