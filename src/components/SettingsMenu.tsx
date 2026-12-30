import { useState, useEffect } from "react";
import { Settings, Palette, Users, BarChart3, Check, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { api } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import type { AppTheme } from "@/components/ThemeSwitcher";

const THEME_KEY = "pf_theme";

const THEMES: { id: AppTheme; label: string; swatch: string }[] = [
  { id: "dark", label: "Midnight Dark", swatch: "#3b82f6" },
  { id: "light", label: "Clean Light", swatch: "#f8fafc" },
  { id: "emerald", label: "Emerald Forest", swatch: "#10b981" },
  { id: "sunset", label: "Sunset Amber", swatch: "#f97316" },
];

interface SettingsMenuProps {
  onManageMembers?: () => void;
  isOwner?: boolean;
}

export function SettingsMenu({ onManageMembers, isOwner = false }: SettingsMenuProps) {
  const { toast } = useToast();
  const [theme, setTheme] = useState<AppTheme>(() => {
    return (localStorage.getItem(THEME_KEY) as AppTheme) || "dark";
  });
  const [isUsageOpen, setIsUsageOpen] = useState(false);
  const [loadingUsage, setLoadingUsage] = useState(false);
  const [isUpgrading, setIsUpgrading] = useState(false);
  const [hasActiveSubscription, setHasActiveSubscription] = useState(false);
  const [usage, setUsage] = useState<{
    tokensUsedToday: number;
    dailyTokenLimit: number;
    resetsAt: string;
  } | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  const fetchUsage = async () => {
    setLoadingUsage(true);
    try {
      const [data, sub] = await Promise.all([
        api.getTodayUsage(),
        api.getCurrentSubscription().catch(() => null),
      ]);
      setUsage(data);
      setHasActiveSubscription(Boolean(sub?.plan));
    } catch (error) {
      toast({
        title: "Failed to load usage",
        description: error instanceof Error ? error.message : "Could not fetch daily token usage",
        variant: "destructive",
      });
    } finally {
      setLoadingUsage(false);
    }
  };

  const openUsageDialog = () => {
    setIsUsageOpen(true);
    fetchUsage();
  };

  const handlePlanAction = async () => {
    setIsUpgrading(true);
    try {
      if (hasActiveSubscription) {
        const { portalUrl } = await api.openCustomerPortal();
        if (portalUrl) {
          window.location.href = portalUrl;
        }
        return;
      }

      const plans = await api.getPlans();
      if (!plans || plans.length === 0) {
        toast({
          title: "No plans available",
          description: "Seed an active plan row in the plans table first.",
          variant: "destructive",
        });
        return;
      }
      const { checkoutUrl } = await api.createCheckoutSession(plans[0].id);
      if (checkoutUrl) {
        window.location.href = checkoutUrl;
      }
    } catch (error) {
      toast({
        title: hasActiveSubscription ? "Could not open billing portal" : "Upgrade failed",
        description:
          error instanceof Error
            ? error.message
            : hasActiveSubscription
              ? "Make sure Customer Portal is activated in Stripe Dashboard."
              : "Could not start Stripe checkout.",
        variant: "destructive",
      });
    } finally {
      setIsUpgrading(false);
    }
  };

  const isUnlimited = usage ? usage.dailyTokenLimit >= 2_000_000_000 : false;
  const percent =
    usage && !isUnlimited && usage.dailyTokenLimit > 0
      ? Math.min(100, Math.round((usage.tokensUsedToday / usage.dailyTokenLimit) * 100))
      : 0;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs font-medium"
            title="Settings"
          >
            <Settings className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Settings</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuLabel className="text-xs">Settings</DropdownMenuLabel>
          <DropdownMenuSeparator />

          <DropdownMenuItem onClick={openUsageDialog} className="cursor-pointer text-xs gap-2">
            <BarChart3 className="w-3.5 h-3.5" />
            Daily AI Usage
          </DropdownMenuItem>

          {onManageMembers && (
            <DropdownMenuItem onClick={onManageMembers} className="cursor-pointer text-xs gap-2">
              <Users className="w-3.5 h-3.5" />
              {isOwner ? "Manage Members" : "View Members"}
            </DropdownMenuItem>
          )}

          <DropdownMenuSub>
            <DropdownMenuSubTrigger className="cursor-pointer text-xs gap-2">
              <Palette className="w-3.5 h-3.5" />
              Theme
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-44">
              {THEMES.map((t) => (
                <DropdownMenuItem
                  key={t.id}
                  onClick={() => setTheme(t.id)}
                  className="flex items-center justify-between cursor-pointer text-xs"
                >
                  <span className="flex items-center gap-2">
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-border shrink-0"
                      style={{ backgroundColor: t.swatch }}
                    />
                    {t.label}
                  </span>
                  {theme === t.id && <Check className="w-3.5 h-3.5 text-primary" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Daily AI Usage Dialog */}
      <Dialog open={isUsageOpen} onOpenChange={setIsUsageOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="flex items-center justify-between pr-6">
              <DialogTitle className="flex items-center gap-2 text-lg">
                <BarChart3 className="w-5 h-5 text-primary" />
                Daily AI Token Usage
              </DialogTitle>
              <Button
                variant="ghost"
                size="icon"
                onClick={fetchUsage}
                disabled={loadingUsage}
                className="h-7 w-7"
                title="Refresh usage"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingUsage ? "animate-spin" : ""}`} />
              </Button>
            </div>
            <DialogDescription>
              Tracks tokens consumed across your AI code-generation requests today (UTC).
            </DialogDescription>
          </DialogHeader>

          {loadingUsage && !usage ? (
            <div className="flex items-center justify-center py-8 gap-2 text-muted-foreground text-sm">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading usage...
            </div>
          ) : usage ? (
            <div className="space-y-4 py-2">
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-bold text-foreground">
                  {usage.tokensUsedToday.toLocaleString()}
                </span>
                <span className="text-sm text-muted-foreground">
                  {isUnlimited
                    ? "Unlimited Plan"
                    : `/ ${usage.dailyTokenLimit.toLocaleString()} tokens`}
                </span>
              </div>

              {!isUnlimited && (
                <div className="space-y-1.5">
                  <Progress value={percent} className="h-2.5" />
                  <p className="text-xs text-muted-foreground text-right">{percent}% used today</p>
                </div>
              )}

              <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">Resets at: </span>
                {new Date(usage.resetsAt).toLocaleString()}
              </div>

              <Button
                onClick={handlePlanAction}
                disabled={isUpgrading}
                className="w-full gap-2"
              >
                {isUpgrading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {hasActiveSubscription ? "Opening Billing Portal..." : "Redirecting to Checkout..."}
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    {hasActiveSubscription ? "Manage Plan" : "Upgrade Plan"}
                  </>
                )}
              </Button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground py-4">No usage data available yet.</p>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
