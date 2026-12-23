# TutorDesk - Project Progress

This document tracks the historical development milestones, active feature implementations, and future roadmap goals for the TutorDesk system.

---

## 📈 Status Overview

TutorDesk / ClassHub has completed and verified its core academic, financial, security, and AI modules on local builds (`npx tsc --noEmit` and `npm run build` passing across all 92 routes). Completed systems include JWT & multi-hub RBAC, Attendance, Gradebook, AI Homework Grading, Recurring Billing & VietQR Payment Gate, Cashier Counter (`TUITION_MANAGEMENT`), HMAC-SHA256 Webhook Security, Parent Contacts & VietQR Billing Emails, Teacher Leave Requests with Automatic Cycle Extension, CI/CD & Cloud MySQL readiness, and the Teacher Personal AI Agent ("ClassHub Copilot"). Current focus is final credential configuration and Cloud deployment.

---

## 🏁 Completed Milestones

### 1. Core Platform Foundations
- [x] JWT authentication middleware security (`JOSE`).
- [x] Secure password hashing using `bcrypt`.
- [x] Database configuration pool and query handlers via `mysql2`.
- [x] Toast notification alerts context (`AlertProvider`).

### 2. Hub & Membership Control
- [x] Multi-hub creation and dashboard routing.
- [x] Invite teachers via email search.
- [x] Configurable Hub Role permissions (Owner, Master, Member).

### 3. Academic Structure
- [x] Class scheduler supporting multiple class times and days.
- [x] Visual schedule timetables.
- [x] Enrollment system with student onboarding dates.

### 4. Classroom Utilities
- [x] Flexible attendance logger supporting Present, Late, Excused, Absent, and Unchecked statuses.
- [x] Scoring and comments system per attendance.
- [x] Student registry for searching and editing records.

### 5. Automated AI Homework Workflows
- [x] Rich-text editing with React Quill.
- [x] Student image submissions and hosting integration via Cloudinary.
- [x] AI-assisted grading using Gemini Flash APIs comparing image buffers against the homework answer key.
- [x] Single-student and batch grading with full feedback per question.

### 6. Gradebook Performance Weighting
- [x] Custom grade weight database schema (`class_grade_weight`).
- [x] CRUD API routes for fetching and saving grade weights (`get_class_grade_weights` and `save_class_grade_weights`).
- [x] Custom React Query query/mutation hooks (`useGetClassGradeWeights` and `useSaveClassGradeWeightsMutation`).
- [x] Settings button and interactive `SetGradeWeightsModal` component in the gradebook page to customize Attendance and Homework grade weights, validating that the allocation totals 100%.

### 7. Class Creation & Billing Configuration
- [x] Refactored `CreateClassModal` form to support tuition-based end date calculations (auto-calculating and disabling End Date for Quarter/Monthly tuitions).
- [x] Documented the new `invoice` database schema and architectural versioning rules.
- [x] Created `rule.md` to establish coding guidelines and styling standards for future development.

### 8. Class-Scoped Notification System
- [x] Designed database schemas (`notification`, `notification_recipient`) restricting visibility to class teachers and assistants.
- [x] Created `src/lib/notifications.ts` helper with automatic teaching staff lookup.
- [x] Added `GET`, `PATCH`, `DELETE` routes for fetching, marking status (read/star/trash), and cleaning trash.
- [x] Wired triggers into homework submission endpoints (public and private).
- [x] Wired triggers into student class enrollment endpoint.
- [x] Hooked daily cron check (`cron/check_homework`) to issue upcoming deadline warnings (2 days out) and final alerts when deadlines are met.
- [x] Updated UI in `page.jsx` to load and mutate notifications dynamically from the database.
- [x] Extracted fetching and status mutation logic into custom React Query hooks (`useGetNotifications` and `useUpdateNotifications`).
- [x] Resolved parsing/compiler issues in `page.jsx` by removing TypeScript type assertions from Javascript files.

### 9. Homework Creation Upgrades
- [x] **DOCX File Import**:
  - Add API endpoint (`/api/homework/parse-doc`) to convert `.docx` documents to HTML via Mammoth.
  - Integrate an import button in the frontend `CreateHomework` component.
  - Automatically populate the homework instructions editor with the converted document HTML.
- [x] **Streamlined AI Answer Key Generation**:
  - Add API endpoint (`/api/ai/generate-answer-key-from-content`) to generate keys using Gemini directly from the current editor content.
  - Remove redundant step-by-step file uploads in the answer key section.
  - Set generated HTML directly to the draft answer key editor for teachers to refine.

### 10. Recurring Invoices & Dynamic Billing Period
- [x] Added `BillingIntervalMonths` column to the `class` table.
- [x] Implemented daily background check invoice generation cron job (`/api/cron/check_invoices`).
- [x] Integrated consolidated notification alerts for newly generated tuition invoices.
- [x] Integrated automated alerts for overdue invoices (preventing duplicate dispatches).
- [x] Added `billingIntervalMonths` to class type definitions and updated UI component `CreateClassModal` to pass custom monthly/quarter billing interval widths.
- [x] Refactored backend class creation route `/api/new_class` to store dynamic billing period intervals.

### 11. Submissions & User Notification Type-Safety Fixes
- [x] Fixed date inputs mapping and lifecycle bug in `EditAssignmentHomeworkModal` under submissions views.
- [x] Refactored `useGetNotifications` to fetch type-safely via custom Axios client `api`.
- [x] Formulated typed `NotificationSchema` and bound structured notifications inside `UserNotification` drawer.

### 12. Student Tuition Purchase & VietQR Payment Gate
- [x] **Database Schema & Financial Ledger**:
  - `payment_order`: Stores orders, combined totals, and unique transfer memo codes (`OrderCode`).
  - `payment_order_item`: Links combined orders to individual class invoices.
  - `tuition_transaction`: First-class financial transaction ledger storing `IdempotencyKey`, `HubId`, `StudentId`, `Amount`, `PaymentMethod`, and `PaidAt` to eliminate duplicate processing and power future Sales Trend analytics.
- [x] **Public Payment APIs**:
  - `GET /api/public/payment/students`: Search and list student profiles with outstanding balances.
  - `GET /api/public/payment/student-classes`: Fetch unpaid class invoices for a student.
  - `POST /api/public/payment/create-order`: Bundles multiple selected classes, calculates the grand total, and constructs dynamic VietQR transfer codes.
  - `GET /api/public/payment/order-status/[order_code]`: Live polling endpoint for real-time status transitions.
- [x] **Idempotent Banking Core Webhook & Teacher Alerts**:
  - `POST /api/webhooks/banking`: Strictly validates transaction idempotency, executes an atomic SQL transaction to mark `payment_order` completed and `invoice` items paid, and dispatches automated notifications to class teachers and assistants.
  - `POST /api/public/payment/simulate-webhook`: Instant test simulator for developers and QA.
- [x] **Student Payment Gate UI (`/public/tuition`)**:
  - Step 1: Student search and profile selection.
  - Step 2: Multi-class selection checklist with real-time combined price calculation.
  - Step 3: Dynamic VietQR code display with NAPAS 24/7 bank details, 1-click copy buttons, live radar polling, and test simulation button.
  - Step 4: Payment Confirmation & Digital Receipt with verified PAID watermark, itemized breakdown, and print/PDF support.
- [x] **Teacher Dashboard Integration**:
  - Added "Open Student Payment Gate" action button in Class Invoices dashboard (`invoices/page.tsx`).
- [x] **Architecture Refactoring & Component Modularization**:
  - Extracted all payment endpoints into typed service functions in `src/lib/api/payment/` using project Axios client `api`.
  - Implemented custom React Query hooks in `src/hooks/payment/usePaymentHooks.ts` (`useGetPublicStudents`, `useGetStudentUnpaidClasses`, `useCreatePaymentOrder`, `useGetPaymentOrderStatus`, `useSimulateBankingWebhook`).
  - Decomposed monolithic `page.tsx` into modular subcomponents: `TuitionHeader`, `StudentSelectionStep`, `ClassSelectionStep`, `VietQrCheckoutStep`, and `DigitalReceiptStep`.
  - Documented complete "Invoice Lifecycle & Tuition Payments" section in `README.md`.

### 13. Term/Cycle Invoice Filtering & Cashier Counter Portal (`TUITION_MANAGEMENT`)
- [x] Added Term/Cycle dropdown selector and cycle date-range calculations in `src/lib/cycleUtils.ts` and `classes/[class_id]/invoices/page.tsx`.
- [x] Registered `TUITION_MANAGEMENT` permission in client-safe `src/lib/permissionConstants.ts` (re-exported by `src/lib/permissions.ts`) and categorized under **Tuition & Cashier** in `src/lib/getCategoryPermissions.ts`.
- [x] Built Cashier Counter Portal (`/dashboard/hub/[hub_id]/cashier`) and sidebar link in `LayoutDashboardHub.tsx` with student search, multi-invoice selection, cash tender & change calculator, printable receipts, and transaction history.
- [x] Implemented `POST /api/hub/[hub_id]/cashier/collect-tuition` and `GET /api/hub/[hub_id]/cashier/recent-transactions`.
- [x] Updated `dispatchNotification` (`src/lib/notifications.ts`) and `/api/hub/[hub_id]/notifications` to fan out all tuition/invoice events to users holding `TUITION_MANAGEMENT` or role `Cashier`.
- [x] Created `SampleAccounts.md` documenting Hub 10 test accounts (Owner, Teacher, TA, Cashier) and sample students.

### 14. Banking Webhook HMAC-SHA256 Security
- [x] Implemented `signWebhookPayload` and `verifyWebhookSignature` in `src/lib/webhookSecurity.ts` using `crypto.timingSafeEqual` and ±5-minute `x-webhook-timestamp` replay protection.
- [x] Enforced signature verification on raw request body in `POST /api/webhooks/banking` (`401 Unauthorized` on missing/invalid signatures).
- [x] Updated `POST /api/public/payment/simulate-webhook` to sign simulated banking payloads automatically.

### 15. Student Parent Contacts & Automated VietQR Billing Emails
- [x] Created `migrations/001_parent_contacts_and_leave_requests.sql` (`student_parent_contact` table supporting multiple contacts per student with `Name`, `ParentRole`, `ContactType` Phone/Email, `Contact`, `IsPrimary`).
- [x] Built Parent Contacts CRUD APIs (`/api/hub/[hub_id]/students/[student_id]/contacts` and `[contact_id]`) and updated `new_student_in_hub` & `get_student_list_with_class_by_hub_id`.
- [x] Added `StudentContactsModal`, inline parent contacts in `NewStudentInHubModal`, and contact badges/management in `students_management/page.tsx`.
- [x] Implemented Nodemailer service (`src/lib/mailer.ts`) supporting SMTP (`.env.local`) with automatic Ethereal Email dev fallback.
- [x] Implemented `src/lib/billingEmails.ts` (`sendInvoiceVietQrEmail` embedding scannable VietQR & transfer memo, and `sendPaymentReceiptEmail` for PAID digital receipts).
- [x] Wired automated email triggers into student enrollment (`add_student_into_class`), recurring billing cron (`cron/check_invoices`), VietQR webhook (`webhooks/banking`), Cashier settlement (`cashier/collect-tuition`), plus manual `POST /api/hub/[hub_id]/invoices/[invoice_id]/send-email` and **Send Email** buttons in `invoices/page.tsx`.

### 16. Teacher Leave Requests, Auto Cycle Extension & Request Form Portal
- [x] Added `teacher_leave_request` table and made `class.EndDate` nullable (`EndDate DATE NULL`) so classes can recur continuously until manually finished by the Owner.
- [x] Updated `CalendarSchedule.tsx` and `class_schedule/page.tsx` with a floating side context popover (**Xin nghỉ phép**), `LeaveRequestModal` (`ExtendCycle` +1 session / optional `MakeupSession` date & time), disabled approved leave blocks, and rendered approved makeup blocks.
- [x] Created `/api/hub/[hub_id]/leave-requests` (`GET`, `POST`) and `[request_id]` (`PATCH` Owner-only Approve/Reject with notification feedback).
- [x] Added **Request Form** link in `LayoutDashboardHub.tsx` and built `/dashboard/hub/[hub_id]/request_form` management portal.
- [x] Synced approved `ExtendCycle` extensions (`computeExtendedCycleRange`, `calculateNextSessionExtension`) across `cycleUtils.ts`, `cron/check_invoices`, `get_class_by_id`, `class.EndDate`, and Class Invoices UI.

### 17. Production Readiness, Vercel Schedules & GitHub Actions CI/CD
- [x] Updated `src/lib/db.ts` with Cloud MySQL TLS/SSL (`DB_SSL`, `DB_SSL_REJECT_UNAUTHORIZED`) and serverless pool settings, and removed unused native `bcrypt` in favor of `bcryptjs`.
- [x] Added `vercel.json` configuring Vercel Schedules (`Asia/Ho_Chi_Minh`) for `check_invoices`, `check_attendance`, and `check_homework`.
- [x] Created `.github/workflows/ci.yml` (`tsc` + `npm run build`), `.github/workflows/deploy.yml` (Vercel prebuilt production deploy), `.env.example`, and `migrations/cloud_schema.sql` (27 tables + 28 permissions).

### 18. Teacher Personal AI Agent ("ClassHub Copilot")
- [x] Created `migrations/002_teacher_agent.sql` (`teacher_agent_config`, `teacher_agent_conversation`, `teacher_agent_message`, `teacher_agent_activity_log`).
- [x] Integrated Vercel AI SDK (`ai`, `@ai-sdk/react`, `@ai-sdk/google`, `zod`) with Double-Gate Security (`src/lib/agent/config.ts` & `tools.ts`): Hub RBAC scoping + dynamic server-side tool registration for 4 Read tools (`getMyClassesAndSchedule`, `getMyHomeworkAndSubmissions`, `getMyNotifications`, `getAttendanceAndGrades`) and 2 Action tools (`triggerHomeworkAutoGrading`, `draftLeaveRequest` with Human-in-the-loop confirmation card).
- [x] Built `src/lib/agent/autoGradingEngine.ts` and hooked `checkAndTriggerAgentAutoGrading` into both `public/save_student_submission` and `save_student_submission` to automatically trigger batch AI grading when ungraded submissions reach threshold `N` on enabled classes.
- [x] Implemented Agent APIs (`/api/hub/[hub_id]/agent/config`, `briefing`, `logs`, `conversations`, and streaming `chat`).
- [x] Built floating `TeacherAgentWidget` (1x/day Hub-entry Daily Briefing, New Chat, conversation history, leave confirmation cards) and `/dashboard/hub/[hub_id]/ai_agent` Settings & Activity Log page linked in `LayoutDashboardHub.tsx`.

### 19. English-Only UI Standardization & Teacher Face Biometric Clock-In
- [x] Added **Language & UI Copy Policy (English Only)** to `rule.md` and standardized all pages, modals, alerts, notifications, and AI Copilot UI copy strictly to English.
- [x] Created `migrations/003_teacher_biometrics_and_clockin.sql` (adding `FaceDescriptor`, `FaceImageUrl`, `FaceImagePublicId` to `user` and creating `teacher_clock_in` table) and updated `migrations/cloud_schema.sql`.
- [x] Built Teacher Face ID registration APIs (`/api/hub/[hub_id]/teachers/face-registry`, `/api/face_recognition/register_teacher`), `TeacherFaceRegistryModal` (Webcam Capture + Photo Upload), and `/dashboard/hub/[hub_id]/teacher/face_security` linked from `/teacher`.
- [x] Enhanced `FaceRecognitionAuth.tsx` for reusable teacher verification while keeping Student Public Homework Face Auth intact.
- [x] Implemented `GET / POST /api/hub/[hub_id]/clock-in` enforcing the 30-minute pre-class clock-in window, 15-minute `Late` threshold (`OnTime` vs `Late`), duplicate/leave guards, and Hub Owner notifications.
- [x] Built `TeacherClockInModal` and integrated **Clock In** entry points into Class Details (`/classes/[class_id]`) and Class Schedule (`/class_schedule` side popover & `Clocked In` calendar badges).

### 20. Standalone System Admin Cron Console (`/admin`)
- [x] Seeded dedicated System Admin sample account (`admin@tutordesk.edu` / `Password123!`, `Role = 'Admin'`, `IsAdmin = 1`) and updated `SampleAccounts.md`.
- [x] Added shared `requireSystemAdmin()` guard (`src/lib/adminAuth.ts`), protected `/admin` and `/admin/:path*` in `src/middleware.ts`, and updated `/api/auth/login` + `/auth` to route System Admins directly to `/admin`.
- [x] Built `/api/admin/cron_status` (`GET`) and `/api/admin/trigger_cron` (`POST`) to securely invoke `check_invoices`, `check_attendance`, `check_homework`, or `all` server-side using `CRON_SECRET` without exposing secrets to the browser.
- [x] Built standalone English-only Admin Console UI (`src/app/admin/page.tsx`) with System Snapshot KPIs, `CRON_SECRET` status, individual & batch cron job triggers, and JSON execution output log.
- [x] Fixed pre-existing `DayOfWeek` -> `DaysOfWeek` column bug (plus `DATE(ra.AttendanceDate)` comparison and `Active` class filter) in `src/app/api/cron/check_attendance/route.ts`.

### 21. Admin Test Cases Tab (Isolated Admin QA Sandbox & Static Delete-Then-Insert Seeder)
- [x] Generated 5 readable sample Calculus & Linear Algebra submission worksheets (`public/test_samples/submission_1.jpg`–`5.jpg`) matching a 4-question Answer Key.
- [x] Restored strict Hub Owner isolation in `src/lib/permissions.ts` (`Role = 'Master' OR IsOwner = 1` scoped strictly per `HubId`) and created `src/lib/adminSandbox.ts` (`ensureAdminSandbox`) to provision an isolated **Admin QA Sandbox Hub** (`QA-101: AI Grading Sandbox`, `Flexible` tuition, 10 QA students) owned legitimately by `admin@tutordesk.edu`.
- [x] Updated Gemini defaults in `api/ai/grade` and `api/ai/grade-batch` (`gemini-3.5-flash-lite`), added `?tab=automation|logs` deep-link support in `ai_agent/page.tsx`, and fixed `ReactQuill` SSR (`next/dynamic` `ssr: false`) in `SetAnswerKeyModal.tsx`.
- [x] Enhanced `checkAndTriggerAgentAutoGrading()` in `src/lib/agent/autoGradingEngine.ts` to return structured `ThresholdCheckResult` diagnostics.
- [x] Built `/api/admin/test_cases` (`GET`) and `/api/admin/seed_test_case` (`POST`) using deterministic **DELETE → INSERT** of static TC-01 / TC-02 records scoped strictly to Admin's Sandbox Hub without touching any other Hub or Class.
- [x] Updated the **Test Cases** tab in `src/app/admin/page.tsx` with the Isolated Admin Sandbox banner, expandable Parent → Children rows for **TC-01**, **TC-02**, **TC-03 (Recurring Invoice When Passing Class Term End)**, and **TC-04 (Clock In for Teacher)**, plus direct verification links and execution log.
- [x] Enhanced `CalendarSchedule.tsx` to support non-30-minute start times (e.g., `now + 20m` in TC-04) and dynamic schedule hours.

### 22. Teacher Clock-In Attendance Page (`/dashboard/hub/[hub_id]/teacher/clock_in`)
- [x] Built `GET /api/hub/[hub_id]/teacher_clock_in_summary` returning role-scoped teacher clock-in attendance (`Owner` sees all hub teachers; `Teacher` sees only their own assigned classes) with `timesOfClockIn` vs `totalDaysPassed` (excluding approved leaves and counting today's sessions once inside the 30-min clock-in window).
- [x] Created `src/app/dashboard/hub/[hub_id]/teacher/clock_in/page.tsx` with KPI summary cards, search bar, and expandable **Teacher Name (Parent Row) → Classes (Children Rows)** showing class name, schedule pills, student count, and `timesOfClockIn / totalDaysPassed` with progress bar & On-Time/Late breakdown.
- [x] Added the **Clock-In Attendance** navigation button on `src/app/dashboard/hub/[hub_id]/teacher/page.tsx`.

### 23. Online Classroom Meeting & Cloudinary Session Recording
- [x] Created `migrations/004_online_meeting_and_recordings.sql` (and updated `migrations/cloud_schema.sql`) adding `IsOnline`, `MeetingProvider`, `MeetingRoomName`, `MeetingUrl`, `RecordingUrl`, `RecordingPublicId`, `RecordingDurationSec`, and `RecordedAt` to `teacher_clock_in`.
- [x] Built `src/lib/onlineMeeting.ts` (free instant **Jitsi** room on `meet.ffmuc.net` by default, optional **Daily.co**, or **Custom URL**) and added `createSignedVideoUploadParams` + `deleteCloudVideo` in `src/lib/cloudinary/cloudinary.ts`.
- [x] Updated `POST/GET /api/hub/[hub_id]/clock-in` and `GET /api/hub/[hub_id]/teacher_clock_in_summary`, plus created `/api/hub/[hub_id]/clock-in/[clock_in_id]` (`GET`), `recording_signature` (`POST`), and `recording` (`PATCH`) for direct browser-to-Cloudinary video uploads.
- [x] Updated `TeacherClockInModal.tsx` with **"Open Online Classroom"** toggle & direct **Open Meeting** / **Record & Save to Cloudinary** actions (no `iframe`).
- [x] Built the **Online Session & Recording Studio** (`src/app/dashboard/hub/[hub_id]/classes/[class_id]/live/[clock_in_id]/page.tsx`) with `MediaRecorder` tab+mic capture, file upload fallback, live Cloudinary upload progress bar, and playback; integrated recording playback modals into Class Details and Teacher Clock-In Attendance.

### 24. Telegram Bot Integration, 15-Min Pre-Class Online Link Dispatch & AI Group Reminder
- [x] Created `migrations/005_telegram_and_online_dispatch.sql` (and updated `migrations/cloud_schema.sql` & `.env.example`) adding `class.TelegramChatId`, `class.AutoSendOnlineLink`, `user.TelegramUserId`, `user.TelegramUsername`, `teacher_agent_config.CanSendTelegramReminder`, and `class_online_dispatch_log`.
- [x] Built `src/lib/telegram.ts` (`isTelegramConfigured`, `sendTelegramMessage`, `escapeTelegramHtml`) using Telegram Bot API with graceful fallback when `TELEGRAM_BOT_TOKEN` is unset.
- [x] **Option A (Rule-based Scheduled Automation):** Built `GET /api/cron/send_online_links` (registered in `vercel.json` at `*/5 * * * *` and `/admin` Cron Jobs) to scan active classes 15 minutes before start time, generate/reuse a Jitsi room URL, dispatch it to the class Telegram group, and log idempotently in `class_online_dispatch_log`; updated `POST /api/hub/[hub_id]/clock-in` to reuse any pre-dispatched meeting URL.
- [x] **Option B (AI Integration):** Added `sendClassGroupReminder` tool in `src/lib/agent/tools.ts` (gated by `canSendTelegramReminder` in `src/lib/agent/config.ts`) to send homework reminders (with unsubmitted student lists) and online links to class Telegram groups, plus `POST /api/webhooks/telegram` supporting `/start`, `/help`, `/chatid`, `/link <email>`, `/today`, and `/ask <question>` via Vercel AI SDK + Gemini in 100% English.
- [x] Added Telegram configuration APIs (`/api/hub/[hub_id]/classes/[class_id]/telegram` & `/api/hub/[hub_id]/agent/telegram`), UI cards in Class Details and AI Agent Settings, and **TC-05** (`telegram_online_dispatch`) in the Admin Console (`/admin`).

### 25. Asynchronous AI Auto-Grading (`after()` + `ai_grading_job`)
- [x] Created `migrations/006_ai_grading_jobs.sql` (and updated `migrations/cloud_schema.sql`) adding the `ai_grading_job` table (`Queued`, `Running`, `Completed`, `Skipped`, `Failed`) for background job tracking and concurrency locking.
- [x] Refactored `src/lib/agent/autoGradingEngine.ts` with `enqueueAgentAutoGradingIfEligible()` (fast threshold check + `SELECT ... FOR UPDATE` lock to prevent duplicate concurrent Gemini runs) and `executeAiGradingJob()` (atomic claim & background status update).
- [x] Updated `POST /api/public/save_student_submission`, `POST /api/save_student_submission`, and `POST /api/admin/seed_test_case` (TC-02) to schedule `executeAiGradingJob(jobId)` via Next.js 15 `after()` (`waitUntil`) and return immediately without blocking the Nth student's HTTP response.
- [x] Created `GET /api/hub/[hub_id]/agent/grading_jobs` and added live auto-polling job status indicators in **Admin Console (TC-02)** and **AI Agent Settings → Activity Log**.

### 26. Copilot Guided Homework Creation & Class Assignment
- [x] Created `POST /api/hub/[hub_id]/agent/parse_file` supporting `.docx` (`mammoth`), `.txt`, and `.pdf`/image (Gemini multimodal) extraction into rich-text HTML directly from the Copilot chat widget.
- [x] Updated `POST /api/new_homework` to return `homeworkId` so newly created assignments can be immediately chained to `POST /api/assign_homework`.
- [x] Added 4 RBAC-gated tools in `src/lib/agent/tools.ts` (`listHubHomeworkLibrary`, `generateHomeworkAnswerKey`, `draftCreateHomework`, `draftAssignHomework`) and updated `src/app/api/hub/[hub_id]/agent/chat/route.ts` with step-by-step slot-filling instructions (title → content/file → answer key/AI generate → optional class & due date).
- [x] Updated `TeacherAgentWidget.tsx` with a paperclip file-upload button, removable attachment preview chip, `"Create & assign new homework"` quick prompt, and interactive confirmation cards (`Confirm & Create + Assign`, inline `AI Generate Key`, editable Due Date).

### 27. Durable AI Grading Queue (`@vercel/queue`) & Non-Blocking Grade All
- [x] Installed `@vercel/queue` and registered the push consumer in `vercel.json` (`src/app/api/queues/ai_grading/route.ts`, topic `ai-grading-batches`, `maxDeliveries: 4`, `retryAfterSeconds: 20`).
- [x] Created `migrations/007_ai_grading_queue_batches.sql` (and updated `migrations/cloud_schema.sql`) adding `manual_batch` to `ai_grading_job.TriggerSource` along with `TotalBatches`, `CompletedBatches`, `FailedBatches`, and `QueueProvider`.
- [x] Refactored `src/lib/agent/autoGradingEngine.ts` with `enqueueManualBatchGrading()` (ungraded submissions only), `processSingleGradingBatch()` (idempotent 5-submission chunk worker), `recordFailedGradingBatch()`, and `finalizeGradingJobIfComplete()`.
- [x] Created `src/lib/queue/gradingQueue.ts` (fan-out publisher with `idempotencyKey` and automatic Next.js `after()` fallback for local dev) and `src/app/api/queues/ai_grading/route.ts` (`handleCallback` with Exponential Backoff retries).
- [x] Updated `POST /api/hub/[hub_id]/agent/grading_jobs`, submission routes, `seed_test_case`, and Gradebook UI (`TableDetailStudentSubmissions.tsx`) so **Grade All Ungraded** runs asynchronously in the background while teachers freely navigate across pages.

### 28. CI/CD Automated Database Migration Runner (`scripts/migrate.mjs`)
- [x] Created `scripts/migrate.mjs` (`npm run db:migrate` & `npm run db:migrate:status`) with `schema_migrations` SHA-256 tracking, automatic TLSv1.2 SSL for TiDB Cloud/cloud MySQL, and idempotent clause-level adoption for already-applied schemas.
- [x] Updated `migrations/cloud_schema.sql` with `schema_migrations` and integrated **Run Cloud Database Migrations** into `.github/workflows/deploy.yml` before the Vercel deployment stage.

---

## 🛠️ Current Work (In Progress)

- [ ] Configure real `GEMINI_API_KEY` and valid Gmail App Password (`SMTP_PASS`) in `.env.local` for live AI Copilot & email demos.
- [ ] Provision free Cloud MySQL (TiDB Cloud / Aiven), import `migrations/cloud_schema.sql`, and deploy to Vercel via CI/CD.

---

## 📋 Future Roadmap

- [ ] Add support for offline caching of attendance records.
- [ ] Export grade books to Excel format.
- [ ] Push notifications for upcoming due dates.
- [ ] Enhanced statistical analytical charts for student performance over time.
- [ ] Teacher workload heatmaps.
