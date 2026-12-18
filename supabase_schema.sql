-- ====================================================================
-- Greenfield High School Management System — Complete Supabase SQL Schema
-- ====================================================================

-- Enable UUID extension if not already enabled
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Users / Sign-In Accounts Table
CREATE TABLE IF NOT EXISTS public.users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    role TEXT CHECK (role IN ('admin', 'teacher', 'student', 'parent')) DEFAULT 'admin',
    linked_student_id TEXT,
    linked_teacher_id TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW())
);

-- 2. School Settings Table
CREATE TABLE IF NOT EXISTS public.school_settings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    school_name TEXT NOT NULL DEFAULT 'Greenfield High School',
    school_logo_url TEXT,
    contact_phone TEXT DEFAULT '+92 300 1234567',
    contact_email TEXT DEFAULT 'admin@fsdschool.edu.pk',
    address TEXT DEFAULT 'People''s Colony No. 1, Faisalabad, Punjab',
    academic_year TEXT DEFAULT '2025 – 2026',
    is_registered BOOLEAN DEFAULT TRUE,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW())
);

-- 3. Classes Table
CREATE TABLE IF NOT EXISTS public.classes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    class_name TEXT NOT NULL,
    class_teacher TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW())
);

-- 4. Students Table
CREATE TABLE IF NOT EXISTS public.students (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    roll_number TEXT NOT NULL UNIQUE,
    school_name TEXT DEFAULT '',
    grade TEXT NOT NULL,
    section TEXT NOT NULL,
    guardian TEXT NOT NULL,
    phone TEXT NOT NULL,
    address TEXT NOT NULL,
    fee_status TEXT CHECK (fee_status IN ('Paid', 'Pending', 'Overdue')) DEFAULT 'Paid',
    attendance_percentage INTEGER DEFAULT 100,
    photo_url TEXT,
    documents JSONB DEFAULT '{"bForm": true, "transferCert": false, "vaccination": true}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW())
);

ALTER TABLE public.students ADD COLUMN IF NOT EXISTS school_name TEXT DEFAULT '';

-- 5. Teachers Table
CREATE TABLE IF NOT EXISTS public.teachers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    employee_id TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    school_name TEXT DEFAULT '',
    designation TEXT NOT NULL,
    subject TEXT NOT NULL,
    department TEXT NOT NULL,
    classes_assigned TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    status TEXT CHECK (status IN ('Active', 'On Leave')) DEFAULT 'Active',
    monthly_salary NUMERIC(12, 2) DEFAULT 55000.00,
    photo_url TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW())
);

ALTER TABLE public.teachers ADD COLUMN IF NOT EXISTS school_name TEXT DEFAULT '';

-- 6. Attendance Sessions Table
CREATE TABLE IF NOT EXISTS public.attendance_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    class_id TEXT NOT NULL,
    class_name TEXT NOT NULL,
    class_teacher TEXT NOT NULL,
    attendance_date DATE NOT NULL,
    marked_by TEXT NOT NULL,
    present_count INTEGER DEFAULT 0,
    absent_count INTEGER DEFAULT 0,
    leave_count INTEGER DEFAULT 0,
    total_students INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()),
    UNIQUE (class_id, attendance_date)
);

-- 7. Attendance Records Table
CREATE TABLE IF NOT EXISTS public.attendance_records (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id UUID REFERENCES public.attendance_sessions(id) ON DELETE CASCADE,
    student_id TEXT NOT NULL,
    student_name TEXT NOT NULL,
    roll_number TEXT NOT NULL,
    status TEXT CHECK (status IN ('Present', 'Absent', 'Leave')) DEFAULT 'Present',
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW())
);

-- 8. Teacher Attendance Table
CREATE TABLE IF NOT EXISTS public.teacher_attendance (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    teacher_id TEXT NOT NULL,
    date DATE NOT NULL,
    status TEXT CHECK (status IN ('Present', 'Absent', 'Late', 'Half Day')) DEFAULT 'Present',
    check_in TEXT DEFAULT '08:00 AM',
    check_out TEXT DEFAULT '02:00 PM',
    remarks TEXT,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()),
    UNIQUE (teacher_id, date)
);

-- 9. Teacher Salaries Table
CREATE TABLE IF NOT EXISTS public.teacher_salaries (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    teacher_id TEXT NOT NULL,
    teacher_name TEXT NOT NULL,
    month TEXT NOT NULL,
    basic_salary NUMERIC(12, 2) NOT NULL,
    allowance NUMERIC(12, 2) DEFAULT 0.00,
    deduction NUMERIC(12, 2) DEFAULT 0.00,
    net_salary NUMERIC(12, 2) GENERATED ALWAYS AS (basic_salary + allowance - deduction) STORED,
    status TEXT CHECK (status IN ('Pending', 'Paid')) DEFAULT 'Pending',
    paid_date DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW())
);

-- 10. Fee Transactions Table
CREATE TABLE IF NOT EXISTS public.fee_transactions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    receipt_no TEXT NOT NULL UNIQUE,
    student_id TEXT NOT NULL,
    student_name TEXT NOT NULL,
    grade TEXT NOT NULL,
    term TEXT NOT NULL,
    amount NUMERIC(12, 2) NOT NULL,
    discount NUMERIC(12, 2) DEFAULT 0.00,
    paid_amount NUMERIC(12, 2) DEFAULT 0.00,
    status TEXT CHECK (status IN ('Collected', 'Pending', 'Overdue')) DEFAULT 'Pending',
    due_date DATE NOT NULL,
    paid_date DATE,
    payment_method TEXT DEFAULT 'Cash',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW())
);

-- 11. Exams Table
CREATE TABLE IF NOT EXISTS public.exams (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    title TEXT NOT NULL,
    date DATE NOT NULL,
    grades TEXT NOT NULL,
    subject TEXT NOT NULL,
    total_marks INTEGER DEFAULT 100,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW())
);

-- 12. Exam Marks Table
CREATE TABLE IF NOT EXISTS public.exam_marks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    exam_id UUID REFERENCES public.exams(id) ON DELETE CASCADE,
    student_id TEXT NOT NULL,
    student_name TEXT NOT NULL,
    roll_no TEXT NOT NULL,
    grade TEXT NOT NULL,
    subject_marks JSONB NOT NULL,
    total_obtained INTEGER NOT NULL,
    max_total INTEGER NOT NULL,
    percentage NUMERIC(5, 2) NOT NULL,
    grade_letter TEXT NOT NULL,
    remarks TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW())
);

-- 13. Library Books Table
CREATE TABLE IF NOT EXISTS public.library_books (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    title TEXT NOT NULL,
    author TEXT NOT NULL,
    category TEXT NOT NULL,
    isbn TEXT,
    copies_total INTEGER DEFAULT 5,
    copies_available INTEGER DEFAULT 5,
    issued_to TEXT,
    issue_details JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW())
);

-- 14. Announcements Table
CREATE TABLE IF NOT EXISTS public.announcements (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    title TEXT NOT NULL,
    date TEXT NOT NULL,
    audience TEXT NOT NULL,
    details TEXT NOT NULL,
    unread BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW())
);

-- 15. Timetable Slots Table
CREATE TABLE IF NOT EXISTS public.timetable_slots (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    day TEXT NOT NULL,
    period_time TEXT NOT NULL,
    subject TEXT NOT NULL,
    teacher TEXT NOT NULL,
    grade TEXT NOT NULL,
    room TEXT DEFAULT 'Room 101',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW())
);

-- ====================================================================
-- Row Level Security (RLS) & Policies
-- ====================================================================
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_salaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.library_books ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.timetable_slots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public access on users" ON public.users;
DROP POLICY IF EXISTS "Allow public access on school_settings" ON public.school_settings;
DROP POLICY IF EXISTS "Allow public access on classes" ON public.classes;
DROP POLICY IF EXISTS "Allow public access on students" ON public.students;
DROP POLICY IF EXISTS "Allow public access on teachers" ON public.teachers;
DROP POLICY IF EXISTS "Allow public access on attendance_sessions" ON public.attendance_sessions;
DROP POLICY IF EXISTS "Allow public access on attendance_records" ON public.attendance_records;
DROP POLICY IF EXISTS "Allow public access on teacher_attendance" ON public.teacher_attendance;
DROP POLICY IF EXISTS "Allow public access on teacher_salaries" ON public.teacher_salaries;
DROP POLICY IF EXISTS "Allow public access on fee_transactions" ON public.fee_transactions;
DROP POLICY IF EXISTS "Allow public access on exams" ON public.exams;
DROP POLICY IF EXISTS "Allow public access on exam_marks" ON public.exam_marks;
DROP POLICY IF EXISTS "Allow public access on library_books" ON public.library_books;
DROP POLICY IF EXISTS "Allow public access on announcements" ON public.announcements;
DROP POLICY IF EXISTS "Allow public access on timetable_slots" ON public.timetable_slots;

CREATE POLICY "Allow public access on users" ON public.users FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow public access on school_settings" ON public.school_settings FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow public access on classes" ON public.classes FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow public access on students" ON public.students FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow public access on teachers" ON public.teachers FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow public access on attendance_sessions" ON public.attendance_sessions FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow public access on attendance_records" ON public.attendance_records FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow public access on teacher_attendance" ON public.teacher_attendance FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow public access on teacher_salaries" ON public.teacher_salaries FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow public access on fee_transactions" ON public.fee_transactions FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow public access on exams" ON public.exams FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow public access on exam_marks" ON public.exam_marks FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow public access on library_books" ON public.library_books FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow public access on announcements" ON public.announcements FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow public access on timetable_slots" ON public.timetable_slots FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- 16. AI Chat Records Table (Cross-School Audit Log for Admin Panel)
CREATE TABLE IF NOT EXISTS public.ai_chat_records (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    school_name TEXT NOT NULL DEFAULT 'School',
    user_name TEXT NOT NULL DEFAULT 'Portal User',
    user_email TEXT NOT NULL DEFAULT 'guest',
    user_role TEXT NOT NULL DEFAULT 'admin',
    portal_mode TEXT NOT NULL DEFAULT 'portal',
    prompt TEXT NOT NULL,
    reply TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'completed',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW())
);

ALTER TABLE public.ai_chat_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public access on ai_chat_records" ON public.ai_chat_records;
CREATE POLICY "Allow public access on ai_chat_records" ON public.ai_chat_records FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

