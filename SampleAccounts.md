# Sample Accounts & Test Credentials

This document provides a reference for all predefined test accounts in the **ClassManagement** platform for **Hub 10 (TutorDesk Elite Academy)**.

---

## 1. Staff & Role Credentials

All sample accounts use the same standard password for testing:

> **Default Password:** `Password123!`

| Role / Position | Full Name | Email | Password | Hub Role | Permissions Summary |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Hub Owner / Director** | Dr. Alex Rivers | `owner@tutordesk.edu` | `Password123!` | Owner (`IsOwner = 1`) | **All Permissions** (Hub settings, finance, billing, member management, classes, homework) |
| **Lead Teacher** | Sarah Jenkins | `teacher@tutordesk.edu` | `Password123!` | Teacher | Class management, student enrollment, homework creation/grading, attendance tracking |
| **Teaching Assistant (TA)** | David Miller | `ta@tutordesk.edu` | `Password123!` | Assistant | Attendance tracking, homework grading, view classes/students, **Tuition Management** |
| **Dedicated Cashier** | Cashier Staff | `cashier@tutordesk.edu` | `Password123!` | Assistant | **Tuition Management** (`TUITION_MANAGEMENT`), Cashier Counter portal access, offline cash collection, printable receipts |
| **System Administrator** | System Admin | `admin@tutordesk.edu` | `Password123!` | Admin (`IsAdmin = 1`) | Standalone System Admin Console (`/admin`) & manual Cron Job triggers |

---

## 2. Detailed Permission Matrix

| Permission Code | Description | Owner | Teacher | TA (David) | Cashier |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `MANAGE_HUB` | Manage Hub Settings & Configuration | ✅ | ❌ | ❌ | ❌ |
| `EDIT_MEMBER` | Manage Hub Staff & Roles | ✅ | ❌ | ❌ | ❌ |
| `TUITION_MANAGEMENT` | Process offline tuition, cashier counter & billing notifications | ✅ | ❌ | ✅ | ✅ |
| `CREATE_CLASS` | Create new classes | ✅ | ✅ | ❌ | ❌ |
| `EDIT_CLASS` | Edit class details | ✅ | ✅ | ❌ | ❌ |
| `DELETE_CLASS` | Delete classes | ✅ | ❌ | ❌ | ❌ |
| `VIEW_ALL_CLASS` | View all classes in hub | ✅ | ✅ | ✅ | ✅ |
| `VIEW_CLASS` | View assigned class details | ✅ | ✅ | ✅ | ✅ |
| `CREATE_STUDENT` | Add new student records | ✅ | ✅ | ❌ | ❌ |
| `EDIT_STUDENT` | Update student profile details | ✅ | ✅ | ❌ | ❌ |
| `VIEW_STUDENT` | View student roster & profiles | ✅ | ✅ | ✅ | ✅ |
| `ADD_STUDENT_CLASS` | Enroll students into classes | ✅ | ✅ | ❌ | ❌ |
| `REMOVE_STUDENT_CLASS` | Unenroll students from classes | ✅ | ✅ | ❌ | ❌ |
| `TAKE_ATTENDANCE` | Mark session attendance | ✅ | ✅ | ✅ | ❌ |
| `EDIT_ATTENDANCE` | Modify attendance records | ✅ | ✅ | ✅ | ❌ |
| `VIEW_ATTENDANCE` | View attendance logs | ✅ | ✅ | ✅ | ❌ |
| `CREATE_HOMEWORK` | Create homework assignments | ✅ | ✅ | ❌ | ❌ |
| `ASSIGN_HOMEWORK` | Publish and assign homework | ✅ | ✅ | ❌ | ❌ |
| `GRADE_HOMEWORK` | Grade submissions & AI review | ✅ | ✅ | ✅ | ❌ |
| `VIEW_HOMEWORK` | View homework submissions | ✅ | ✅ | ✅ | ❌ |
| `VIEW_HUB` | General hub dashboard access | ✅ | ✅ | ✅ | ✅ |

---

## 3. Sample Student Records (Hub 10)

These student profiles are enrolled in Hub 10 classes (e.g. *Advanced Physics PHY-301* and *Calculus*):

| Student ID | Full Name | Status | Typical Classes Enrolled |
| :--- | :--- | :--- | :--- |
| `20` | Nguyen Van An | Studying | PHY-301 (Cycle 1 & Cycle 2) |
| `21` | Tran Thi Bich | Studying | Advanced Calculus, PHY-301 |
| `22` | Le Hoang Cuong | Studying | PHY-301 |
| `23` | Pham Minh Duc | Studying | PHY-301 |
| `24` | Hoang Thuy Duong | Studying | Advanced Calculus, PHY-301 |
| `25` | Vu Gia Huy | Studying | Advanced Calculus, PHY-301 |
| `26` | Dang Mai Khanh | Studying | General Science |
| `27` | Bui Quang Minh | Studying | General Science |
| `28` | Doan Phuong Nam | Studying | General Science |
| `29` | Ngo Bao Ngoc | Studying | General Science |

---

## 4. Quick Testing Links

- **Login Screen**: [http://localhost:3000/auth](http://localhost:3000/auth)
- **System Admin Console**: [http://localhost:3000/admin](http://localhost:3000/admin)
- **Hub Overview**: [http://localhost:3000/dashboard/hub/10](http://localhost:3000/dashboard/hub/10)
- **Cashier Counter Portal**: [http://localhost:3000/dashboard/hub/10/cashier](http://localhost:3000/dashboard/hub/10/cashier)
- **Class PHY-301 (Invoices & Billing Cycles)**: [http://localhost:3000/dashboard/hub/10/classes/9/invoices](http://localhost:3000/dashboard/hub/10/classes/9/invoices)
- **Notifications Hub**: [http://localhost:3000/dashboard/hub/10/notifications](http://localhost:3000/dashboard/hub/10/notifications)
