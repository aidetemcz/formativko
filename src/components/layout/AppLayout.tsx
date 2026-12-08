import { MessageCircle } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "./AppSidebar";
import { HowToProvider } from "./HowTo";
import { contextFromPage } from "@/lib/buddy";

interface AppLayoutProps {
  children: React.ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <HowToProvider>
      {/* The menu stays open on desktop (no collapse, teacher's decision 8. 12. 2026); phones keep their drawer. */}
      <SidebarProvider open onOpenChange={() => undefined}>
        <div className="flex min-h-screen w-full">
          <AppSidebar />
          <main className="min-w-0 flex-1 overflow-auto">
            {/* On a phone the menu slides in from here. */}
            <div className="flex h-14 items-center px-4 md:hidden">
              <SidebarTrigger />
            </div>
            {/* Every page but the welcome page (tuned on its own) has its title where the greeting is; breadcrumbs sit above it (AppBreadcrumb pulls itself up). */}
            <div className={location.pathname === "/" ? "px-4 pb-24 md:px-10 md:pt-6" : "px-4 pb-24 pt-14 md:px-10 md:pt-[6.25rem]"}>{children}</div>
            {/* Buddy at the bottom right; on the welcome page Buddy is the page itself. */}
            {location.pathname !== "/" && (
              <Link
                to="/"
                // From a lesson, plan, class or pupil the new conversation starts
                // with that page as a context chip (zadání kap. 5.1). The label
                // is read on click, once the page has set its title.
                onClick={(e) => {
                  const buddyContext = contextFromPage(location.pathname, document.title);
                  if (buddyContext) {
                    e.preventDefault();
                    navigate("/", { state: { buddyContext } });
                  }
                }}
                title="TinyBuddy"
                aria-label="Otevřít TinyBuddyho"
                className="fixed bottom-6 right-6 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-background/60 transition-transform hover:scale-105"
              >
                <MessageCircle className="h-6 w-6" />
              </Link>
            )}

          </main>
        </div>
      </SidebarProvider>
    </HowToProvider>
  );
}
