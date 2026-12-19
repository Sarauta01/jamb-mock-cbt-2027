import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Globe,
  Layers,
  Lock,
  Mail,
  MessageCircle,
  RefreshCw,
  Shield,
  Sliders,
  Trash2,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import type { AdminOverviewData } from '../services/cbtClient.ts';
import type { OwnerPhotoSize } from '../types/cbt.ts';
import { formatAuditActionLabel } from '../utils/adminActivity.ts';
import { buildContactHref, formatDisplayPhoneNumber } from '../utils/validation.ts';

export type OwnerJumpTab =
  | 'overview'
  | 'departments'
  | 'subjects'
  | 'questions'
  | 'examination'
  | 'reports'
  | 'messages'
  | 'security';

interface OwnerControlPanelProps {
  data: AdminOverviewData;
  isSuperAdmin: boolean;
  refreshing: boolean;
  lastRefreshedAt: string | null;
  savingSettings: boolean;
  togglingSiteLive: boolean;
  clearingPractice: boolean;
  confirmClearPractice: boolean;
  platformName: string;
  examYear: number;
  ownerName: string;
  ownerBio: string;
  contactInfo: string;
  ownerPhotoUrl: string;
  ownerPhotoSize: OwnerPhotoSize;
  disclaimerText: string;
  retentionDays: number;
  siteLive: boolean;
  maintenanceMessage: string;
  unreadMessagesCount: number;
  onPlatformNameChange: (val: string) => void;
  onExamYearChange: (val: number) => void;
  onOwnerNameChange: (val: string) => void;
  onOwnerBioChange: (val: string) => void;
  onContactInfoChange: (val: string) => void;
  onOwnerPhotoRemove: () => void;
  onOwnerPhotoUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onOwnerPhotoSizeChange: (val: OwnerPhotoSize) => void;
  onDisclaimerTextChange: (val: string) => void;
  onRetentionDaysChange: (val: number) => void;
  onMaintenanceMessageChange: (val: string) => void;
  onSaveSettings: (e: React.FormEvent) => void;
  onToggleSiteLive: (nextLive: boolean) => void;
  onSaveMaintenanceMessage: () => void;
  onRefreshAll: () => void;
  onSetConfirmClearPractice: (val: boolean) => void;
  onClearPracticeData: () => void;
  onNavigateTab: (tab: OwnerJumpTab) => void;
}

export const OwnerControlPanel: React.FC<OwnerControlPanelProps> = ({
  data,
  isSuperAdmin,
  refreshing,
  lastRefreshedAt,
  savingSettings,
  togglingSiteLive,
  clearingPractice,
  confirmClearPractice,
  platformName,
  examYear,
  ownerName,
  ownerBio,
  contactInfo,
  ownerPhotoUrl,
  ownerPhotoSize,
  disclaimerText,
  retentionDays,
  siteLive,
  maintenanceMessage,
  unreadMessagesCount,
  onPlatformNameChange,
  onExamYearChange,
  onOwnerNameChange,
  onOwnerBioChange,
  onContactInfoChange,
  onOwnerPhotoRemove,
  onOwnerPhotoUpload,
  onOwnerPhotoSizeChange,
  onDisclaimerTextChange,
  onRetentionDaysChange,
  onMaintenanceMessageChange,
  onSaveSettings,
  onToggleSiteLive,
  onSaveMaintenanceMessage,
  onRefreshAll,
  onSetConfirmClearPractice,
  onClearPracticeData,
  onNavigateTab,
}) => {
  const displayOwnerName = ownerName.trim() || 'NaijaPrep UTME Initiative';
  const displayPlatform = platformName.trim() || 'NaijaPrep UTME 2027 CBT';
  const initials = displayOwnerName
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'NP';

  const photoPreviewSizeClass =
    ownerPhotoSize === 'small'
      ? 'w-14 h-16'
      : ownerPhotoSize === 'large'
        ? 'w-24 h-28'
        : 'w-20 h-24';

  const contactLink = contactInfo.trim() ? buildContactHref(contactInfo.trim()) : null;
  const formattedContact = contactLink?.isWhatsApp
    ? formatDisplayPhoneNumber(contactInfo.trim())
    : contactInfo.trim();

  const recentAudit = data.auditLogs.slice(0, 6);
  const recentAttempts = (data.recentAttempts || []).slice(0, 6);

  return (
    <div className="space-y-6">
      {/* Executive Hero Header */}
      <section className="rounded-xl border border-emerald-900/20 bg-gradient-to-br from-emerald-950 via-emerald-900 to-slate-900 p-6 text-white">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-center gap-4 min-w-0">
            {ownerPhotoUrl ? (
              <img
                src={ownerPhotoUrl}
                alt={`${displayOwnerName} portrait`}
                referrerPolicy="no-referrer"
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover object-top border-2 border-emerald-400/40 bg-emerald-950 shrink-0"
              />
            ) : (
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl border-2 border-emerald-400/40 bg-emerald-800/70 flex items-center justify-center text-xl font-bold tracking-tight shrink-0">
                {initials}
              </div>
            )}

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-400/30 bg-emerald-800/60 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-100">
                  <UserCheck className="w-3 h-3" aria-hidden="true" />
                  Owner &amp; System Control
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                    siteLive
                      ? 'border-emerald-300/40 bg-emerald-500/20 text-emerald-100'
                      : 'border-amber-300/50 bg-amber-500/25 text-amber-100'
                  }`}
                >
                  {siteLive ? (
                    <Globe className="w-3 h-3" aria-hidden="true" />
                  ) : (
                    <Lock className="w-3 h-3" aria-hidden="true" />
                  )}
                  {siteLive ? 'Platform Live' : 'Maintenance Mode'}
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight truncate">
                {displayOwnerName}
              </h2>
              <p className="text-xs sm:text-sm text-emerald-100/80 truncate">
                {displayPlatform} · {examYear} Cycle · Signed in as {data.admin.email}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={refreshing}
              onClick={onRefreshAll}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {refreshing ? 'Refreshing...' : 'Refresh Data'}
            </button>
            {isSuperAdmin && (
              <button
                type="button"
                disabled={togglingSiteLive}
                onClick={() => onToggleSiteLive(!siteLive)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60 ${
                  siteLive
                    ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                    : 'bg-emerald-400 text-slate-950 hover:bg-emerald-300'
                }`}
              >
                {siteLive ? (
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                {togglingSiteLive
                  ? 'Updating...'
                  : siteLive
                    ? 'Pause Public Access'
                    : 'Publish Site Live'}
              </button>
            )}
          </div>
        </div>
        {lastRefreshedAt && (
          <p className="mt-4 pt-3 border-t border-white/10 text-[11px] text-emerald-100/70 font-mono-tabular">
            Last synchronized at {lastRefreshedAt} · Data retention policy: {retentionDays} day{retentionDays === 1 ? '' : 's'}
          </p>
        )}
      </section>

      {/* Executive KPI Overview */}
      <section aria-label="System activity overview" className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Exam Attempts</span>
            <Activity className="w-4 h-4 text-emerald-800" aria-hidden="true" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold font-mono-tabular text-slate-900">
            {data.stats.totalAttempts}
          </p>
          <p className="text-xs text-slate-600 font-mono-tabular">
            {data.stats.submittedResults} submitted · {data.stats.totalGuestStudents} guests
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Question Bank</span>
            <Database className="w-4 h-4 text-emerald-800" aria-hidden="true" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold font-mono-tabular text-emerald-800">
            {data.stats.questionStats.published}
          </p>
          <p className="text-xs text-slate-600 font-mono-tabular">
            {data.stats.questionStats.total} total · {data.stats.questionStats.draft} drafts
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Curriculum Coverage</span>
            <BookOpen className="w-4 h-4 text-emerald-800" aria-hidden="true" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold font-mono-tabular text-slate-900">
            {data.stats.activeSubjects}/{data.stats.totalSubjects ?? data.subjects.length}
          </p>
          <p className="text-xs text-slate-600 font-mono-tabular">
            {data.topics.filter((t) => t.isActive).length} topics · {data.stats.activeDepartments} programmes
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Inbox &amp; Governance</span>
            <Shield className="w-4 h-4 text-emerald-800" aria-hidden="true" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold font-mono-tabular text-slate-900">
            {unreadMessagesCount}
          </p>
          <p className="text-xs text-slate-600 font-mono-tabular">
            unread msgs · {data.administrators.length} admins · {data.auditLogs.length} logs
          </p>
        </div>
      </section>

      {!isSuperAdmin && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          You are viewing this page in read-only mode as a Content Manager. Only the Super Administrator / Owner can update owner profile details, publish/pause the live portal, or run system maintenance controls.
        </div>
      )}

      {/* Main 12-Column Control Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Owner Profile & Brand Configuration */}
        <form
          onSubmit={onSaveSettings}
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="border-b border-slate-200 pb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                Owner Profile &amp; Portal Identity
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Update your public portrait, organization details, candidate dedication message, branding, and retention window.
              </p>
            </div>
            <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-2 py-0.5">
              Homepage Synced
            </span>
          </div>

          {/* Passport Portrait Section */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              {ownerPhotoUrl ? (
                <img
                  src={ownerPhotoUrl}
                  alt="Owner passport preview"
                  referrerPolicy="no-referrer"
                  className={`${photoPreviewSizeClass} rounded-lg object-cover object-top border border-slate-300 bg-white shrink-0`}
                />
              ) : (
                <div
                  className={`${photoPreviewSizeClass} rounded-lg border border-dashed border-slate-300 bg-white flex items-center justify-center text-xs font-medium text-slate-400 text-center px-2 shrink-0`}
                >
                  No Photo
                </div>
              )}

              <div className="space-y-2.5 flex-1 min-w-0">
                <div>
                  <label
                    htmlFor="owner-photo-upload"
                    className="block text-xs font-bold text-slate-800"
                  >
                    Owner Passport Photograph
                  </label>
                  <p className="text-[11px] text-slate-600">
                    Compressed automatically for fast mobile loading. Displayed inside the Owner section on the homepage.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor="owner-photo-upload"
                    className={`inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 ${
                      isSuperAdmin ? 'cursor-pointer' : 'opacity-50 pointer-events-none'
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    Upload Photo
                  </label>
                  <input
                    id="owner-photo-upload"
                    type="file"
                    disabled={!isSuperAdmin}
                    accept="image/jpeg,image/png,image/webp,image/*"
                    onChange={onOwnerPhotoUpload}
                    className="sr-only"
                  />
                  {ownerPhotoUrl && isSuperAdmin && (
                    <button
                      type="button"
                      onClick={onOwnerPhotoRemove}
                      className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                    >
                      Remove Photo
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <span className="text-[11px] font-semibold text-slate-600">Display Size:</span>
                  {(['small', 'medium', 'large'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      disabled={!isSuperAdmin}
                      aria-pressed={ownerPhotoSize === sz}
                      onClick={() => onOwnerPhotoSizeChange(sz)}
                      className={`rounded-md border px-2.5 py-1 text-xs font-semibold capitalize transition-colors cursor-pointer disabled:opacity-50 ${
                        ownerPhotoSize === sz
                          ? 'border-emerald-800 bg-emerald-800 text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Core Identity Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="owner-setting-name"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Owner / Organization Name
              </label>
              <input
                id="owner-setting-name"
                type="text"
                disabled={!isSuperAdmin}
                maxLength={120}
                value={ownerName}
                onChange={(e) => onOwnerNameChange(e.target.value)}
                placeholder="e.g., Tahir Sani Alhassan"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50"
              />
            </div>

            <div>
              <label
                htmlFor="owner-setting-contact"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Public Contact Info (Phone / Email / WhatsApp)
              </label>
              <input
                id="owner-setting-contact"
                type="text"
                disabled={!isSuperAdmin}
                maxLength={160}
                value={contactInfo}
                onChange={(e) => onContactInfoChange(e.target.value)}
                placeholder="e.g., 08012345678 or support@domain.com"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50"
              />
            </div>

            <div>
              <label
                htmlFor="owner-setting-platform"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Platform / Brand Name
              </label>
              <input
                id="owner-setting-platform"
                type="text"
                required
                disabled={!isSuperAdmin}
                minLength={3}
                maxLength={120}
                value={platformName}
                onChange={(e) => onPlatformNameChange(e.target.value)}
                placeholder="e.g., NaijaPrep UTME 2027 CBT"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="owner-setting-year"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Exam Year
                </label>
                <input
                  id="owner-setting-year"
                  type="number"
                  disabled={!isSuperAdmin}
                  min={2024}
                  max={2035}
                  value={examYear}
                  onChange={(e) => onExamYearChange(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono-tabular disabled:bg-slate-50"
                />
              </div>
              <div>
                <label
                  htmlFor="owner-setting-retention"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Retention (Days)
                </label>
                <input
                  id="owner-setting-retention"
                  type="number"
                  disabled={!isSuperAdmin}
                  min={1}
                  max={365}
                  value={retentionDays}
                  onChange={(e) => onRetentionDaysChange(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono-tabular disabled:bg-slate-50"
                />
              </div>
            </div>
          </div>

          {/* Dedication Message */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor="owner-setting-bio"
                className="block text-xs font-semibold text-slate-700"
              >
                Dedication / About Message (shown in Homepage Owner Box)
              </label>
              <span className="text-[11px] font-mono-tabular text-slate-500">
                {ownerBio.length}/2000
              </span>
            </div>
            <textarea
              id="owner-setting-bio"
              disabled={!isSuperAdmin}
              rows={6}
              maxLength={2000}
              value={ownerBio}
              onChange={(e) => onOwnerBioChange(e.target.value)}
              placeholder="Write a personal dedication or message to candidates preparing for UTME..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm leading-relaxed resize-y disabled:bg-slate-50"
            />
          </div>

          {/* Disclaimer */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor="owner-setting-disclaimer"
                className="block text-xs font-semibold text-slate-700"
              >
                Public Disclaimer Notice
              </label>
              <span className="text-[11px] font-mono-tabular text-slate-500">
                {disclaimerText.length}/600
              </span>
            </div>
            <textarea
              id="owner-setting-disclaimer"
              disabled={!isSuperAdmin}
              rows={3}
              maxLength={600}
              value={disclaimerText}
              onChange={(e) => onDisclaimerTextChange(e.target.value)}
              placeholder="Non-affiliation and independent practice-only disclaimer..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm resize-y disabled:bg-slate-50"
            />
          </div>

          {isSuperAdmin && (
            <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500">
                Changes update the live homepage, footer, and portal headers immediately.
              </p>
              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                {savingSettings ? 'Saving Changes...' : 'Save Owner Profile & Settings'}
              </button>
            </div>
          )}
        </form>

        {/* RIGHT COLUMN: Live Preview, Publishing Controls & Quick Actions */}
        <div className="lg:col-span-5 space-y-5">
          {/* Live Homepage Owner Card Preview */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">Homepage Owner Preview</h3>
              <span className="text-[11px] text-slate-500 font-medium">Live draft</span>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="flex items-start gap-3">
                {ownerPhotoUrl ? (
                  <img
                    src={ownerPhotoUrl}
                    alt="Preview portrait"
                    referrerPolicy="no-referrer"
                    className="w-12 h-14 rounded-lg object-cover object-top border border-slate-300 bg-white shrink-0"
                  />
                ) : (
                  <div className="w-12 h-14 rounded-lg border border-slate-300 bg-emerald-900 text-white flex items-center justify-center text-xs font-bold shrink-0">
                    {initials}
                  </div>
                )}
                <div className="min-w-0 space-y-0.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-800">
                    Portal Owner &amp; Operator
                  </p>
                  <p className="text-sm font-bold text-slate-900 truncate">{displayOwnerName}</p>
                  {contactInfo.trim() && (
                    <p className="text-xs text-slate-600 inline-flex items-center gap-1 truncate max-w-full">
                      {contactLink?.isWhatsApp ? (
                        <MessageCircle className="w-3 h-3 text-emerald-700 shrink-0" aria-hidden="true" />
                      ) : (
                        <Mail className="w-3 h-3 text-slate-500 shrink-0" aria-hidden="true" />
                      )}
                      <span className="truncate">{formattedContact}</span>
                    </p>
                  )}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-3 max-h-28 overflow-y-auto">
                <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                  {ownerBio.trim() || 'Your dedication message to UTME candidates will appear here.'}
                </p>
              </div>
            </div>
          </section>

          {/* Live Website Access Control */}
          {isSuperAdmin && (
            <section
              className={`rounded-xl border p-5 space-y-3.5 ${
                siteLive ? 'bg-white border-slate-200' : 'bg-amber-50/70 border-amber-300'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    {siteLive ? (
                      <Globe className="w-4 h-4 text-emerald-800" aria-hidden="true" />
                    ) : (
                      <Lock className="w-4 h-4 text-amber-800" aria-hidden="true" />
                    )}
                    Live Access Control
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Pause public student access immediately for maintenance while keeping Admin access open via <span className="font-mono-tabular font-semibold">#admin</span>.
                  </p>
                </div>
                <span
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold shrink-0 ${
                    siteLive
                      ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                      : 'bg-amber-100 text-amber-950 border-amber-300'
                  }`}
                >
                  {siteLive ? 'LIVE' : 'PAUSED'}
                </span>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor="owner-maintenance-message"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Maintenance Notice
                  </label>
                  <span className="text-[11px] font-mono-tabular text-slate-500">
                    {maintenanceMessage.length}/400
                  </span>
                </div>
                <textarea
                  id="owner-maintenance-message"
                  rows={2}
                  maxLength={400}
                  value={maintenanceMessage}
                  onChange={(e) => onMaintenanceMessageChange(e.target.value)}
                  placeholder="Optional notice displayed when the website is paused..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs resize-y"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={togglingSiteLive}
                  onClick={() => onToggleSiteLive(!siteLive)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-60 ${
                    siteLive
                      ? 'bg-amber-700 hover:bg-amber-800'
                      : 'bg-emerald-800 hover:bg-emerald-900'
                  }`}
                >
                  {siteLive ? (
                    <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {togglingSiteLive
                    ? 'Updating...'
                    : siteLive
                      ? 'Pause Public Access'
                      : 'Publish Site Live'}
                </button>
                <button
                  type="button"
                  disabled={togglingSiteLive}
                  onClick={onSaveMaintenanceMessage}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-60"
                >
                  Save Notice
                </button>
              </div>
            </section>
          )}

          {/* System Module Control Shortcuts */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Quick System Controls</h3>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'questions', label: 'Question Bank', icon: Database },
                  { id: 'subjects', label: 'Subjects & Topics', icon: Layers },
                  { id: 'departments', label: 'Programmes', icon: Users },
                  { id: 'examination', label: 'Exam Settings', icon: Sliders },
                  { id: 'reports', label: 'Practice Reports', icon: ClipboardCheck },
                  {
                    id: 'messages',
                    label: unreadMessagesCount > 0 ? `Inbox (${unreadMessagesCount})` : 'Inbox',
                    icon: Mail,
                  },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onNavigateTab(id)}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:border-emerald-300 hover:bg-emerald-50/50 transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <Icon className="w-3.5 h-3.5 text-emerald-800 shrink-0" aria-hidden="true" />
                    <span className="truncate">{label}</span>
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('security')}
              className="w-full flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
                Security, Admin Roles &amp; Audit Logs
              </span>
              <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            </button>
          </section>

          {/* Controlled Maintenance Zone */}
          {isSuperAdmin && (
            <section className="bg-white border border-red-200 rounded-xl p-5 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-0.5">
                  <h3 className="text-sm font-bold text-red-900">Data Maintenance Zone</h3>
                  <p className="text-xs text-slate-600">
                    Clear all student exam attempts and practice reports to reset analytics. Your questions, subjects, owner profile, and settings remain intact.
                  </p>
                </div>
              </div>
              {confirmClearPractice ? (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={clearingPractice}
                    onClick={onClearPracticeData}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-60 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    {clearingPractice ? 'Clearing...' : 'Confirm Clear Practice Data'}
                  </button>
                  <button
                    type="button"
                    disabled={clearingPractice}
                    onClick={() => onSetConfirmClearPractice(false)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onSetConfirmClearPractice(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-800 hover:bg-red-100 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Clear All Practice Data
                </button>
              )}
            </section>
          )}
        </div>
      </div>

      {/* Bottom Oversight Feeds */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">Recent Administrative Activity</h3>
            <button
              type="button"
              onClick={() => onNavigateTab('security')}
              className="text-xs font-semibold text-emerald-800 hover:underline cursor-pointer"
            >
              View All Logs
            </button>
          </div>
          <div className="divide-y divide-slate-200">
            {recentAudit.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500">
                No administrative events recorded yet.
              </p>
            ) : (
              recentAudit.map((log) => (
                <div key={log.id} className="px-5 py-3 space-y-0.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 font-mono-tabular">
                    <span className="font-semibold text-emerald-900">
                      {formatAuditActionLabel(log.action)}
                    </span>
                    <span>
                      {new Date(log.createdAt).toLocaleString('en-NG', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </span>
                  </div>
                  <p className="text-xs text-slate-800 line-clamp-2">{log.summary}</p>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">Recent Examination Sessions</h3>
            <button
              type="button"
              onClick={() => onNavigateTab('reports')}
              className="text-xs font-semibold text-emerald-800 hover:underline cursor-pointer"
            >
              View Practice Reports
            </button>
          </div>
          <div className="divide-y divide-slate-200">
            {recentAttempts.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500">
                No examination sessions recorded yet.
              </p>
            ) : (
              recentAttempts.map((att) => (
                <div key={att.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {att.studentName}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">{att.departmentName}</p>
                  </div>
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold capitalize shrink-0 ${
                      att.status === 'submitted'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : att.status === 'in_progress'
                          ? 'border-sky-200 bg-sky-50 text-sky-900'
                          : 'border-amber-200 bg-amber-50 text-amber-900'
                    }`}
                  >
                    {att.status.replace('_', ' ')}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
