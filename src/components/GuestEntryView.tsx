import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  KeyRound,
  MessageCircle,
  ShieldCheck,
  User,
} from 'lucide-react';
import type {
  Department,
  DepartmentSubjectCombination,
  ExaminationConfig,
  Subject,
  SystemSettings,
} from '../types/cbt.ts';
import { resolveCombinationSubjects } from '../utils/examLogic.ts';
import { buildContactHref, sanitizeOwnerPhotoUrl } from '../utils/validation.ts';
import heroCbtImg from '../assets/images/hero_cbt_study_1797534310203.jpg';

interface GuestEntryViewProps {
  departments: Department[];
  combinations: DepartmentSubjectCombination[];
  subjects: Subject[];
  examination: ExaminationConfig;
  systemSettings: SystemSettings;
  publishedCountsBySubject: Record<string, number>;
  loadingCatalog: boolean;
  onCreateGuestSession: (params: { studentName: string; departmentId: string }) => Promise<void>;
  onOpenRecovery: () => void;
}

export const GuestEntryView: React.FC<GuestEntryViewProps> = ({
  departments,
  combinations,
  subjects,
  examination,
  systemSettings,
  publishedCountsBySubject,
  loadingCatalog,
  onCreateGuestSession,
  onOpenRecovery,
}) => {
  const [studentName, setStudentName] = useState('');
  const [selectedDepartmentId, setSelectedDepartmentId] = useState('');
  const [deptSearch, setDeptSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [ownerPhotoFailed, setOwnerPhotoFailed] = useState(false);

  useEffect(() => {
    setOwnerPhotoFailed(false);
  }, [systemSettings.ownerPhotoUrl]);

  const filteredDepartments = useMemo(() => {
    const q = deptSearch.trim().toLowerCase();
    const list = departments.filter((d) => d.isActive);
    if (!q) return list;
    return list.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.faculty.toLowerCase().includes(q),
    );
  }, [departments, deptSearch]);

  const selectedDepartment = useMemo(
    () => departments.find((d) => d.id === selectedDepartmentId) ?? null,
    [departments, selectedDepartmentId],
  );

  const selectedCombination = useMemo(
    () => combinations.find((c) => c.departmentId === selectedDepartmentId) ?? null,
    [combinations, selectedDepartmentId],
  );

  const resolvedSubjects = useMemo(() => {
    if (!selectedCombination) return [];
    return resolveCombinationSubjects(selectedCombination, subjects);
  }, [selectedCombination, subjects]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanedName = studentName.trim();
    if (cleanedName.length < 2) {
      setErrorMsg('Please enter your name or nickname (at least 2 characters).');
      return;
    }
    if (!selectedDepartmentId) {
      setErrorMsg('Please select your intended department or programme.');
      return;
    }
    if (!examination.isPublished) {
      setErrorMsg('The Full UTME Mock examination is currently paused by the administrator.');
      return;
    }

    try {
      setSubmitting(true);
      await onCreateGuestSession({ studentName: cleanedName, departmentId: selectedDepartmentId });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start guest session.');
    } finally {
      setSubmitting(false);
    }
  };

  const ownerName = systemSettings.ownerName?.trim() || 'NaijaPrep UTME Initiative';
  const ownerBio =
    systemSettings.ownerBio?.trim() ||
    'Independent free UTME Computer-Based Practice & IBASS subject readiness portal built for Nigerian prospective university candidates.';
  const contactInfo = systemSettings.contactInfo?.trim() || '';
  const contactLink = buildContactHref(contactInfo);
  const safeOwnerPhoto = sanitizeOwnerPhotoUrl(systemSettings.ownerPhotoUrl);
  const disclaimerText =
    systemSettings.disclaimerText?.trim() ||
    'This platform is an independent, 100% free educational practice portal created to help candidates prepare for the UTME. It is not affiliated with, endorsed by, or connected to the Joint Admissions and Matriculation Board (JAMB). All scores, mock questions, and subject combinations shown here are for practice purposes only and do not replace official JAMB UTME results, official IBASS verification, or JAMB portal registration.';

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-10">
      {/* Hero & Guest Entry Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left Column: Guest Entry Form */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
              {safeOwnerPhoto && !ownerPhotoFailed ? (
                <img
                  src={safeOwnerPhoto}
                  alt={`${ownerName} passport portrait`}
                  referrerPolicy="no-referrer"
                  onError={() => setOwnerPhotoFailed(true)}
                  className="w-11 h-11 rounded-lg object-cover object-top border border-slate-200 shrink-0"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="w-11 h-11 rounded-lg bg-emerald-900 text-white flex items-center justify-center shrink-0"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="w-5 h-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
                    <path d="m9 10 2 2 4-4" />
                  </svg>
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 truncate">
                  {systemSettings.platformName}
                </p>
                <p className="text-xs text-slate-500 truncate">
                  Operated by {ownerName}
                  {contactInfo && (
                    <>
                      {' · '}
                      {contactLink ? (
                        <a
                          href={contactLink.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={
                            contactLink.isWhatsApp
                              ? `Chat on WhatsApp (${contactInfo})`
                              : `Contact (${contactInfo})`
                          }
                          className="text-emerald-800 hover:text-emerald-950 font-medium underline decoration-emerald-700/40 underline-offset-2"
                        >
                          {contactLink.isWhatsApp ? `WhatsApp: ${contactInfo}` : contactInfo}
                        </a>
                      ) : (
                        contactInfo
                      )}
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-emerald-800 tracking-wide">
                Free Public UTME {systemSettings.examYear} Practice · No Sign-Up Required
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 leading-tight text-balance">
                Full UTME Mock Examination Portal
              </h1>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                Enter your name and intended university programme. Your verified four-subject UTME
                combination loads automatically with Use of English compulsory.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            <div className="space-y-1.5">
              <label htmlFor="student-name-input" className="block text-sm font-semibold text-slate-800">
                1. Student Name or Nickname
              </label>
              <input
                id="student-name-input"
                name="studentName"
                type="text"
                maxLength={80}
                required
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="e.g., Amina Bello"
                className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="department-search-input" className="block text-sm font-semibold text-slate-800">
                2. Department / Intended Programme
              </label>
              <input
                id="department-search-input"
                type="search"
                value={deptSearch}
                onChange={(e) => setDeptSearch(e.target.value)}
                placeholder="Filter departments (e.g., Medicine, Law)..."
                aria-label="Filter departments"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:bg-white"
              />
              <select
                id="department-select"
                name="departmentId"
                aria-label="Select Department or Intended Programme"
                required
                disabled={loadingCatalog}
                value={selectedDepartmentId}
                onChange={(e) => setSelectedDepartmentId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
              >
                <option value="">
                  {loadingCatalog ? 'Loading verified departments...' : 'Select your intended programme'}
                </option>
                {filteredDepartments.map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name} ({dept.faculty})
                  </option>
                ))}
              </select>
            </div>

            {/* Automatic Verified IBASS Subject Combination Display */}
            {selectedDepartment && resolvedSubjects.length === 4 && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-emerald-900">
                    Verified UTME Subject Combination
                  </span>
                  <span className="text-xs text-emerald-800 font-mono-tabular">4 Subjects</span>
                </div>
                <p className="text-xs text-slate-600">{selectedDepartment.ibassReference}</p>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {resolvedSubjects.map((sub, index) => {
                    const availableCount = publishedCountsBySubject[sub.id] ?? 0;
                    return (
                      <li
                        key={sub.id}
                        className="flex items-center justify-between bg-white border border-emerald-200/80 rounded-md px-3 py-2 text-sm"
                      >
                        <span className="font-medium text-slate-900 truncate">
                          {index + 1}. {sub.name}
                        </span>
                        <span className="text-xs text-slate-500 font-mono-tabular shrink-0 ml-2">
                          {sub.isCompulsory ? 'Compulsory' : `${availableCount} Qs`}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {errorMsg && (
              <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                {errorMsg}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <button
                type="submit"
                disabled={submitting || loadingCatalog}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-800 px-5 py-3.5 text-base font-semibold text-white hover:bg-emerald-900 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {submitting ? 'Preparing Session...' : 'Continue to Instructions'}
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onOpenRecovery}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-3.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <KeyRound className="w-4 h-4" aria-hidden="true" />
                Recover History
              </button>
            </div>
          </form>
        </div>

        {/* Right Column: Editorial CBT Hall Photograph + Exam Format Summary */}
        <div className="lg:col-span-6 flex flex-col gap-6 justify-between">
          <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-emerald-950 min-h-[260px] lg:flex-1">
            {!heroImgFailed ? (
              <img
                src={heroCbtImg}
                alt="Students taking computer-based practice examinations in a modern Nigerian university hall"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="w-full h-full object-cover min-h-[260px]"
              />
            ) : (
              <div className="w-full h-full min-h-[260px] flex flex-col items-center justify-center p-8 text-center text-emerald-50">
                <BookOpen className="w-10 h-10 mb-3 text-emerald-300" />
                <p className="font-display text-lg font-semibold">Full UTME Computer-Based Practice</p>
                <p className="text-sm text-emerald-200 mt-1">180 Questions · 120 Minutes · All 4 Subjects</p>
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-transparent p-6 text-white">
              <p className="text-xs font-medium text-emerald-300">
                EXAMINATION FORMAT · FULL UTME MOCK ONLY
              </p>
              <p className="text-lg font-bold mt-1">
                {examination.totalQuestions} Questions in {examination.durationMinutes} Minutes
              </p>
              <p className="text-xs text-slate-200 mt-1">
                {examination.englishQuestionCount} Use of English + {examination.otherSubjectQuestionCount} each from 3 approved subjects · One shared server timer
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <div className="flex items-center gap-2 text-emerald-800 text-xs font-semibold">
                <Clock className="w-4 h-4" aria-hidden="true" />
                Server-Timed
              </div>
              <p className="text-lg font-bold text-slate-900 font-mono-tabular">
                {examination.durationMinutes} mins
              </p>
              <p className="text-xs text-slate-600">Continuous timer protected against clock tampering.</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <div className="flex items-center gap-2 text-emerald-800 text-xs font-semibold">
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                Zero Registration
              </div>
              <p className="text-lg font-bold text-slate-900">Guest Access</p>
              <p className="text-xs text-slate-600">No email, phone number, NIN, or payment required.</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <div className="flex items-center gap-2 text-emerald-800 text-xs font-semibold">
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                Recovery Code
              </div>
              <p className="text-lg font-bold text-slate-900">Cross-Device</p>
              <p className="text-xs text-slate-600">Save your code to view history on another device.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Platform Brand, Owner Passport & Disclaimer */}
      <section className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-4">
            <div className="space-y-4">
              <div className="flex items-center gap-4">
                {safeOwnerPhoto && !ownerPhotoFailed ? (
                  <img
                    src={safeOwnerPhoto}
                    alt={`${ownerName} passport photograph`}
                    referrerPolicy="no-referrer"
                    onError={() => setOwnerPhotoFailed(true)}
                    className="w-20 h-24 rounded-lg object-cover object-top border border-slate-200 shrink-0 bg-slate-100"
                  />
                ) : (
                  <div
                    aria-label="Owner passport photo slot"
                    className="w-20 h-24 rounded-lg border border-slate-200 bg-slate-100 text-slate-400 flex flex-col items-center justify-center shrink-0 text-center px-1"
                  >
                    <User className="w-7 h-7 mb-1" aria-hidden="true" />
                    <span className="text-[10px] font-medium leading-tight text-slate-500">
                      Owner Portrait
                    </span>
                  </div>
                )}

                <div className="space-y-1 min-w-0">
                  <h2 className="text-base font-bold text-slate-900">
                    Platform Brand &amp; Ownership
                  </h2>
                  <p className="text-sm font-semibold text-emerald-900 truncate">
                    {ownerName}
                  </p>
                  <p className="text-xs text-slate-500">
                    {systemSettings.platformName}
                  </p>
                </div>
              </div>

              {ownerBio && (
                <blockquote className="border-l-2 border-emerald-700 bg-emerald-50/50 rounded-r-lg px-4 py-3 text-sm text-slate-700 leading-relaxed">
                  {ownerBio}
                </blockquote>
              )}
            </div>

            <dl className="divide-y divide-slate-100 border-t border-slate-100 text-xs">
              <div className="py-2 flex items-center justify-between gap-4">
                <dt className="text-slate-500 font-medium">Brand Name</dt>
                <dd className="text-slate-900 font-semibold text-right">{systemSettings.platformName}</dd>
              </div>
              <div className="py-2 flex items-center justify-between gap-4">
                <dt className="text-slate-500 font-medium">Owned &amp; Operated By</dt>
                <dd className="text-slate-900 font-semibold text-right">{ownerName}</dd>
              </div>
              {contactInfo && (
                <div className="py-2 flex items-center justify-between gap-4">
                  <dt className="text-slate-500 font-medium">
                    {contactLink?.isWhatsApp ? 'WhatsApp' : 'Contact'}
                  </dt>
                  <dd className="text-slate-900 font-medium text-right break-all">
                    {contactLink ? (
                      <a
                        href={contactLink.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={
                          contactLink.isWhatsApp
                            ? `Chat on WhatsApp (${contactInfo})`
                            : `Contact (${contactInfo})`
                        }
                        className="inline-flex items-center justify-end gap-1.5 text-emerald-800 hover:text-emerald-950 font-semibold underline decoration-emerald-700/40 underline-offset-2"
                      >
                        {contactLink.isWhatsApp && (
                          <MessageCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span>{contactInfo}</span>
                      </a>
                    ) : (
                      contactInfo
                    )}
                  </dd>
                </div>
              )}
              <div className="pt-2 flex items-center justify-between gap-4">
                <dt className="text-slate-500 font-medium">Edition</dt>
                <dd className="text-slate-900 font-mono-tabular text-right">
                  UTME {systemSettings.examYear} · Free Public Access
                </dd>
              </div>
            </dl>
          </div>

          <div className="lg:col-span-7 flex flex-col gap-6 justify-between">
            <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-6 space-y-2">
              <div className="flex items-center gap-2 text-amber-950">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                <h2 className="text-base font-bold">Disclaimer Note</h2>
              </div>
              <p className="text-sm text-amber-950/90 leading-relaxed">
                {disclaimerText}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
              <h2 className="text-base font-bold text-slate-900">
                Privacy Notice &amp; Data Retention Policy
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                We do not collect email addresses, phone numbers, National Identification Numbers (NIN),
                school names, or passwords from students. Only your chosen display name/nickname,
                selected department, practice answers, and hashed recovery code are stored so you can
                review your own practice history for up to <strong>{systemSettings.retentionDays} days</strong>{' '}
                in line with Nigeria Data Protection principles. All practice questions are clearly
                marked as Mock Practice Only.
              </p>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
};
