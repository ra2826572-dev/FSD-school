import type { AppLanguage, NavSection, UserRole } from '../types/school';

export const TRANSLATIONS: Record<
  AppLanguage,
  {
    nav: Record<NavSection, string>;
    roles: Record<UserRole, string>;
    dashboard: {
      totalStudents: string;
      totalTeachers: string;
      todaysAttendance: string;
      feesCollectedMonth: string;
      pendingFees: string;
      attendanceTrend: string;
      monthlyFeeCollection: string;
      studentsPerClass: string;
      recentActivity: string;
      upcomingExams: string;
      noticeBoard: string;
      viewAll: string;
    };
    actions: {
      addStudent: string;
      addTeacher: string;
      newInvoice: string;
      exportExcel: string;
      exportPdf: string;
      signOut: string;
      editSchool: string;
      clearData: string;
      loadDemo: string;
      sendReminder: string;
      downloadReceipt: string;
      downloadReportCard: string;
    };
  }
> = {
  en: {
    nav: {
      dashboard: 'Dashboard',
      students: 'Students',
      student_profile: 'Student Profile',
      teachers: 'Teachers',
      teacher_attendance: 'Teacher Attendance',
      attendance: 'Student Attendance',
      fees: 'Fees',
      exams: 'Exams & Results',
      timetable: 'Timetable',
      library: 'Library',
      notifications: 'Notifications',
      ai_assistant: 'AI Assistant',
      reports: 'Reports',
      settings: 'Settings',
    },
    roles: {
      admin: 'Admin',
      teacher: 'Teacher',
      student: 'Student',
      parent: 'Parent',
    },
    dashboard: {
      totalStudents: 'Total Students',
      totalTeachers: 'Total Teachers',
      todaysAttendance: "Today's Attendance",
      feesCollectedMonth: 'Fees Collected (This Month)',
      pendingFees: 'Pending Fees',
      attendanceTrend: 'Attendance Trend',
      monthlyFeeCollection: 'Monthly Fee Collection',
      studentsPerClass: 'Students per Class',
      recentActivity: 'Recent Activity',
      upcomingExams: 'Upcoming Exams',
      noticeBoard: 'Notice Board',
      viewAll: 'View all',
    },
    actions: {
      addStudent: 'Add Student',
      addTeacher: 'Add Teacher',
      newInvoice: 'New Fee Challan',
      exportExcel: 'Export Excel',
      exportPdf: 'Export PDF',
      signOut: 'Sign Out',
      editSchool: 'Edit School Registration',
      clearData: 'Clear All Data',
      loadDemo: 'Load Demo Data',
      sendReminder: 'Send Reminder',
      downloadReceipt: 'Receipt / Challan PDF',
      downloadReportCard: 'Download Report Card',
    },
  },
  ur: {
    nav: {
      dashboard: 'ڈیش بورڈ',
      students: 'طلباء',
      student_profile: 'طالب علم پروفائل',
      teachers: 'اساتذہ',
      teacher_attendance: 'اساتذہ حاضری',
      attendance: 'طلباء حاضری',
      fees: 'فیس مینجمنٹ',
      exams: 'امتحانات اور نتائج',
      timetable: 'ٹائم ٹیبل',
      library: 'لائبریری',
      notifications: 'اطلاعات و پیغامات',
      ai_assistant: 'اے آئی اسسٹنٹ',
      reports: 'رپورٹس',
      settings: 'ترتیبات',
    },
    roles: {
      admin: 'ایڈمن',
      teacher: 'استاد',
      student: 'طالب علم',
      parent: 'والدین',
    },
    dashboard: {
      totalStudents: 'کل طلباء',
      totalTeachers: 'کل اساتذہ',
      todaysAttendance: 'آج کی حاضری',
      feesCollectedMonth: 'وصول شدہ فیس (اس ماہ)',
      pendingFees: 'بقایا فیس',
      attendanceTrend: 'حاضری کا رجحان',
      monthlyFeeCollection: 'ماہانہ فیس وصولی',
      studentsPerClass: 'جماعت کے لحاظ سے طلباء',
      recentActivity: 'حالیہ سرگرمیاں',
      upcomingExams: 'آنے والے امتحانات',
      noticeBoard: 'نوٹس بورڈ',
      viewAll: 'سب دیکھیں',
    },
    actions: {
      addStudent: 'نیا طالب علم',
      addTeacher: 'نیا استاد',
      newInvoice: 'نیا فیس چالان',
      exportExcel: 'ایکسل ڈاؤن لوڈ',
      exportPdf: 'پی ڈی ایف پرنٹ',
      signOut: 'لاگ آؤٹ',
      editSchool: 'اسکول کی تفصیلات',
      clearData: 'ڈیٹا صاف کریں',
      loadDemo: 'ڈیمو ڈیٹا لوڈ کریں',
      sendReminder: 'یاددہانی بھیجیں',
      downloadReceipt: 'رسید / چالان پی ڈی ایف',
      downloadReportCard: 'رپورٹ کارڈ ڈاؤن لوڈ',
    },
  },
};
