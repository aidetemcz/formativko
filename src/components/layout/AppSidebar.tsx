import { Book, Camera, FileText, GraduationCap, HelpCircle, Lightbulb, Settings } from "lucide-react";
import { usePendingCount } from "@/hooks/usePendingItems";
import { TinyLogo } from "@/components/shared/TinyLogo";
// The advisor creature without its glow and fireflies, cropped to its body.
import advisorImage from "@/assets/poradce.svg";
import { SidebarConversations } from "./SidebarConversations";
import { Link, useLocation } from "react-router-dom";
import { inSection, TRIDY_PATHS, UCIVO_PATHS } from "@/lib/sections";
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
  /** Paths whose pages keep this item active (a part with tabs). */
  section?: string[];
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
      // What is taught and who is taught (teacher's decision 11. 12. 2026); tabs split each inside.
      { title: "Učivo", url: "/lekce", icon: Book, section: UCIVO_PATHS },
      { title: "Třídy a žáci", url: "/tridy", icon: GraduationCap, section: TRIDY_PATHS },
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
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const { profile, displayName, fullName } = useProfile();
  const { data: pending = 0 } = usePendingCount();
  const openHowTo = useOpenHowTo();
  const { pathname } = useLocation();
  // Collapsed, every icon sits in the middle of its card.
  const link = cn(linkClasses, collapsed && "justify-center gap-0 px-0");

  return (
    <Sidebar collapsible="icon" variant="floating" className="border-r-0 p-4 pr-0">
      {/* Three boxes on the page background: the menu (ending under Hodnocení), help, and the profile. */}
      <div className={BOX}>
        {!collapsed && (
          <SidebarHeader className="h-24 justify-center px-6">
            {/* Logo and pill scaled together (em) so they span the card with equal margins;
                the pill is as tall as the logo's "n" (y 76.1–200.05 of 259.84), as on sign-in. */}
            <Link to="/" title="Úvod" className="flex items-start gap-[0.727em] text-[0.7788rem]" data-logo>
              <TinyLogo className="h-[2.909em] w-auto shrink-0" />
              <span className="mt-[0.852em] flex h-[1.388em] items-center whitespace-nowrap rounded-full bg-primary px-[0.727em] leading-none text-primary-foreground">
                Formativní modul
              </span>
            </Link>
          </SidebarHeader>
        )}

        <SidebarContent className={cn("flex-none gap-0 overflow-visible px-3 pb-6", collapsed && "px-1 pt-2")}>
          {NAV_SECTIONS.map((section) => (
            <SidebarGroup key={section.label}>
              <SidebarGroupLabel className={LABEL}>{section.label}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu className={cn("gap-1", collapsed && "items-center")}>
                  {section.items.map((item) => (
                    <SidebarMenuItem key={item.url}>
                      <SidebarMenuButton asChild tooltip={item.title} className="h-auto">
                        <NavLink
                          to={item.url}
                          className={cn(link, item.section && inSection(pathname, item.section) && activeClasses)}
                          activeClassName={activeClasses}
                        >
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
          // A small creature standing mostly above the box, clear of the text.
          <div className={cn(BOX, "mt-14 px-5 pb-5 text-center")}>
            <img src={advisorImage} alt="" className="mx-auto -mt-10 h-14 w-auto" />
            <p className="mt-3 text-[0.9375rem] text-foreground">Potřebujete poradit?</p>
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
