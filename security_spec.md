# Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **No Correct-Answer Leakage**: `question_keys/{questionId}` must never be readable (`get` or `list`) by unauthenticated guests or non-admin users.
2. **No Cross-Student History Exposure**: `guest_recovery_tokens`, `examination_attempts`, `attempt_answers`, and `examination_results` must forbid public `list` queries (`allow list: if isAdmin()`). Individual `get` access is granted only by exact unguessable capability ID (`attemptId`, `resultId`, `tokenHash`).
3. **Immutable Submitted Results**: Once `examination_attempts.status` becomes `'submitted'` or `'expired'`, non-admins cannot update it or tamper with `attempt_answers`. `examination_results` cannot be modified or deleted by guests.
4. **Verified Admin RBAC**: Only verified-email administrators (`request.auth.token.email_verified == true` and present in `administrators` or bootstrapped owner `tahirsanialhassan3@gmail.com`) can manage departments, subjects, topics, questions, keys, examinations, or view reports/audit logs. Only `super_admin` can create/update/delete `administrators` or `system_settings`.
5. **Catalog List Enforcement**: Public `list` queries on `departments`, `subjects`, `topics`, `department_subject_combinations`, `examinations`, `questions`, and `question_options` explicitly filter via `resource.data` (`isActive == true`, `isPublished == true`, or `status == 'published'`).
6. **Strict Schema & Size Bounds**: Every document ID matches `^[a-zA-Z0-9_-]+$` (`<= 128` chars), every string has explicit `.size()` caps, and `create`/`update` enforce `keys().hasAll(...)` / `keys().hasOnly(...)` / `affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. Unauthenticated `get` or `list` on `question_keys/q1` -> `PERMISSION_DENIED`
2. Unauthenticated `list` on `examination_results` to scrape all students -> `PERMISSION_DENIED`
3. Unauthenticated `list` on `guest_recovery_tokens` -> `PERMISSION_DENIED`
4. Unauthenticated `list` on `questions` without `status == 'published'` -> `PERMISSION_DENIED`
5. Guest creating an `examination_results` document with a ghost field `isOfficialJambScore: true` -> `PERMISSION_DENIED`
6. Guest updating an already `submitted` `examination_attempts` doc back to `in_progress` -> `PERMISSION_DENIED`
7. Guest attempting to write to `administrators/evil` with `role: 'super_admin'` -> `PERMISSION_DENIED`
8. Content Manager attempting to elevate their own `administrators` role to `super_admin` -> `PERMISSION_DENIED`
9. Admin with `email_verified: false` attempting to read `question_keys` -> `PERMISSION_DENIED`
10. Guest submitting an oversized `studentName` (> 80 chars) or oversized `attemptId` (2KB) -> `PERMISSION_DENIED`
11. Guest attempting to update `examination_results` after submission to alter `practiceScore` -> `PERMISSION_DENIED`
12. Guest attempting to delete `audit_logs` -> `PERMISSION_DENIED`
