(() => {
  const releaseApi = "https://api.github.com/repos/Dawid1994/OliLifeApp/releases/latest";
  const allowedDownloadPrefix = "https://github.com/Dawid1994/OliLifeApp/releases/download/";

  function safeDownloadUrl(value) {
    try {
      const url = new URL(value);
      return url.protocol === "https:" &&
        url.hostname === "github.com" &&
        url.pathname.startsWith("/Dawid1994/OliLifeApp/releases/download/") &&
        url.pathname.endsWith("/OliLife.apk")
        ? url.href
        : "";
    } catch {
      return "";
    }
  }

  function showUpdate(versionName, apkUrl) {
    const root = document.getElementById("modal-root");
    if (!root || root.querySelector("[data-app-update]")) return;
    root.innerHTML = `<div class="modal-backdrop" data-update-backdrop><section class="modal" role="dialog" aria-modal="true" aria-labelledby="update-title" data-app-update><div class="modal-head"><h2 id="update-title">Aktualizacja OliLife</h2><button class="modal-close" type="button" data-update-later aria-label="Później">×</button></div><p>Dostępna jest wersja <strong>${versionName}</strong>. Aktualizacja nie usuwa danych zapisanych w rodzinie.</p><div class="notice"><strong>Instalacja wymaga potwierdzenia</strong>Otworzy się przeglądarka i pobierze APK. Po pobraniu otwórz plik z powiadomienia lub folderu Pobrane i wybierz Instaluj. Android może poprosić o zgodę przeglądarki na instalowanie aplikacji.</div><div class="modal-actions"><button class="secondary" type="button" data-update-later>Później</button><button class="primary" type="button" data-update-install>Pobierz aktualizację</button></div></section></div>`;
    root.querySelector("[data-update-later]")?.focus();
    root.addEventListener("click", event => {
      if (event.target.closest("[data-update-later]") || event.target.matches("[data-update-backdrop]")) {
        root.innerHTML = "";
      }
      if (event.target.closest("[data-update-install]")) {
        const bridge = window.OliLifeUpdater;
        if (bridge?.openRelease) bridge.openRelease(apkUrl);
        else window.open(apkUrl, "_blank", "noopener");
      }
    });
  }

  async function checkForUpdate() {
    const native = typeof window.OliLifeUpdater?.openRelease === "function" ||
      Boolean(window.Capacitor?.isNativePlatform?.());
    const current = window.OLILIFE_APP_VERSION;
    if (!native || !current?.versionCode || !navigator.onLine) return;
    try {
      const response = await fetch(`${releaseApi}?_=${Date.now()}`, {
        cache: "no-store",
        headers: { Accept: "application/vnd.github+json" }
      });
      if (!response.ok) return;
      const release = await response.json();
      if (release.draft || release.prerelease) return;
      const code = Number((release.body || "").match(/versionCode\s*[:=]\s*(\d+)/i)?.[1]);
      const versionName = String(release.tag_name || "").replace(/^v/i, "");
      const asset = release.assets?.find(item => item.name === "OliLife.apk");
      const apkUrl = safeDownloadUrl(asset?.browser_download_url || "");
      if (!Number.isInteger(code) || code <= current.versionCode || !/^\d+\.\d+\.\d+$/.test(versionName) || !apkUrl) return;
      showUpdate(versionName, apkUrl);
    } catch {
      // Update checks are best-effort and must not interrupt offline app use.
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", checkForUpdate, { once: true });
  } else {
    checkForUpdate();
  }
})();
