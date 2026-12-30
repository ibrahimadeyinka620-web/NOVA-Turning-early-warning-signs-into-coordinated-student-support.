import React from 'react';
import {
  AlertTriangle,
  ClipboardCheck,
  Home,
  LayoutDashboard,
  Menu,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Users,
  Workflow,
  X,
} from 'lucide-react';
import { NavTab } from '../types/nova';
import { SyncStatus, SyncStatusKind } from '../utils/remotePersistence';
import { NovaLogo, NovaLogoMark } from './NovaLogo';

interface SidebarNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onBackToLanding?: () => void;
  flaggedCount: number;
  awaitingFollowUpCount: number;
  awaitingParentCount: number;
  pendingApprovalCount?: number;
  mobileOpen: boolean;
  onToggleMobile: () => void;
  onRestoreSampleData: () => void;
  syncStatus: SyncStatus;
  onRetrySync?: () => void;
}

export function getSyncBadgeMeta(kind: SyncStatusKind): {
  label: string;
  dotClass: string;
  mobileBadgeClass: string;
} {
  switch (kind) {
    case 'connecting':
      return {
        label: 'Connecting',
        dotClass: 'bg-amber-400',
        mobileBadgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
      };
    case 'synced':
      return {
        label: 'Connected / Synced',
        dotClass: 'bg-emerald-400',
        mobileBadgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
      };
    case 'save_failed':
      return {
        label: 'Save failed',
        dotClass: 'bg-rose-400',
        mobileBadgeClass: 'border-rose-200 bg-rose-50 text-rose-800',
      };
    case 'offline':
    default:
      return {
        label: 'Offline',
        dotClass: 'bg-slate-400',
        mobileBadgeClass: 'border-slate-200 bg-slate-100 text-slate-700',
      };
  }
}

interface NavItem {
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const WORKSPACE_ITEMS: NavItem[] = [
  { id: 'overview', label: 'School Overview', icon: LayoutDashboard },
  { id: 'records', label: 'Student Records', icon: Users },
  { id: 'warnings', label: 'Early Warnings', icon: AlertTriangle },
];

const INTERVENTION_ITEMS: NavItem[] = [
  { id: 'support', label: 'Teacher Support', icon: ClipboardCheck },
  { id: 'workflow', label: 'Agent Workflow', icon: Workflow },
  { id: 'parent_demo', label: 'Parent Simulator', icon: MessageSquare },
];

export const SidebarNav: React.FC<SidebarNavProps> = ({
  activeTab,
  onSelectTab,
  onBackToLanding,
  flaggedCount,
  awaitingFollowUpCount,
  awaitingParentCount,
  pendingApprovalCount = 0,
  mobileOpen,
  onToggleMobile,
  onRestoreSampleData,
  syncStatus,
  onRetrySync,
}) => {
  const syncMeta = getSyncBadgeMeta(syncStatus.kind);
  const canRetry =
    Boolean(onRetrySync) &&
    (syncStatus.kind === 'save_failed' ||
      (syncStatus.kind === 'offline' && syncStatus.isConfigured));

  const getCountForTab = (id: NavTab): string | null => {
    if (id === 'warnings') return String(flaggedCount);
    if (id === 'workflow')
      return pendingApprovalCount > 0 ? String(pendingApprovalCount) : null;
    if (id === 'support') return String(awaitingFollowUpCount);
    if (id === 'parent_demo')
      return awaitingParentCount > 0 ? String(awaitingParentCount) : null;
    return null;
  };

  const renderGroup = (heading: string, items: NavItem[]) => (
    <div>
      <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">
        {heading}
      </p>
      <ul className="space-y-1">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          const meta = getCountForTab(item.id);
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  if (mobileOpen) onToggleMobile();
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`flex h-10 w-full items-center justify-between rounded-lg px-3 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#0F766E] text-white'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-[#CCFBF1]' : 'text-slate-400'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {meta && (
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      isActive ? 'text-[#CCFBF1]' : 'text-slate-400'
                    }`}
                  >
                    {meta}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );

  const navContent = (
    <div className="flex h-full flex-col justify-between bg-[#0B1D36] text-slate-100">
      <div className="flex flex-col min-h-0">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-5">
          {onBackToLanding ? (
            <button
              type="button"
              onClick={() => {
                onBackToLanding();
                if (mobileOpen) onToggleMobile();
              }}
              className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] rounded-md"
              aria-label="Return to NOVA home page"
            >
              <NovaLogo tone="on-dark" />
            </button>
          ) : (
            <NovaLogo tone="on-dark" />
          )}
          <button
            type="button"
            onClick={onToggleMobile}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav
          aria-label="Primary Navigation"
          className="flex-1 overflow-y-auto px-3 py-5 space-y-6"
        >
          {renderGroup('Workspace', WORKSPACE_ITEMS)}
          {renderGroup('Interventions', INTERVENTION_ITEMS)}

          {onBackToLanding && (
            <div className="border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={() => {
                  onBackToLanding();
                  if (mobileOpen) onToggleMobile();
                }}
                className="flex h-9 w-full items-center gap-3 rounded-lg px-3 text-left text-xs font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap"
              >
                <Home className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span>Back to Home</span>
              </button>
            </div>
          )}
        </nav>
      </div>

      <div className="border-t border-white/10 p-4 space-y-3">
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-white/10 bg-[#142C4E]/60 px-3 py-2.5 text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-medium text-slate-100">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${syncMeta.dotClass}`}
                aria-hidden="true"
              />
              <span>{syncMeta.label}</span>
            </span>
            {canRetry && (
              <button
                type="button"
                onClick={onRetrySync}
                className="inline-flex items-center gap-1 font-medium text-[#5EEAD4] hover:text-white"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Retry</span>
              </button>
            )}
          </div>
          <p className="mt-1 text-[11px] leading-snug text-slate-300">
            {syncStatus.kind === 'synced'
              ? 'School Workspace · Illustrative fictional records'
              : syncStatus.message}
          </p>
        </div>

        <button
          type="button"
          onClick={onRestoreSampleData}
          className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-medium text-slate-100 transition-colors hover:bg-white/10 whitespace-nowrap"
        >
          <RotateCcw className="h-3.5 w-3.5 shrink-0" />
          <span>Restore Example Records</span>
        </button>

        <div className="flex items-center gap-2.5 pt-1">
          <NovaLogoMark className="h-6 w-6 shrink-0" />
          <p className="text-[11px] font-medium leading-tight text-slate-300">
            Notice Early. <span className="text-[#5EEAD4]">Support Better.</span>
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64">
        {navContent}
      </aside>

      {/* Mobile Compact Header */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[#E2E8E7] bg-white px-3.5 lg:hidden">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleMobile}
            aria-label="Open navigation menu"
            aria-expanded={mobileOpen}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-[#0B1D36] hover:bg-[#EAF7F4]"
          >
            <Menu className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onBackToLanding}
            className="flex items-center gap-2"
            aria-label="NOVA Home"
          >
            <NovaLogoMark className="h-6 w-6" />
            <span className="font-display text-base font-extrabold tracking-tight text-[#0B1D36]">
              NOVA
            </span>
          </button>
        </div>
        <div className="flex items-center gap-2">
          <span
            role="status"
            aria-label={`Sync status: ${syncMeta.label}`}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium ${syncMeta.mobileBadgeClass}`}
          >
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${syncMeta.dotClass}`}
              aria-hidden="true"
            />
            <span className="max-w-[110px] truncate">{syncMeta.label}</span>
          </span>
          <button
            type="button"
            onClick={onRestoreSampleData}
            aria-label="Restore example records"
            className="flex h-9 items-center gap-1.5 rounded-lg border border-[#E2E8E7] bg-white px-2.5 text-xs font-medium text-[#0B1D36] hover:bg-[#F6F8F7] whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Restore</span>
          </button>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#0B1D36]/50 backdrop-blur-[1px]"
            onClick={onToggleMobile}
            aria-hidden="true"
          />
          <div className="relative z-50 w-72 max-w-[85vw]">{navContent}</div>
        </div>
      )}
    </>
  );
};
