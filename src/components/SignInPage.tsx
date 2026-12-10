'use client';

import { useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  CalendarCheck2,
  Eye,
  EyeOff,
  GraduationCap,
  Lock,
  LogIn,
  Mail,
  School,
  User,
  Users,
  Wallet,
} from 'lucide-react';
import { validateEmail } from '../data/initialSchoolData';
import type { UserRole } from '../types/school';

export interface AuthUser {
  name: string;
  email: string;
  role: UserRole;
  roleLabel: string;
  linkedStudentId?: string;
  linkedTeacherId?: string;
}

interface SignInPageProps {
  schoolName: string;
  schoolLogoUrl?: string;
  defaultEmail: string;
  onSignIn: (user: AuthUser, rememberMe: boolean, mode: 'signin' | 'signup') => Promise<void> | void;
}

type AuthMode = 'signin' | 'signup' | 'forgot';

const HERO_FEATURES = [
  { label: 'Student Management', icon: Users },
  { label: 'Attendance Tracking', icon: CalendarCheck2 },
  { label: 'Fee Management', icon: Wallet },
  { label: 'Reports & Analytics', icon: BarChart3 },
];

function resolveRoleFromEmail(email: string, defaultEmail: string): {
  role: UserRole;
  roleLabel: string;
  defaultName: string;
  linkedStudentId?: string;
  linkedTeacherId?: string;
} {
  const lower = email.toLowerCase();
  if (lower.includes('teacher') || lower.includes('imran.qureshi')) {
    return {
      role: 'teacher',
      roleLabel: 'Teacher',
      defaultName: 'Prof. Imran Qureshi',
      linkedTeacherId: 'tch-1',
    };
  }
  if (lower.includes('parent') || lower.includes('m.raza')) {
    return {
      role: 'parent',
      roleLabel: 'Parent',
      defaultName: 'Muhammad Raza',
      linkedStudentId: 'stu-1',
    };
  }
  if (lower.includes('student') || lower.includes('ahmed.raza')) {
    return {
      role: 'student',
      roleLabel: 'Student',
      defaultName: 'Ahmed Raza',
      linkedStudentId: 'stu-1',
    };
  }
  return {
    role: 'admin',
    roleLabel: 'Admin',
    defaultName: lower === defaultEmail.toLowerCase() ? 'School Admin' : email.split('@')[0].replace(/[._]/g, ' '),
  };
}

export function SignInPage({
  schoolName,
  schoolLogoUrl,
  defaultEmail,
  onSignIn,
}: SignInPageProps) {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldsEditable, setFieldsEditable] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg('');

    const trimmedEmail = email.trim();
    if (!validateEmail(trimmedEmail)) {
      setErrorMsg('Please enter a valid email address (e.g. name@fsdschool.edu.pk).');
      return;
    }

    if (mode === 'forgot') {
      setResetSent(true);
      return;
    }

    if (mode === 'signup' && !fullName.trim()) {
      setErrorMsg('Please enter your full name.');
      return;
    }

    if (password.length < 4) {
      setErrorMsg('Password must be at least 4 characters.');
      return;
    }

    const resolved = resolveRoleFromEmail(trimmedEmail, defaultEmail);
    const derivedName = mode === 'signup' ? fullName.trim() : resolved.defaultName;

    setIsSubmitting(true);
    try {
      await onSignIn(
        {
          name: derivedName,
          email: trimmedEmail,
          role: resolved.role,
          roleLabel: resolved.roleLabel,
          linkedStudentId: resolved.linkedStudentId,
          linkedTeacherId: resolved.linkedTeacherId,
        },
        rememberMe,
        mode
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMsg('');
    setResetSent(false);
  };

  const renderLogo = (variant: 'light' | 'navy') => {
    if (schoolLogoUrl) {
      return (
        <img
          src={schoolLogoUrl}
          alt={`${schoolName} logo`}
          className="w-16 h-16 rounded-2xl object-contain bg-white p-1 border border-slate-200 shrink-0"
        />
      );
    }
    return (
      <div
        className={`w-16 h-16 rounded-2xl flex items-center justify-center shrink-0 ${
          variant === 'light'
            ? 'bg-white/15 border border-white/25 text-white'
            : 'bg-[#EAF3FF] border border-[#BFD9FA] text-[#083463]'
        }`}
      >
        <School className="w-8 h-8" aria-hidden="true" />
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#002975] via-[#003A96] to-[#001F5C] flex items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-6xl rounded-3xl bg-[#00338D] border border-white/15 shadow-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left Campus Hero Panel */}
        <section
          aria-label="School platform overview"
          className="lg:col-span-7 relative overflow-hidden flex flex-col justify-between p-6 sm:p-10 text-white min-h-[420px] lg:min-h-[650px]"
        >
          <img
            src="/images/greenfield_campus_building_1796726866502.jpg"
            alt={`${schoolName} campus building`}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
          <div
            className="absolute inset-0 bg-gradient-to-b from-[#002B7A]/92 via-[#003896]/55 to-[#00246B]/96"
            aria-hidden="true"
          />
          <div
            className="absolute inset-x-0 bottom-0 h-[58%] bg-gradient-to-tr from-[#002266]/96 via-[#00338D]/85 to-transparent"
            aria-hidden="true"
          />

          {/* Top Logo & School Name Lockup */}
          <div className="relative z-10 flex items-center gap-4 sm:gap-5">
            {renderLogo('light')}
            <div className="h-14 w-px bg-white/40 shrink-0" aria-hidden="true" />
            <div>
              <div className="font-display text-3xl sm:text-4xl font-bold tracking-tight leading-tight text-white">
                {schoolName}
              </div>
              <div className="mt-1.5 h-px w-full bg-white/50" aria-hidden="true" />
              <p className="mt-1 text-xs sm:text-sm font-medium text-blue-100 tracking-wide">
                Faisalabad, Punjab <span className="mx-1.5">·</span> Learn <span className="mx-1.5">·</span> Excel
              </p>
            </div>
          </div>

          <div className="relative z-10 mt-10 lg:mt-auto space-y-6">
            <div>
              <h1 className="font-display text-3xl sm:text-4xl font-bold leading-tight text-white">
                Smart School
                <span className="block text-[#38BDF8]">Management System</span>
              </h1>
              <p className="mt-2.5 max-w-md text-sm sm:text-base text-blue-50/90 leading-relaxed">
                Manage Students, Faculty, Daily Attendance, PKR Fee Challans, and Report Cards in one unified portal.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {HERO_FEATURES.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.label}
                    className="rounded-xl bg-[#052970]/85 border border-white/15 px-3 py-3.5 text-center flex flex-col items-center justify-center gap-2 backdrop-blur-xs"
                  >
                    <Icon className="w-6 h-6 text-white shrink-0" aria-hidden="true" />
                    <span className="text-xs font-medium leading-snug text-blue-50">
                      {item.label}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="pt-1 flex flex-col items-center">
              <p className="font-display italic text-xl sm:text-2xl font-semibold text-white tracking-tight">
                Building a Better Future
              </p>
              <svg viewBox="0 0 220 14" className="w-44 h-3 -mt-0.5" fill="none" aria-hidden="true">
                <path
                  d="M6 10C68 3 152 3 214 8"
                  stroke="#FBBF24"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
              </svg>
            </div>
          </div>
        </section>

        {/* Right White Sign In Card */}
        <section
          aria-label="Account sign in"
          className="lg:col-span-5 bg-white rounded-2xl m-2.5 sm:m-4 p-6 sm:p-8 flex flex-col justify-center shadow-lg"
        >
          {/* Consistent School Logo & Name Header */}
          <div className="flex items-center justify-center gap-3.5">
            {renderLogo('navy')}
            <div>
              <p className="font-display text-xl font-bold text-[#083463] leading-tight">
                {schoolName}
              </p>
              <p className="text-xs font-medium text-slate-500">Faisalabad, Punjab</p>
            </div>
          </div>

          <div className="my-4 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200" />
            <GraduationCap className="w-5 h-5 text-[#1D599F] shrink-0" aria-hidden="true" />
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          <div className="text-center mb-4">
            <h2 className="font-display text-2xl font-bold text-[#083463]">
              {mode === 'signin'
                ? 'Welcome Back!'
                : mode === 'signup'
                ? 'Create Account'
                : 'Reset Password'}
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-600">
              {mode === 'signin'
                ? 'Sign in to your account to continue'
                : mode === 'signup'
                ? 'Register a new school portal account'
                : 'Enter your registered email to receive reset instructions'}
            </p>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#DC2626]"
            >
              {errorMsg}
            </div>
          )}

          {resetSent && (
            <div
              role="status"
              className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-[#16A34A]"
            >
              Password reset link sent to {email}. Check your school inbox.
            </div>
          )}

          <form onSubmit={handleSubmit} autoComplete="off" className="space-y-3.5">
            {mode === 'signup' && (
              <div>
                <label htmlFor="auth-fullname" className="sr-only">
                  Full Name
                </label>
                <div className="relative">
                  <User
                    className="w-4 h-4 text-[#1D599F] absolute left-3.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-fullname"
                    name="portal_user_fullname"
                    type="text"
                    autoComplete="off"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Full Name"
                    className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D599F] focus:outline-none focus:ring-2 focus:ring-[#1D599F]/20"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="sr-only">
                Email Address
              </label>
              <div className="relative">
                <Mail
                  className="w-4 h-4 text-[#1D599F] absolute left-3.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  id="auth-email"
                  name="portal_login_gmail"
                  type="email"
                  autoComplete="off"
                  readOnly={!fieldsEditable}
                  onFocus={() => setFieldsEditable(true)}
                  onPointerDown={() => setFieldsEditable(true)}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter your Gmail or Email"
                  className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D599F] focus:outline-none focus:ring-2 focus:ring-[#1D599F]/20"
                />
              </div>
            </div>

            {mode !== 'forgot' && (
              <div>
                <label htmlFor="auth-password" className="sr-only">
                  Password
                </label>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-[#1D599F] absolute left-3.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-password"
                    name="portal_login_secret"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    readOnly={!fieldsEditable}
                    onFocus={() => setFieldsEditable(true)}
                    onPointerDown={() => setFieldsEditable(true)}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-11 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D599F] focus:outline-none focus:ring-2 focus:ring-[#1D599F]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 flex items-center justify-center"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {mode === 'signin' && (
              <div className="flex items-center justify-between gap-2 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#083463] focus:ring-[#1D599F]"
                  />
                  <span>Remember Me</span>
                </label>
                <button
                  type="button"
                  onClick={() => switchMode('forgot')}
                  className="font-medium text-[#1D599F] hover:text-[#083463] hover:underline whitespace-nowrap"
                >
                  Forgot Password?
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#062E78] hover:bg-[#093D9E] disabled:opacity-65 disabled:cursor-not-allowed px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D599F]"
            >
              <LogIn className="w-4 h-4" aria-hidden="true" />
              <span>
                {isSubmitting
                  ? 'Please wait...'
                  : mode === 'signin'
                  ? 'Sign In'
                  : mode === 'signup'
                  ? 'Create Account'
                  : 'Send Reset Link'}
              </span>
            </button>

            {mode === 'forgot' && (
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 py-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Sign In
              </button>
            )}
          </form>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-xs font-medium text-slate-400">or</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          <p className="mt-4 text-center text-xs sm:text-sm text-slate-600">
            {mode === 'signup' ? (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="font-semibold text-[#1D599F] hover:text-[#083463] hover:underline"
                >
                  Sign In
                </button>
              </>
            ) : (
              <>
                Don&apos;t have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className="font-semibold text-[#1D599F] hover:text-[#083463] hover:underline"
                >
                  Sign Up
                </button>
              </>
            )}
          </p>
        </section>
      </div>
    </div>
  );
}
