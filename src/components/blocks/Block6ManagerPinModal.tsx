import React, { useEffect, useState } from 'react';
import { LockKeyhole, ShieldAlert, X } from 'lucide-react';
import { StaffMember, StaffRole } from '../../types';
import { verifySupervisorPin } from '../../utils/block6Logic';

interface Block6ManagerPinModalProps {
  isOpen: boolean;
  actionLabel: string;
  staffList: StaffMember[];
  masterPin: string;
  onClose: () => void;
  onAuthorized: (auth: { authorizedBy: string; role: StaffRole; staffId: string }) => void;
}

export const Block6ManagerPinModal: React.FC<Block6ManagerPinModalProps> = ({
  isOpen,
  actionLabel,
  staffList,
  masterPin,
  onClose,
  onAuthorized,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setPin('');
      setError('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = verifySupervisorPin(pin, staffList, masterPin);
    if (!res) {
      setError('PIN inválido. Requiere autorización de Encargado o Dueño.');
      return;
    }
    setPin('');
    setError('');
    onAuthorized(res);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="supervisor-pin-title"
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl w-full max-w-md shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400 flex items-center justify-center">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="supervisor-pin-title"
                className="text-sm font-bold text-slate-900 dark:text-slate-100"
              >
                Autorización de Encargado o Dueño
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Acción supervisada por cadena de mando
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cancelar autorización"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
            <span className="font-bold">Acción solicitada:</span> {actionLabel}
          </div>

          <div>
            <label
              htmlFor="supervisor-pin-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
            >
              PIN de Encargado, Dueño o Clave Maestra
            </label>
            <div className="relative">
              <LockKeyhole className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="supervisor-pin-input"
                type="password"
                inputMode="numeric"
                autoFocus
                value={pin}
                onChange={(e) => {
                  setPin(e.target.value);
                  setError('');
                }}
                placeholder="Ingresa el PIN supervisor"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-mono-num text-slate-900 dark:text-slate-100"
              />
            </div>
            {error && <p className="text-xs font-semibold text-rose-600 mt-1.5">{error}</p>}
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors"
            >
              Autorizar acción
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
