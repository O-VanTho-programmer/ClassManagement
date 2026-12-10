const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');

async function seed() {
    const connection = await mysql.createConnection({
        host: process.env.DB_HOST || 'localhost',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_NAME || 'class_management',
        port: Number(process.env.DB_PORT) || 3306,
        multipleStatements: true
    });

    console.log('Connected to MySQL database.');

    try {
        await connection.beginTransaction();

        // 1. Password hashing (Password123!)
        const commonPassword = 'Password123!';
        const hashedPassword = await bcrypt.hash(commonPassword, 10);

        console.log('Inserting users: 1 Hub Owner, 1 Teacher, 1 Teaching Assistant...');
        // Insert Users
        const usersData = [
            {
                name: 'Dr. Alex Rivers',
                email: 'owner@tutordesk.edu',
                role: 'Teacher',
                address: 'District 1, Ho Chi Minh City',
                phone: '0901234567'
            },
            {
                name: 'Sarah Jenkins',
                email: 'teacher@tutordesk.edu',
                role: 'Teacher',
                address: 'District 3, Ho Chi Minh City',
                phone: '0912345678'
            },
            {
                name: 'David Miller',
                email: 'ta@tutordesk.edu',
                role: 'Teacher',
                address: 'District 7, Ho Chi Minh City',
                phone: '0923456789'
            }
        ];

        const userIds = {};
        for (const u of usersData) {
            // Check if user already exists
            const [existing] = await connection.query('SELECT UserId FROM user WHERE Email = ?', [u.email]);
            if (existing.length > 0) {
                userIds[u.email] = existing[0].UserId;
                console.log(`User ${u.email} already exists with ID: ${userIds[u.email]}`);
            } else {
                const [result] = await connection.query(
                    'INSERT INTO user (Name, Email, HashedPassword, Address, Phone, Role, IsAdmin) VALUES (?, ?, ?, ?, ?, ?, 0)',
                    [u.name, u.email, hashedPassword, u.address, u.phone, u.role]
                );
                userIds[u.email] = result.insertId;
                console.log(`Created user ${u.name} (${u.email}) with ID: ${result.insertId}`);
            }
        }

        const ownerId = userIds['owner@tutordesk.edu'];
        const teacherId = userIds['teacher@tutordesk.edu'];
        const taId = userIds['ta@tutordesk.edu'];

        // 2. Insert Hub
        console.log('Creating Hub...');
        let hubId;
        const [existingHub] = await connection.query('SELECT HubId FROM hub WHERE Name = ?', ['TutorDesk Elite Academy']);
        if (existingHub.length > 0) {
            hubId = existingHub[0].HubId;
            console.log(`Hub already exists with ID: ${hubId}`);
        } else {
            const [hubResult] = await connection.query(
                'INSERT INTO hub (Name, Description, IsDeleted) VALUES (?, ?, 0)',
                ['TutorDesk Elite Academy', 'STEM & Language Learning Center']
            );
            hubId = hubResult.insertId;
            console.log(`Created hub "TutorDesk Elite Academy" with ID: ${hubId}`);
        }

        // 3. Insert Hub Roles
        console.log('Assigning Hub Roles...');
        const rolesToAssign = [
            { userId: ownerId, role: 'Owner', isOwner: 1 },
            { userId: teacherId, role: 'Teacher', isOwner: 0 },
            { userId: taId, role: 'Assistant', isOwner: 0 }
        ];

        const hubRoleIds = {};
        for (const r of rolesToAssign) {
            const [existingRole] = await connection.query(
                'SELECT HubRoleId FROM hub_role WHERE HubId = ? AND UserId = ?',
                [hubId, r.userId]
            );
            if (existingRole.length > 0) {
                hubRoleIds[r.userId] = existingRole[0].HubRoleId;
            } else {
                const [roleResult] = await connection.query(
                    'INSERT INTO hub_role (HubId, UserId, Role, IsOwner) VALUES (?, ?, ?, ?)',
                    [hubId, r.userId, r.role, r.isOwner]
                );
                hubRoleIds[r.userId] = roleResult.insertId;
            }
        }

        // 4. Assign Hub Permissions
        console.log('Configuring Hub Permissions...');
        const [allPerms] = await connection.query('SELECT PermissionId, Code FROM permissions');
        
        // Owner gets all permissions
        for (const perm of allPerms) {
            await connection.query(
                'INSERT IGNORE INTO hub_permissions (HubRoleId, PermissionId) VALUES (?, ?)',
                [hubRoleIds[ownerId], perm.PermissionId]
            );
        }

        // Teacher gets class, student, homework, attendance, viewing permissions
        const teacherPermCodes = [
            'CREATE_CLASS', 'EDIT_CLASS', 'VIEW_CLASS', 'VIEW_ALL_CLASS',
            'CREATE_STUDENT', 'ADD_STUDENT_CLASS', 'REMOVE_STUDENT_CLASS', 'VIEW_STUDENT', 'EDIT_STUDENT',
            'TAKE_ATTENDANCE', 'VIEW_ATTENDANCE', 'EDIT_ATTENDANCE',
            'CREATE_HOMEWORK', 'ASSIGN_HOMEWORK', 'EDIT_HOMEWORK', 'DELETE_HOMEWORK', 'VIEW_HOMEWORK',
            'GRADE_HOMEWORK', 'SET_KEY_ANSWER_HOMEWORK', 'EDIT_FACE_AUTH_HOMEWORK',
            'VIEW_TEACHER', 'VIEW_HUB'
        ];
        for (const perm of allPerms) {
            if (teacherPermCodes.includes(perm.Code)) {
                await connection.query(
                    'INSERT IGNORE INTO hub_permissions (HubRoleId, PermissionId) VALUES (?, ?)',
                    [hubRoleIds[teacherId], perm.PermissionId]
                );
            }
        }

        // TA gets assistant permissions
        const taPermCodes = [
            'VIEW_CLASS', 'VIEW_ALL_CLASS', 'VIEW_STUDENT',
            'TAKE_ATTENDANCE', 'VIEW_ATTENDANCE', 'EDIT_ATTENDANCE',
            'VIEW_HOMEWORK', 'GRADE_HOMEWORK', 'VIEW_TEACHER', 'VIEW_HUB'
        ];
        for (const perm of allPerms) {
            if (taPermCodes.includes(perm.Code)) {
                await connection.query(
                    'INSERT IGNORE INTO hub_permissions (HubRoleId, PermissionId) VALUES (?, ?)',
                    [hubRoleIds[taId], perm.PermissionId]
                );
            }
        }

        // 5. Insert 2 Classes
        console.log('Creating 2 Classes...');
        const classesData = [
            {
                name: 'Advanced Calculus & Linear Algebra',
                subject: 'Mathematics',
                startDate: '2026-09-01',
                endDate: '2026-12-31',
                teacherId: teacherId,
                assistantId: taId,
                base: 'Room 301 - Central Branch',
                tuition: 1500000,
                tuitionType: 'Monthly',
                billingIntervalMonths: 1,
                schedules: [
                    { day: 'Monday', start: '18:00:00', end: '19:30:00' },
                    { day: 'Wednesday', start: '18:00:00', end: '19:30:00' }
                ]
            },
            {
                name: 'IELTS Academic Comprehensive 7.5+',
                subject: 'English',
                startDate: '2026-09-15',
                endDate: '2027-01-15',
                teacherId: teacherId,
                assistantId: taId,
                base: 'Room 204 - Central Branch',
                tuition: 2200000,
                tuitionType: 'Monthly',
                billingIntervalMonths: 1,
                schedules: [
                    { day: 'Tuesday', start: '19:00:00', end: '20:30:00' },
                    { day: 'Thursday', start: '19:00:00', end: '20:30:00' }
                ]
            },
            {
                name: 'PHY-301: Physics & Applied Mechanics',
                subject: 'Physics',
                startDate: '2026-09-01',
                endDate: '2026-12-31',
                teacherId: teacherId,
                assistantId: taId,
                base: 'Room 102 - Science Wing',
                tuition: 1800000,
                tuitionType: 'Monthly',
                billingIntervalMonths: 1,
                schedules: [
                    { day: 'Friday', start: '17:30:00', end: '19:00:00' },
                    { day: 'Saturday', start: '17:30:00', end: '19:00:00' }
                ]
            }
        ];

        const classIds = [];
        for (const c of classesData) {
            const [existingClass] = await connection.query(
                'SELECT ClassId FROM class WHERE HubId = ? AND Name = ?',
                [hubId, c.name]
            );

            let cid;
            if (existingClass.length > 0) {
                cid = existingClass[0].ClassId;
                console.log(`Class "${c.name}" already exists with ID: ${cid}`);
            } else {
                const [clsRes] = await connection.query(
                    `INSERT INTO class 
                    (Name, StartDate, EndDate, TeacherUserId, AssistantUserId, Subject, Tuition, TuitionType, Base, Status, HubId, BillingIntervalMonths)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?)`,
                    [c.name, c.startDate, c.endDate, c.teacherId, c.assistantId, c.subject, c.tuition, c.tuitionType, c.base, hubId, c.billingIntervalMonths]
                );
                cid = clsRes.insertId;
                console.log(`Created class "${c.name}" with ID: ${cid}`);

                // Insert schedules
                for (const s of c.schedules) {
                    await connection.query(
                        'INSERT INTO schedule (DaysOfWeek, StartTime, EndTime, ClassId) VALUES (?, ?, ?, ?)',
                        [s.day, s.start, s.end, cid]
                    );
                }
            }
            classIds.push({ id: cid, ...c });
        }

        const class1 = classIds[0];
        const class2 = classIds[1];
        const class3 = classIds[2];

        // 6. Insert 14 Students
        console.log('Inserting 14 Students...');
        const studentsList = [
            { name: 'Nguyen Van An', dob: '2008-03-15' },
            { name: 'Tran Thi Bich', dob: '2008-07-22' },
            { name: 'Le Hoang Cuong', dob: '2007-11-10' },
            { name: 'Pham Minh Duc', dob: '2008-01-25' },
            { name: 'Hoang Thuy Duong', dob: '2008-05-18' },
            { name: 'Vu Gia Huy', dob: '2007-09-30' },
            { name: 'Dang Mai Khanh', dob: '2008-12-05' },
            { name: 'Bui Quang Minh', dob: '2007-04-12' },
            { name: 'Doan Phuong Nam', dob: '2008-08-08' },
            { name: 'Ngo Bao Ngoc', dob: '2008-02-14' },
            { name: 'Phan Duc Phuc', dob: '2007-06-20' },
            { name: 'Duong Thao Quynh', dob: '2008-10-03' },
            { name: 'Ly Thanh Son', dob: '2007-12-19' },
            { name: 'Vo Tuyet Trinh', dob: '2008-04-28' }
        ];

        const studentIds = [];
        for (const st of studentsList) {
            const [existSt] = await connection.query(
                'SELECT StudentId FROM student WHERE HubId = ? AND Name = ?',
                [hubId, st.name]
            );

            let sid;
            if (existSt.length > 0) {
                sid = existSt[0].StudentId;
            } else {
                const [stRes] = await connection.query(
                    'INSERT INTO student (Name, DateOfBirth, EnrollDate, Status, HubId) VALUES (?, ?, ?, "Studying", ?)',
                    [st.name, st.dob, '2026-09-01', hubId]
                );
                sid = stRes.insertId;
                console.log(`Inserted student ${st.name} with ID: ${sid}`);
            }
            studentIds.push({ id: sid, name: st.name });
        }

        // 7. Enroll Students into Classes and Create Term 1 Invoices
        // Class 1 enrollments: Students 0-9 (10 students: 0-4 join both, 5-9 only Class 1)
        // Class 2 enrollments: Students 0-4 and 10-13 (9 students: 0-4 join both, 10-13 only Class 2)
        console.log('Enrolling students and generating first-term invoices...');

        // Payment status definition for realistic dashboard testing
        // Class 1 (Math, 1,500,000 VND, due 2026-09-15)
        const class1Enrollments = [
            { studentIdx: 0, isPaid: 1 }, // Nguyen Van An (Paid Math)
            { studentIdx: 1, isPaid: 0 }, // Tran Thi Bich (Unpaid)
            { studentIdx: 2, isPaid: 0 }, // Le Hoang Cuong (Unpaid)
            { studentIdx: 3, isPaid: 1 }, // Pham Minh Duc (Paid)
            { studentIdx: 4, isPaid: 0 }, // Hoang Thuy Duong (Unpaid)
            { studentIdx: 5, isPaid: 0 }, // Vu Gia Huy (Unpaid)
            { studentIdx: 6, isPaid: 1 }, // Dang Mai Khanh (Paid)
            { studentIdx: 7, isPaid: 0 }, // Bui Quang Minh (Unpaid)
            { studentIdx: 8, isPaid: 0 }, // Doan Phuong Nam (Unpaid)
            { studentIdx: 9, isPaid: 1 }  // Ngo Bao Ngoc (Paid)
        ];

        // Class 2 (English, 2,200,000 VND, due 2026-09-29)
        const class2Enrollments = [
            { studentIdx: 0, isPaid: 0 }, // Nguyen Van An (Unpaid English)
            { studentIdx: 1, isPaid: 1 }, // Tran Thi Bich (Paid English)
            { studentIdx: 2, isPaid: 0 }, // Le Hoang Cuong (Unpaid English)
            { studentIdx: 3, isPaid: 0 }, // Pham Minh Duc (Unpaid)
            { studentIdx: 4, isPaid: 1 }, // Hoang Thuy Duong (Paid)
            { studentIdx: 10, isPaid: 0 }, // Phan Duc Phuc (Unpaid)
            { studentIdx: 11, isPaid: 1 }, // Duong Thao Quynh (Paid)
            { studentIdx: 12, isPaid: 0 }, // Ly Thanh Son (Unpaid)
            { studentIdx: 13, isPaid: 0 }  // Vo Tuyet Trinh (Unpaid)
        ];

        // Enroll Class 1
        for (const item of class1Enrollments) {
            const sid = studentIds[item.studentIdx].id;
            // Check enrollment
            const [existCs] = await connection.query(
                'SELECT ClassStudentId FROM class_student WHERE ClassId = ? AND StudentId = ?',
                [class1.id, sid]
            );
            if (existCs.length === 0) {
                await connection.query(
                    'INSERT INTO class_student (ClassId, StudentId, EnrollDate) VALUES (?, ?, ?)',
                    [class1.id, sid, '2026-09-01']
                );
            }

            // Check Invoice
            const [existInv] = await connection.query(
                'SELECT InvoiceId FROM invoice WHERE ClassId = ? AND StudentId = ? AND Version = 1',
                [class1.id, sid]
            );
            if (existInv.length === 0) {
                await connection.query(
                    'INSERT INTO invoice (ClassId, StudentId, IsPaid, Version, Amount, DueDate, CreatedDate, UpdatedDate) VALUES (?, ?, ?, 1, ?, ?, NOW(), NOW())',
                    [class1.id, sid, item.isPaid, class1.tuition, '2026-09-15']
                );
            }
        }

        // Enroll Class 2
        for (const item of class2Enrollments) {
            const sid = studentIds[item.studentIdx].id;
            // Check enrollment
            const [existCs] = await connection.query(
                'SELECT ClassStudentId FROM class_student WHERE ClassId = ? AND StudentId = ?',
                [class2.id, sid]
            );
            if (existCs.length === 0) {
                await connection.query(
                    'INSERT INTO class_student (ClassId, StudentId, EnrollDate) VALUES (?, ?, ?)',
                    [class2.id, sid, '2026-09-15']
                );
            }

            // Check Invoice
            const [existInv] = await connection.query(
                'SELECT InvoiceId FROM invoice WHERE ClassId = ? AND StudentId = ? AND Version = 1',
                [class2.id, sid]
            );
            if (existInv.length === 0) {
                await connection.query(
                    'INSERT INTO invoice (ClassId, StudentId, IsPaid, Version, Amount, DueDate, CreatedDate, UpdatedDate) VALUES (?, ?, ?, 1, ?, ?, NOW(), NOW())',
                    [class2.id, sid, item.isPaid, class2.tuition, '2026-09-29']
                );
            }
        }

        // 8. Enroll Students in Class 3 (PHY-301 - Cycle 2)
        // 5 students enrolled (Students 0 to 4)
        // Cycle 1 (Version 1): All 5 PAID
        // Cycle 2 (Version 2): All 5 UNPAID
        console.log('Enrolling 5 students into Class 3 and generating Cycle 1 (Paid) and Cycle 2 (Unpaid) invoices...');
        for (let i = 0; i < 5; i++) {
            const sid = studentIds[i].id;
            const [existCs] = await connection.query(
                'SELECT ClassStudentId FROM class_student WHERE ClassId = ? AND StudentId = ?',
                [class3.id, sid]
            );
            if (existCs.length === 0) {
                await connection.query(
                    'INSERT INTO class_student (ClassId, StudentId, EnrollDate) VALUES (?, ?, ?)',
                    [class3.id, sid, '2026-09-01']
                );
            }

            // Cycle 1 invoice (Version 1) - PAID
            const [existInv1] = await connection.query(
                'SELECT InvoiceId FROM invoice WHERE ClassId = ? AND StudentId = ? AND Version = 1',
                [class3.id, sid]
            );
            if (existInv1.length === 0) {
                await connection.query(
                    `INSERT INTO invoice 
                    (ClassId, StudentId, IsPaid, Version, Amount, DueDate, CreatedDate, UpdatedDate)
                    VALUES (?, ?, 1, 1, ?, '2026-09-15', '2026-09-01 08:00:00', '2026-09-10 14:30:00')`,
                    [class3.id, sid, class3.tuition]
                );
            }

            // Cycle 2 invoice (Version 2) - UNPAID
            const [existInv2] = await connection.query(
                'SELECT InvoiceId FROM invoice WHERE ClassId = ? AND StudentId = ? AND Version = 2',
                [class3.id, sid]
            );
            if (existInv2.length === 0) {
                await connection.query(
                    `INSERT INTO invoice 
                    (ClassId, StudentId, IsPaid, Version, Amount, DueDate, CreatedDate, UpdatedDate)
                    VALUES (?, ?, 0, 2, ?, '2026-10-15', '2026-10-01 08:00:00', '2026-10-01 08:00:00')`,
                    [class3.id, sid, class3.tuition]
                );
            }
        }

        await connection.commit();
        console.log('--- SEEDING COMPLETED SUCCESSFULLY! ---');
        console.log(`Hub: ${hubId} ("TutorDesk Elite Academy")`);
        console.log(`Class 1: ID ${class1.id} - ${class1.name} (10 students enrolled)`);
        console.log(`Class 2: ID ${class2.id} - ${class2.name} (9 students enrolled)`);
        console.log(`Class 3: ID ${class3.id} - ${class3.name} (5 students enrolled - Currently Cycle 2)`);
        console.log('Class 3 Invoices: 5 Paid in Cycle 1, 5 Unpaid in Cycle 2');
        console.log('Total students: 14');
        console.log('\nDefault credentials for all staff (Hub Owner, Teacher, TA):');
        console.log('- Hub Owner: owner@tutordesk.edu / Password123!');
        console.log('- Teacher:   teacher@tutordesk.edu / Password123!');
        console.log('- TA:        ta@tutordesk.edu / Password123!');

    } catch (err) {
        await connection.rollback();
        console.error('Seeding error:', err);
    } finally {
        await connection.end();
    }
}

seed();
