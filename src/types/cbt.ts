export type OptionLetter = 'A' | 'B' | 'C' | 'D';
export type AnswerChoice = '' | OptionLetter;
export type QuestionStatus = 'draft' | 'approved' | 'published' | 'archived';
export type AdminRole = 'super_admin' | 'content_manager';
export type AttemptStatus = 'in_progress' | 'submitted' | 'expired';
export type SubmissionReason = 'manual' | 'time_expired';
export type ReviewOutcome = 'correct' | 'incorrect' | 'unanswered';
export type CsvImportMode = 'upsert' | 'replace_subjects' | 'replace_all';
export type CsvStatusOverride = 'csv' | QuestionStatus;

export interface AdminAttemptSummary {
  id: string;
  guestId: string;
  studentName: string;
  departmentName: string;
  status: AttemptStatus;
  totalQuestions: number;
  startedAtMs: number;
  submittedAtMs?: number;
}

export interface Subject {
  id: string;
  code: string;
  name: string;
  isCompulsory: boolean;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface Topic {
  id: string;
  subjectId: string;
  name: string;
  isActive: boolean;
  createdAt?: string;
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
  ownerName?: string;
  ownerBio?: string;
  contactInfo?: string;
  ownerPhotoUrl?: string;
  disclaimerText?: string;
  updatedAt?: string;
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
