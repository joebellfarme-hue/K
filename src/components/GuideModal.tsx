import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Circle,
  Compass,
  ShieldCheck,
  Store,
  UserCheck,
  X,
} from 'lucide-react';
import { ActiveTab } from '../types';

interface GuideLesson {
  id: string;
  title: string;
  targetTab: ActiveTab;
  targetLabel: string;
  summary: string;
  steps: string[];
  example: string;
}

const CLIENT_CASHIER_LESSONS: GuideLesson[] = [
  {
    id: 'cashier_shift_rate',
    title: '1. Recibir Gaveta, Entrar en Turno y Confirmar Tasa',
    targetTab: 'caja',
    targetLabel: 'Ir a Caja',
    summary:
      'Al abrir tu turno ves cuánto efectivo en $ y Bs dejó el turno anterior, confirmas o ajustas lo recibido en gaveta y fijas la tasa del día.',
    steps: [
      'Si trabajas desde tu propio teléfono o PC web, pulsa "Entrar con Google (Nube · Multidispositivo)" con el correo autorizado por el Administrador; o selecciona tu usuario directamente en el equipo principal.',
      'Revisa la tarjeta "Efectivo en Gaveta al Recibir Turno" con el monto en $ y Bs entregado por el turno previo (puedes corregirlo si contaste otro fondo inicial) e ingresa tu clave.',
      'Tu sesión permanece abierta aunque recargues la app hasta que pulses "Cerrar Turno (Salir)". Confirma la tasa del día y pulsa "Instalar App" si aún no la fijaste.',
    ],
    example:
      'María recibe $40,00 y 2.500,00 Bs en gaveta al iniciar su Turno Mañana; todo lo que cobre o retire queda comparado contra ese fondo inicial.',
  },
  {
    id: 'cashier_caja_vuelto',
    title: '2. Escanear Códigos, Pagos Mixtos, Retiros y Ticket Térmico',
    targetTab: 'caja',
    targetLabel: 'Ir a Caja',
    summary:
      'Busca productos con cámara o pistola USB, cobra con pagos combinados, registra salidas de efectivo/divisas del turno e imprime directo en impresora Bluetooth 58mm/80mm.',
    steps: [
      'En Caja pulsa el ícono de código de barras junto al buscador para escanear con la cámara o pasa la pistola USB para agregar el artículo al instante.',
      'Elige 1 método de pago o activa "+ Pago mixto" (Divisas $, Efectivo Bs, Pago Móvil, Biopago, Transferencia, Punto). En Vista Previa puedes descargar PDF o enviar directo a tu impresora Bluetooth 58mm/80mm.',
      '¿El jefe o alguien autorizado sacó efectivo de la gaveta (ej. $50 y 4.670 Bs para una compra personal o servicio)? Toca "Salida / Retiro" en Caja, anota el monto en $ y/o Bs, quién lo retiró y el motivo para que no te falte en tu arqueo.',
    ],
    example:
      'Durante el turno de María, Luis (dueño) retira $50 y 4.670,00 Bs para un pago personal; María lo registra en "Salida / Retiro" y su gaveta esperada se ajusta sin afectar las ventas.',
  },
  {
    id: 'cashier_arqueo_cierre',
    title: '3. Arqueo de Gaveta y Cuadre al Cerrar Turno',
    targetTab: 'caja',
    targetLabel: 'Ir a Caja',
    summary:
      'Al terminar tu turno declara cuánto efectivo ($ y Bs) y lotes de punto entregas para compararlo al instante contra lo que espera el sistema.',
    steps: [
      'Toca "Cuadre de Caja (PDF / Arqueo)" en Caja y filtra por "Hoy" o por tu turno específico.',
      'En la sección "Arqueo y Entrega de Gaveta" escribe el efectivo contado en $, efectivo en Bs y el cierre/lote del punto de venta.',
      'El sistema compara lo declarado contra el esperado (fondo inicial + ventas en efectivo - vueltos - salidas) mostrando si está CUADRADO, SOBRANTE o FALTANTE, y te permite guardar el arqueo e imprimirlo en térmica 58/80mm o PDF.',
    ],
    example:
      'Pedro termina su Turno Tarde, cuenta sus dólares, bolívares y lote de punto, guarda el Arqueo con estado CUADRADO y entrega la gaveta lista al Turno Noche.',
  },
  {
    id: 'cashier_fiados',
    title: '4. Anotar Fiados, Abonos y Cobros por WhatsApp',
    targetTab: 'fia',
    targetLabel: 'Ir a Fiados',
    summary:
      'Lleva el control de las cuentas pendientes descontando inventario al instante y registra abonos parciales o totales.',
    steps: [
      'En Fiados escribe el nombre del cliente, agrega uno o varios productos y guarda la cuenta fiada.',
      'Toca el botón de recibo junto a "Abonar" para copiar su estado de cuenta actualizado y enviárselo por WhatsApp.',
      'Cuando el cliente pague una parte o el total, pulsa "Abonar", coloca el monto exacto en $ y marca si ingresa a la Caja del turno.',
    ],
    example:
      'Si Rosa debe $18,00 y abona $8,00 hoy, su deuda baja a $10,00 y los $8,00 quedan sumados en el balance de tu Caja.',
  },
  {
    id: 'cashier_inv_support',
    title: '5. Consultar Inventario Alfabético, Mi Clave y Soporte',
    targetTab: 'inv',
    targetLabel: 'Ir a Inventarios',
    summary:
      'Consulta precios y existencias ordenados alfabéticamente por categoría en modo solo lectura, protege tu contraseña en "Mi Clave" y usa "Soporte".',
    steps: [
      'En Inventarios consulta cada categoría ordenada alfabéticamente (y sus productos de la A a la Z) o usa la cámara para consultar un producto por código de barras.',
      'Usa el botón superior "Mi Clave" para cambiar tu contraseña de Cajero en cualquier momento sin pedir ayuda.',
      'En el menú "Más" o arriba puedes abrir "Soporte" si necesitas ayuda; la edición de inventario o eliminación de registros queda reservada al Administrador.',
    ],
    example:
      'Escaneas un producto o revisas Víveres y ves que queda 1 sola harina: avisas al Administrador antes de que se agote sin riesgo de alterar costos por error.',
  },
];

const ADMIN_OWNER_LESSONS: GuideLesson[] = [
  {
    id: 'admin_modes_security',
    title: '1. Modos Nube vs Sin Conexión, Fusión y Clave Maestra',
    targetTab: 'set',
    targetLabel: 'Ir a Ajustes',
    summary:
      'Elige iniciar con Google (Nube multidispositivo) o Sin Conexión (registro local sin correo). Si empiezas local, luego puedes vincular tu Google y fusionar tus datos sin perder nada.',
    steps: [
      'El modo "Entrar con Google (Nube · Multidispositivo)" guarda todo en la nube, sincroniza varios equipos al instante y habilita soporte en vivo.',
      'El modo "Sin Conexión (Registro local sin correo)" trabaja 100% en el teléfono sin pedir Gmail.',
      '¿Empezaste sin correo y quieres pasar a la nube? En Ajustes usa "Vincular Correo Google y Subir / Fusionar a la Nube" (o inicia sesión con Google en el mismo equipo y acepta fusionar tus registros locales sin duplicarlos).',
    ],
    example:
      'Trabajas 2 días en Modo Sin Conexión con 40 productos; luego vinculas tu Gmail en Ajustes y esos 40 productos, ventas y fiados se suben y fusionan automáticamente con tu cuenta en la nube.',
  },
  {
    id: 'admin_inventory',
    title: '2. Inventario por Códigos de Barras, Bultos y Categorías',
    targetTab: 'inv',
    targetLabel: 'Ir a Inventarios',
    summary:
      'Asocia códigos de barras escaneando con cámara o pistola USB, ordena productos A–Z por categoría y carga bultos con costo unitario o total automático.',
    steps: [
      'En Inventarios pulsa el ícono de código de barras en el formulario para asignar un código al producto nuevo o existente; si ya existe en tu catálogo, al escanearlo se selecciona automáticamente para sumarle stock o bultos.',
      'Toca "+ Categorías" para añadir todos los rubros propios que necesites sin límite (Bebidas, Charcutería, Limpieza, Ferretería, etc.): la vista "Todos" los agrupa ordenados de la A a la Z.',
      'Al comprar mercancía en modo Bultos puedes ingresar el valor de 1 bulto o el costo total de la compra (en $ o Bs) y el otro se calcula al instante; también puedes sugerir el precio de venta por % de ganancia y verificar la inversión.',
    ],
    example:
      'Llega mercancía nueva: escaneas 3 bultos de harina de 20 unidades con la cámara, ingresas el costo de un bulto y el sistema actualiza inventario, inversión y ganancia al instante.',
  },
  {
    id: 'admin_caja_audits',
    title: '3. Retiros, Arqueo de Gaveta, Facturas e Impresión 58/80mm',
    targetTab: 'caja',
    targetLabel: 'Ir a Caja',
    summary:
      'Controla fondo inicial y salidas de gaveta en $ y Bs, realiza el arqueo de cierre contra el sistema e imprime facturas o cierres en térmica Bluetooth 58mm/80mm o PDF.',
    steps: [
      'En Ajustes puedes configurar el RIF, dirección, teléfono, IVA predeterminado y número de control de tu negocio (sección «Datos del Negocio para Facturas»), así como vincular tu impresora térmica Bluetooth (58mm u 80mm) y hacer una impresión de prueba.',
      'Al vender usa pagos simples o "+ Pago mixto", abre Vista Previa (Ticket POS o Factura Fiscal) para imprimir por Bluetooth/RawBT o PDF; y si retiras dinero de caja en turno, regístralo en "Salida / Retiro" (en $, Bs o ambos) para mantener exacto el saldo de gaveta.',
      'En "Cuadre de Caja (PDF / Arqueo)" cada turno declara su efectivo contado ($ y Bs) y lote de punto, guardando el arqueo con diferencia exacta y descargando el reporte completo por Turno o Cajero.',
    ],
    example:
      'Durante el turno de María retiras $50 y 4.670 Bs; al cierre ella registra su arqueo en gaveta, verifica el saldo CUADRADO y lo imprime directo en la impresora térmica de 80mm.',
  },
  {
    id: 'admin_fiados',
    title: '4. Fiados, Abonos Exactos y Estados de Cuenta',
    targetTab: 'fia',
    targetLabel: 'Ir a Fiados',
    summary:
      'Administra créditos a clientes frecuentes, registra abonos parciales sin exceder la deuda y cobra con 1 toque por WhatsApp.',
    steps: [
      'Registra el fiado asociando productos (con 1 solo producto puedes guardar directo o armar lista de varios artículos) descontando stock al instante.',
      'Envía el estado de cuenta formateado por WhatsApp tocando el ícono de recibo junto al botón "Abonar".',
      'Al abonar, el sistema impide cobrar por error más del saldo pendiente y solo el Administrador (con Clave Maestra) puede eliminar cuentas fiadas.',
    ],
    example:
      'Un cliente acumula $25,00 en compras y realiza abonos semanales de $10,00: siempre tienes su historial, saldo exacto y opción de ingresarlo directo a la Caja.',
  },
  {
    id: 'admin_staff_backups',
    title: '5. Turnos de Empleados, Multi-Acceso (PC / Móvil) y Respaldos',
    targetTab: 'set',
    targetLabel: 'Ir a Ajustes',
    summary:
      'Asigna turnos laborales (Mañana, Tarde, Noche o Completo) a cada empleado, autoriza su correo Google para trabajar desde PC o teléfono y respalda en .JSON.',
    steps: [
      'En Ajustes crea cada empleado eligiendo su Rol (Cajero o Admin), su Turno de trabajo (Mañana, Tarde, Noche o Completo) y opcionalmente su "Correo Google" para darle acceso multidispositivo; luego puedes cambiar su turno en cualquier momento con el botón "Turno".',
      'Configura si este equipo mantiene la sesión abierta al recargar (activado por defecto) o si pide clave en equipos compartidos, y limpia el historial de tasas/inicios cuando lo necesites con tu Clave Maestra.',
      'Usa "Descargar .JSON" o "Copiar Respaldo" para guardar copias de seguridad completas (incluyendo códigos de barras, arqueos de gaveta, datos fiscales y turnos).',
    ],
    example:
      'Creas a María (Turno Mañana), Pedro (Turno Tarde) y Franco (Turno Noche); cada uno recibe la gaveta del turno anterior y al cerrar guarda su arqueo para tu control total.',
  },
  {
    id: 'admin_payment_support',
    title: '6. Pagar Licencia ($15), Adjuntar Comprobante y Soporte',
    targetTab: 'caja',
    targetLabel: 'Ir a Caja',
    summary:
      'Consulta las cuentas de pago del desarrollador (Pago Móvil, Banco o Binance), envía tu comprobante adjunto dentro de la app y recibe tu activación.',
    steps: [
      'Abre "Soporte" (en el menú superior) o la pantalla de activación y despliega "Ver Datos para Pagar" para copiar Pago Móvil, Banco Directo o Binance.',
      'Adjunta la captura de tu comprobante (imagen o PDF) junto con tu código de cliente (MN-XXXX-XXXX) y envíalo en la app o por WhatsApp.',
      'Espera en esa misma ventana la respuesta del desarrollador: en modo Nube se activa en tiempo real; en modo Local recibes tu llave FULL.',
    ],
    example:
      'Realizas tu Pago Móvil ($15 en promo primeras 10 cuentas, luego $20 regular), adjuntas el capture desde "Soporte → Mensajes y Pagos" y al confirmarlo el desarrollador, tu app queda ilimitada.',
  },
];

const CREATOR_DEV_LESSONS: GuideLesson[] = [
  {
    id: 'dev_payment_methods',
    title: '1. Configurar Pago Móvil, Banco Directo, Binance y WhatsApp',
    targetTab: 'creator',
    targetLabel: 'Ir a Licencias',
    summary:
      'Publica tus cuentas de cobro y número de WhatsApp una sola vez desde tu panel para que todos los clientes puedan verlos y copiarlos al pagar.',
    steps: [
      'Entra en la pestaña "Licencias → Mis Datos de Pago".',
      'Completa tu número de WhatsApp (con código de país, ej. 584121234567), Pago Móvil, Banco Directo y Binance / USDT.',
      'Guarda los cambios: se actualizan de inmediato en la nube para tus clientes y se copian con 1 clic en tus respuestas rápidas.',
    ],
    example:
      'Cuando un cliente abre "Soporte" o la pantalla de bloqueo al vencer sus 7 días, ve tus datos listos para copiar y tu botón directo de WhatsApp.',
  },
  {
    id: 'dev_messages_attachments',
    title: '2. Bandeja 2 Vías y Revisión de Comprobantes Adjuntos',
    targetTab: 'creator',
    targetLabel: 'Ir a Licencias',
    summary:
      'Recibe capturas y documentos PDF de comprobantes enviados por tus clientes, amplíalos o descárgalos y responde dentro de la misma app.',
    steps: [
      'En "Licencias → Mensajes" revisa las solicitudes entrantes; si tienen un comprobante adjunto verás la miniatura para ampliar o descargar.',
      'Usa los botones directos dentro del mensaje para "Liberar Licencia Nube" ($15 primeras 10 cuentas / $20 regular) o "Generar Llave FULL" (si usa modo sin correo).',
      'Utiliza las plantillas rápidas del compositor ("+ Insertar Datos de Pago", "+ Confirmar Licencia Activada", "+ Recordar Mantenimiento") o adjunta imágenes/guías.',
    ],
    example:
      'Un cliente bloqueado adjunta el capture de su Pago Móvil; lo amplías en tu bandeja, confirmas el monto y tocas "Liberar Licencia Nube" para desbloquearlo al instante.',
  },
  {
    id: 'dev_licenses_recovery',
    title: '3. Licencias Nube, Llaves Offline FULL y Recuperación 72h',
    targetTab: 'creator',
    targetLabel: 'Ir a Licencias',
    summary:
      'Administra el ciclo de prueba (7 días), activación completa ($15 promo primeras 10 cuentas / $20 regular), mantenimiento opcional ($1/mes) y códigos temporales de recuperación.',
    steps: [
      'En "Licencias → Licencias Nube" filtra negocios por Prueba, Activa o Suspendida y revisa la alerta superior si hay pruebas por vencer en <= 2 días.',
      'Para clientes en modo local sin correo, pega su Código de Instalación (MN-XXXX-XXXX) en el generador para crear su llave FULL única.',
      'Si un cliente pierde su clave de acceso y preguntas secretas, genera su Código de Recuperación temporal de 72 horas con su código MN.',
    ],
    example:
      'Un usuario offline te envía su código MN-7A2F-91C4 con su capture por WhatsApp; generas su llave FULL-XXXX-XXXX y la registras en Cuentas Vendidas.',
  },
  {
    id: 'dev_sold_accounts',
    title: '4. Control de Cuentas Vendidas y Reporte CSV',
    targetTab: 'creator',
    targetLabel: 'Ir a Licencias',
    summary:
      'Lleva tu libro contable de licencias vendidas ($15 promo / $20 regular) y renovaciones de mantenimiento ($1/mes) con exportación directa para Excel.',
    steps: [
      'Cada vez que actives un cliente (Nube u Offline), registra o edita su venta en "Licencias → Cuentas Vendidas".',
      'Consulta los totales acumulados en dólares, filtra por modo de acceso y verifica quién está al día en mantenimiento.',
      'Usa "Exportar CSV" para descargar el respaldo completo de tus ventas y clientes.',
    ],
    example:
      'Llevas el conteo exacto de ingresos del mes, método de pago utilizado por cada comercio y notas de seguimiento.',
  },
  {
    id: 'dev_distribution_apk',
    title: '5. Enlace Público, Sincronización y Generar .APK (PWABuilder)',
    targetTab: 'creator',
    targetLabel: 'Ir a Licencias',
    summary:
      'Comparte el enlace de instalación PWA actualizado con tus clientes o empaqueta la app como archivo .APK Android.',
    steps: [
      'Cada vez que actualices la app aquí, pulsa Sincronizar con GitHub para que Vercel publique la última versión en producción.',
      'Desde "Licencias → Enlace para compartir / instalar" verifica tu URL oficial y envíala por WhatsApp o cópiala.',
      'Para crear un .APK instalable pega tu URL pública en pwabuilder.com → Package for Stores → Android APK.',
    ],
    example:
      'Tus clientes abren el enlace en Chrome Android, pulsan "Instalar App" y obtienen ícono propio y trabajo offline sin ocupar espacio pesado.',
  },
];

const GUIDE_STORAGE_KEY = 'mi_negocio_guide_completed';

interface GuideModalProps {
  open: boolean;
  onClose: () => void;
  canNavigateTabs: boolean;
  isAdmin: boolean;
  isCreator?: boolean;
  onNavigateTab?: (tab: ActiveTab) => void;
}

type CreatorGuidePerspective = 'creator' | 'admin' | 'cashier';

export const GuideModal: React.FC<GuideModalProps> = ({
  open,
  onClose,
  canNavigateTabs,
  isAdmin,
  isCreator = false,
  onNavigateTab,
}) => {
  const [stepIdx, setStepIdx] = useState(0);
  const [creatorPerspective, setCreatorPerspective] =
    useState<CreatorGuidePerspective>('creator');
  const [completedIds, setCompletedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(GUIDE_STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(GUIDE_STORAGE_KEY, JSON.stringify(completedIds));
    } catch {
      // ignore
    }
  }, [completedIds]);

  useEffect(() => {
    if (!open) return;
    setStepIdx(0);
    if (isCreator) {
      setCreatorPerspective('creator');
    }
  }, [open, isCreator, isAdmin]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const activeLessons: GuideLesson[] = isCreator
    ? creatorPerspective === 'creator'
      ? CREATOR_DEV_LESSONS
      : creatorPerspective === 'admin'
      ? ADMIN_OWNER_LESSONS
      : CLIENT_CASHIER_LESSONS
    : !canNavigateTabs || isAdmin
    ? ADMIN_OWNER_LESSONS
    : CLIENT_CASHIER_LESSONS;

  const roleBadgeLabel = isCreator
    ? creatorPerspective === 'creator'
      ? 'Guía Desarrollador / Creador'
      : creatorPerspective === 'admin'
      ? 'Vista: Administrador del Negocio'
      : 'Vista: Cajero / Operador'
    : !canNavigateTabs
    ? 'Guía para Administradores y Negocios'
    : isAdmin
    ? 'Guía para Administrador del Negocio'
    : 'Guía para Cajero / Operador';

  const safeIdx = Math.min(stepIdx, Math.max(0, activeLessons.length - 1));
  const lesson = activeLessons[safeIdx];
  const completedInTrack = activeLessons.filter((l) => completedIds.includes(l.id)).length;
  const isCompleted = completedIds.includes(lesson.id);

  const toggleLessonDone = (id: string) => {
    setCompletedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const handleCompleteAndNext = () => {
    toggleLessonDone(lesson.id);
    if (safeIdx < activeLessons.length - 1) {
      setStepIdx(safeIdx + 1);
    } else {
      onClose();
    }
  };

  const canPracticeHere =
    canNavigateTabs &&
    Boolean(onNavigateTab) &&
    (lesson.targetTab !== 'set' || isAdmin) &&
    (lesson.targetTab !== 'creator' || isCreator);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-xl theme-modal rounded-t-2xl sm:rounded-2xl border shadow-xl p-5 sm:p-6 max-h-[92vh] overflow-y-auto space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-[var(--accent-text)] shrink-0" />
            <div>
              <h3 className="text-base font-bold text-[var(--text-primary)]">
                Guía Autodidacta Paso a Paso
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                {roleBadgeLabel} · {completedInTrack} de {activeLessons.length} completados
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar guía"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Role preview switcher only for Developer / Creator */}
        {isCreator && (
          <div className="grid grid-cols-3 gap-1 p-1 border theme-pill-group rounded-xl">
            <button
              type="button"
              onClick={() => {
                setCreatorPerspective('creator');
                setStepIdx(0);
              }}
              className={`min-h-[34px] px-2 inline-flex items-center justify-center gap-1 rounded-lg text-[11px] font-semibold transition-colors ${
                creatorPerspective === 'creator'
                  ? 'theme-pill-active'
                  : 'theme-pill'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Desarrollador</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCreatorPerspective('admin');
                setStepIdx(0);
              }}
              className={`min-h-[34px] px-2 inline-flex items-center justify-center gap-1 rounded-lg text-[11px] font-semibold transition-colors ${
                creatorPerspective === 'admin'
                  ? 'theme-pill-active'
                  : 'theme-pill'
              }`}
            >
              <Store className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Admin Negocio</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCreatorPerspective('cashier');
                setStepIdx(0);
              }}
              className={`min-h-[34px] px-2 inline-flex items-center justify-center gap-1 rounded-lg text-[11px] font-semibold transition-colors ${
                creatorPerspective === 'cashier'
                  ? 'theme-pill-active'
                  : 'theme-pill'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Cajero / Cliente</span>
            </button>
          </div>
        )}

        {/* Step selector */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {activeLessons.map((item, idx) => {
            const done = completedIds.includes(item.id);
            const active = idx === safeIdx;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setStepIdx(idx)}
                className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 border ${
                  active
                    ? 'theme-pill-active border-[var(--accent-primary)]'
                    : done
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'theme-btn-outline'
                }`}
              >
                {done ? (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Circle className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>Paso {idx + 1}</span>
              </button>
            );
          })}
        </div>

        {/* Lesson body */}
        <div className="space-y-3.5">
          <div>
            <h4 className="text-base font-bold text-[var(--text-primary)]">{lesson.title}</h4>
            <p className="mt-1 text-sm text-[var(--text-secondary)] leading-relaxed">{lesson.summary}</p>
          </div>

          <div className="rounded-xl bg-[var(--bg-card-muted)] border border-[var(--border-subtle)] p-3.5 space-y-2">
            <p className="text-xs font-bold text-[var(--text-primary)]">Cómo hacerlo:</p>
            <ul className="space-y-1.5 text-xs text-[var(--text-secondary)] leading-relaxed">
              {lesson.steps.map((s, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="font-mono-num font-bold text-[var(--accent-text)] shrink-0">
                    {i + 1}.
                  </span>
                  <span>{s}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl bg-[var(--bg-selected)] border border-[var(--border-selected)]/40 p-3.5 text-xs text-[var(--text-primary)] leading-relaxed">
            <strong>Ejemplo práctico:</strong> {lesson.example}
          </div>
        </div>

        {/* Actions */}
        <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safeIdx === 0}
              onClick={() => setStepIdx(Math.max(0, safeIdx - 1))}
              className="inline-flex items-center gap-1 min-h-[40px] px-3 py-2 rounded-xl border theme-btn-outline text-xs font-semibold disabled:opacity-40 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Anterior
            </button>

            {canPracticeHere && onNavigateTab && (
              <button
                type="button"
                onClick={() => {
                  toggleLessonDone(lesson.id);
                  onNavigateTab(lesson.targetTab);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl border border-[var(--border-selected)]/40 bg-[var(--bg-selected)] text-[var(--accent-text)] text-xs font-semibold hover:opacity-90 transition-colors"
              >
                <Compass className="w-3.5 h-3.5" />
                {lesson.targetLabel}
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleCompleteAndNext}
            className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl theme-btn-primary text-xs font-semibold transition-colors"
          >
            <span>
              {safeIdx < activeLessons.length - 1
                ? isCompleted
                  ? 'Siguiente paso'
                  : 'Listo, siguiente'
                : 'Finalizar guía'}
            </span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
