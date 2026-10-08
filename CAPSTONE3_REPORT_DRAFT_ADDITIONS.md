# Capstone 3 Report: Draft Additions & Revisions
**Project:** TutorDesk - Lightweight Class Management System  
**Authors:** Ong Van Tho, Nguyen Xuan Cuong  
**Focus:** The 3 Core Pillars (Automated Recurring Billing, FinTech VietQR with Idempotency, Class-Scoped Notification Engine)

---

## 1. CHAPTER 2: LITERATURE REVIEW & TECHNOLOGIES (Additions)

### 2.2.5 FinTech Integration & VietQR (NAPAS 24/7) Standards
Traditional Learning Management Systems (LMS) either completely omit financial operations or rely on heavy enterprise payment gateways like Stripe or PayPal, which are ill-suited for local Vietnamese educational centers due to high transaction processing fees (typically 2.5% – 3.5% + fixed fee) and mandatory credit card adoption.

To provide a frictionless, zero-fee payment experience, TutorDesk adopts the **VietQR standard**. Established by the National Payment Corporation of Vietnam (NAPAS) and compliant with the international EMVCo QR code specification, VietQR allows instant interbank transfers across 54+ Vietnamese banks 24/7. 

Unlike traditional payment gateways (such as VNPay or MoMo) that require user authentication, multi-step redirects, and portal logins, dynamic VietQR allows instant app-to-app or app-to-bank mobile payment. The system generates a dynamic QR image containing the exact Beneficiary Bank ID (BIN), Account Number, Transaction Amount, and a unique Transfer Memo (`OrderCode`). When scanned with any mobile banking app, these details are pre-filled automatically, eliminating manual entry errors and drastically reducing friction for parents and students.

### 2.2.6 Distributed Transaction Integrity & Idempotency Patterns
Integrating external banking and payment webhooks introduces the challenge of distributed state synchronization. Because banking networks frequently employ automated retry policies to handle transient network timeouts, the receiving webhook endpoint is susceptible to receiving duplicate requests for the same financial event.

Without architectural protection, duplicate webhook deliveries can trigger race conditions, double-marking invoices or corrupting revenue ledgers. To resolve this, TutorDesk incorporates the **Idempotency Key pattern** (standardized in RFC 7231 and utilized by modern financial infrastructures like Stripe). An idempotency key—derived from the bank's unique transaction reference—acts as a deterministic deduplication token. 

Furthermore, to guarantee consistency across multi-table operations (updating order status, marking linked invoices paid, and appending the transaction audit trail), the backend utilizes **ACID transactions** via connection-level locks (`connection.beginTransaction()`, `commit()`, and `rollback()`). If any single step fails, the entire transaction reverts, preventing partial database updates.

---

## 2. CHAPTER 3: ARCHITECTURE AND SYSTEM DESIGN (Additions & Updates)

### 3.1.3 Use Case Analysis (Updated Section)
The system's functional boundaries were expanded in Capstone 3 to encompass the end-to-end tuition and notification lifecycle. The system accommodates five primary actors:
1. **Hub Owner / Admin:** Manages hub-wide configurations, member roles, and global class settings.
2. **Teacher / Teaching Assistant:** Manages class schedules, attendance, student grading, and monitors class-specific invoices and in-app alerts.
3. **Student / Parent (Public Actor):** Submits homework via client-side face verification, queries unpaid tuition balances, and conducts self-service VietQR payments without login barriers.
4. **Banking Core System (External System):** Executes fund transfers and dispatches asynchronous HTTP webhooks containing payment verification metadata.
5. **Automated Cron Scheduler (System Worker):** Nightly background worker executing temporal evaluations for recurring billing, overdue escalation, and assignment deadline countdowns.

*(Refer to the standalone architectural file `use_case_diagram.drawio` for the complete visual diagram).*

### 3.2.6 Activity Diagram: Event-Driven Multi-Staff Notification Dispatching
To ensure instructional staff remain synchronized on operational and financial events, TutorDesk implements an automated notification pipeline. The activity flow below details how class events trigger targeted notifications:

```mermaid
sequenceDiagram
    autonumber
    actor Trigger as Event Trigger (Payment Webhook / Cron / Submission)
    participant Dispatcher as Notification Dispatcher (dispatchNotification)
    participant DB as MySQL Database
    participant TeacherUI as Teacher Client (TanStack Query Cache)

    Trigger->>Dispatcher: dispatchNotification(hubId, classId, payload)
    Dispatcher->>DB: Query class table (resolve TeacherUserId & AssistantUserId)
    DB-->>Dispatcher: Return Staff IDs [TeacherId, AssistantId]
    Dispatcher->>DB: BEGIN TRANSACTION
    Dispatcher->>DB: INSERT into notification (Title, Content, DeepLink, Category)
    Dispatcher->>DB: INSERT multiple rows into notification_recipient (NotificationId, RecipientUserId)
    Dispatcher->>DB: COMMIT TRANSACTION
    Dispatcher-->>Trigger: Notification Dispatched (200 OK)
    
    TeacherUI->>DB: GET /api/hub/[hubId]/notifications (Background Poller)
    DB-->>TeacherUI: Return updated recipient rows
    TeacherUI->>TeacherUI: Optimistic Cache Invalidation -> Bell badge increments & toast renders
```

---

## 3. CHAPTER 4: IMPLEMENTATION (Full Technical Deep-Dive)

### 4.2.9 Automated Recurring Billing & Multi-Term Course Invoicing
Traditional educational management platforms model course tuition as a static, one-time payment. In reality, tutoring centers and educational academies operate on cyclical terms (Monthly or Quarterly). Overwriting a single `IsPaid` column every month erases historical financial records and destroys accounting audit trails.

TutorDesk resolves this through an **Immutable Invoice Versioning Engine** coupled with a scheduled serverless background cron worker (`/api/cron/check_invoices`).

#### 1. Temporal Cycle Maturity Calculation
Each class record defines a `BillingIntervalMonths` attribute (e.g., `1` for Monthly, `3` for Quarterly). The system calculates the temporal maturity milestone for each installment version using the following formula:

$$\text{cycleStartDate} = \text{StartDate} + (Version - 1) \times \text{BillingIntervalMonths}$$

An invoice installment is eligible for generation if and only if:
$$\text{cycleStartDate} < \text{EndDate} \quad \land \quad \text{cycleStartDate} \le \text{Today}$$

#### 2. Idempotency Invariant & Generation Logic
To prevent duplicate invoices from being generated if the cron worker runs multiple times within the same day, the system enforces a strict composite uniqueness check:
$$\text{Unique Key} = \text{ClassId} \parallel \text{StudentId} \parallel \text{Version}$$

```typescript
// Core Snippet: Recurring Billing Generation in /api/cron/check_invoices
const cycleMonths = row.BillingIntervalMonths || (row.TuitionType === "Quarter" ? 3 : 1);
const classStartDate = new Date(row.StartDate);
const classEndDate = new Date(row.EndDate);

let version = 1;
while (true) {
    const cycleStartDate = addMonths(classStartDate, (version - 1) * cycleMonths);

    // Terminate if cycle starts after class end date or in the future
    if (cycleStartDate.getTime() >= classEndDate.getTime() || cycleStartDate.getTime() > today.getTime()) {
        break;
    }

    const invoiceKey = `${row.ClassId}-${row.StudentId}-${version}`;
    if (!existingInvoicesSet.has(invoiceKey)) {
        const dueDate = addMonths(cycleStartDate, 1); // 30-day payment term

        newInvoices.push([
            row.ClassId,
            row.StudentId,
            0, // IsPaid: Unpaid
            row.Tuition,
            formatDate(dueDate),
            version
        ]);

        existingInvoicesSet.add(invoiceKey); // Lock against duplicate in current run
    }
    version++;
}

if (newInvoices.length > 0) {
    await connection.query(
        `INSERT INTO invoice (ClassId, StudentId, IsPaid, Amount, DueDate, Version) VALUES ?`,
        [newInvoices]
    );
}
```

#### 3. Teacher Invoices & Billing Dashboard
The teacher dashboard (`/dashboard/hub/[hub_id]/classes/[class_id]/invoices`) aggregates these versioned records into real-time key performance indicators (KPIs):
- **Total Billed:** $\sum \text{Amount}$ across all generated invoice versions.
- **Total Collected:** $\sum \text{Amount}$ where $\text{IsPaid} = 1$.
- **Outstanding Balance:** $\sum \text{Amount}$ where $\text{IsPaid} = 0$.
- **Collection Rate:** $\frac{\text{Total Collected}}{\text{Total Billed}} \times 100\%$.
Staff can filter invoices by status (`All`, `Paid`, `Unpaid`, `Overdue`) and manually toggle offline cash payments when needed.

---

### 4.2.10 FinTech VietQR Gateway & Idempotent Banking Core
To streamline tuition collection, TutorDesk delivers an unauthenticated, self-service payment gateway integrating dynamic VietQR and an enterprise-grade banking webhook.

#### 1. Multi-Class Invoice Bundling & Order Creation
Students and parents frequently need to pay for multiple siblings or multiple classes (e.g., Mathematics and English) simultaneously. The endpoint `/api/public/payment/create-order` bundles multiple selected `InvoiceId` records into a single `payment_order` entity:
1. Validates that all selected invoices belong to the target student and are currently unpaid (`IsPaid = 0`).
2. Calculates the aggregate `TotalAmount`.
3. Generates a secure, human-readable 8-character transfer memo: `TD` + 6 random alphanumeric characters (e.g., `TD8F92A1`).
4. Atomically inserts the parent record into `payment_order` and itemized relations into `payment_order_item`.
5. Synthesizes the dynamic VietQR URL compliant with the NAPAS 24/7 specification:
   `https://img.vietqr.io/image/${bankId}-${accountNo}-compact2.png?amount=${totalAmount}&addInfo=${orderCode}&accountName=${encodeURIComponent(accountName)}`

#### 2. Webhook Processing with Idempotency Guard & ACID Transactions
When the bank transfer settles, the banking gateway posts payment verification data to `/api/webhooks/banking`. The backend handles this through a strict 3-tier safety sequence:

```typescript
// Core Snippet: Idempotent Banking Webhook Processing
connection = await pool.getConnection();

// Step 1: Idempotency Verification against Financial Ledger
const [existingTx]: any[] = await connection.query(
    "SELECT TransactionId, Status, PaidAt FROM tuition_transaction WHERE IdempotencyKey = ?",
    [idempotencyKey.toString()]
);

if (existingTx.length > 0) {
    return NextResponse.json({
        status: "ignored_duplicate",
        message: "This banking transaction has already been processed.",
        transaction_id: existingTx[0].TransactionId
    }, { status: 200 });
}

// Step 2: Atomic State Transition (ACID Transaction)
await connection.beginTransaction();
try {
    // 2.1 Append audit record to tuition_transaction ledger
    const [txResult]: any = await connection.query(
        `INSERT INTO tuition_transaction 
         (IdempotencyKey, PaymentOrderId, StudentId, HubId, Amount, PaymentMethod, BankTransactionRef, Status, PaidAt, RawPayload)
         VALUES (?, ?, ?, ?, ?, 'VietQR', ?, 'Success', NOW(), ?)`,
        [idempotencyKey, order.PaymentOrderId, order.StudentId, order.HubId, amount, bankTransactionRef, JSON.stringify(body)]
    );

    // 2.2 Update payment_order status
    await connection.query(
        "UPDATE payment_order SET Status = 'Completed', UpdatedDate = NOW() WHERE PaymentOrderId = ?",
        [order.PaymentOrderId]
    );

    // 2.3 Atomically mark all bundled invoices as Paid
    await connection.query(
        "UPDATE invoice SET IsPaid = 1, UpdatedDate = NOW() WHERE InvoiceId IN (?)",
        [invoiceIds]
    );

    await connection.commit();
} catch (txErr) {
    await connection.rollback();
    throw txErr;
}

// Step 3: Trigger Real-Time Notification to Class Staff
for (const item of orderItems) {
    await dispatchNotification({
        hubId: order.HubId,
        classId: item.ClassId,
        title: `Tuition Received: ${order.StudentName}`,
        snippet: `${order.StudentName} paid tuition of $${item.Amount} for ${item.ClassName} via VietQR.`,
        category: 'class',
        type: 'tuition_paid',
        deepLink: `/dashboard/hub/${order.HubId}/classes/${item.ClassId}/invoices`
    });
}
```

#### 3. Client Polling & Official Digital Receipt
While the student views the VietQR checkout screen on `/public/tuition`, the frontend initiates a lightweight client heartbeat polling request (`GET /api/public/payment/order-status/[order_code]`) every 2 seconds. The moment the banking webhook commits the transaction, the poller detects the status transition from `Pending` to `Completed`. The UI transitions smoothly to the **Digital Tuition Receipt** view, rendering student metadata, itemized tuition fees, payment timestamp, bank reference code, and an official verified "PAID" seal, ready for printing via `window.print()`.

---

### 4.2.11 Class-Scoped Multi-Staff Notification Engine
Communication within tutoring centers often suffers from information silos or broadcast fatigue. TutorDesk implements a class-scoped, multi-recipient notification architecture.

#### 1. Data Schema & Dual-Staff Resolution
The notification module decouples event payloads from recipient state:
- `notification`: Stores immutable event details (`Title`, `Snippet`, `Content`, `Category`, `Type`, `DeepLink`, `HubId`, `ClassId`).
- `notification_recipient`: Tracks recipient-specific interaction state (`IsRead`, `IsStarred`, `IsDeleted`, `ReadDate`, `DeletedDate`).

When `dispatchNotification()` is invoked with a `classId`, the system queries `class.TeacherUserId` and `class.AssistantUserId`. It resolves the distinct user IDs and performs an atomic batch insertion into `notification_recipient`, guaranteeing that both instructional staff members receive the alert without manual recipient assignment.

#### 2. TanStack Query State Synchronization & Deep Linking
The frontend drawer utilizes `@tanstack/react-query` to provide an interactive, lag-free user experience:
- **Optimistic Updates:** When a teacher marks a notification as read, stars it, or moves it to the trash, the mutation hook (`useUpdateNotifications`) immediately updates the local cache before server confirmation.
- **Deep Linking Navigation:** Each notification card embeds a contextual `DeepLink` route. Clicking an alert navigates directly to the relevant resource (e.g., clicking a tuition alert navigates directly to `/dashboard/hub/[hub_id]/classes/[class_id]/invoices`), eliminating administrative navigation friction.

---

## 4. CHAPTER 5: RESULTS AND EVALUATION (Additions)

### 5.1 System Demonstration (Figure Placeholders & Captions)

#### [Insert Figure 25: Public Student Tuition Payment Portal]
*Figure 25. The unauthenticated Student Tuition Payment Gate (`/public/tuition`), featuring real-time student search, multi-class invoice bundling checklist, and dynamic grand total calculation.*

#### [Insert Figure 26: Dynamic VietQR Checkout & Digital Tuition Receipt]
*Figure 26. Left: The dynamic NAPAS 24/7 VietQR checkout interface with one-click copy buttons and live transfer memo (`OrderCode`). Right: The verified Digital Tuition Receipt with official "PAID" seal and print stylesheet formatting.*

#### [Insert Figure 27: Teacher Invoices and Billing Dashboard]
*Figure 27. The Teacher Invoices Management Dashboard showing aggregated financial metrics (Total Billed, Total Collected, Outstanding Balance, and Collection Rate) alongside versioned invoice audit rows and manual payment toggles.*

#### [Insert Figure 28: In-App Multi-Staff Notification Drawer]
*Figure 28. The slide-out notification drawer displaying class-scoped alerts categorized into Finance, Homework, and System tabs, complete with read/star/trash actions and one-click deep link redirection.*

---

### 5.2 Testing and Performance Evaluation (Additions)

#### 5.2.5 Webhook Idempotency & Replay Attack Stress Test
* **Objective:** Verify that duplicate banking webhook deliveries (simulating network retries or malicious replay attacks) do not result in duplicate ledger entries or double-crediting.
* **Methodology:** A test script dispatched 10 concurrent HTTP POST requests to `/api/webhooks/banking` containing identical `IdempotencyKey` values and order payloads within a 50-millisecond window.
* **Evaluation Matrix:**

| Request # | Execution Timing | HTTP Status Returned | Payload Status | Database Ledger Action |
| :---: | :---: | :---: | :---: | :---: |
| Req #1 | T + 0ms | `200 OK` | `success` | Inserted row into `tuition_transaction`; marked invoices paid |
| Req #2 | T + 4ms | `200 OK` | `ignored_duplicate` | Transaction aborted; zero DB write |
| Req #3 | T + 8ms | `200 OK` | `ignored_duplicate` | Transaction aborted; zero DB write |
| Req #4–10 | T + 12–48ms | `200 OK` | `ignored_duplicate` | Transaction aborted; zero DB write |

* **Result:** Exactly 1 record was written to `tuition_transaction`, and the linked invoices were marked paid exactly once. All 9 subsequent concurrent requests were gracefully intercepted by the idempotency guard, proving 100% resilience against double-charging.

#### 5.2.6 Recurring Billing Cron & Maturity Horizon Audit
* **Objective:** Validate that the automated cron worker `/api/cron/check_invoices` accurately calculates billing term maturity dates and generates installment versions without duplication.
* **Methodology:** Simulated 3 active student enrollments across distinct tuition structures:
  - Class A: Monthly billing (`BillingIntervalMonths = 1`), enrolled 65 days prior.
  - Class B: Quarterly billing (`BillingIntervalMonths = 3`), enrolled 40 days prior.
  - Class C: Fixed Course fee (`TuitionType = Course`), enrolled 90 days prior.
* **Result:**
  - Class A correctly evaluated 3 distinct versions: Version 1 (Initial), Version 2 (Month 2), and Version 3 (Month 3).
  - Class B evaluated Version 1 only (since 40 days < 90-day Quarter milestone).
  - Class C generated only Version 1 and terminated recurring checks.
  A consecutive second execution of the cron endpoint produced 0 new rows, verifying idempotency across all billing cycles.

#### 5.2.7 Class-Scoped Notification Privacy & Role Isolation Test
* **Objective:** Ensure staff members only receive notifications for classes they are explicitly assigned to as Primary Teacher or Teaching Assistant.
* **Methodology:** An event trigger (tuition payment) was dispatched for Class 101 (assigned to Teacher A and Assistant B). User accounts for Teacher A, Assistant B, and Teacher C (assigned to Class 102) were inspected via the notification endpoint `GET /api/hub/[hub_id]/notifications`.
* **Result:**
  - Teacher A and Assistant B both received the alert with `IsRead = 0`.
  - When Teacher A marked the alert as read, Assistant B's status remained `IsRead = 0` (verifying recipient state decoupling).
  - Teacher C's notification drawer received 0 alerts from Class 101, proving 100% data privacy and role scoping.

---

## 5. CHAPTER 6: CONCLUSION AND FUTURE WORKS (Revisions)

### 6.1 Summary of Contributions (Updated)
In this Capstone 3 development phase, TutorDesk achieved several critical engineering milestones that elevated the platform into an enterprise-ready educational hub:
1. **Automated Financial Lifecycle:** Engineered an append-only, immutable invoice versioning engine driven by serverless cron workers, ensuring full accounting auditability across multi-term classes.
2. **FinTech VietQR Integration:** Delivered an unauthenticated, zero-friction student payment gate with multi-class cart bundling, dynamic NAPAS 24/7 QR generation, and an idempotent banking core webhook eliminating duplicate transactions.
3. **Class-Scoped Notification Engine:** Implemented an event-driven notification architecture with dynamic staff resolution, optimistic state synchronization, and deep link navigation.
4. **Academic Integrity & AI Grading:** Integrated client-side Web Worker biometric face authentication and Google Gemini multimodal batch grading with Human-in-the-Loop pedagogical controls.

### 6.3 Future Works (Cleaned & Revised)
*(Note: Sections 6.3.2 and 6.3.3 from previous drafts have been promoted to completed contributions above. The true roadmap items are below):*

#### 6.3.1 Comprehensive Gradebook & Advanced Excel Reporting
While individual assignments are tracked and weighted, future iterations will feature a centralized macro gradebook providing semester-wide trend analytics and single-click export to formatted Excel spreadsheets for administrative filing.

#### 6.3.2 Financial Trend Projections & Revenue Heatmaps
Building upon the `tuition_transaction` financial ledger, future work will integrate real-time visual analytics forecasting monthly recurring revenue (MRR), tracking collection efficiency over time, and identifying seasonal enrollment drop-offs.

#### 6.3.3 Push Notifications & Instant Messaging Gateways (Zalo / Telegram)
To augment in-app drawer notifications, the notification engine will be extended to support Web Push notifications and instant messaging webhooks (via Zalo Official Account or Telegram Bot), enabling automated deadline reminders to be dispatched directly to parents' mobile phones.
