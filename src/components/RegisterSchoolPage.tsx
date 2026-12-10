'use client';

import { useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  CloudUpload,
  GraduationCap,
  Image as ImageIcon,
  Landmark,
  LogOut,
  MapPin,
  Phone,
  Save,
  School,
  Trash2,
  TrendingUp,
  UserCircle2,
  Users,
} from 'lucide-react';
import { isCoordinateString, validateSchoolPhone } from '../data/initialSchoolData';
import type { AuthUser } from './SignInPage';

interface RegisterSchoolPageProps {
  authUser: AuthUser;
  initialSchoolName?: string;
  initialLogoUrl?: string;
  initialPhone?: string;
  initialAddress?: string;
  isEditingExisting?: boolean;
  onSaveAndContinue: (payload: {
    schoolName: string;
    schoolLogoUrl: string;
    contactPhone: string;
    address: string;
  }) => void;
  onCancelEdit?: () => void;
  onSignOut: () => void;
}

export function RegisterSchoolPage({
  authUser,
  initialSchoolName = '',
  initialLogoUrl = '',
  initialPhone = '',
  initialAddress = '',
  isEditingExisting = false,
  onSaveAndContinue,
  onCancelEdit,
  onSignOut,
}: RegisterSchoolPageProps) {
  const [schoolName, setSchoolName] = useState(isEditingExisting ? initialSchoolName : '');
  const [logoDataUrl, setLogoDataUrl] = useState(isEditingExisting ? initialLogoUrl : '');
  const [phoneNumber, setPhoneNumber] = useState(isEditingExisting ? initialPhone : '');
  const [address, setAddress] = useState(isEditingExisting ? initialAddress : '');
  const [isDragging, setIsDragging] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [adminMenuOpen, setAdminMenuOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = (file: File | undefined) => {
    if (!file) return;
    setErrorMsg('');

    const allowedTypes = [
      'image/png',
      'image/jpeg',
      'image/jpg',
      'image/webp',
      'image/svg+xml',
    ];
    if (!allowedTypes.includes(file.type)) {
      setErrorMsg('Please upload a PNG, JPG, JPEG, WebP, or SVG logo image.');
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setErrorMsg('Logo file size must be 2MB or smaller.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const rawDataUrl = reader.result;

      if (file.type === 'image/svg+xml') {
        setLogoDataUrl(rawDataUrl);
        return;
      }

      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 240;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, w, h);
            const compressed = canvas.toDataURL('image/png');
            setLogoDataUrl(compressed.length < rawDataUrl.length ? compressed : rawDataUrl);
            return;
          }
        } catch {
          // Fallback to raw data URL if canvas fails
        }
        setLogoDataUrl(rawDataUrl);
      };
      img.onerror = () => setLogoDataUrl(rawDataUrl);
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    handleFileSelect(e.dataTransfer.files?.[0]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!schoolName.trim()) {
      setErrorMsg('Please enter your school name.');
      return;
    }

    const phoneCheck = validateSchoolPhone(phoneNumber);
    if (!phoneCheck.valid) {
      setErrorMsg(phoneCheck.message || 'Please enter a valid school phone number.');
      return;
    }

    const trimmedAddress = address.trim();
    if (trimmedAddress && isCoordinateString(trimmedAddress)) {
      setErrorMsg('Please enter a readable street/city address (e.g. Faisalabad, Punjab), not coordinates.');
      return;
    }

    onSaveAndContinue({
      schoolName: schoolName.trim(),
      schoolLogoUrl: logoDataUrl,
      contactPhone: phoneCheck.formatted,
      address: trimmedAddress || initialAddress.trim() || 'Main Campus',
    });
  };

  const previewTitle = schoolName.trim() || 'Your School Name';
  const previewPhone = phoneNumber.trim();

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#EAF1FC] via-[#F2F6FC] to-[#DCE8FA] flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 pt-4 pb-2 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="text-xs font-medium text-slate-600">
            Signed in as <span className="font-semibold text-[#083463]">{authUser.email}</span>
          </span>
          {isEditingExisting && onCancelEdit && (
            <>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <button
                type="button"
                onClick={onCancelEdit}
                className="text-xs font-semibold text-[#1D599F] hover:text-[#083463] hover:underline whitespace-nowrap"
              >
                Skip to Dashboard
              </button>
            </>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setAdminMenuOpen((prev) => !prev)}
            className="inline-flex items-center gap-2 rounded-full bg-white/85 border border-slate-200/90 px-3.5 py-1.5 text-sm font-semibold text-[#083463] shadow-xs hover:bg-white transition-colors"
          >
            <UserCircle2 className="w-5 h-5 text-[#083463]" aria-hidden="true" />
            <span>{authUser.name}</span>
            <ChevronDown className="w-4 h-4 text-slate-500" aria-hidden="true" />
          </button>

          {adminMenuOpen && (
            <div className="absolute right-0 mt-2 w-52 rounded-xl border border-slate-200 bg-white shadow-lg py-1.5 z-40">
              <div className="px-4 py-2 border-b border-slate-100">
                <p className="text-xs font-semibold text-slate-900 truncate">{authUser.name}</p>
                <p className="text-[11px] text-slate-500 truncate">{authUser.email}</p>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="w-full px-4 py-2 text-left text-xs font-semibold text-[#DC2626] hover:bg-red-50 flex items-center gap-2"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Sign Out
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-3 sm:px-6 py-4">
        <div className="w-full max-w-6xl rounded-3xl bg-white border border-slate-200/80 shadow-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Left Blue Brand & Live School Preview */}
          <section
            aria-label="School onboarding preview"
            className="lg:col-span-5 relative overflow-hidden bg-[#002D7A] text-white flex flex-col justify-between p-6 sm:p-8 min-h-[400px]"
          >
            <img
              src="/images/greenfield_campus_building_1796726866502.jpg"
              alt="School campus exterior"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover object-center"
            />
            <div
              className="absolute inset-0 bg-gradient-to-b from-[#00246B]/96 via-[#00358C]/60 to-[#002163]/96"
              aria-hidden="true"
            />

            <div className="relative z-10 flex flex-col items-center text-center pt-2">
              {logoDataUrl ? (
                <div className="w-24 h-24 rounded-2xl bg-white p-1.5 shadow-md flex items-center justify-center overflow-hidden">
                  <img
                    src={logoDataUrl}
                    alt="Uploaded school logo preview"
                    className="w-full h-full object-contain rounded-xl"
                  />
                </div>
              ) : (
                <div className="w-24 h-24 rounded-2xl bg-white/15 border border-white/25 text-white flex items-center justify-center">
                  <School className="w-11 h-11" aria-hidden="true" />
                </div>
              )}

              <h2 className="mt-4 font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                {previewTitle}
              </h2>
              <p className="mt-1 text-sm sm:text-base font-medium text-blue-100">
                School Management System
              </p>
              {previewPhone && (
                <p className="mt-2 inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-blue-50 tabular-nums">
                  <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{previewPhone}</span>
                </p>
              )}
              <div className="mt-3 h-px w-48 bg-white/40" aria-hidden="true" />
              <p className="mt-2.5 italic text-xs sm:text-sm text-blue-100 tracking-wide">
                Manage <span className="mx-1.5">·</span> Monitor <span className="mx-1.5">·</span>{' '}
                Grow
              </p>
            </div>

            <div className="relative z-10 mt-12 pt-8 grid grid-cols-3 gap-3 text-center">
              <div className="flex flex-col items-center gap-2">
                <div className="h-12 w-12 rounded-full bg-[#0A47A9]/80 border border-white/25 flex items-center justify-center backdrop-blur-xs">
                  <GraduationCap className="w-5 h-5 text-white" aria-hidden="true" />
                </div>
                <span className="text-xs font-medium leading-tight text-blue-50">
                  Better
                  <br />
                  Education
                </span>
              </div>

              <div className="flex flex-col items-center gap-2">
                <div className="h-12 w-12 rounded-full bg-[#0A47A9]/80 border border-white/25 flex items-center justify-center backdrop-blur-xs">
                  <Users className="w-5 h-5 text-white" aria-hidden="true" />
                </div>
                <span className="text-xs font-medium leading-tight text-blue-50">
                  Smart
                  <br />
                  Management
                </span>
              </div>

              <div className="flex flex-col items-center gap-2">
                <div className="h-12 w-12 rounded-full bg-[#0A47A9]/80 border border-white/25 flex items-center justify-center backdrop-blur-xs">
                  <TrendingUp className="w-5 h-5 text-white" aria-hidden="true" />
                </div>
                <span className="text-xs font-medium leading-tight text-blue-50">
                  Bright
                  <br />
                  Future
                </span>
              </div>
            </div>
          </section>

          {/* Right School Registration Form */}
          <section
            aria-label="Register your school form"
            className="lg:col-span-7 bg-white p-6 sm:p-9 flex flex-col justify-center"
          >
            <div className="flex items-center gap-4 pb-5 border-b border-slate-200/80">
              <div className="h-14 w-14 rounded-full bg-[#EAF2FF] text-[#083463] flex items-center justify-center shrink-0">
                <School className="w-7 h-7" aria-hidden="true" />
              </div>
              <div>
                <h1 className="font-display text-2xl sm:text-[26px] font-bold text-[#083463]">
                  Add Your School Details
                </h1>
                <p className="mt-0.5 text-sm text-slate-600">
                  Enter your school name, logo, and phone number to open the dashboard
                </p>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#DC2626]"
              >
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="reg-school-name"
                  className="flex items-center gap-2 text-sm font-semibold text-[#083463] mb-1.5"
                >
                  <Landmark className="w-4 h-4 text-[#1D599F]" aria-hidden="true" />
                  <span>
                    School Name <span className="text-[#DC2626]">*</span>
                  </span>
                </label>
                <input
                  id="reg-school-name"
                  type="text"
                  required
                  value={schoolName}
                  onChange={(e) => setSchoolName(e.target.value)}
                  placeholder="e.g. Greenfield High School"
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D599F] focus:outline-none focus:ring-2 focus:ring-[#1D599F]/20"
                />
              </div>

              <div>
                <span className="flex items-center gap-2 text-sm font-semibold text-[#083463] mb-1.5">
                  <ImageIcon className="w-4 h-4 text-[#1D599F]" aria-hidden="true" />
                  <span>School Logo</span>
                </span>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/jpg,image/webp,image/svg+xml"
                  onChange={(e) => handleFileSelect(e.target.files?.[0])}
                  className="hidden"
                />

                {logoDataUrl ? (
                  <div className="rounded-xl border border-slate-200 bg-[#F8FBFF] p-3.5 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={logoDataUrl}
                        alt="Uploaded school logo"
                        className="h-14 w-14 rounded-lg object-contain bg-white border border-slate-200 p-1 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900">School Logo Uploaded</p>
                        <p className="text-xs text-slate-500">Shown on dashboard, receipts &amp; report cards</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-3 py-1.5 text-xs font-semibold text-[#083463] bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
                      >
                        Change
                      </button>
                      <button
                        type="button"
                        onClick={() => setLogoDataUrl('')}
                        aria-label="Remove uploaded logo"
                        className="p-1.5 text-slate-400 hover:text-[#DC2626] rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={handleDrop}
                    className={`w-full rounded-xl border-2 border-dashed px-4 py-4 flex flex-col items-center justify-center text-center transition-colors ${
                      isDragging
                        ? 'border-[#1D599F] bg-[#EAF3FF]'
                        : 'border-[#93C5FD] bg-[#F8FBFF] hover:bg-[#EFF6FF]'
                    }`}
                  >
                    <div className="h-10 w-10 rounded-full bg-[#1D70F5] text-white flex items-center justify-center mb-2 shadow-xs">
                      <CloudUpload className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <span className="text-sm font-semibold text-[#083463]">
                      Upload School Logo
                    </span>
                    <span className="mt-0.5 text-xs text-slate-500">
                      PNG, JPG, WebP or SVG (Max 2MB)
                    </span>
                  </button>
                )}
              </div>

              <div>
                <label
                  htmlFor="reg-school-phone"
                  className="flex items-center gap-2 text-sm font-semibold text-[#083463] mb-1.5"
                >
                  <Phone className="w-4 h-4 text-[#1D599F]" aria-hidden="true" />
                  <span>
                    School Phone Number <span className="text-[#DC2626]">*</span>
                  </span>
                </label>
                <div className="relative">
                  <Phone
                    className="w-4 h-4 text-[#1D599F] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="reg-school-phone"
                    type="tel"
                    required
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="e.g. 0300 1234567 or +92 300 1234567"
                    className="w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 tabular-nums focus:border-[#1D599F] focus:outline-none focus:ring-2 focus:ring-[#1D599F]/20"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="reg-school-address"
                  className="flex items-center gap-2 text-sm font-semibold text-[#083463] mb-1.5"
                >
                  <MapPin className="w-4 h-4 text-[#1D599F]" aria-hidden="true" />
                  <span>Campus Address (optional)</span>
                </label>
                <input
                  id="reg-school-address"
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="e.g. People's Colony No. 1, Faisalabad"
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D599F] focus:outline-none focus:ring-2 focus:ring-[#1D599F]/20"
                />
              </div>

              <button
                type="submit"
                className="w-full mt-2 inline-flex items-center justify-center gap-2 rounded-xl bg-[#062E78] hover:bg-[#0A3D9E] px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D599F]"
              >
                <Save className="w-4 h-4" aria-hidden="true" />
                <span>Save &amp; Open Dashboard</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>
          </section>
        </div>
      </main>
    </div>
  );
}
