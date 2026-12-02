import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Eye,
  FolderOpen,
  HardDrive,
  KeyRound,
  Lock,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { AppConfig, WorkspaceConnectionMode } from '../types/erp';
import { formatDateHuman, getTodayIso, sha256Hex } from '../utils/format';
import { isFileSystemAccessSupported } from '../utils/storageAdapter';
import { PWAInstallButton } from './PWAInstallButton';

interface EntryGateProps {
  connectionMode: WorkspaceConnectionMode;
  workspaceLabel: string;
  needsInitialSetup: boolean;
  config: AppConfig;
  hasLocalBackup: boolean;
  isLoading: boolean;
  errorBanner: string | null;
  onConnectFolder: () => Promise<void>;
  onLoadReadOnlyFiles: (files: FileList) => Promise<void>;
  onStartLocalSession: (withDemoData: boolean) => void;
  onResumeLocalBackup: () => void;
  onCompleteInitialSetup: (params: {
    claveDiaria: string;
    claveGerencia: string;
    margenSugeridoPct: number;
    recargoTarjetaPct: number;
    umbralRecargoTarjeta: number;
  }) => Promise<void>;
  onEnterDailyPortal: () => void;
  onEnterHistoryPortal: (asManager: boolean) => void;
  onDisconnect: () => void;
}

export const EntryGate: React.FC<EntryGateProps> = ({
  connectionMode,
  workspaceLabel,
  needsInitialSetup,
  config,
  hasLocalBackup,
  isLoading,
  errorBanner,
  onConnectFolder,
  onLoadReadOnlyFiles,
  onStartLocalSession,
  onResumeLocalBackup,
  onCompleteInitialSetup,
  onEnterDailyPortal,
  onEnterHistoryPortal,
  onDisconnect,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const todayIso = getTodayIso();
  const fsSupported = isFileSystemAccessSupported();

  // Initial setup form state
  const [claveDiaria, setClaveDiaria] = useState('');
  const [claveDiariaConfirm, setClaveDiariaConfirm] = useState('');
  const [claveGerencia, setClaveGerencia] = useState('');
  const [claveGerenciaConfirm, setClaveGerenciaConfirm] = useState('');
  const [margenPct, setMargenPct] = useState(String(config.margenSugeridoPct || 30));
  const [recargoPct, setRecargoPct] = useState(String(config.recargoTarjetaPct || 8));
  const [umbralRecargo, setUmbralRecargo] = useState(String(config.umbralRecargoTarjeta || 20));
  const [setupError, setSetupError] = useState<string | null>(null);
  const [savingSetup, setSavingSetup] = useState(false);

  // Portal login state
  const [dailyPasswordInput, setDailyPasswordInput] = useState('');
  const [dailyError, setDailyError] = useState<string | null>(null);
  const [managerPasswordInput, setManagerPasswordInput] = useState('');
  const [managerError, setManagerError] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      await onLoadReadOnlyFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError(null);

    if (claveDiaria.trim().length < 4) {
      setSetupError('La contraseña de Operación Diaria debe tener al menos 4 caracteres.');
      return;
    }
    if (claveDiaria !== claveDiariaConfirm) {
      setSetupError('La confirmación de la contraseña de Operación Diaria no coincide.');
      return;
    }
    if (claveGerencia.trim().length < 4) {
      setSetupError('La contraseña de Gerencia (30 días) debe tener al menos 4 caracteres.');
      return;
    }
    if (claveGerencia !== claveGerenciaConfirm) {
      setSetupError('La confirmación de la contraseña de Gerencia no coincide.');
      return;
    }
    if (claveDiaria === claveGerencia) {
      setSetupError('Ambas contraseñas deben ser distintas para separar Operación Diaria de Gerencia.');
      return;
    }

    const parsedMargen = Number(margenPct);
    const parsedRecargo = Number(recargoPct);
    const parsedUmbral = Number(umbralRecargo);
    if (!Number.isFinite(parsedMargen) || parsedMargen < 0) {
      setSetupError('El margen sugerido debe ser un porcentaje válido mayor o igual a 0.');
      return;
    }
    if (!Number.isFinite(parsedRecargo) || parsedRecargo < 0) {
      setSetupError('El recargo por tarjeta debe ser un porcentaje válido mayor o igual a 0.');
      return;
    }
    if (!Number.isFinite(parsedUmbral) || parsedUmbral < 0) {
      setSetupError('El monto mínimo para recargo de tarjeta debe ser válido.');
      return;
    }

    setSavingSetup(true);
    try {
      await onCompleteInitialSetup({
        claveDiaria,
        claveGerencia,
        margenSugeridoPct: parsedMargen,
        recargoTarjetaPct: parsedRecargo,
        umbralRecargoTarjeta: parsedUmbral,
      });
      setClaveDiaria('');
      setClaveDiariaConfirm('');
      setClaveGerencia('');
      setClaveGerenciaConfirm('');
    } catch (err) {
      setSetupError(err instanceof Error ? err.message : 'No se pudo guardar la configuración.');
    } finally {
      setSavingSetup(false);
    }
  };

  const handleDailyLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setDailyError(null);
    if (!dailyPasswordInput) {
      setDailyError('Ingresa la contraseña de Operación Diaria.');
      return;
    }
    const hashed = await sha256Hex(dailyPasswordInput);
    if (hashed === config.hashClaveDiaria) {
      setDailyPasswordInput('');
      onEnterDailyPortal();
    } else {
      setDailyError('Contraseña incorrecta para Operación Diaria.');
    }
  };

  const handleManagerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setManagerError(null);
    if (!managerPasswordInput) {
      setManagerError('Ingresa la contraseña de Gerencia o entra en Solo Lectura.');
      return;
    }
    const hashed = await sha256Hex(managerPasswordInput);
    if (hashed === config.hashClaveGerencia) {
      setManagerPasswordInput('');
      onEnterHistoryPortal(true);
    } else {
      setManagerError('Contraseña incorrecta para Gerencia.');
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col">
      {/* Top Bar */}
      <header className="h-16 bg-white border-b border-slate-200 px-6 lg:px-10 flex items-center justify-between gap-8">
        <div className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          CajaLocal
        </div>

        <div className="hidden md:flex items-center gap-2 text-xs text-slate-500">
          <span>Operación 100% offline</span>
          <span aria-hidden="true">·</span>
          <span>Soles (S/)</span>
          <span aria-hidden="true">·</span>
          <span>Inventario FIFO en CSV (UTF-8 BOM)</span>
        </div>

        <div className="shrink-0">
          {connectionMode !== 'disconnected' ? (
            <button
              type="button"
              onClick={onDisconnect}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Cambiar origen de datos
            </button>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Modo Solo Lectura
            </button>
          )}
        </div>
      </header>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".csv"
        onChange={handleFileChange}
        className="hidden"
        aria-label="Seleccionar archivos CSV en modo solo lectura"
      />

      <main className="flex-1 flex items-center justify-center px-6 py-10 lg:py-14">
        <div className="w-full max-w-5xl">
          {errorBanner && (
            <div
              role="alert"
              className="mb-6 bg-red-50 border border-red-200 text-red-800 rounded-xl px-4 py-3 text-sm"
            >
              <p className="font-semibold">Aviso del sistema</p>
              <p className="mt-0.5 text-red-700">{errorBanner}</p>
            </div>
          )}

          {/* ==================== STAGE A: DISCONNECTED ==================== */}
          {connectionMode === 'disconnected' && (
            <div>
              <div className="max-w-2xl mb-8">
                <p className="text-xs font-medium text-[#0F766E] mb-2">
                  Libro de caja, compras, ventas e inventario local
                </p>
                <h1 className="text-3xl lg:text-4xl font-bold tracking-tight text-slate-900 text-balance leading-tight">
                  Control comercial en archivos CSV locales, sin depender de internet.
                </h1>
                <p className="mt-3 text-sm lg:text-base text-slate-600 leading-relaxed">
                  Vincula una carpeta de tu equipo para guardar automáticamente tus diarios en
                  formato Excel (UTF-8 con BOM), o abre archivos CSV en Modo Solo Lectura desde
                  cualquier computadora.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
                {/* Primary Card: Local Folder */}
                <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
                  <div>
                    <div className="w-10 h-10 rounded-lg bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center mb-4">
                      <FolderOpen className="w-5 h-5" />
                    </div>
                    <h2 className="text-lg font-semibold text-slate-900">
                      Vincular Carpeta Local
                    </h2>
                    <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                      Conecta una carpeta mediante File System Access API para leer y actualizar
                      automáticamente <span className="font-mono text-xs text-slate-800">movimientos_YYYY-MM-DD.csv</span>,{' '}
                      <span className="font-mono text-xs text-slate-800">estado_actual.csv</span>,{' '}
                      <span className="font-mono text-xs text-slate-800">lotes_inventario.csv</span>,{' '}
                      compras, ventas y proveedores.
                    </p>
                    {!fsSupported && (
                      <p className="mt-3 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                        Este navegador no expone <span className="font-mono">showDirectoryPicker</span>.
                        Usa Chrome o Edge en escritorio, o trabaja con Sesión Local / Solo Lectura.
                      </p>
                    )}
                  </div>

                  <div className="mt-6 pt-5 border-t border-slate-100">
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={onConnectFolder}
                      className="w-full py-2.5 px-4 bg-[#0F766E] hover:bg-[#0D665F] disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <FolderOpen className="w-4 h-4" />
                      <span>{isLoading ? 'Leyendo carpeta...' : 'Seleccionar carpeta de trabajo'}</span>
                    </button>
                  </div>
                </section>

                {/* Secondary Card: Read-Only Mode */}
                <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
                  <div>
                    <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center mb-4">
                      <Upload className="w-5 h-5" />
                    </div>
                    <h2 className="text-lg font-semibold text-slate-900">
                      Modo Solo Lectura (Reportes CSV)
                    </h2>
                    <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                      Selecciona uno o varios archivos <span className="font-mono text-xs text-slate-800">.csv</span>{' '}
                      desde cualquier computadora para revisar saldos, inventario FIFO, ventas y
                      compras sin vincular carpeta ni modificar archivos originales.
                    </p>
                    <p className="mt-3 text-xs text-slate-500">
                      Compatible con todos los navegadores · Acepta selección múltiple de CSV.
                    </p>
                  </div>

                  <div className="mt-6 pt-5 border-t border-slate-100">
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full py-2.5 px-4 bg-white hover:bg-slate-50 text-slate-900 border border-slate-300 text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Eye className="w-4 h-4" />
                      <span>Cargar archivos CSV en Solo Lectura</span>
                    </button>
                  </div>
                </section>
              </div>

              {/* Offline Browser Session fallback / testing strip */}
              <div className="mt-6 bg-white border border-slate-200 rounded-xl px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <HardDrive className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      Sesión local en este navegador (sin vincular carpeta del sistema)
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Útil si tu navegador restringe carpetas en vista previa. Guarda localmente y
                      permite descargar todos los CSV en UTF-8 con BOM en cualquier momento.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <PWAInstallButton />
                  {hasLocalBackup && (
                    <button
                      type="button"
                      onClick={onResumeLocalBackup}
                      className="px-3.5 py-2 text-xs font-medium text-[#0F766E] bg-[#0F766E]/10 hover:bg-[#0F766E]/15 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Continuar sesión guardada
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onStartLocalSession(true)}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Probar con datos de ejemplo FIFO
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartLocalSession(false)}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Iniciar vacío
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ==================== STAGE B: INITIAL PASSWORD & RULES SETUP ==================== */}
          {connectionMode !== 'disconnected' && needsInitialSetup && (
            <div className="max-w-2xl mx-auto bg-white border border-slate-200 rounded-xl p-6 lg:p-8">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 rounded-lg bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs text-slate-500">
                    {workspaceLabel} · Configuración inicial
                  </p>
                  <h1 className="text-xl font-bold text-slate-900">
                    Crear contraseñas de acceso y reglas financieras
                  </h1>
                </div>
              </div>

              <p className="text-sm text-slate-600 mb-6">
                Esta carpeta aún no tiene archivo{' '}
                <span className="font-mono text-xs text-slate-800">configuracion.csv</span>. Define
                dos contraseñas distintas: una para la operación diaria (solo hoy) y otra para
                Gerencia (edición del histórico de 30 días y ajustes). Se guardan únicamente como
                hashes SHA-256 locales.
              </p>

              {setupError && (
                <div className="mb-5 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-2.5">
                  {setupError}
                </div>
              )}

              <form onSubmit={handleSetupSubmit} className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Contraseña de Operación Diaria
                    </label>
                    <input
                      type="password"
                      value={claveDiaria}
                      onChange={(e) => setClaveDiaria(e.target.value)}
                      placeholder="Mínimo 4 caracteres"
                      required
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-[#0F766E] focus:ring-1 focus:ring-[#0F766E]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Confirmar Operación Diaria
                    </label>
                    <input
                      type="password"
                      value={claveDiariaConfirm}
                      onChange={(e) => setClaveDiariaConfirm(e.target.value)}
                      placeholder="Repite la clave diaria"
                      required
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-[#0F766E] focus:ring-1 focus:ring-[#0F766E]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Contraseña de Gerencia (Histórico 30 días)
                    </label>
                    <input
                      type="password"
                      value={claveGerencia}
                      onChange={(e) => setClaveGerencia(e.target.value)}
                      placeholder="Debe ser distinta a la diaria"
                      required
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-[#0F766E] focus:ring-1 focus:ring-[#0F766E]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Confirmar Gerencia
                    </label>
                    <input
                      type="password"
                      value={claveGerenciaConfirm}
                      onChange={(e) => setClaveGerenciaConfirm(e.target.value)}
                      placeholder="Repite la clave de gerencia"
                      required
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-[#0F766E] focus:ring-1 focus:ring-[#0F766E]"
                    />
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-200">
                  <p className="text-xs font-semibold text-slate-800 mb-3">
                    Parámetros financieros iniciales (modificables luego en Configuración)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Margen sugerido (%)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        value={margenPct}
                        onChange={(e) => setMargenPct(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Recargo tarjeta (%)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        value={recargoPct}
                        onChange={(e) => setRecargoPct(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Recargo si venta menor a (S/)
                      </label>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        value={umbralRecargo}
                        onChange={(e) => setUmbralRecargo(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={onDisconnect}
                    className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingSetup}
                    className="px-5 py-2.5 bg-[#0F766E] hover:bg-[#0D665F] disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
                  >
                    {savingSetup ? 'Guardando...' : 'Guardar configuración y continuar'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* ==================== STAGE C: DUAL PORTAL SELECTOR ==================== */}
          {connectionMode !== 'disconnected' && !needsInitialSetup && (
            <div>
              <div className="mb-8">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-2">
                  <span>{workspaceLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>Fecha actual: {formatDateHuman(todayIso)}</span>
                </div>
                <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-900">
                  Selecciona el portal de ingreso
                </h1>
                <p className="mt-1.5 text-sm text-slate-600">
                  El acceso está dividido en Operación Diaria (solo jornada actual) y Vista
                  Histórica de 30 días (consulta general y permisos de Gerencia).
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
                {/* Portal 1: Daily Operations */}
                <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <div className="w-10 h-10 rounded-lg bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center">
                        <Calendar className="w-5 h-5" />
                      </div>
                      <span className="text-xs font-mono text-slate-500">
                        {config.turnoActivoFecha ? `Turno ${config.turnoActivoFecha}` : todayIso}
                      </span>
                    </div>

                    <h2 className="text-lg font-semibold text-slate-900">
                      1. Operación Diaria (Turno Actual)
                    </h2>
                    <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                      Para ventas, compras a proveedores, alta de productos, apertura y cierre de
                      turno. No permite consultar ni editar otras fechas.
                    </p>
                    {config.turnoActivoFecha && (
                      <div className="mt-3 px-3 py-2 rounded-lg bg-[#0F766E]/8 border border-[#0F766E]/20 text-xs text-[#0F766E]">
                        Turno abierto en curso:{' '}
                        <strong className="font-mono">{config.turnoActivoFecha}</strong>{' '}
                        ({formatDateHuman(config.turnoActivoFecha)}).
                      </div>
                    )}
                  </div>

                  <form onSubmit={handleDailyLogin} className="mt-6 pt-5 border-t border-slate-100 space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Contraseña de Operación Diaria
                      </label>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="password"
                          value={dailyPasswordInput}
                          onChange={(e) => {
                            setDailyPasswordInput(e.target.value);
                            setDailyError(null);
                          }}
                          placeholder="Ingresa la clave diaria"
                          className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-[#0F766E] focus:ring-1 focus:ring-[#0F766E]"
                        />
                      </div>
                      {dailyError && (
                        <p className="mt-1.5 text-xs text-red-600">{dailyError}</p>
                      )}
                    </div>

                    <button
                      type="submit"
                      className="w-full py-2.5 px-4 bg-[#0F766E] hover:bg-[#0D665F] text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <span>Entrar a Operación Diaria</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </form>
                </section>

                {/* Portal 2: Historical 30 Days / Management */}
                <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
                        <Lock className="w-5 h-5" />
                      </div>
                      <span className="text-xs text-slate-500">Últimos 30 días</span>
                    </div>

                    <h2 className="text-lg font-semibold text-slate-900">
                      2. Vista Histórica y Gerencia
                    </h2>
                    <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                      Consulta el consolidado completo y día por día de los últimos 30 días en modo
                      solo lectura. Ingresa la clave de Gerencia para habilitar ediciones,
                      anulaciones históricas y configuración.
                    </p>
                  </div>

                  <div className="mt-6 pt-5 border-t border-slate-100 space-y-3">
                    <form onSubmit={handleManagerLogin} className="space-y-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1.5">
                          Contraseña de Gerencia (opcional para editar)
                        </label>
                        <div className="relative">
                          <ShieldCheck className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="password"
                            value={managerPasswordInput}
                            onChange={(e) => {
                              setManagerPasswordInput(e.target.value);
                              setManagerError(null);
                            }}
                            placeholder="Clave de Gerencia para edición"
                            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:border-[#0F766E] focus:ring-1 focus:ring-[#0F766E]"
                          />
                        </div>
                        {managerError && (
                          <p className="mt-1.5 text-xs text-red-600">{managerError}</p>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => onEnterHistoryPortal(false)}
                          className="py-2.5 px-3 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Entrar Solo Lectura</span>
                        </button>
                        <button
                          type="submit"
                          className="py-2.5 px-3 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Entrar como Gerencia</span>
                        </button>
                      </div>
                    </form>
                  </div>
                </section>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
