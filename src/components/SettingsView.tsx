import React, { useMemo, useState } from 'react';
import { Download, KeyRound, Save, SlidersHorizontal } from 'lucide-react';
import { AppConfig, ErpDataset, WorkspaceConnectionMode } from '../types/erp';
import { formatSoles, sha256Hex } from '../utils/format';
import { buildAllCsvOutputs, triggerCsvDownload } from '../utils/storageAdapter';

interface SettingsViewProps {
  dataset: ErpDataset;
  connectionMode: WorkspaceConnectionMode;
  canManageConfig: boolean;
  onUpdateFinancialRules: (rules: {
    margenSugeridoPct: number;
    recargoTarjetaPct: number;
    umbralRecargoTarjeta: number;
  }) => Promise<void>;
  onUpdatePasswords: (payload: {
    newDailyPassword?: string;
    newManagerPassword?: string;
  }) => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  dataset,
  connectionMode,
  canManageConfig,
  onUpdateFinancialRules,
  onUpdatePasswords,
}) => {
  const config: AppConfig = dataset.config;

  const [margenPct, setMargenPct] = useState(String(config.margenSugeridoPct));
  const [recargoPct, setRecargoPct] = useState(String(config.recargoTarjetaPct));
  const [umbralRecargo, setUmbralRecargo] = useState(String(config.umbralRecargoTarjeta));
  const [rulesMsg, setRulesMsg] = useState<string | null>(null);

  const [currentManagerPwd, setCurrentManagerPwd] = useState('');
  const [newDailyPwd, setNewDailyPwd] = useState('');
  const [newManagerPwd, setNewManagerPwd] = useState('');
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [pwdSuccess, setPwdSuccess] = useState<string | null>(null);

  const allCsvFiles = useMemo(() => {
    const map = buildAllCsvOutputs(dataset);
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [dataset]);

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setRulesMsg(null);
    const m = Number(margenPct);
    const r = Number(recargoPct);
    const u = Number(umbralRecargo);
    if (!Number.isFinite(m) || m < 0 || !Number.isFinite(r) || r < 0 || !Number.isFinite(u) || u < 0) {
      setRulesMsg('Ingresa valores numéricos válidos mayores o iguales a 0.');
      return;
    }
    await onUpdateFinancialRules({
      margenSugeridoPct: m,
      recargoTarjetaPct: r,
      umbralRecargoTarjeta: u,
    });
    setRulesMsg('Reglas financieras guardadas y sincronizadas en configuracion.csv.');
  };

  const handleSavePasswords = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError(null);
    setPwdSuccess(null);

    if (!currentManagerPwd) {
      setPwdError('Ingresa la contraseña actual de Gerencia para confirmar el cambio.');
      return;
    }
    const currentHash = await sha256Hex(currentManagerPwd);
    if (currentHash !== config.hashClaveGerencia) {
      setPwdError('La contraseña actual de Gerencia no es correcta.');
      return;
    }
    if (!newDailyPwd && !newManagerPwd) {
      setPwdError('Ingresa al menos una nueva contraseña para actualizar.');
      return;
    }
    if (newDailyPwd && newDailyPwd.length < 4) {
      setPwdError('La nueva contraseña de Operación Diaria debe tener al menos 4 caracteres.');
      return;
    }
    if (newManagerPwd && newManagerPwd.length < 4) {
      setPwdError('La nueva contraseña de Gerencia debe tener al menos 4 caracteres.');
      return;
    }

    const nextDailyHash = newDailyPwd ? await sha256Hex(newDailyPwd) : config.hashClaveDiaria;
    const nextManagerHash = newManagerPwd
      ? await sha256Hex(newManagerPwd)
      : config.hashClaveGerencia;
    if (nextDailyHash === nextManagerHash) {
      setPwdError('La contraseña de Operación Diaria y la de Gerencia deben ser distintas.');
      return;
    }

    await onUpdatePasswords({
      newDailyPassword: newDailyPwd || undefined,
      newManagerPassword: newManagerPwd || undefined,
    });
    setCurrentManagerPwd('');
    setNewDailyPwd('');
    setNewManagerPwd('');
    setPwdSuccess('Contraseñas actualizadas con hash SHA-256 en configuracion.csv.');
  };

  return (
    <div className="space-y-6">
      {/* Financial Rules */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 lg:p-6">
        <div className="flex items-start gap-3 pb-4 border-b border-slate-100">
          <div className="w-9 h-9 rounded-lg bg-[#0F766E]/10 text-[#0F766E] flex items-center justify-center shrink-0">
            <SlidersHorizontal className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Reglas financieras y recargo de tarjeta
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {canManageConfig
                ? 'Personaliza el margen sugerido al registrar compras y el recargo automático en ventas con tarjeta.'
                : 'Solo el perfil de Gerencia desbloqueado puede modificar estas reglas.'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveRules} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Margen de ganancia sugerido (%)
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                disabled={!canManageConfig}
                value={margenPct}
                onChange={(e) => setMargenPct(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg disabled:bg-slate-50 disabled:text-slate-500"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Se muestra como referencia al ingresar costo de compra (precio final siempre manual).
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Recargo por pago con Tarjeta (%)
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                disabled={!canManageConfig}
                value={recargoPct}
                onChange={(e) => setRecargoPct(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg disabled:bg-slate-50 disabled:text-slate-500"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Por defecto 8%. Se aplica automáticamente al cobrar con tarjeta bajo el umbral.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Umbral mínimo sin recargo (S/)
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                disabled={!canManageConfig}
                value={umbralRecargo}
                onChange={(e) => setUmbralRecargo(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg disabled:bg-slate-50 disabled:text-slate-500"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Recargo activo cuando el subtotal es menor a {formatSoles(Number(umbralRecargo) || 0)}.
              </p>
            </div>
          </div>

          {rulesMsg && <p className="text-xs text-[#0F766E] font-medium">{rulesMsg}</p>}

          {canManageConfig && (
            <div className="flex justify-end">
              <button
                type="submit"
                className="px-4 py-2 bg-[#0F766E] hover:bg-[#0D665F] text-white text-xs font-medium rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Guardar reglas financieras</span>
              </button>
            </div>
          )}
        </form>
      </section>

      {/* Password Management (Gerencia Only) */}
      {canManageConfig && connectionMode !== 'readonly' && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 lg:p-6">
          <div className="flex items-start gap-3 pb-4 border-b border-slate-100">
            <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Cambiar contraseñas de portales
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Las claves se almacenan únicamente como hashes SHA-256 locales en{' '}
                <span className="font-mono">configuracion.csv</span>.
              </p>
            </div>
          </div>

          {pwdError && (
            <div className="mt-4 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3.5 py-2.5">
              {pwdError}
            </div>
          )}
          {pwdSuccess && (
            <div className="mt-4 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-lg px-3.5 py-2.5">
              {pwdSuccess}
            </div>
          )}

          <form onSubmit={handleSavePasswords} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Clave actual de Gerencia
                </label>
                <input
                  type="password"
                  value={currentManagerPwd}
                  onChange={(e) => setCurrentManagerPwd(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nueva clave Operación Diaria (opcional)
                </label>
                <input
                  type="password"
                  value={newDailyPwd}
                  onChange={(e) => setNewDailyPwd(e.target.value)}
                  placeholder="Dejar vacío para no cambiar"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nueva clave Gerencia (opcional)
                </label>
                <input
                  type="password"
                  value={newManagerPwd}
                  onChange={(e) => setNewManagerPwd(e.target.value)}
                  placeholder="Dejar vacío para no cambiar"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-lg transition-colors cursor-pointer"
              >
                Actualizar contraseñas
              </button>
            </div>
          </form>
        </section>
      )}

      {/* CSV Export & Verification Center (UTF-8 with BOM for Excel) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Archivos CSV del sistema ({allCsvFiles.length} archivos · UTF-8 con BOM)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {connectionMode === 'folder'
                ? 'Sincronizados automáticamente con tu carpeta local tras cada operación. También puedes descargar copias individuales para Excel.'
                : 'Descarga cualquier archivo CSV listo para abrirse con tildes y símbolos correctos en Microsoft Excel.'}
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {allCsvFiles.map(([filename, content]) => {
            const lineCount = Math.max(0, content.trim().split(/\r?\n/).length - 1);
            return (
              <div
                key={filename}
                className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-slate-50/70"
              >
                <div className="min-w-0">
                  <p className="font-mono text-xs font-medium text-slate-900 truncate">
                    {filename}
                  </p>
                  <p className="text-xs text-slate-500">
                    {lineCount} {lineCount === 1 ? 'registro' : 'registros'} · UTF-8 con BOM
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => triggerCsvDownload(filename, content)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Descargar CSV</span>
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
