import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  KeyRound,
  MessageCircle,
  Quote,
  Search,
  Send,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import type {
  Department,
  DepartmentSubjectCombination,
  ExaminationConfig,
  OwnerPhotoSize,
  Subject,
  SystemSettings,
} from '../types/cbt.ts';
import { submitDirectMessageData } from '../services/cbtClient.ts';
import { resolveCombinationSubjects } from '../utils/examLogic.ts';
import {
  filterAndRankDepartments,
  formatProfessionalTitleCase,
  normalizeLookupKey,
} from '../utils/textFormat.ts';
import {
  buildContactHref,
  MAX_LENGTHS,
  sanitizeOwnerPhotoUrl,
  validateDirectMessageInput,
} from '../utils/validation.ts';
import heroCbtImg from '../assets/images/hero_cbt_study_1797534310203.jpg';

const POPULAR_PROGRAMME_NAMES = [
  'Computer Science',
  'Software Engineering',
  'Cyber Security',
  'Information Technology',
  'Medicine and Surgery',
  'Nursing Science',
  'Health Information Management',
  'Law (LL.B)',
];

const OWNER_PHOTO_SIZE_CLASSES: Record<OwnerPhotoSize, string> = {
  small: 'w-16 h-20',
  medium: 'w-24 h-28',
  large: 'w-32 h-40',
};

function renderHighlightedMatch(text: string, rawQuery: string): React.ReactNode {
  const trimmed = rawQuery.trim();
  if (!trimmed) return text;
  const tokens = trimmed
    .split(/\s+/)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .filter((t) => t.length >= 1);
  if (tokens.length === 0) return text;
  const regex = new RegExp(`(${tokens.join('|')})`, 'gi');
  const parts = text.split(regex);
  const lowerTokens = new Set(trimmed.toLowerCase().split(/\s+/).filter(Boolean));
  return parts.map((part, idx) =>
    lowerTokens.has(part.toLowerCase()) ||
    tokens.some((tok) => new RegExp(`^${tok}$`, 'i').test(part)) ? (
      <mark
        key={idx}
        className="bg-emerald-100/90 text-emerald-950 font-bold rounded-[2px]"
      >
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    ),
  );
}

interface GuestEntryViewProps {
  departments: Department[];
  combinations: DepartmentSubjectCombination[];
  subjects: Subject[];
  examination: ExaminationConfig;
  systemSettings: SystemSettings;
  publishedCountsBySubject: Record<string, number>;
  loadingCatalog: boolean;
  onCreateGuestSession: (params: {
    studentName: string;
    departmentId?: string;
    customDepartmentName?: string;
    customElectiveSubjectIds?: string[];
  }) => Promise<void>;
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
  const [departmentInput, setDepartmentInput] = useState('');
  const [selectedDepartmentId, setSelectedDepartmentId] = useState('');
  const [showDeptSuggestions, setShowDeptSuggestions] = useState(false);
  const [isTypingSearch, setIsTypingSearch] = useState(false);
  const [activeOptionIndex, setActiveOptionIndex] = useState(-1);
  const deptInputRef = useRef<HTMLInputElement | null>(null);
  const listboxRef = useRef<HTMLDivElement | null>(null);
  const [customElectives, setCustomElectives] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [ownerPhotoFailed, setOwnerPhotoFailed] = useState(false);

  // Direct message form state
  const [msgSenderName, setMsgSenderName] = useState('');
  const [msgSenderContact, setMsgSenderContact] = useState('');
  const [msgBody, setMsgBody] = useState('');
  const [msgSending, setMsgSending] = useState(false);
  const [msgFeedback, setMsgFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setOwnerPhotoFailed(false);
  }, [systemSettings.ownerPhotoUrl]);

  const activeDepartments = useMemo(
    () => departments.filter((d) => d.isActive),
    [departments],
  );

  // When a programme is already selected and user opens dropdown without typing,
  // show all catalogued programmes so they can easily switch or browse.
  const effectiveSearchQuery =
    selectedDepartmentId && !isTypingSearch ? '' : departmentInput;

  const quickPickDepartments = useMemo(() => {
    if (effectiveSearchQuery.trim()) return [];
    const byKey = new Map(activeDepartments.map((d) => [normalizeLookupKey(d.name), d]));
    return POPULAR_PROGRAMME_NAMES.map((name) => byKey.get(normalizeLookupKey(name))).filter(
      (d): d is Department => Boolean(d),
    );
  }, [activeDepartments, effectiveSearchQuery]);

  const activeElectivePool = useMemo(
    () =>
      subjects
        .filter((s) => s.isActive && !s.isCompulsory && s.id !== 'eng')
        .sort((a, b) => a.name.localeCompare(b.name)),
    [subjects],
  );

  const filteredDepartments = useMemo(
    () => filterAndRankDepartments(activeDepartments, effectiveSearchQuery),
    [activeDepartments, effectiveSearchQuery],
  );

  const groupedFilteredDepartments = useMemo(() => {
    if (effectiveSearchQuery.trim()) {
      // During live search, keep the single ranked list flat so prefix/exact matches sit right at the top.
      return filteredDepartments.length > 0
        ? [{ faculty: 'Matching Programmes', items: filteredDepartments }]
        : [];
    }
    const popularIds = new Set(quickPickDepartments.map((d) => d.id));
    const groups: { faculty: string; items: Department[] }[] = [];
    const map = new Map<string, Department[]>();
    for (const dept of filteredDepartments) {
      if (popularIds.has(dept.id)) continue;
      const fac = dept.faculty || 'General Programmes';
      const existing = map.get(fac);
      if (existing) {
        existing.push(dept);
      } else {
        const list = [dept];
        map.set(fac, list);
        groups.push({ faculty: fac, items: list });
      }
    }
    return groups;
  }, [effectiveSearchQuery, filteredDepartments, quickPickDepartments]);

  const orderedDropdownItems = useMemo(() => {
    const items: Department[] = [...quickPickDepartments];
    for (const group of groupedFilteredDepartments) {
      items.push(...group.items);
    }
    return items;
  }, [quickPickDepartments, groupedFilteredDepartments]);

  useEffect(() => {
    if (!showDeptSuggestions || activeOptionIndex < 0) return;
    const optEl = listboxRef.current?.querySelector<HTMLElement>(
      `[data-option-index="${activeOptionIndex}"]`,
    );
    optEl?.scrollIntoView({ block: 'nearest' });
  }, [activeOptionIndex, showDeptSuggestions]);

  const selectedDepartment = useMemo(
    () => activeDepartments.find((d) => d.id === selectedDepartmentId) ?? null,
    [activeDepartments, selectedDepartmentId],
  );

  const isCustomDepartmentMode =
    !selectedDepartment && departmentInput.trim().length >= 2;

  const selectedCombination = useMemo(
    () =>
      selectedDepartment
        ? combinations.find((c) => c.departmentId === selectedDepartment.id) ?? null
        : null,
    [combinations, selectedDepartment],
  );

  const resolvedSubjects = useMemo(() => {
    if (!selectedCombination) return [];
    return resolveCombinationSubjects(selectedCombination, subjects);
  }, [selectedCombination, subjects]);

  const handleSelectSuggestion = (dept: Department) => {
    setSelectedDepartmentId(dept.id);
    setDepartmentInput(dept.name);
    setIsTypingSearch(false);
    setShowDeptSuggestions(false);
    setActiveOptionIndex(-1);
    setErrorMsg('');
  };

  const handleDepartmentInputChange = (val: string) => {
    setDepartmentInput(val);
    setIsTypingSearch(true);
    setShowDeptSuggestions(true);
    setActiveOptionIndex(val.trim() ? 0 : -1);
    const lookup = normalizeLookupKey(val);
    const exactMatch = activeDepartments.find((d) => normalizeLookupKey(d.name) === lookup);
    if (exactMatch) {
      setSelectedDepartmentId(exactMatch.id);
    } else {
      setSelectedDepartmentId('');
    }
  };

  const handleClearDepartment = () => {
    setDepartmentInput('');
    setSelectedDepartmentId('');
    setIsTypingSearch(false);
    setActiveOptionIndex(-1);
    setShowDeptSuggestions(true);
    setErrorMsg('');
    deptInputRef.current?.focus();
  };

  const handleDepartmentKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setShowDeptSuggestions(false);
      setActiveOptionIndex(-1);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!showDeptSuggestions) {
        setShowDeptSuggestions(true);
        setActiveOptionIndex(orderedDropdownItems.length > 0 ? 0 : -1);
        return;
      }
      if (orderedDropdownItems.length === 0) return;
      setActiveOptionIndex((prev) => (prev + 1) % orderedDropdownItems.length);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!showDeptSuggestions || orderedDropdownItems.length === 0) return;
      setActiveOptionIndex((prev) =>
        prev <= 0 ? orderedDropdownItems.length - 1 : prev - 1,
      );
      return;
    }
    if (e.key === 'Enter' && showDeptSuggestions && activeOptionIndex >= 0) {
      const target = orderedDropdownItems[activeOptionIndex];
      if (target) {
        e.preventDefault();
        handleSelectSuggestion(target);
      }
    }
  };

  const handleDepartmentBlur = () => {
    window.setTimeout(() => {
      setShowDeptSuggestions(false);
      setIsTypingSearch(false);
      setActiveOptionIndex(-1);
      if (departmentInput.trim()) {
        const formatted = formatProfessionalTitleCase(departmentInput);
        setDepartmentInput(formatted);
        const lookup = normalizeLookupKey(formatted);
        const exactMatch = activeDepartments.find((d) => normalizeLookupKey(d.name) === lookup);
        if (exactMatch) {
          setSelectedDepartmentId(exactMatch.id);
          setDepartmentInput(exactMatch.name);
        }
      }
    }, 160);
  };

  const toggleCustomElective = (subjectId: string) => {
    setCustomElectives((prev) => {
      if (prev.includes(subjectId)) return prev.filter((id) => id !== subjectId);
      if (prev.length >= 3) return prev;
      return [...prev, subjectId];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanedName = formatProfessionalTitleCase(studentName);
    if (cleanedName.length < 2) {
      setErrorMsg('Please enter your name or nickname (at least 2 characters).');
      return;
    }

    const formattedDept = formatProfessionalTitleCase(departmentInput);
    if (!selectedDepartment && formattedDept.length < 2) {
      setErrorMsg('Please type or select your intended department or programme.');
      return;
    }

    if (!selectedDepartment && customElectives.length !== 3) {
      setErrorMsg(
        'Since you entered a custom programme name, please select exactly 3 elective subjects below (Use of English is compulsory).',
      );
      return;
    }

    if (!examination.isPublished) {
      setErrorMsg('The Full UTME Mock examination is currently paused by the administrator.');
      return;
    }

    try {
      setSubmitting(true);
      setStudentName(cleanedName);
      setDepartmentInput(selectedDepartment ? selectedDepartment.name : formattedDept);
      await onCreateGuestSession(
        selectedDepartment
          ? { studentName: cleanedName, departmentId: selectedDepartment.id }
          : {
              studentName: cleanedName,
              customDepartmentName: formattedDept,
              customElectiveSubjectIds: customElectives,
            },
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start guest session.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendDirectMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsgFeedback(null);
    const check = validateDirectMessageInput({
      senderName: msgSenderName,
      senderContact: msgSenderContact,
      message: msgBody,
    });
    if (!check.valid) {
      setMsgFeedback({ type: 'err', text: check.error || 'Please write a valid message.' });
      return;
    }
    try {
      setMsgSending(true);
      await submitDirectMessageData({
        senderName: msgSenderName,
        senderContact: msgSenderContact,
        message: msgBody,
      });
      setMsgBody('');
      setMsgFeedback({
        type: 'ok',
        text: 'Thank you! Your message has been sent directly to the platform administrator.',
      });
    } catch (err) {
      setMsgFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to send your message right now.',
      });
    } finally {
      setMsgSending(false);
    }
  };

  const ownerName = systemSettings.ownerName?.trim() || 'NaijaPrep UTME Initiative';
  const ownerBio =
    systemSettings.ownerBio?.trim() ||
    'Independent free UTME Computer-Based Practice portal built for Nigerian prospective university candidates.';
  const contactInfo = systemSettings.contactInfo?.trim() || '';
  const contactLink = buildContactHref(contactInfo);
  const displayContact = contactLink?.isWhatsApp ? 'Chat on WhatsApp' : contactInfo;
  const safeOwnerPhoto = sanitizeOwnerPhotoUrl(systemSettings.ownerPhotoUrl);
  const ownerPhotoSize: OwnerPhotoSize =
    systemSettings.ownerPhotoSize === 'small' || systemSettings.ownerPhotoSize === 'large'
      ? systemSettings.ownerPhotoSize
      : 'medium';
  const ownerPhotoClass = OWNER_PHOTO_SIZE_CLASSES[ownerPhotoSize];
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
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-sm font-bold text-slate-900 truncate">
                  {systemSettings.platformName}
                </p>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
                  <span className="truncate">Operated by {ownerName}</span>
                  {contactInfo &&
                    (contactLink ? (
                      <a
                        href={contactLink.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={
                          contactLink.isWhatsApp
                            ? 'Chat on WhatsApp'
                            : `Contact (${displayContact})`
                        }
                        className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100 hover:border-emerald-300 transition-colors whitespace-nowrap"
                      >
                        {contactLink.isWhatsApp && (
                          <MessageCircle className="w-3 h-3 text-emerald-700 shrink-0" aria-hidden="true" />
                        )}
                        <span>
                          {contactLink.isWhatsApp ? 'Chat on WhatsApp' : displayContact}
                        </span>
                      </a>
                    ) : (
                      <span>{displayContact}</span>
                    ))}
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-emerald-800 tracking-wide">
                Free Public UTME {systemSettings.examYear} Practice · No Sign-Up Required
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 leading-tight text-balance">
                Full UTME Mock Examination Portal
              </h1>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed text-justify [hyphens:auto]">
                Enter your name and intended university programme. Subject combinations load
                automatically for catalogued courses, or pick your 3 electives for any custom course.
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
                onBlur={() => {
                  if (studentName.trim()) {
                    setStudentName(formatProfessionalTitleCase(studentName));
                  }
                }}
                placeholder="e.g., Isyaku Ibrahim"
                className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
              />
            </div>

            <div className="space-y-1.5 relative">
              <label htmlFor="department-input" className="block text-sm font-semibold text-slate-800">
                2. Department / Intended Programme
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  ref={deptInputRef}
                  id="department-input"
                  name="departmentName"
                  type="text"
                  role="combobox"
                  aria-expanded={showDeptSuggestions}
                  aria-autocomplete="list"
                  aria-controls="department-suggestions-listbox"
                  aria-activedescendant={
                    showDeptSuggestions && activeOptionIndex >= 0 && orderedDropdownItems[activeOptionIndex]
                      ? `dept-opt-${orderedDropdownItems[activeOptionIndex].id}`
                      : undefined
                  }
                  autoComplete="off"
                  required
                  disabled={loadingCatalog}
                  value={departmentInput}
                  onFocus={() => {
                    setShowDeptSuggestions(true);
                    setIsTypingSearch(false);
                    setActiveOptionIndex(-1);
                  }}
                  onBlur={handleDepartmentBlur}
                  onKeyDown={handleDepartmentKeyDown}
                  onChange={(e) => handleDepartmentInputChange(e.target.value)}
                  placeholder={
                    loadingCatalog
                      ? 'Loading verified programmes...'
                      : 'Start typing or select your programme...'
                  }
                  className={`w-full rounded-lg border border-slate-300 bg-white pl-10 py-3 text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700 ${
                    departmentInput ? 'pr-16' : 'pr-10'
                  }`}
                />
                <div className="absolute inset-y-0 right-0 flex items-center pr-1.5 gap-0.5">
                  {departmentInput && !loadingCatalog && (
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-label="Clear programme search"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleClearDepartment();
                      }}
                      className="p-1.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    tabIndex={-1}
                    disabled={loadingCatalog}
                    aria-label="Toggle programme dropdown"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setIsTypingSearch(false);
                      setActiveOptionIndex(-1);
                      setShowDeptSuggestions((prev) => !prev);
                    }}
                    className="p-1.5 rounded text-slate-500 hover:text-emerald-800 disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    <ChevronDown
                      className={`w-4 h-4 transition-transform duration-150 ${
                        showDeptSuggestions ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>

              {showDeptSuggestions && (
                <div
                  ref={listboxRef}
                  id="department-suggestions-listbox"
                  role="listbox"
                  className="absolute left-0 right-0 z-30 mt-1 max-h-72 overflow-y-auto editorial-scroll rounded-lg border border-slate-200 bg-white shadow-xl"
                >
                  <div className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-600">
                    <span>
                      {effectiveSearchQuery.trim()
                        ? `Matches for "${effectiveSearchQuery.trim()}"`
                        : 'Popular & catalogued programmes'}
                    </span>
                    <span className="font-mono-tabular">
                      {filteredDepartments.length} of {activeDepartments.length}
                    </span>
                  </div>

                  {orderedDropdownItems.length === 0 ? (
                    <div className="px-4 py-4 text-xs text-slate-600 space-y-1">
                      <p className="font-semibold text-slate-800">
                        No catalogued match for &ldquo;{departmentInput.trim()}&rdquo;
                      </p>
                      <p className="leading-relaxed">
                        You can still use this as a custom programme name and pick your 3 elective subjects below.
                      </p>
                    </div>
                  ) : (
                    <>
                      {quickPickDepartments.length > 0 && (
                        <div>
                          <div className="sticky top-[29px] z-10 bg-slate-100 border-y border-slate-200 px-3 py-1 text-[11px] font-semibold text-slate-800">
                            Popular Programmes
                          </div>
                          <ul className="divide-y divide-slate-100">
                            {quickPickDepartments.map((dept, popIdx) => {
                              const isSelected = dept.id === selectedDepartmentId;
                              const isHighlighted = popIdx === activeOptionIndex;
                              return (
                                <li
                                  key={`pop-${dept.id}`}
                                  id={`dept-opt-${dept.id}`}
                                  data-option-index={popIdx}
                                  role="option"
                                  aria-selected={isSelected}
                                >
                                  <button
                                    type="button"
                                    onMouseEnter={() => setActiveOptionIndex(popIdx)}
                                    onMouseDown={(e) => {
                                      e.preventDefault();
                                      handleSelectSuggestion(dept);
                                    }}
                                    className={`w-full text-left px-4 py-2.5 transition-colors cursor-pointer flex items-center justify-between gap-2 border-l-2 ${
                                      isHighlighted
                                        ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                                        : isSelected
                                        ? 'border-emerald-500 bg-emerald-50/70 text-emerald-900'
                                        : 'border-transparent text-slate-900 hover:bg-emerald-50'
                                    }`}
                                  >
                                    <span className="text-sm font-medium truncate flex items-center gap-1.5">
                                      {isSelected && (
                                        <Check className="w-3.5 h-3.5 text-emerald-800 shrink-0" aria-hidden="true" />
                                      )}
                                      <span className="truncate">
                                        {renderHighlightedMatch(dept.name, effectiveSearchQuery)}
                                      </span>
                                    </span>
                                    <span className="text-[11px] text-slate-500 shrink-0">
                                      {dept.faculty}
                                    </span>
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      )}

                      {(() => {
                        let runningIndex = quickPickDepartments.length;
                        return groupedFilteredDepartments.map((group) => (
                          <div key={group.faculty}>
                            <div className="sticky top-[29px] z-10 bg-emerald-50 border-y border-emerald-200/70 px-3 py-1 text-[11px] font-semibold text-emerald-900">
                              {group.faculty}
                            </div>
                            <ul className="divide-y divide-slate-100">
                              {group.items.map((dept) => {
                                const currentIndex = runningIndex++;
                                const isSelected = dept.id === selectedDepartmentId;
                                const isHighlighted = currentIndex === activeOptionIndex;
                                return (
                                  <li
                                    key={dept.id}
                                    id={`dept-opt-${dept.id}`}
                                    data-option-index={currentIndex}
                                    role="option"
                                    aria-selected={isSelected}
                                  >
                                    <button
                                      type="button"
                                      onMouseEnter={() => setActiveOptionIndex(currentIndex)}
                                      onMouseDown={(e) => {
                                        e.preventDefault();
                                        handleSelectSuggestion(dept);
                                      }}
                                      className={`w-full text-left px-4 py-2 transition-colors cursor-pointer flex items-center justify-between gap-2 border-l-2 ${
                                        isHighlighted
                                          ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                                          : isSelected
                                          ? 'border-emerald-500 bg-emerald-50/70 text-emerald-900'
                                          : 'border-transparent text-slate-900 hover:bg-emerald-50'
                                      }`}
                                    >
                                      <span className="text-sm font-medium truncate flex items-center gap-1.5">
                                        {isSelected && (
                                          <Check className="w-3.5 h-3.5 text-emerald-800 shrink-0" aria-hidden="true" />
                                        )}
                                        <span className="truncate">
                                          {renderHighlightedMatch(dept.name, effectiveSearchQuery)}
                                        </span>
                                      </span>
                                      {effectiveSearchQuery.trim() && (
                                        <span className="text-[11px] text-slate-500 shrink-0">
                                          {dept.faculty}
                                        </span>
                                      )}
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        ));
                      })()}
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Subject Combination Display */}
            {selectedDepartment && resolvedSubjects.length === 4 && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-emerald-900">
                    {selectedCombination?.guidanceType === 'general'
                      ? 'General UTME Subject Guidance'
                      : 'Practice Subject Combination'}
                  </span>
                  <span className="text-xs text-emerald-800 font-mono-tabular">
                    {selectedCombination?.academicSession || '2026/2027'} · 4 Subjects
                  </span>
                </div>
                {selectedCombination?.guidanceType === 'institution_varies' && (
                  <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5 leading-relaxed text-justify [hyphens:auto]">
                    Elective requirements for {selectedDepartment.name} may vary by institution. Please confirm your official 4-subject combination before UTME registration (see the Disclaimer Note below).
                  </p>
                )}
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
                <p className="text-[11px] text-slate-500 leading-relaxed text-justify [hyphens:auto]">
                  For mock practice guidance only. See the Disclaimer Note below for the official source of reference.
                </p>
              </div>
            )}

            {/* Custom Department Elective Subject Picker */}
            {isCustomDepartmentMode && (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-amber-950">
                    Custom Programme: Select 3 Elective Subjects
                  </span>
                  <span className="text-xs text-amber-900 font-mono-tabular">
                    {customElectives.length}/3 selected
                  </span>
                </div>
                <p className="text-xs text-amber-900/90 leading-relaxed text-justify [hyphens:auto]">
                  <strong>Use of English</strong> is automatically included as compulsory. Please
                  confirm your official 4-subject combination before registering for the real UTME
                  (see the Disclaimer Note below for the official source of reference).
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {activeElectivePool.map((sub) => {
                    const checked = customElectives.includes(sub.id);
                    const disabled = !checked && customElectives.length >= 3;
                    return (
                      <label
                        key={sub.id}
                        className={`flex items-center gap-2 rounded-md border px-2.5 py-2 text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'bg-emerald-900 text-white border-emerald-900'
                            : disabled
                              ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                              : 'bg-white text-slate-800 border-slate-200 hover:border-emerald-500'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={disabled}
                          onChange={() => toggleCustomElective(sub.id)}
                          className="sr-only"
                        />
                        <span className="truncate font-medium">{sub.name}</span>
                      </label>
                    );
                  })}
                </div>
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
              <p className="text-xs text-slate-600 leading-relaxed">
                Continuous timer protected against clock tampering.
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <div className="flex items-center gap-2 text-emerald-800 text-xs font-semibold">
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                Zero Registration
              </div>
              <p className="text-lg font-bold text-slate-900">Guest Access</p>
              <p className="text-xs text-slate-600 leading-relaxed">
                No email, phone number, NIN, or payment required.
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <div className="flex items-center gap-2 text-emerald-800 text-xs font-semibold">
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                Recovery Code
              </div>
              <p className="text-lg font-bold text-slate-900">Cross-Device</p>
              <p className="text-xs text-slate-600 leading-relaxed">
                Save your code to view history on another device.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Platform Brand, Owner Passport, Dedication & Disclaimer */}
      <section className="space-y-6">
        {/* Row 1: Compact Executive Owner Card + Dedicated Scrollable Dedication Message */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5 shadow-xs">
            <div className="flex items-center gap-4">
              {safeOwnerPhoto && !ownerPhotoFailed ? (
                <img
                  src={safeOwnerPhoto}
                  alt={`${ownerName} passport photograph`}
                  referrerPolicy="no-referrer"
                  onError={() => setOwnerPhotoFailed(true)}
                  className={`${ownerPhotoClass} rounded-xl object-cover object-top border border-slate-200 shrink-0 bg-slate-100`}
                />
              ) : (
                <div
                  aria-label="Owner passport photo slot"
                  className={`${ownerPhotoClass} rounded-xl border border-slate-200 bg-slate-100 text-slate-400 flex flex-col items-center justify-center shrink-0 text-center px-1`}
                >
                  <User className="w-7 h-7 mb-1" aria-hidden="true" />
                  <span className="text-[10px] font-medium leading-tight text-slate-500">
                    Owner Portrait
                  </span>
                </div>
              )}

              <div className="space-y-1 min-w-0">
                <p className="text-xs font-semibold text-emerald-800">
                  Platform Brand &amp; Ownership
                </p>
                <h2 className="text-lg font-bold text-slate-900 leading-snug truncate">
                  {ownerName}
                </h2>
                <p className="text-xs text-slate-600 truncate">
                  {systemSettings.platformName}
                </p>
              </div>
            </div>

            <div className="space-y-4">
              <dl className="divide-y divide-slate-100 border-t border-slate-200/80 text-xs">
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-slate-500 font-medium">Brand Name</dt>
                  <dd className="text-slate-900 font-semibold text-right">
                    {systemSettings.platformName}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-slate-500 font-medium">Owned &amp; Operated By</dt>
                  <dd className="text-slate-900 font-semibold text-right">{ownerName}</dd>
                </div>
                {contactInfo && (
                  <div className="py-2.5 flex items-center justify-between gap-4">
                    <dt className="text-slate-500 font-medium">
                      {contactLink?.isWhatsApp ? 'WhatsApp' : 'Contact'}
                    </dt>
                    <dd className="text-slate-900 font-medium text-right">
                      {contactLink?.isWhatsApp ? 'Private direct chat' : displayContact}
                    </dd>
                  </div>
                )}
                <div className="pt-2.5 flex items-center justify-between gap-4">
                  <dt className="text-slate-500 font-medium">Edition</dt>
                  <dd className="text-slate-900 font-mono-tabular text-right">
                    UTME {systemSettings.examYear} · Free Public Access
                  </dd>
                </div>
              </dl>

              {contactInfo && contactLink && (
                <a
                  href={contactLink.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={
                    contactLink.isWhatsApp
                      ? 'Chat on WhatsApp'
                      : `Contact (${displayContact})`
                  }
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 transition-colors"
                >
                  {contactLink.isWhatsApp && (
                    <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {contactLink.isWhatsApp
                      ? 'Chat on WhatsApp'
                      : `Contact · ${displayContact}`}
                  </span>
                </a>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-3 shadow-xs">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200/80 text-emerald-800 flex items-center justify-center shrink-0">
                  <Quote className="w-4 h-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-slate-900 truncate">
                    Dedication Message
                  </h2>
                  <p className="text-xs text-slate-500 truncate">
                    A note from {ownerName} to candidates
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap shrink-0">
                Scroll to read
              </span>
            </div>

            <div
              tabIndex={0}
              aria-label="Owner dedication message"
              className="flex-1 min-h-[220px] max-h-[320px] overflow-y-auto editorial-scroll rounded-lg bg-slate-50 border border-slate-200/80 px-4 py-3.5 focus:outline-none focus:ring-2 focus:ring-emerald-700/40"
            >
              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                {ownerBio}
              </p>
            </div>
          </div>
        </div>

        {/* Row 2: Disclaimer Note + Privacy Policy */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-7 bg-amber-50 border border-amber-200 rounded-xl p-6 space-y-3 shadow-xs">
            <div className="flex items-center gap-2 text-amber-950">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
              <h2 className="text-base font-bold">Disclaimer Note</h2>
            </div>
            <p className="text-sm text-amber-950/90 leading-relaxed">
              {disclaimerText}
            </p>
            <p className="text-xs text-amber-950 bg-amber-100/80 border border-amber-300/70 rounded-lg px-3.5 py-2.5 leading-relaxed">
              <strong>Official Source of Reference — IBASS:</strong> All subject combinations shown
              on this portal are provided strictly for independent mock practice guidance. The
              official <strong>JAMB Integrated Brochure and Syllabus System (IBASS)</strong> is
              the sole authoritative source of reference and owner of official admission
              requirements. Because requirements may differ across institutions, always confirm
              your official combination directly from IBASS before UTME registration.
            </p>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-3 shadow-xs">
            <div className="flex items-center gap-2 text-slate-900">
              <ShieldCheck className="w-4 h-4 text-emerald-800 shrink-0" aria-hidden="true" />
              <h2 className="text-base font-bold">
                Privacy Notice &amp; Data Retention
              </h2>
            </div>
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

        {/* Direct Message to Platform Admin */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-emerald-900">
              <MessageCircle className="w-5 h-5 text-emerald-700 shrink-0" aria-hidden="true" />
              <h2 className="text-lg font-bold text-slate-900">Send a Direct Message</h2>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed text-justify [hyphens:auto]">
              Have feedback, a question correction, a missing course request, or a message of
              encouragement? Write directly to the platform owner&apos;s dashboard below. Your name
              and contact are completely optional — include your WhatsApp number or email only if
              you would like a direct reply.
            </p>
          </div>

          <form onSubmit={handleSendDirectMessage} className="space-y-4" noValidate>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label htmlFor="dm-sender-name" className="block text-xs font-semibold text-slate-800">
                  Your Name (optional)
                </label>
                <input
                  id="dm-sender-name"
                  type="text"
                  maxLength={MAX_LENGTHS.messageSenderName}
                  value={msgSenderName}
                  onChange={(e) => setMsgSenderName(e.target.value)}
                  onBlur={() => {
                    if (msgSenderName.trim()) {
                      setMsgSenderName(formatProfessionalTitleCase(msgSenderName));
                    }
                  }}
                  placeholder="e.g., Isyaku Ibrahim"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="dm-sender-contact" className="block text-xs font-semibold text-slate-800">
                  WhatsApp or Email for Reply (optional)
                </label>
                <input
                  id="dm-sender-contact"
                  type="text"
                  maxLength={MAX_LENGTHS.messageSenderContact}
                  value={msgSenderContact}
                  onChange={(e) => setMsgSenderContact(e.target.value)}
                  placeholder="e.g., 0803 000 0000 or name@example.com"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700"
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="dm-message-body" className="block text-xs font-semibold text-slate-800">
                  Message
                </label>
                <span className="text-[11px] text-slate-500 font-mono-tabular">
                  {msgBody.length}/{MAX_LENGTHS.messageBody}
                </span>
              </div>
              <textarea
                id="dm-message-body"
                rows={3}
                required
                minLength={5}
                maxLength={MAX_LENGTHS.messageBody}
                value={msgBody}
                onChange={(e) => setMsgBody(e.target.value)}
                placeholder="Write a short message, suggestion, prayer, or course request..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700 focus:border-emerald-700 resize-y"
              />
            </div>

            {msgFeedback && (
              <div
                role={msgFeedback.type === 'err' ? 'alert' : 'status'}
                className={`rounded-lg border px-4 py-2.5 text-sm font-medium ${
                  msgFeedback.type === 'ok'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-red-200 bg-red-50 text-red-800'
                }`}
              >
                {msgFeedback.text}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500 text-justify [hyphens:auto]">
                Messages are delivered privately to the administrator inbox only and are never
                displayed publicly.
              </p>
              <button
                type="submit"
                disabled={msgSending}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Send className="w-4 h-4 shrink-0" aria-hidden="true" />
                {msgSending ? 'Sending...' : 'Send Message'}
              </button>
            </div>
          </form>
        </div>
      </section>
    </main>
  );
};
