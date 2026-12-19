import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase.ts';
import type {
  ActiveAttemptPayload,
  AdministratorRecord,
  AttemptAnswerState,
  AuditLogEntry,
  Department,
  DepartmentSubjectCombination,
  DirectMessageRecord,
  DirectMessageStatus,
  ExaminationConfig,
  ExaminationResult,
  GuestSessionResponse,
  QuestionFull,
  Subject,
  SystemSettings,
  Topic,
} from '../types/cbt.ts';

export interface QuestionBankStateDoc {
  id: 'global';
  hideAllSeedQuestions: boolean;
  hiddenSeedIds: string[];
  isPublic: true;
}

export function sanitizeAuditTargetId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_.@+\-]+/g, '_').slice(0, 254);
  if (cleaned.length >= 3) return cleaned;
  return `${cleaned || 'doc'}_id`.slice(0, 254).padEnd(3, '_');
}

function isPermissionDenied(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('Missing or insufficient permissions') || msg.includes('PERMISSION_DENIED');
}

export async function syncGuestRecoveryToFirestore(session: GuestSessionResponse): Promise<void> {
  const path = `guest_recovery_tokens/${session.recoveryTokenHash}`;
  const now = Date.now();
  try {
    await setDoc(doc(db, 'guest_recovery_tokens', session.recoveryTokenHash), {
      tokenHash: session.recoveryTokenHash,
      guestId: session.guestId,
      studentName: session.studentName,
      departmentId: session.department.id,
      departmentName: session.department.name,
      resultIds: [],
      createdAtMs: now,
      updatedAtMs: now,
    });
  } catch (error) {
    if (isPermissionDenied(error)) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
    throw error;
  }
}

export async function syncAttemptStartToFirestore(attempt: ActiveAttemptPayload): Promise<void> {
  const path = `examination_attempts/${attempt.attemptId}`;
  try {
    await setDoc(doc(db, 'examination_attempts', attempt.attemptId), {
      id: attempt.attemptId,
      guestId: attempt.guestId,
      recoveryTokenHash: attempt.recoveryTokenHash,
      studentName: attempt.studentName,
      departmentId: attempt.departmentId,
      departmentName: attempt.departmentName,
      examinationId: attempt.examinationId,
      subjectIds: attempt.subjects.map((s) => s.id),
      status: 'in_progress',
      startedAtMs: attempt.startedAtMs,
      expiresAtMs: attempt.expiresAtMs,
      durationMinutes: attempt.durationMinutes,
      totalQuestions: attempt.totalQuestions,
      answeredCount: 0,
      flaggedCount: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isPermissionDenied(error)) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
    throw error;
  }
}

export async function syncAnswerToFirestore(
  attemptId: string,
  answer: AttemptAnswerState,
): Promise<void> {
  const answerId = `${attemptId}_${answer.questionId}`;
  const path = `attempt_answers/${answerId}`;
  try {
    await setDoc(doc(db, 'attempt_answers', answerId), {
      id: answerId,
      attemptId,
      questionId: answer.questionId,
      selectedOption: answer.selectedOption,
      isFlagged: answer.isFlagged,
      updatedAtMs: answer.updatedAtMs,
    });
  } catch (error) {
    if (isPermissionDenied(error)) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
    throw error;
  }
}

export async function syncResultToFirestore(result: ExaminationResult): Promise<void> {
  const resultPath = `examination_results/${result.id}`;
  try {
    await setDoc(doc(db, 'examination_results', result.id), {
      id: result.id,
      attemptId: result.attemptId,
      guestId: result.guestId,
      recoveryTokenHash: result.recoveryTokenHash,
      studentName: result.studentName,
      departmentId: result.departmentId,
      departmentName: result.departmentName,
      examDateIso: result.examDateIso,
      durationMinutes: result.durationMinutes,
      timeSpentSeconds: result.timeSpentSeconds,
      totalQuestions: result.totalQuestions,
      correctAnswers: result.correctAnswers,
      incorrectAnswers: result.incorrectAnswers,
      unansweredQuestions: result.unansweredQuestions,
      practiceScore: result.practiceScore,
      percentage: result.percentage,
      submissionReason: result.submissionReason,
      isPracticeOnly: true,
      reviewItems: result.reviewItems.slice(0, 200),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    if (isPermissionDenied(error)) {
      handleFirestoreError(error, OperationType.CREATE, resultPath);
    }
    throw error;
  }

  // Update attempt terminal status & recovery token resultIds list
  const attemptPath = `examination_attempts/${result.attemptId}`;
  try {
    await updateDoc(doc(db, 'examination_attempts', result.attemptId), {
      status: result.submissionReason === 'time_expired' ? 'expired' : 'submitted',
      submittedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isPermissionDenied(error)) {
      handleFirestoreError(error, OperationType.UPDATE, attemptPath);
    }
  }

  const tokenPath = `guest_recovery_tokens/${result.recoveryTokenHash}`;
  try {
    const snap = await getDoc(doc(db, 'guest_recovery_tokens', result.recoveryTokenHash));
    if (snap.exists()) {
      const prevIds = Array.isArray(snap.data().resultIds) ? (snap.data().resultIds as string[]) : [];
      const nextIds = prevIds.includes(result.id) ? prevIds : [result.id, ...prevIds].slice(0, 50);
      await updateDoc(doc(db, 'guest_recovery_tokens', result.recoveryTokenHash), {
        resultIds: nextIds,
        updatedAtMs: Date.now(),
      });
    }
  } catch (error) {
    if (isPermissionDenied(error)) {
      handleFirestoreError(error, OperationType.UPDATE, tokenPath);
    }
  }
}

export async function recoverGuestFromFirestore(recoveryTokenHash: string): Promise<{
  studentName: string;
  departmentId: string;
  departmentName: string;
  guestId: string;
  results: ExaminationResult[];
} | null> {
  const tokenPath = `guest_recovery_tokens/${recoveryTokenHash}`;
  try {
    const tokenSnap = await getDoc(doc(db, 'guest_recovery_tokens', recoveryTokenHash));
    if (!tokenSnap.exists()) return null;
    const data = tokenSnap.data();
    const resultIds = Array.isArray(data.resultIds) ? (data.resultIds as string[]) : [];
    const results: ExaminationResult[] = [];
    for (const rid of resultIds.slice(0, 20)) {
      const rSnap = await getDoc(doc(db, 'examination_results', rid));
      if (rSnap.exists()) {
        results.push(rSnap.data() as ExaminationResult);
      }
    }
    return {
      guestId: String(data.guestId || ''),
      studentName: String(data.studentName || ''),
      departmentId: String(data.departmentId || ''),
      departmentName: String(data.departmentName || ''),
      results,
    };
  } catch (error) {
    if (isPermissionDenied(error)) {
      handleFirestoreError(error, OperationType.GET, tokenPath);
    }
    return null;
  }
}

// ------------------------------------------------------------------
// Admin Firestore Persistence Helpers
// ------------------------------------------------------------------
export async function syncSubjectToFirestore(subject: Subject): Promise<void> {
  const path = `subjects/${subject.id}`;
  try {
    const ref = doc(db, 'subjects', subject.id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        code: subject.code,
        name: subject.name,
        isCompulsory: subject.isCompulsory,
        isActive: subject.isActive,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: subject.id,
        code: subject.code,
        name: subject.name,
        isCompulsory: subject.isCompulsory,
        isActive: subject.isActive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    if (isPermissionDenied(error)) handleFirestoreError(error, OperationType.WRITE, path);
    throw error;
  }
}

export async function syncDepartmentToFirestore(
  dept: Department,
  comb: DepartmentSubjectCombination,
): Promise<void> {
  const deptPath = `departments/${dept.id}`;
  try {
    const deptRef = doc(db, 'departments', dept.id);
    const existingDept = await getDoc(deptRef);
    const batch = writeBatch(db);
    if (existingDept.exists()) {
      batch.update(deptRef, {
        name: dept.name,
        faculty: dept.faculty,
        ibassReference: dept.ibassReference,
        isActive: dept.isActive,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(deptRef, {
        id: dept.id,
        name: dept.name,
        faculty: dept.faculty,
        ibassReference: dept.ibassReference,
        isActive: dept.isActive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'department_subject_combinations', comb.id), {
      id: comb.id,
      departmentId: comb.departmentId,
      compulsorySubjectId: comb.compulsorySubjectId,
      subjectIds: comb.subjectIds,
      notes: comb.notes || '',
      isActive: comb.isActive,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    if (isPermissionDenied(error)) handleFirestoreError(error, OperationType.WRITE, deptPath);
    throw error;
  }
}

export async function syncQuestionToFirestore(q: QuestionFull): Promise<void> {
  const qPath = `questions/${q.id}`;
  try {
    const qRef = doc(db, 'questions', q.id);
    const existingQ = await getDoc(qRef);
    const batch = writeBatch(db);
    const firestoreStatus = q.status === 'validation' ? 'draft' : q.status;
    if (existingQ.exists()) {
      batch.update(qRef, {
        subjectId: q.subjectId,
        topicId: q.topicId,
        stem: q.stem,
        optionA: q.optionA,
        optionB: q.optionB,
        optionC: q.optionC,
        optionD: q.optionD,
        imageUrl: q.imageUrl || '',
        status: firestoreStatus,
        isDemo: q.isDemo,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(qRef, {
        id: q.id,
        subjectId: q.subjectId,
        topicId: q.topicId,
        stem: q.stem,
        optionA: q.optionA,
        optionB: q.optionB,
        optionC: q.optionC,
        optionD: q.optionD,
        imageUrl: q.imageUrl || '',
        status: firestoreStatus,
        isDemo: q.isDemo,
        createdBy: (q.createdBy || 'admin').slice(0, 128),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'question_keys', q.id), {
      questionId: q.id,
      correctOption: q.correctOption,
      explanation: q.explanation || '',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    if (isPermissionDenied(error)) handleFirestoreError(error, OperationType.WRITE, qPath);
    throw error;
  }
}

export async function syncExaminationToFirestore(exam: ExaminationConfig): Promise<void> {
  const path = `examinations/${exam.id}`;
  try {
    await setDoc(doc(db, 'examinations', exam.id), {
      id: exam.id,
      title: exam.title,
      mode: exam.mode,
      durationMinutes: exam.durationMinutes,
      englishQuestionCount: exam.englishQuestionCount,
      otherSubjectQuestionCount: exam.otherSubjectQuestionCount,
      totalQuestions: exam.totalQuestions,
      isPublished: exam.isPublished,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isPermissionDenied(error)) handleFirestoreError(error, OperationType.WRITE, path);
    throw error;
  }
}

export async function syncAdminRecordToFirestore(admin: AdministratorRecord): Promise<void> {
  const id = admin.email.toLowerCase();
  const path = `administrators/${id}`;
  try {
    const ref = doc(db, 'administrators', id);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        displayName: admin.displayName,
        role: admin.role,
        isActive: admin.isActive,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        email: id,
        displayName: admin.displayName,
        role: admin.role,
        isActive: admin.isActive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    if (isPermissionDenied(error)) handleFirestoreError(error, OperationType.WRITE, path);
    throw error;
  }
}

export async function syncSystemSettingsToFirestore(settings: SystemSettings): Promise<void> {
  const path = `system_settings/${settings.id}`;
  try {
    await setDoc(doc(db, 'system_settings', settings.id), {
      id: settings.id,
      platformName: settings.platformName.trim().slice(0, 120),
      examYear: settings.examYear,
      retentionDays: settings.retentionDays,
      isPublic: settings.isPublic,
      siteLive: settings.siteLive !== false,
      maintenanceMessage: (settings.maintenanceMessage ?? '').trim().slice(0, 400),
      ownerName: (settings.ownerName ?? '').trim().slice(0, 120),
      ownerBio: (settings.ownerBio ?? '').trim().slice(0, 2000),
      contactInfo: (settings.contactInfo ?? '').trim().slice(0, 160),
      ownerPhotoUrl: (settings.ownerPhotoUrl ?? '').trim().slice(0, 80000),
      ownerPhotoSize:
        settings.ownerPhotoSize === 'small' || settings.ownerPhotoSize === 'large'
          ? settings.ownerPhotoSize
          : 'medium',
      disclaimerText: (settings.disclaimerText ?? '').trim().slice(0, 600),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isPermissionDenied(error)) handleFirestoreError(error, OperationType.WRITE, path);
    throw error;
  }
}

export async function syncTopicToFirestore(topic: Topic): Promise<void> {
  const path = `topics/${topic.id}`;
  const safeName = topic.name.trim().length >= 2 ? topic.name.trim().slice(0, 140) : 'General';
  try {
    const ref = doc(db, 'topics', topic.id);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        subjectId: topic.subjectId,
        name: safeName,
        isActive: topic.isActive,
      });
    } else {
      await setDoc(ref, {
        id: topic.id,
        subjectId: topic.subjectId,
        name: safeName,
        isActive: topic.isActive,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    if (isPermissionDenied(error)) handleFirestoreError(error, OperationType.WRITE, path);
    throw error;
  }
}

export async function syncQuestionBankStateToFirestore(state: {
  hideAllSeedQuestions: boolean;
  hiddenSeedIds: string[];
}): Promise<void> {
  const path = 'question_bank_state/global';
  try {
    await setDoc(doc(db, 'question_bank_state', 'global'), {
      id: 'global',
      hideAllSeedQuestions: state.hideAllSeedQuestions,
      hiddenSeedIds: state.hiddenSeedIds.slice(0, 600),
      isPublic: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isPermissionDenied(error)) handleFirestoreError(error, OperationType.WRITE, path);
    throw error;
  }
}

export async function syncAuditLogToFirestore(entry: AuditLogEntry): Promise<void> {
  const path = `audit_logs/${entry.id}`;
  try {
    await setDoc(doc(db, 'audit_logs', entry.id), {
      id: entry.id,
      actorEmail: entry.actorEmail.slice(0, 254),
      actorRole: entry.actorRole,
      action: entry.action.slice(0, 100),
      targetCollection: entry.targetCollection.slice(0, 64),
      targetId: sanitizeAuditTargetId(entry.targetId),
      summary: entry.summary.slice(0, 400),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    if (isPermissionDenied(error)) handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function syncDirectMessageToFirestore(msg: DirectMessageRecord): Promise<void> {
  const path = `direct_messages/${msg.id}`;
  try {
    await setDoc(doc(db, 'direct_messages', msg.id), {
      id: msg.id,
      senderName: msg.senderName.trim().slice(0, 80),
      ...(msg.senderContact ? { senderContact: msg.senderContact.trim().slice(0, 120) } : {}),
      message: msg.message.trim().slice(0, 280),
      status: 'unread',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    if (isPermissionDenied(error)) handleFirestoreError(error, OperationType.CREATE, path);
    throw error;
  }
}

export async function updateDirectMessageStatusInFirestore(
  messageId: string,
  status: DirectMessageStatus,
): Promise<void> {
  const path = `direct_messages/${messageId}`;
  try {
    await updateDoc(doc(db, 'direct_messages', messageId), { status });
  } catch (error) {
    if (isPermissionDenied(error)) handleFirestoreError(error, OperationType.UPDATE, path);
    throw error;
  }
}

export async function deleteDirectMessageFromFirestore(messageId: string): Promise<void> {
  const path = `direct_messages/${messageId}`;
  try {
    await deleteDoc(doc(db, 'direct_messages', messageId));
  } catch (error) {
    if (isPermissionDenied(error)) handleFirestoreError(error, OperationType.DELETE, path);
    throw error;
  }
}
