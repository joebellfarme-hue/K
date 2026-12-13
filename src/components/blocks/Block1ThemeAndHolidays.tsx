/**
 * [BLOCK 1: Theme Engine, Smart Holiday Calendar & Header Utilities]
 * - 5 core themes: Claro, Oscuro, Amanecer, Crepúsculo, Comercio Pro
 * - Smart date-based holiday detection (including movable Lunar New Year, Carnival & Easter)
 * - Counter Privacy Mode helpers ("Modo Mostrador")
 * - Interactive $ <-> Bs Exchange Rate Converter Modal
 */
import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Crown,
  Egg,
  Eye,
  EyeOff,
  Flame,
  Ghost,
  Heart,
  Laugh,
  Moon,
  Palette,
  PartyPopper,
  Pencil,
  Snowflake,
  Sparkles,
  Sun,
  TreePine,
  X,
} from 'lucide-react';
import { AppThemeId, HolidayId } from '../../types';
import { formatNum, parseNum } from '../../utils/format';

const THEME_STORAGE_KEY = 'mi_negocio_theme_id';
const HOLIDAY_AUTO_STORAGE_KEY = 'mi_negocio_holiday_auto';
const HOLIDAY_PREVIEW_STORAGE_KEY = 'mi_negocio_holiday_preview';
const PRIVACY_MODE_STORAGE_KEY = 'mi_negocio_privacy_mode';

export interface AppThemeMeta {
  id: AppThemeId;
  name: string;
  description: string;
  previewBg: string;
  previewCard: string;
  previewAccent: string;
  className: string;
  isDark: boolean;
}

export const APP_THEMES: AppThemeMeta[] = [
  {
    id: 'light',
    name: 'Claro',
    description: 'Limpio de día con azul corporativo',
    previewBg: '#f8fafc',
    previewCard: '#ffffff',
    previewAccent: '#2563eb',
    className: 'theme-claro',
    isDark: false,
  },
  {
    id: 'dark',
    name: 'Oscuro',
    description: 'Noche / poca luz, descanso visual',
    previewBg: '#0b1120',
    previewCard: '#111827',
    previewAccent: '#3b82f6',
    className: 'theme-oscuro',
    isDark: true,
  },
  {
    id: 'dawn',
    name: 'Amanecer',
    description: 'Ámbar y durazno cálido de mañana',
    previewBg: '#fff8f1',
    previewCard: '#ffffff',
    previewAccent: '#ea580c',
    className: 'theme-amanecer',
    isDark: false,
  },
  {
    id: 'twilight',
    name: 'Crepúsculo',
    description: 'Índigo y violeta profundo elegante',
    previewBg: '#110f24',
    previewCard: '#1b1838',
    previewAccent: '#8b5cf6',
    className: 'theme-crepusculo',
    isDark: true,
  },
  {
    id: 'pro',
    name: 'Comercio Pro',
    description: 'Alto contraste esmeralda y pizarra',
    previewBg: '#f1f5f4',
    previewCard: '#ffffff',
    previewAccent: '#059669',
    className: 'theme-comercio-pro',
    isDark: false,
  },
];

export function normalizeAppThemeId(raw?: string | null): AppThemeId {
  if (raw === 'light' || raw === 'dark' || raw === 'dawn' || raw === 'twilight' || raw === 'pro') {
    return raw;
  }
  return 'light';
}

export function getSavedThemeId(): AppThemeId {
  try {
    return normalizeAppThemeId(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'light';
  }
}

export function saveThemeId(id: AppThemeId): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, id);
  } catch {
    // ignore storage quota errors
  }
}

export function applyThemeToDocument(themeId: AppThemeId): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  for (const t of APP_THEMES) {
    root.classList.remove(t.className);
  }
  root.classList.remove('dark');

  const meta = APP_THEMES.find((t) => t.id === themeId) || APP_THEMES[0];
  root.classList.add(meta.className);
  if (meta.isDark) {
    root.classList.add('dark');
  }
  root.setAttribute('data-theme', meta.id);
}

export function getSavedHolidayAuto(): boolean {
  try {
    const raw = localStorage.getItem(HOLIDAY_AUTO_STORAGE_KEY);
    return raw === null ? true : raw !== 'false';
  } catch {
    return true;
  }
}

export function saveHolidayAuto(enabled: boolean): void {
  try {
    localStorage.setItem(HOLIDAY_AUTO_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore
  }
}

export function getSavedHolidayPreview(): HolidayId {
  try {
    const raw = localStorage.getItem(HOLIDAY_PREVIEW_STORAGE_KEY);
    if (
      raw === 'none' ||
      raw === 'new_year' ||
      raw === 'reyes' ||
      raw === 'lunar_new_year' ||
      raw === 'valentines' ||
      raw === 'carnival' ||
      raw === 'easter' ||
      raw === 'halloween' ||
      raw === 'day_of_dead' ||
      raw === 'christmas' ||
      raw === 'innocents'
    ) {
      return raw;
    }
    return 'none';
  } catch {
    return 'none';
  }
}

export function saveHolidayPreview(id: HolidayId): void {
  try {
    localStorage.setItem(HOLIDAY_PREVIEW_STORAGE_KEY, id);
  } catch {
    // ignore
  }
}

export function getSavedPrivacyMode(): boolean {
  try {
    return localStorage.getItem(PRIVACY_MODE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function savePrivacyMode(enabled: boolean): void {
  try {
    localStorage.setItem(PRIVACY_MODE_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore
  }
}

export function maskEmailForPrivacy(email?: string | null): string {
  if (!email) return '••••@••••.com';
  const parts = email.split('@');
  if (parts.length !== 2) return '••••••••';
  const local = parts[0];
  const domainParts = parts[1].split('.');
  const maskedLocal = local.length > 2 ? `${local.slice(0, 2)}•••` : '•••';
  const ext = domainParts.length > 1 ? domainParts[domainParts.length - 1] : 'com';
  return `${maskedLocal}@••••.${ext}`;
}

// Gregorian Computus for Easter Sunday (any year)
function getEasterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3=March, 4=April
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

// Exact Chinese Lunar New Year dates (month 0-indexed, day)
const LUNAR_NEW_YEAR_DATES: Record<number, [number, number]> = {
  2024: [1, 10],
  2025: [0, 29],
  2026: [1, 17],
  2027: [1, 6],
  2028: [0, 26],
  2029: [1, 13],
  2030: [1, 3],
  2031: [0, 23],
  2032: [1, 11],
  2033: [0, 31],
  2034: [1, 19],
  2035: [1, 8],
};

function dayDiff(a: Date, b: Date): number {
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcA - utcB) / 86400000);
}

export function detectActiveHoliday(date = new Date()): HolidayId {
  const year = date.getFullYear();
  const month = date.getMonth() + 1; // 1..12
  const day = date.getDate();

  // Dec 28 takes precedence for Día de los Inocentes
  if (month === 12 && day === 28) return 'innocents';
  // New Year: Dec 31, Jan 1-2
  if ((month === 12 && day === 31) || (month === 1 && day <= 2)) return 'new_year';
  // Día de Reyes: Jan 5-7
  if (month === 1 && day >= 5 && day <= 7) return 'reyes';
  // Navidad: Dec 1-27 & Dec 29-30
  if (month === 12 && day >= 1 && day <= 30) return 'christmas';
  // San Valentín: Feb 12-15
  if (month === 2 && day >= 12 && day <= 15) return 'valentines';
  // Halloween: Oct 25-31
  if (month === 10 && day >= 25 && day <= 31) return 'halloween';
  // Día de Muertos / Todos los Santos: Nov 1-2
  if (month === 11 && (day === 1 || day === 2)) return 'day_of_dead';

  // Movable: Carnaval (Easter -49 to -46 days) & Semana Santa / Pascua (Easter -7 to 0)
  const easter = getEasterSunday(year);
  const diffEaster = dayDiff(date, easter);
  if (diffEaster >= -49 && diffEaster <= -46) return 'carnival';
  if (diffEaster >= -7 && diffEaster <= 0) return 'easter';

  // Movable: Año Nuevo Chino (±2 days around Lunar New Year)
  const lny = LUNAR_NEW_YEAR_DATES[year];
  if (lny) {
    const lnyDate = new Date(year, lny[0], lny[1]);
    const diffLny = Math.abs(dayDiff(date, lnyDate));
    if (diffLny <= 2) return 'lunar_new_year';
  }

  return 'none';
}

export interface HolidayVisualMeta {
  id: HolidayId;
  label: string;
  shortTag: string;
  greeting: string;
  badgeClass: string;
  accentStripClass: string;
  Icon: React.ComponentType<{ className?: string }>;
}

export const HOLIDAY_VISUALS: Record<HolidayId, HolidayVisualMeta> = {
  none: {
    id: 'none',
    label: 'Sin festividad (Normal)',
    shortTag: '',
    greeting: '',
    badgeClass: '',
    accentStripClass: '',
    Icon: Sparkles,
  },
  new_year: {
    id: 'new_year',
    label: 'Año Nuevo',
    shortTag: 'Año Nuevo',
    greeting: '¡Feliz Año Nuevo y prósperas ventas!',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
    accentStripClass: 'from-amber-400 via-yellow-300 to-amber-500',
    Icon: PartyPopper,
  },
  reyes: {
    id: 'reyes',
    label: 'Día de Reyes',
    shortTag: 'Reyes',
    greeting: 'Feliz Día de Reyes en tu negocio',
    badgeClass: 'bg-yellow-100 text-yellow-900 border-yellow-300',
    accentStripClass: 'from-yellow-500 via-amber-400 to-purple-500',
    Icon: Crown,
  },
  lunar_new_year: {
    id: 'lunar_new_year',
    label: 'Año Nuevo Chino',
    shortTag: 'Año Lunar',
    greeting: 'Prosperidad y buena fortuna en el Año Nuevo Lunar',
    badgeClass: 'bg-red-100 text-red-800 border-red-300',
    accentStripClass: 'from-red-600 via-amber-400 to-red-600',
    Icon: Flame,
  },
  valentines: {
    id: 'valentines',
    label: 'San Valentín',
    shortTag: 'San Valentín',
    greeting: 'Semana de San Valentín · Detalles y promociones',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-300',
    accentStripClass: 'from-rose-500 via-pink-400 to-rose-500',
    Icon: Heart,
  },
  carnival: {
    id: 'carnival',
    label: 'Carnaval',
    shortTag: 'Carnaval',
    greeting: 'Temporada de Carnaval · ¡A todo ritmo!',
    badgeClass: 'bg-fuchsia-100 text-fuchsia-800 border-fuchsia-300',
    accentStripClass: 'from-fuchsia-500 via-amber-400 to-cyan-500',
    Icon: PartyPopper,
  },
  easter: {
    id: 'easter',
    label: 'Semana Santa / Pascua',
    shortTag: 'Pascua',
    greeting: 'Semana Santa / Pascua · Feliz jornada',
    badgeClass: 'bg-teal-100 text-teal-800 border-teal-300',
    accentStripClass: 'from-teal-500 via-emerald-400 to-sky-400',
    Icon: Egg,
  },
  halloween: {
    id: 'halloween',
    label: 'Halloween',
    shortTag: 'Halloween',
    greeting: 'Especial de Halloween · Dulces y ventas nocturnas',
    badgeClass: 'bg-orange-100 text-orange-900 border-orange-300',
    accentStripClass: 'from-orange-600 via-purple-700 to-orange-600',
    Icon: Ghost,
  },
  day_of_dead: {
    id: 'day_of_dead',
    label: 'Día de Muertos',
    shortTag: 'Tradición',
    greeting: 'Recordando nuestras tradiciones con respeto',
    badgeClass: 'bg-purple-100 text-purple-900 border-purple-300',
    accentStripClass: 'from-purple-600 via-orange-500 to-pink-500',
    Icon: Flame,
  },
  christmas: {
    id: 'christmas',
    label: 'Navidad',
    shortTag: 'Navidad',
    greeting: 'Temporada Navideña · Felices fiestas y excelentes ventas',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    accentStripClass: 'from-emerald-600 via-red-500 to-amber-400',
    Icon: TreePine,
  },
  innocents: {
    id: 'innocents',
    label: 'Día de los Inocentes',
    shortTag: '28 Dic',
    greeting: '¡Feliz Día de los Inocentes! Revisa siempre el vuelto',
    badgeClass: 'bg-sky-100 text-sky-900 border-sky-300',
    accentStripClass: 'from-sky-500 via-indigo-400 to-amber-400',
    Icon: Laugh,
  },
};

export const HolidayAccentStrip: React.FC<{ holidayId: HolidayId }> = ({ holidayId }) => {
  if (holidayId === 'none') return null;
  const meta = HOLIDAY_VISUALS[holidayId];
  return (
    <div
      className={`h-1 w-full bg-gradient-to-r ${meta.accentStripClass}`}
      aria-hidden="true"
    />
  );
};

export const HolidayHeaderBadge: React.FC<{ holidayId: HolidayId }> = ({ holidayId }) => {
  if (holidayId === 'none') return null;
  const meta = HOLIDAY_VISUALS[holidayId];
  const Icon = meta.Icon;
  return (
    <span
      title={meta.greeting}
      className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-lg border text-[10px] font-semibold whitespace-nowrap shrink-0 ${meta.badgeClass}`}
    >
      {holidayId === 'christmas' ? (
        <Snowflake className="w-3 h-3 shrink-0" />
      ) : (
        <Icon className="w-3 h-3 shrink-0" />
      )}
      <span className="hidden xs:inline sm:inline">{meta.shortTag}</span>
    </span>
  );
};

export const PrivacyModeToggleButton: React.FC<{
  privacyMode: boolean;
  onToggle: () => void;
}> = ({ privacyMode, onToggle }) => (
  <button
    type="button"
    onClick={onToggle}
    title={
      privacyMode
        ? 'Modo Mostrador activo (oculta ganancias y correo). Toca para mostrar.'
        : 'Activar Modo Mostrador (oculta ganancias y correo a clientes cerca)'
    }
    aria-label={privacyMode ? 'Desactivar Modo Mostrador' : 'Activar Modo Mostrador'}
    className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 tap-feedback ${
      privacyMode
        ? 'theme-pill-active border-[var(--accent-primary)]'
        : 'theme-btn-outline'
    }`}
  >
    {privacyMode ? (
      <EyeOff className="w-3.5 h-3.5 text-amber-300 shrink-0" />
    ) : (
      <Eye className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
    )}
    <span className="hidden sm:inline">{privacyMode ? 'Mostrador' : 'Privacidad'}</span>
  </button>
);

export const CurrencyRateConverterModal: React.FC<{
  open: boolean;
  rate: number;
  isAdmin: boolean;
  onClose: () => void;
  onOpenUpdateRate: () => void;
}> = ({ open, rate, isAdmin, onClose, onOpenUpdateRate }) => {
  const [usdInput, setUsdInput] = useState('1');
  const [bsInput, setBsInput] = useState(() => (rate > 0 ? formatNum(rate, 2) : '0,00'));

  useEffect(() => {
    if (!open) return;
    setUsdInput('1');
    setBsInput(rate > 0 ? rate.toFixed(2) : '0');
  }, [open, rate]);

  if (!open) return null;

  const handleUsdChange = (val: string) => {
    setUsdInput(val);
    const num = parseNum(val);
    if (rate > 0) {
      setBsInput(num > 0 ? (num * rate).toFixed(2) : '0');
    }
  };

  const handleBsChange = (val: string) => {
    setBsInput(val);
    const num = parseNum(val);
    if (rate > 0) {
      setUsdInput(num > 0 ? (num / rate).toFixed(2) : '0');
    }
  };

  const quickAmounts = [1, 5, 10, 20, 50, 100];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-3">
      <div className="w-full max-w-sm theme-modal rounded-2xl shadow-2xl border overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 bg-[var(--bg-card-muted)]">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="w-4 h-4 text-[var(--accent-text)]" />
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                Conversor Rápido $ ↔ Bs
              </h3>
              <p className="text-[11px] font-mono-num text-[var(--text-secondary)]">
                Tasa activa: 1 $ = {formatNum(rate, 2)} Bs
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar conversor"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="grid grid-cols-1 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Monto en Dólares ($ USD)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={usdInput}
                onChange={(e) => handleUsdChange(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border theme-input text-base font-bold font-mono-num"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                Equivalente en Bolívares (Bs)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={bsInput}
                onChange={(e) => handleBsChange(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border theme-input text-base font-bold font-mono-num text-[var(--accent-text)]"
              />
            </div>
          </div>

          <div className="space-y-1">
            <p className="text-[11px] font-semibold text-[var(--text-secondary)]">Atajos rápidos:</p>
            <div className="grid grid-cols-3 gap-1.5">
              {quickAmounts.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => handleUsdChange(String(amt))}
                  className="min-h-[34px] px-2 py-1 rounded-lg border theme-btn-outline text-xs font-mono-num font-semibold"
                >
                  ${amt} = {formatNum(amt * rate, 0)} Bs
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            {isAdmin ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenUpdateRate();
                }}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl theme-btn-primary text-xs font-semibold transition-colors"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Cambiar Tasa</span>
              </button>
            ) : (
              <span className="text-[11px] text-[var(--text-muted)]">Solo Admin cambia la tasa</span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 rounded-xl border theme-btn-outline text-xs font-semibold"
            >
              Cerrar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const ThemeAndHolidaySettingsCard: React.FC<{
  themeId: AppThemeId;
  onChangeTheme: (id: AppThemeId) => void;
  holidayAuto: boolean;
  onToggleHolidayAuto: (enabled: boolean) => void;
  holidayPreview: HolidayId;
  onChangeHolidayPreview: (id: HolidayId) => void;
  effectiveHoliday: HolidayId;
}> = ({
  themeId,
  onChangeTheme,
  holidayAuto,
  onToggleHolidayAuto,
  holidayPreview,
  onChangeHolidayPreview,
  effectiveHoliday,
}) => {
  const holidayOptions = Object.values(HOLIDAY_VISUALS);
  const currentMeta = HOLIDAY_VISUALS[effectiveHoliday];

  return (
    <div className="space-y-4">
      <div>
        <div className="flex items-center gap-2 mb-2">
          <Palette className="w-4 h-4 text-[var(--accent-text)]" />
          <h4 className="text-xs font-bold text-[var(--text-primary)]">
            Tema Visual de la Aplicación
          </h4>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {APP_THEMES.map((t) => {
            const active = themeId === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeTheme(t.id)}
                aria-pressed={active}
                className={`p-2.5 rounded-xl border-2 text-left transition-all flex items-center gap-2.5 tap-feedback ${
                  active ? 'theme-option-card-active' : 'theme-option-card'
                }`}
              >
                <span
                  className="w-8 h-8 rounded-lg border border-slate-400/40 shrink-0 flex items-center justify-center"
                  style={{ backgroundColor: t.previewBg }}
                >
                  <span
                    className="w-4 h-4 rounded-full shadow-xs"
                    style={{ backgroundColor: t.previewAccent }}
                  />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-[var(--text-primary)] flex items-center justify-between gap-1">
                    <span className="inline-flex items-center gap-1 truncate">
                      <span>{t.name}</span>
                      {t.isDark ? (
                        <Moon className="w-3 h-3 text-[var(--accent-text)] shrink-0" />
                      ) : (
                        <Sun className="w-3 h-3 text-amber-500 shrink-0" />
                      )}
                    </span>
                    {active && (
                      <span className="text-[10px] font-bold text-[var(--accent-text)] shrink-0">
                        Activo
                      </span>
                    )}
                  </p>
                  <p className="text-[10.5px] text-[var(--text-secondary)] truncate">
                    {t.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-[var(--text-primary)]">
                Efectos de festividades automáticos
              </p>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Decora sutilmente encabezados según la fecha (Navidad, Reyes, Carnaval, Pascua, Halloween…)
              </p>
            </div>
          </div>
          <label className="inline-flex items-center gap-2 shrink-0 cursor-pointer">
            <input
              type="checkbox"
              checked={holidayAuto}
              onChange={(e) => onToggleHolidayAuto(e.target.checked)}
              className="w-4 h-4 rounded border-[var(--border-input)] accent-[var(--accent-primary)]"
            />
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              {holidayAuto ? 'Activo' : 'Apagado'}
            </span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
          <div>
            <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
              Vista previa de festividad
            </label>
            <select
              value={holidayPreview}
              onChange={(e) => onChangeHolidayPreview(e.target.value as HolidayId)}
              className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border theme-input text-xs font-semibold"
            >
              {holidayOptions.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.id === 'none' ? 'Automático por calendario (hoy)' : h.label}
                </option>
              ))}
            </select>
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] pt-1 sm:pt-4">
            {effectiveHoliday === 'none' ? (
              <span>Hoy no hay festividad activa en calendario.</span>
            ) : (
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold ${currentMeta.badgeClass}`}
              >
                <currentMeta.Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{currentMeta.label} activa</span>
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
