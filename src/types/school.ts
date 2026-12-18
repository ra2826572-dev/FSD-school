export type UserRole = 'admin' | 'teacher' | 'student' | 'parent';
export type AppLanguage = 'en' | 'ur';

export type NavSection =
  | 'dashboard'
  | 'students'
  | 'student_profile'
  | 'teachers'
  | 'teacher_attendance'
  | 'attendance'
  | 'fees'
  | 'exams'
  | 'timetable'
  | 'library'
  | 'notifications'
  | 'ai_assistant'
  | 'reports'
  | 'settings';

export type StudentStatus = 'Active' | 'On Leave' | 'Graduated';

export interface StudentDocument {
  id: string;
  title: string;
  status: 'Verified' | 'Pending';
  updatedAt: string;
}

export interface StudentRecord {
  id: string;
  rollNo: string;
  name: string;
  grade: string;
  section: string;
  guardian: string;
  phone: string;
  address: string;
  attendancePct: number;
  feeStatus: 'Paid' | 'Pending' | 'Overdue' | 'Partial';
  status: StudentStatus;
  schoolName?: string;
  sourceEmail?: string;
  cloudKey?: string;
  photoUrl?: string;
  documents?: StudentDocument[];
}

export interface TeacherRecord {
  id: string;
  employeeId: string;
  name: string;
  designation?: string;
  subject: string;
  department: string;
  classesAssigned: string;
  email: string;
  phone: string;
  status: 'Active' | 'On Leave';
  monthlySalary: number;
  schoolName?: string;
  sourceEmail?: string;
  cloudKey?: string;
  photoUrl?: string;
}

export type TeacherAttendanceStatus = 'Present' | 'Absent' | 'Late' | 'Half Day';

export interface TeacherAttendanceRecord {
  id: string;
  teacherId: string;
  date: string; // YYYY-MM-DD (Asia/Karachi)
  status: TeacherAttendanceStatus;
  checkIn?: string;
  checkOut?: string;
  remarks?: string;
  updatedAt?: string;
}

export interface TeacherSalaryRecord {
  id: string;
  teacherId: string;
  teacherName: string;
  month: string;
  basicSalary: number;
  allowance: number;
  deduction: number;
  netSalary: number;
  status: 'Paid' | 'Pending';
  paidDate?: string;
}

export interface AttendanceDayPoint {
  day: string;
  dateLabel?: string;
  isoDate?: string;
  percentage: number;
  presentCount: number;
  absentCount?: number;
  totalCount: number;
}

export interface SchoolClassRecord {
  id: string;
  className: string;
  classTeacher: string;
}

export type StudentAttendanceStatus = 'Present' | 'Absent' | 'Leave';

export interface AttendanceSessionRecord {
  id: string;
  classId: string;
  className: string;
  classTeacher: string;
  attendanceDate: string; // YYYY-MM-DD (Asia/Karachi)
  markedBy: string;
  createdAt: string;
  totalStudents: number;
  presentCount: number;
  absentCount: number;
  leaveCount: number;
}

export interface StudentAttendanceEntry {
  id: string;
  sessionId: string;
  classId: string;
  className: string;
  attendanceDate: string; // YYYY-MM-DD (Asia/Karachi)
  studentId: string;
  studentName: string;
  rollNumber: string;
  status: StudentAttendanceStatus;
  updatedAt: string;
}

export interface ClassAttendanceEntry {
  id: string;
  gradeSection: string;
  classTeacher: string;
  totalStudents: number;
  presentToday: number;
  absentToday: number;
  status: 'Marked' | 'Pending';
}

export interface FeeTransaction {
  id: string;
  receiptNo: string;
  studentId?: string;
  studentName: string;
  gradeSection: string;
  term: string;
  amount: number;
  discount: number;
  paidAmount: number;
  dueDate: string;
  paidDate?: string;
  status: 'Collected' | 'Partial' | 'Pending' | 'Overdue';
}

export interface ExamSchedule {
  id: string;
  title: string;
  date: string;
  grades: string;
  totalSubjects: number;
  venue: string;
  status: 'Scheduled' | 'Draft' | 'Completed';
}

export interface SubjectMarks {
  english: number;
  urdu: number;
  mathematics: number;
  science: number;
  islamiat: number;
  computer: number;
}

export interface ExamMarkRecord {
  id: string;
  examId: string;
  studentId: string;
  studentName: string;
  rollNo: string;
  grade: string;
  subjects: SubjectMarks;
}

export interface Announcement {
  id: string;
  title: string;
  date: string;
  audience: string;
  details: string;
  unread?: boolean;
}

export interface SmsLogItem {
  id: string;
  channel: 'WhatsApp' | 'SMS';
  templateType: 'Absent Alert' | 'Fee Reminder' | 'Exam Notice' | 'Custom';
  recipient: string;
  phone: string;
  message: string;
  sentAt: string;
  status: 'Queued (Mock Gateway)' | 'Sent';
}

export interface ActivityLogItem {
  id: string;
  title: string;
  detail: string;
  timestamp: string;
  category: 'student' | 'fee' | 'attendance' | 'exam' | 'notice';
}

export interface TimetableSlot {
  id: string;
  day: 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat';
  time: string;
  subject: string;
  teacher: string;
  gradeSection: string;
  room: string;
}

export interface BookIssueDetails {
  studentId?: string;
  studentName: string;
  rollNo?: string;
  gradeSection?: string;
  phone?: string;
  issueDate: string;
  dueDate: string;
  notes?: string;
}

export interface LibraryBook {
  id: string;
  isbn: string;
  title: string;
  author: string;
  category: string;
  copiesTotal: number;
  copiesAvailable: number;
  coverImageUrl?: string;
  issuedTo?: string;
  issueDetails?: BookIssueDetails;
}

export interface SchoolAIConfig {
  assistantName?: string;
  preferredLanguage?: 'auto' | 'en' | 'ur' | 'roman';
  responseTone?: 'professional' | 'friendly' | 'concise';
  schoolGuidelines?: string;
}

export interface SchoolSettings {
  schoolName: string;
  schoolLogoUrl?: string;
  isRegistered: boolean;
  academicYear: string;
  principalName: string;
  contactEmail: string;
  contactPhone: string;
  address: string;
  attendanceThreshold: number;
  currencySymbol: string;
  aiConfig?: SchoolAIConfig;
}

export interface SchoolState {
  students: StudentRecord[];
  teachers: TeacherRecord[];
  teacherAttendance: TeacherAttendanceRecord[];
  teacherSalaries: TeacherSalaryRecord[];
  classes: SchoolClassRecord[];
  attendanceSessions: AttendanceSessionRecord[];
  attendanceRecords: StudentAttendanceEntry[];
  attendanceHistory30d: AttendanceDayPoint[];
  classAttendance: ClassAttendanceEntry[];
  feeTransactions: FeeTransaction[];
  exams: ExamSchedule[];
  examMarks: ExamMarkRecord[];
  announcements: Announcement[];
  smsLogs: SmsLogItem[];
  activityLog: ActivityLogItem[];
  timetable: TimetableSlot[];
  libraryBooks: LibraryBook[];
  settings: SchoolSettings;
}

export interface AIChatRecord {
  id: string;
  sessionId: string;
  schoolName: string;
  userName: string;
  userEmail: string;
  userRole: UserRole;
  portalMode: 'portal' | 'admn';
  prompt: string;
  reply: string;
  status: 'completed' | 'error';
  createdAt: string;
}

