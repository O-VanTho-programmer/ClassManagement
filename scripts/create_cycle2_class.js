const mysql = require('mysql2/promise');

async function createCycle2Class() {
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

        // 1. Hub & Teachers
        const hubId = 10;
        const teacherUserId = 6; // Sarah Jenkins
        const assistantUserId = 7; // David Miller

        const className = 'PHY-301: Physics & Applied Mechanics';
        const subject = 'Physics';
        const tuition = 1800000;
        const tuitionType = 'Monthly';
        const billingIntervalMonths = 1;
        const startDate = '2026-09-01';
        const endDate = '2026-12-31';
        const base = 'Room 102 - Science Wing';

        // Check if class already exists
        const [existingClass] = await connection.query(
            'SELECT ClassId FROM class WHERE HubId = ? AND Name = ?',
            [hubId, className]
        );

        let classId;
        if (existingClass.length > 0) {
            classId = existingClass[0].ClassId;
            console.log(`Class "${className}" already exists with ID: ${classId}`);
        } else {
            const [classRes] = await connection.query(
                `INSERT INTO class 
                (Name, StartDate, EndDate, TeacherUserId, AssistantUserId, Subject, Tuition, TuitionType, Base, Status, HubId, BillingIntervalMonths)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?)`,
                [className, startDate, endDate, teacherUserId, assistantUserId, subject, tuition, tuitionType, base, hubId, billingIntervalMonths]
            );
            classId = classRes.insertId;
            console.log(`Created new class "${className}" with ID: ${classId}`);

            // Add class schedule (Friday & Saturday)
            const schedules = [
                { day: 'Friday', start: '17:30:00', end: '19:00:00' },
                { day: 'Saturday', start: '17:30:00', end: '19:00:00' }
            ];
            for (const s of schedules) {
                await connection.query(
                    'INSERT INTO schedule (DaysOfWeek, StartTime, EndTime, ClassId) VALUES (?, ?, ?, ?)',
                    [s.day, s.start, s.end, classId]
                );
            }
        }

        // 2. Select 5 students from Hub 10
        const [students] = await connection.query(
            'SELECT StudentId, Name FROM student WHERE HubId = ? ORDER BY StudentId ASC LIMIT 5',
            [hubId]
        );

        if (students.length < 5) {
            throw new Error(`Expected at least 5 students in Hub ${hubId}, found ${students.length}`);
        }

        console.log(`Enrolling 5 students into Class ${classId}:`);
        for (const st of students) {
            console.log(`- Student #${st.StudentId}: ${st.Name}`);

            // Enroll into class_student
            const [existingCs] = await connection.query(
                'SELECT ClassStudentId FROM class_student WHERE ClassId = ? AND StudentId = ?',
                [classId, st.StudentId]
            );
            if (existingCs.length === 0) {
                await connection.query(
                    'INSERT INTO class_student (ClassId, StudentId, EnrollDate) VALUES (?, ?, ?)',
                    [classId, st.StudentId, startDate]
                );
            }

            // 3. Invoice for Cycle 1 (Version 1) - ALL PAID
            const [existInv1] = await connection.query(
                'SELECT InvoiceId FROM invoice WHERE ClassId = ? AND StudentId = ? AND Version = 1',
                [classId, st.StudentId]
            );
            if (existInv1.length === 0) {
                await connection.query(
                    `INSERT INTO invoice 
                    (ClassId, StudentId, IsPaid, Version, Amount, DueDate, CreatedDate, UpdatedDate)
                    VALUES (?, ?, 1, 1, ?, '2026-09-15', '2026-09-01 08:00:00', '2026-09-10 14:30:00')`,
                    [classId, st.StudentId, tuition]
                );
                console.log(`  + Created Cycle 1 invoice (Version 1): PAID (1,800,000 VND)`);
            } else {
                await connection.query(
                    'UPDATE invoice SET IsPaid = 1, UpdatedDate = NOW() WHERE InvoiceId = ?',
                    [existInv1[0].InvoiceId]
                );
                console.log(`  * Updated Cycle 1 invoice #${existInv1[0].InvoiceId} to PAID`);
            }

            // 4. Invoice for Cycle 2 (Version 2) - NO ONE PAID (UNPAID)
            const [existInv2] = await connection.query(
                'SELECT InvoiceId FROM invoice WHERE ClassId = ? AND StudentId = ? AND Version = 2',
                [classId, st.StudentId]
            );
            if (existInv2.length === 0) {
                await connection.query(
                    `INSERT INTO invoice 
                    (ClassId, StudentId, IsPaid, Version, Amount, DueDate, CreatedDate, UpdatedDate)
                    VALUES (?, ?, 0, 2, ?, '2026-10-15', '2026-10-01 08:00:00', '2026-10-01 08:00:00')`,
                    [classId, st.StudentId, tuition]
                );
                console.log(`  + Created Cycle 2 invoice (Version 2): UNPAID (1,800,000 VND)`);
            } else {
                await connection.query(
                    'UPDATE invoice SET IsPaid = 0, UpdatedDate = NOW() WHERE InvoiceId = ?',
                    [existInv2[0].InvoiceId]
                );
                console.log(`  * Updated Cycle 2 invoice #${existInv2[0].InvoiceId} to UNPAID`);
            }
        }

        await connection.commit();

        console.log('\n--- SUMMARY ---');
        console.log(`Class ID: ${classId}`);
        console.log(`Class Name: ${className}`);
        console.log(`Current Active Cycle: Cycle 2 (Version 2)`);
        console.log(`Enrolled Students: ${students.length}`);
        console.log(`Cycle 1 (Version 1) Invoices: 5/5 Paid (100% collected)`);
        console.log(`Cycle 2 (Version 2) Invoices: 0/5 Paid (All 5 unpaid)`);
        console.log(`Total Invoices Created/Updated: 10`);

    } catch (err) {
        await connection.rollback();
        console.error('Error creating Cycle 2 class:', err);
    } finally {
        await connection.end();
    }
}

createCycle2Class();
