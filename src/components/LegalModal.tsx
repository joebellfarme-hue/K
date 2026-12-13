import React, { useEffect, useState } from 'react';
import { FileText, Mail, Scale, ShieldCheck, X } from 'lucide-react';
import {
  APP_PRICE_USD,
  APP_PROMO_MAX_ACCOUNTS,
  APP_PROMO_PRICE_USD,
  CREATOR_EMAIL,
  MAINTENANCE_PRICE_USD,
  TRIAL_DAYS,
} from '../services/licenseService';

export type LegalTab = 'privacy' | 'terms';

interface LegalModalProps {
  open: boolean;
  initialTab?: LegalTab;
  onClose: () => void;
}

export const LegalModal: React.FC<LegalModalProps> = ({
  open,
  initialTab = 'privacy',
  onClose,
}) => {
  const [tab, setTab] = useState<LegalTab>(initialTab);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl theme-modal rounded-t-2xl sm:rounded-2xl border shadow-xl flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--border-subtle)] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Scale className="w-5 h-5 text-[var(--accent-text)] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-base font-bold text-[var(--text-primary)] truncate">
                Privacidad y Condiciones de Uso
              </h3>
              <p className="text-[11px] text-[var(--text-secondary)] truncate">
                Mi Negocio · Control Comercial · Vigente 2026
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 pb-2 border-b border-[var(--border-subtle)] grid grid-cols-2 gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setTab('privacy')}
            className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
              tab === 'privacy' ? 'theme-pill-active border-[var(--accent-primary)]' : 'theme-btn-outline'
            }`}
          >
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Política de Privacidad</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('terms')}
            className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
              tab === 'terms' ? 'theme-pill-active border-[var(--accent-primary)]' : 'theme-btn-outline'
            }`}
          >
            <FileText className="w-4 h-4 shrink-0" />
            <span>Términos y Condiciones</span>
          </button>
        </div>

        {/* Content */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs text-[var(--text-secondary)] leading-relaxed">
          {tab === 'privacy' ? (
            <>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-3.5 space-y-1.5">
                <h4 className="text-sm font-bold text-[var(--text-primary)]">
                  1. Datos en Modo Nube (Google y Cloud Firestore)
                </h4>
                <p>
                  Cuando eliges sincronizar tu negocio con Google, la aplicación utiliza tu correo electrónico verificado y un identificador único (UID) para almacenar de forma aislada los datos de tu comercio: productos, inventario, ventas, fiados, clientes, cuentas por pagar, turnos de caja, personal autorizado y preferencias de marca.
                </p>
                <p>
                  La infraestructura opera sobre servicios de Google Firebase / Cloud Firestore con reglas de seguridad que impiden que otros comercios lean o modifiquen tus registros. Solo tú y los empleados cuyo correo autorices expresamente en Ajustes pueden acceder a tu espacio.
                </p>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-3.5 space-y-1.5">
                <h4 className="text-sm font-bold text-[var(--text-primary)]">
                  2. Datos en Modo Local (Sin Conexión)
                </h4>
                <p>
                  Si utilizas el Modo Local sin correo electrónico, toda la información comercial se almacena únicamente dentro de tu teléfono o computadora (IndexedDB y almacenamiento local del navegador). Ningún tercero ni servidor externo recibe automáticamente tus ventas o inventarios locales.
                </p>
                <p className="font-semibold text-[var(--text-primary)]">
                  Responsabilidad sobre copias de seguridad locales: en Modo Local eres el único custodio de tus datos. Te recomendamos exportar periódicamente tu archivo de respaldo (.JSON o Excel .CSV) desde Ajustes para protegerte ante pérdida, daño o limpieza de caché del dispositivo.
                </p>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-3.5 space-y-1.5">
                <h4 className="text-sm font-bold text-[var(--text-primary)]">
                  3. Licencias, Comprobantes y Soporte
                </h4>
                <p>
                  Para gestionar la prueba gratuita de {TRIAL_DAYS} días y la activación de licencias comerciales, se registra un código de instalación del dispositivo (formato MN-XXXX-XXXX) y, cuando solicitas activación o soporte, los mensajes o capturas de comprobante de pago que decidas enviar voluntariamente al desarrollador.
                </p>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-3.5 space-y-1.5">
                <h4 className="text-sm font-bold text-[var(--text-primary)]">
                  4. Tus Derechos y Contacto
                </h4>
                <p>
                  No vendemos ni compartimos tu información comercial con redes publicitarias. Puedes solicitar soporte, actualización de datos de licencia o eliminación de tu cuenta en la nube escribiendo directamente al correo administrativo:
                </p>
                <a
                  href={`mailto:${CREATOR_EMAIL}`}
                  className="inline-flex items-center gap-1.5 font-bold text-[var(--accent-text)] hover:underline"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>{CREATOR_EMAIL}</span>
                </a>
              </div>
            </>
          ) : (
            <>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-3.5 space-y-1.5">
                <h4 className="text-sm font-bold text-[var(--text-primary)]">
                  1. Licencia Comercial No Exclusiva y Uso Permitido
                </h4>
                <p>
                  Al usar Mi Negocio recibes una licencia comercial no exclusiva, intransferible y revocable en caso de incumplimiento para administrar tu propio comercio o negocio autorizado.
                </p>
                <p>
                  Queda estrictamente prohibida la copia no autorizada, modificación, ingeniería inversa, sublicenciamiento, distribución comercial o reventa de la aplicación o de sus llaves de activación sin autorización expresa y por escrito del titular ({CREATOR_EMAIL}).
                </p>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-3.5 space-y-1.5">
                <h4 className="text-sm font-bold text-[var(--text-primary)]">
                  2. Prueba Gratuita, Precio de Licencia y Mantenimiento
                </h4>
                <p>
                  Cada cuenta o dispositivo nuevo dispone de una prueba gratuita de <strong>{TRIAL_DAYS} días</strong>. Al concluir el período de prueba, para continuar operando el punto de venta es necesario adquirir la licencia completa por <strong>${APP_PRICE_USD} USD (pago único)</strong>. Como promoción de lanzamiento, las primeras <strong>{APP_PROMO_MAX_ACCOUNTS} cuentas activadas</strong> acceden a una tarifa especial de <strong>${APP_PROMO_PRICE_USD} USD</strong>.
                </p>
                <p>
                  Adicionalmente, se ofrece un plan opcional de mantenimiento continuo, mejoras y soporte prioritario por <strong>${MAINTENANCE_PRICE_USD} USD/mes</strong>.
                </p>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-3.5 space-y-1.5">
                <h4 className="text-sm font-bold text-[var(--text-primary)]">
                  3. Activación Manual y Llaves Offline de Un Solo Uso
                </h4>
                <p>
                  Los pagos mediante Pago Móvil, transferencia bancaria o Binance/USDT se validan manualmente tras enviar el comprobante y el código de instalación por WhatsApp o desde el módulo de activación.
                </p>
                <p>
                  En Modo Sin Conexión, las llaves entregadas (FULL-... o TR7-...) están vinculadas al código de instalación de ese dispositivo específico y son estrictamente de <strong>un solo uso</strong>.
                </p>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-3.5 space-y-1.5">
                <h4 className="text-sm font-bold text-[var(--text-primary)]">
                  4. Vencimiento y Bloqueo de Acceso
                </h4>
                <p>
                  Al finalizar la prueba gratuita sin licencia confirmada, o ante una suspensión administrativa por incumplimiento, el sistema restringirá el acceso operativo mediante pantalla de bloqueo sin borrar tus datos previos hasta que la licencia sea regularizada.
                </p>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card-muted)] p-3.5 space-y-1.5">
                <h4 className="text-sm font-bold text-[var(--text-primary)]">
                  5. Limitación de Responsabilidad
                </h4>
                <p>
                  La aplicación es una herramienta de apoyo administrativo y registro comercial. El desarrollador no asume responsabilidad por pérdidas ocasionadas por fallas del dispositivo, interrupciones de energía o internet, borrado manual de datos del navegador en Modo Local, errores de tasa cambiaria o equivocaciones de carga introducidas por los usuarios.
                </p>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 rounded-xl theme-btn-primary text-xs font-semibold transition-colors"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};
