export type OptionLetter = 'A' | 'B' | 'C' | 'D';
export type AnswerChoice = '' | OptionLetter;
export type QuestionStatus = 'draft' | 'validation' | 'approved' | 'published' | 'archived';
export type AdminRole = 'super_admin' | 'content_manager';
export type AttemptStatus = 'in_progress' | 'submitted' | 'expired';
export type SubmissionReason = 'manual' | 'time_expired';
export type ReviewOutcome = 'correct' | 'incorrect' | 'unanswered';
export type CsvImportMode = 'upsert' | 'replace_subjects' | 'replace_all';
export type CsvStatusOverride = 'csv' | QuestionStatus;
export type SubjectVerificationStatus = 'active_bank' | 'verified_syllabus' | 'pending_review';
export type CombinationGuidanceType = 'general' | 'institution_varies';
export type CombinationVerificationStatus = 'verified' | 'varies_by_institution' | 'draft';
export type QuestionDifficulty = 'easy' | 'medium' | 'hard';
export type QuestionSourceType = 'manual' | 'csv' | 'seed' | 'ai_generated';
export type DuplicateReason = 'exact_stem' | 'near_duplicate' | 'similar_options';
export type OwnerPhotoSize = 'small' | 'medium' | 'large';
export type DirectMessageStatus = 'unread' | 'read';

export interface QuestionValidationChecks {
  syllabusAligned?: boolean;
  singleCorrectAnswer?: boolean;
  clearWording?: boolean;
  noFabricatedReference?: boolean;
  checkedBy?: string;
  checkedAt?: string;
  notes?: string;
}

export interface DuplicatePair {
  id: string;
  subjectId: string;
  reason: DuplicateReason;
  similarity: number;
  questionAId: string;
  questionBId: string;
  questionAText: string;
  questionBText: string;
  questionAStatus: QuestionStatus;
  questionBStatus: QuestionStatus;
}

export interface ReferenceChunk {
  id: string;
  label: string;
  chapter?: string;
  pageRange?: string;
  content: string;
  wordCount: number;
  uploadedBy: string;
  createdAt: string;
}

export interface ReferenceBook {
  id: string;
  title: string;
  author: string;
  subjectId: string;
  academicSession: string;
  status: 'awaiting_upload' | 'ready';
  notes?: string;
  chunks: ReferenceChunk[];
  createdAt: string;
  updatedAt: string;
}

export interface QuestionExposureRecord {
  questionId: string;
  subjectId: string;
  lastSeenMs: number;
  count: number;
  lastAttemptId?: string;
  lastCorrect?: boolean;
}

export interface QuestionStatsRecord {
  questionId: string;
  subjectId: string;
  exposures: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  lastExposedAtMs: number;
}

export interface OptionRemapMeta {
  /** Maps displayed option letter (A-D) to original option letter (A-D) */
  displayToOriginal: Record<OptionLetter, OptionLetter>;
  /** Remapped correct option letter as displayed to the candidate */
  displayedCorrectOption: OptionLetter;
}

export interface AdminAttemptSummary {
  id: string;
  guestId: string;
  studentName: string;
  departmentName: string;
  status: AttemptStatus;
  totalQuestions: number;
  startedAtMs: number;
  submittedAtMs?: number;
  subjectOrderRotated?: boolean;
}

export interface Subject {
  id: string;
  code: string;
  name: string;
  isCompulsory: boolean;
  isActive: boolean;
  syllabusVerified?: boolean;
  verificationStatus?: SubjectVerificationStatus;
  syllabusNote?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Topic {
  id: string;
  subjectId: string;
  name: string;
  subtopics?: string[];
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface Department {
  id: string;
  name: string;
  faculty: string;
  ibassReference: string;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface DepartmentSubjectCombination {
  id: string;
  departmentId: string;
  compulsorySubjectId: string;
  subjectIds: string[];
  alternativeSubjectIds?: string[];
  optionalCount?: number;
  guidanceType?: CombinationGuidanceType;
  verificationStatus?: CombinationVerificationStatus;
  verificationSource?: string;
  verificationDate?: string;
  academicSession?: string;
  notes?: string;
  isActive: boolean;
  updatedAt?: string;
}

export interface QuestionPublic {
  id: string;
  subjectId: string;
  topicId: string;
  stem: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  imageUrl?: string;
  status: QuestionStatus;
  isDemo: boolean;
  difficulty?: QuestionDifficulty;
  sourceType?: QuestionSourceType;
  sourceBookId?: string;
  sourceBookTitle?: string;
  sourceReference?: string;
  validationChecks?: QuestionValidationChecks;
  duplicateFlagIds?: string[];
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface QuestionKey {
  questionId: string;
  correctOption: OptionLetter;
  explanation: string;
  updatedAt?: string;
}

export interface QuestionFull extends QuestionPublic {
  correctOption: OptionLetter;
  explanation: string;
}

export interface ExaminationConfig {
  id: string;
  title: string;
  mode: 'FULL_UTME_MOCK';
  durationMinutes: number;
  englishQuestionCount: number;
  otherSubjectQuestionCount: number;
  totalQuestions: number;
  isPublished: boolean;
  updatedAt?: string;
}

export interface SystemSettings {
  id: string;
  platformName: string;
  examYear: number;
  retentionDays: number;
  isPublic: boolean;
  siteLive?: boolean;
  maintenanceMessage?: string;
  ownerName?: string;
  ownerBio?: string;
  contactInfo?: string;
  ownerPhotoUrl?: string;
  ownerPhotoSize?: OwnerPhotoSize;
  disclaimerText?: string;
  updatedAt?: string;
}

export interface DirectMessageRecord {
  id: string;
  senderName: string;
  senderContact?: string;
  message: string;
  status: DirectMessageStatus;
  createdAt: string;
}

export interface ExamQuestionClient {
  orderIndex: number;
  id: string;
  subjectId: string;
  subjectName: string;
  topicId: string;
  stem: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  imageUrl?: string;
  isDemo: boolean;
}

export interface AttemptAnswerState {
  questionId: string;
  selectedOption: AnswerChoice;
  isFlagged: boolean;
  updatedAtMs: number;
}

export interface ActiveAttemptPayload {
  attemptId: string;
  attemptToken: string;
  guestId: string;
  recoveryTokenHash: string;
  studentName: string;
  departmentId: string;
  departmentName: string;
  examinationId: string;
  examinationTitle: string;
  subjects: Subject[];
  subjectOrderRotated?: boolean;
  startedAtMs: number;
  expiresAtMs: number;
  serverNowMs: number;
  durationMinutes: number;
  totalQuestions: number;
  status: AttemptStatus;
  questions: ExamQuestionClient[];
  answers: Record<string, AttemptAnswerState>;
}

export interface ReviewItem {
  orderIndex: number;
  questionId: string;
  subjectId: string;
  subjectName: string;
  stem: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  imageUrl?: string;
  selectedOption: AnswerChoice;
  correctOption: OptionLetter;
  explanation: string;
  outcome: ReviewOutcome;
  isFlagged: boolean;
  isDemo: boolean;
}

export interface ExaminationResult {
  id: string;
  attemptId: string;
  guestId: string;
  recoveryTokenHash: string;
  studentName: string;
  departmentId: string;
  departmentName: string;
  examDateIso: string;
  durationMinutes: number;
  timeSpentSeconds: number;
  totalQuestions: number;
  correctAnswers: number;
  incorrectAnswers: number;
  unansweredQuestions: number;
  practiceScore: number;
  percentage: number;
  submissionReason: SubmissionReason;
  isPracticeOnly: true;
  reviewItems: ReviewItem[];
  createdAt?: string;
}

export interface GuestSessionResponse {
  guestId: string;
  guestSessionToken: string;
  recoveryCode: string;
  recoveryTokenHash: string;
  studentName: string;
  department: Department;
  subjects: Subject[];
  combination: DepartmentSubjectCombination;
  isCustomDepartment?: boolean;
  customElectiveSubjectIds?: string[];
}

export interface AdministratorRecord {
  uid?: string;
  email: string;
  displayName: string;
  role: AdminRole;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AuditLogEntry {
  id: string;
  actorEmail: string;
  actorRole: AdminRole;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
  createdAt: string;
}
