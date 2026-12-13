/**
 * ============================================================================
 * [BLOCK 2: Operational Mode Switcher (Storefront vs. Street/Mobile Vendor)]
 * Enables businesses to switch cleanly between:
 *  - 'store': Negocio Local (full POS register, barcode scanner, split pay)
 *  - 'street': Vendedor Ambulante / Puesto / Ruta (high-contrast outdoor UI,
 *              2-tap quick checkout, pack/unit selectors & daily route loadout)
 * ============================================================================
 */
import React from 'react';
import { Check, Store, Truck } from 'lucide-react';
import { OperationalMode } from '../../types';

export const QuickModeToggle: React.FC<{
  opMode: OperationalMode;
  onChangeMode: (next: OperationalMode) => void;
  disabled?: boolean;
}> = ({ opMode, onChangeMode, disabled }) => {
  return (
    <div
      className="inline-flex items-center gap-1 p-1 rounded-xl border theme-pill-group shrink-0"
      role="group"
      aria-label="Modo de operación"
    >
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChangeMode('store')}
        className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 tap-feedback ${
          opMode === 'store' ? 'theme-pill-active' : 'theme-pill'
        }`}
      >
        <Store className="w-3.5 h-3.5 shrink-0" />
        <span>Local / Tienda</span>
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChangeMode('street')}
        className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 tap-feedback ${
          opMode === 'street' ? 'theme-pill-active' : 'theme-pill'
        }`}
      >
        <Truck className="w-3.5 h-3.5 shrink-0" />
        <span>Ambulante / Ruta</span>
      </button>
    </div>
  );
};

export const ModeSwitcherPanel: React.FC<{
  opMode: OperationalMode;
  onChangeMode: (next: OperationalMode) => void;
  canSyncCloudDefault: boolean;
}> = ({ opMode, onChangeMode, canSyncCloudDefault }) => {
  return (
    <section id="block-2-opmode" className="surface-card rounded-2xl p-4 sm:p-5 space-y-4">
      <div>
        <p className="text-xs font-medium text-[var(--text-muted)]">Bloque 2 · Modo de Operación</p>
        <h2 className="text-base font-bold text-[var(--text-primary)] mt-0.5">
          Adaptación de Caja según tu Tipo de Venta
        </h2>
        <p className="text-xs text-[var(--text-secondary)] mt-1">
          {canSyncCloudDefault
            ? 'El modo elegido se guarda como predeterminado para tu negocio y puede alternarse rápido desde la barra superior.'
            : 'El modo seleccionado se aplica de inmediato en este dispositivo para optimizar tu jornada.'}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <button
          type="button"
          onClick={() => onChangeMode('store')}
          aria-pressed={opMode === 'store'}
          className={`text-left rounded-xl p-4 border-2 transition-all tap-feedback space-y-2 ${
            opMode === 'store' ? 'theme-option-card-active' : 'theme-option-card'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
              <span
                className={`w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 ${
                  opMode === 'store'
                    ? 'bg-[var(--accent-primary)] text-white shadow-sm'
                    : 'bg-[var(--bg-card-muted)] text-[var(--text-primary)]'
                }`}
              >
                <Store className="w-4 h-4" />
              </span>
              Negocio Local / Tienda
            </span>
            {opMode === 'store' && (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--accent-text)]">
                <Check className="w-4 h-4 text-emerald-500" />
                Activo
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Caja registradora completa para mostrador: lector de código de barras, impresora térmica Bluetooth, pago mixto hasta 5 métodos y datos fiscales detallados.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onChangeMode('street')}
          aria-pressed={opMode === 'street'}
          className={`text-left rounded-xl p-4 border-2 transition-all tap-feedback space-y-2 ${
            opMode === 'street' ? 'theme-option-card-active' : 'theme-option-card'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
              <span
                className={`w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 ${
                  opMode === 'street'
                    ? 'bg-[var(--accent-primary)] text-white shadow-sm'
                    : 'bg-[var(--bg-card-muted)] text-[var(--text-primary)]'
                }`}
              >
                <Truck className="w-4 h-4" />
              </span>
              Vendedor Ambulante / Puesto / Ruta
            </span>
            {opMode === 'street' && (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--accent-text)]">
                <Check className="w-4 h-4 text-emerald-500" />
                Activo
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Alto contraste para luz solar exterior, botones táctiles grandes, cobro rápido en 2 toques, venta directa por Unidad / ½ Caja / Caja y control de Carga del Día en ruta.
          </p>
        </button>
      </div>
    </section>
  );
};
