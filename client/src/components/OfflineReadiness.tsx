import { useEffect, useRef, useState } from "react";
import { CheckCircle2, HardDrive, RefreshCw, WifiOff } from "lucide-react";
import { formatStorageBytes, getOfflineStorageStatus, requestOfflineStoragePersistence, type OfflineStorageStatus } from "@/lib/offlineStorageStatus";
import {
  getOfflinePackageStatus,
  prepareOfflineAccess,
  type OfflinePreparation,
  type OfflineProgress,
} from "@/lib/pwa";

const preparationMessages: Record<
  NonNullable<OfflinePreparation["reason"]>,
  string
> = {
  unsupported:
    "Este navegador não permitiu preparar o app. Tente abrir no Chrome ou Safari fora do modo privado.",
  preparing:
    "A instalação ainda não terminou. Aguarde e toque em Preparar acesso offline novamente para completar o conteúdo.",
  connection:
    "Conecte-se à internet e tente preparar novamente. Seus favoritos e rotas continuam guardados.",
  storage:
    "O aparelho está sem espaço para completar o acesso offline. Libere espaço e tente novamente.",
  update:
    "Há arquivos indisponíveis nesta versão. Use Atualizar quando o aviso aparecer e confira novamente.",
};

export default function OfflineReadiness() {
  const [ready, setReady] = useState(false);
  const [coreReady, setCoreReady] = useState(false);
  const [businessesReady, setBusinessesReady] = useState(false);
  const [checking, setChecking] = useState(true);
  const [preparing, setPreparing] = useState(false);
  const [progress, setProgress] = useState<OfflineProgress | null>(null);
  const [feedback, setFeedback] = useState("");
  const [storageStatus, setStorageStatus] = useState<OfflineStorageStatus | null>(null);
  const [requestingPersistence, setRequestingPersistence] = useState(false);
  // A controllerchange during preparation must not start an overlapping
  // readiness check that can overwrite a successful restore result.
  const preparingRef = useRef(false);
  // Multiple online/controllerchange events may overlap a slow CacheStorage
  // check. Only the latest completed check may update the visible readiness.
  const statusRequest = useRef(0);
  const check = async () => {
    if (preparingRef.current) return;
    const request = ++statusRequest.current;
    setChecking(true);
    try {
      // Cache verification and local storage accounting are independent.
      // Run them together so slower IndexedDB/quota queries do not add to
      // Service Worker status latency on low-powered phones.
      const [status, storage] = await Promise.all([
        getOfflinePackageStatus(),
        getOfflineStorageStatus(),
      ]);
      if (request !== statusRequest.current || preparingRef.current) return;
      setReady(status.ready);
      setCoreReady(status.coreReady === true || status.ready);
      setBusinessesReady(status.businessesReady === true);
      setStorageStatus(storage);
      setFeedback(current => current === preparationMessages.unsupported ? "" : current);
    } catch {
      if (request !== statusRequest.current || preparingRef.current) return;
      setReady(false);
      setCoreReady(false);
      // A falha da verificação invalida também a confirmação anterior do catálogo.
      // Sem isso, um status antigo poderia anunciar empresas offline incorretamente.
      setBusinessesReady(false);
      setStorageStatus(null);
      setFeedback(preparationMessages.unsupported);
    } finally {
      if (request === statusRequest.current && !preparingRef.current) setChecking(false);
    }
  };
  const prepare = async () => {
    // A late status request must never override the result of a repair.
    statusRequest.current += 1;
    preparingRef.current = true;
    setChecking(false);
    setPreparing(true);
    setProgress(null);
    setFeedback("");
    try {
      const result = await prepareOfflineAccess(setProgress);
      setReady(result.ready);
      setCoreReady(result.coreReady === true || result.ready);
      setBusinessesReady(result.businessesReady === true || result.ready);
      if (!result.ready)
        setFeedback(preparationMessages[result.reason ?? "connection"]);
    } catch {
      setFeedback(preparationMessages.connection);
    } finally {
      preparingRef.current = false;
      setPreparing(false);
      setProgress(null);
    }
  };
  const keepOfflineData = async () => {
    setRequestingPersistence(true);
    try {
      const granted = await requestOfflineStoragePersistence();
      setFeedback(granted
        ? "O navegador aceitou manter os dados offline com proteção reforçada contra limpeza automática."
        : "O navegador não garantiu armazenamento persistente. As rotas continuam salvas normalmente.");
      setStorageStatus(await getOfflineStorageStatus());
    } catch {
      // Quota/IndexedDB podem falhar em modo privado ou quando o aparelho perde espaço.
      setFeedback("Não foi possível conferir o armazenamento agora. Suas rotas salvas não foram alteradas.");
    } finally {
      setRequestingPersistence(false);
    }
  };
  useEffect(() => {
    void check();
    const refresh = () => {
      void check();
    };
    navigator.serviceWorker?.addEventListener("controllerchange", refresh);
    window.addEventListener("online", refresh);
    return () => {
      navigator.serviceWorker?.removeEventListener("controllerchange", refresh);
      window.removeEventListener("online", refresh);
    };
  }, []);
  return (
    <section
      className="mt-4 rounded-3xl border border-white/10 bg-[#121B22] p-5"
      aria-labelledby="offline-readiness-title"
    >
      <div className="flex items-start gap-3">
        {ready ? (
          <CheckCircle2 className="size-5 shrink-0 text-[#C7FF3C]" />
        ) : (
          <WifiOff className="size-5 shrink-0 text-[#FFB86B]" />
        )}
        <div className="min-w-0 flex-1">
          <h2 id="offline-readiness-title" className="text-base font-bold">
            Seu Trajeto sem internet
          </h2>
          <p
            role="status"
            aria-live="polite"
            className="mt-2 text-sm text-white/80"
          >
            {preparing
              ? progress?.stage === "waiting"
                ? "Concluindo a instalação do app…"
                : progress?.stage === "downloading"
                  ? `Salvando arquivos: ${progress.completed} de ${progress.total}…`
                  : progress?.stage === "verifying"
                    ? "Conferindo os arquivos para usar sem internet…"
                    : "Preparando o conteúdo para usar sem internet…"
              : checking
                ? "Conferindo o conteúdo salvo…"
                : ready
                  ? "Pronto para usar sem internet neste aparelho."
                  : feedback ||
                    "Abra o site com internet ou toque em Preparar acesso offline."}
          </p>
          {preparing && progress?.stage === "downloading" && (
            <progress aria-label="Arquivos preparados para uso offline" value={progress.completed} max={progress.total} className="mt-3 h-2 w-full max-w-full accent-[#C7FF3C]" />
          )}
          <p className="mt-2 text-sm leading-relaxed text-white/70">
            Busca, empresas por nome ou CNPJ, serviços públicos, contatos, postos, ruas locais e rotas salvas
            ficam disponíveis após a preparação. O novo modo Offline também
            reaproveita automaticamente a rota salva exata e pode gerar estimativas
            locais para pontos já preparados. Mapas externos, trânsito atualizado e
            destinos ainda não preparados continuam dependendo de conexão; ligações
            precisam de rede telefônica.
          </p>
          {!checking && !preparing && coreReady && !ready && (
            <p className="mt-2 text-sm leading-relaxed text-[#C7FF3C]">
              O núcleo essencial já está disponível offline neste aparelho. O pacote completo de empresas e mapas ainda pode precisar de preparação.
            </p>
          )}
          {!checking && <p className="mt-2 text-sm text-white/75" role="status">
            {businessesReady ? "Catálogo de empresas disponível offline neste aparelho." : "Catálogo de empresas ainda não preparado para offline. Use Preparar acesso offline para salvar todas as empresas."}
          </p>}
          <button
            type="button"
            disabled={checking || preparing}
            onClick={() => {
              if (ready) void check();
              else void prepare();
            }}
            className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/20 px-3 py-2 text-sm font-bold text-white disabled:opacity-60"
          >
            <RefreshCw
              className={
                "size-4 shrink-0 " +
                (preparing ? "animate-spin motion-reduce:animate-none" : "")
              }
            />
            {preparing
              ? "Preparando…"
              : ready
                ? "Conferir acesso offline"
                : "Preparar acesso offline"}
          </button>
          {storageStatus && (
            <div className="mt-4 rounded-2xl border border-white/10 bg-black/20 p-3 text-sm text-white/75">
              <div className="flex items-center gap-2 font-bold text-white"><HardDrive className="size-4" /> Armazenamento offline</div>
              <p className="mt-2">{storageStatus.routeCount} rota(s) preparada(s) · {formatStorageBytes(storageStatus.usageBytes)} usados{storageStatus.quotaBytes !== null ? " de " + formatStorageBytes(storageStatus.quotaBytes) : ""}.</p>
              {storageStatus.storageRisk === "high" && <p className="mt-1 text-[#FFB86B]">Pouco espaço disponível. Remova rotas antigas antes de preparar novas viagens.</p>}
              {storageStatus.persisted === false && (
                <button type="button" disabled={requestingPersistence} onClick={() => void keepOfflineData()} className="mt-3 min-h-11 rounded-xl border border-white/20 px-3 py-2 font-bold text-white disabled:opacity-60">
                  {requestingPersistence ? "Solicitando…" : "Manter dados offline neste aparelho"}
                </button>
              )}
            </div>
          )}
          {ready && (
            <p className="mt-3 text-sm leading-relaxed text-white/75">
              Para testar: ative o modo avião e abra a busca ou a central de
              serviços. Volte aqui sempre que quiser conferir.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
