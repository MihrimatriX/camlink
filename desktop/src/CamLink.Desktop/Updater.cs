using Velopack;
using Velopack.Sources;

namespace CamLink.Desktop;

/// <summary>
/// Sessiz otomatik güncelleme (Velopack, GitHub sürümleri). Yalnız Setup ile kurulmuş kopyada çalışır; geliştirme
/// kopyasında <c>IsInstalled</c> false'tur ve hiçbir şey yapılmaz. Hata yutulur, günlüğe yazılır: ağın ya da deponun
/// olmaması normal durumdur. İndirilen sürüm kullanıcı "Çık"ınca uygulanır (açıkken dosyalar değiştirilmez).
/// </summary>
static class Updater
{
    const string RepoUrl = "https://github.com/MihrimatriX/camlink";
    static readonly TimeSpan Delay = TimeSpan.FromSeconds(10); // açılış yükünden sonra
    static readonly TimeSpan Interval = TimeSpan.FromHours(6); // tepside günlerce açık kalan kopya da yeni sürümü görsün
    static volatile UpdateManager? _manager;

    /// <summary>Açılıştan 10 sn sonra, ardından 6 saatte bir bakar; bir sürüm indirilince durur (çıkışta uygulanır).</summary>
    public static async Task CheckAsync()
    {
        for (var wait = Delay; ; wait = Interval)
        {
            await Task.Delay(wait).ConfigureAwait(false); // try dışında: hata olursa da döngü beklemeden dönmez
            try
            {
                var manager = new UpdateManager(new GithubSource(RepoUrl, null, false));
                if (!manager.IsInstalled) return;
                var info = await manager.CheckForUpdatesAsync().ConfigureAwait(false);
                if (info == null) continue;
                await manager.DownloadUpdatesAsync(info).ConfigureAwait(false);
                _manager = manager;
                App.Log($"Güncelleme indirildi: {info.TargetFullRelease.Version}, çıkışta uygulanacak.");
                return;
            }
            catch (Exception e)
            {
                App.Log("Güncelleme denetimi: " + e.Message);
            }
        }
    }

    /// <summary>Çıkıştan hemen önce çağrılır: indirilmiş sürüm varsa güncelleyici bu süreç kapanınca onu sessizce uygular.</summary>
    public static void ApplyOnExit()
    {
        try
        {
            if (_manager is { UpdatePendingRestart: { } pending } m)
                m.WaitExitThenApplyUpdates(pending, silent: true, restart: false);
        }
        catch (Exception e)
        {
            App.Log("Güncelleme uygulanamadı: " + e.Message);
        }
    }
}
