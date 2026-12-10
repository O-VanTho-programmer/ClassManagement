type StudentStatus = 'Studying' | 'Finished'

type ParentRoleType = 'Father' | 'Mother' | 'Guardian' | 'Other';
type ParentContactType = 'Phone' | 'Email';

interface ParentContactInput {
    name: string;
    parentRole: ParentRoleType;
    contactType: ParentContactType;
    contact: string;
    isPrimary?: boolean;
}

interface ParentContact {
    contact_id: number;
    student_id: number;
    name: string;
    parent_role: ParentRoleType;
    contact_type: ParentContactType;
    contact: string;
    is_primary: number | boolean;
}

interface Student {
    id: string,
    name: string,
    birthday: string | null,
    status: StudentStatus,
    phone_number?: string,
    email?: string,
    parent_contacts?: ParentContact[],
}

interface StudentWithFaceDescriptor extends Student {
    face_img_url: string,
    face_descriptor: string,
}

interface StudentWithEnrollment extends Student {
    enroll_date: string,
}

interface StudentInputDto {
    name: string,
    birthday: string,
    parentContacts?: ParentContactInput[],
}

interface StudentWithClasses extends Student {
    classes: {
        class_id: string,
        class_name: string,
        enroll_date: string,
    }[],
}

interface ClassEnrollmentDto {
    classId: string,
    enrollDate: string,
}

type StudentAttendanceType = 'Present' | 'Late' | 'Excused' | 'Absent' | 'Unchecked'

type StudentAttendance = AttendanceRecord & {
    id: string,
    name: string,
}

interface AttendanceRecord {
    present: StudentAttendanceType,
    score?: number | null,
    assignments?: ClassHomeworkForAttendacneRecord[] | [],
    is_homework?: boolean,
    comment?: string | null,
    date: string,
}

type StudentWithAttendanceRecordList = Student & {
    records: AttendanceRecord[],
    total_present: number,
}

type StudentWithHomework = Student & {
    student_homework_id: string,
    homework_status: string,
    submission_urls?: ResultUpload[],
    submitted_date: string,
    needs_review: boolean,
    timing_status: 'InTime' | 'Overdue' | null,
    assigned_date: string,
    due_date: string,
    is_graded: boolean,
    is_graded_by_ai: boolean,
    grade: number | 0,
    feedback?: string,
    confidence_score?: number,
    is_readable?: boolean,
    security_status?: 'Verified' | 'Unverified' | 'None' | null,
}

type StudentWithHomeworkPublic = Student & {
    student_homework_id: string;
    homework_status: string;
    submission_urls: ResultUpload[];
    submitted_date: string;
    needs_review: boolean;
    timing_status: 'InTime' | 'Overdue' | null;
    is_graded: boolean;
    face_descriptor?: string,
}

type StudentHomeworkQuestion = StudentHomeworkQuestionsInputDTO & {
    student_homework_question_id: string,
}

type StudentHomeworkQuestions = {
    student_id: string,
    student_name: string,
    student_homework_id: string,
    total_score: number | null,
    homework_status: string,
    needs_review: boolean,
    timing_status: 'InTime' | 'Overdue' | null,
    is_graded_by_ai: boolean,
    feedback: string | null,
    questions: StudentHomeworkQuestion[]; //ith question, grade of ith question
}

type StudentHomeworkQuestionsInputDTO = {
    question_number: number,
    grade: number,
    max_grade: number,
    feed_back: string,
}

type StudentHomeworkQuestionResponseDTO = {
    total_question: number,
    students_homework_question: StudentHomeworkQuestions[],
}