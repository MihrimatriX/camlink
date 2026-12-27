using System.Diagnostics;
using CamLink.Desktop.Core;

namespace CamLink.Desktop.Core.Tests;

/// <summary>
/// Gerçek FFmpeg ile uçtan uca: telefon yerine ikinci bir FFmpeg H.264 (+ AAC) yayını yollar, alıcı NV12 kare verir.
/// FFmpeg sürümü yükseltilince argümanların hâlâ geçerli olduğunu gösterir. <c>ffmpeg-indir.ps1</c> çalıştırılmadıysa
/// (ve <c>CAMLINK_FFMPEG</c> verilmediyse) atlanır.
/// </summary>
public class FfmpegEndToEndTests
{
    const int W = 640, H = 360;

    static string? FindFfmpeg()
    {
        if (Environment.GetEnvironmentVariable("CAMLINK_FFMPEG") is { Length: > 0 } e) return e;
        for (var d = new DirectoryInfo(AppContext.BaseDirectory); d != null; d = d.Parent)
        {
            var f = Path.Combine(d.FullName, "vendor", "ffmpeg", "ffmpeg.exe");
            if (File.Exists(f)) return f;
        }
        return null;
    }

    [Theory]
    [InlineData(Transport.Srt, 19100, false)]
    [InlineData(Transport.Srt, 19100, true)]
    [InlineData(Transport.Rtmp, 19101, false)]
    [InlineData(Transport.Rtmp, 19101, true)]
    public async Task Stream_is_decoded_to_frames(Transport transport, int port, bool audio)
    {
        var ffmpeg = FindFfmpeg();
        Assert.SkipWhen(ffmpeg == null, "FFmpeg yok: pwsh desktop/scripts/ffmpeg-indir.ps1");
        Assert.SkipWhen(audio && !OperatingSystem.IsWindows(), "Ses borusu yalnız Windows'ta");

        var sink = new CountingSink();
        await using var r = new Receiver(ffmpeg!, transport, port, () => new ReceiverSettings(W, H), sink, new NullAudio()) { AudioWanted = () => audio };
        r.Start();
        Process? sender = null;
        try
        {
            // Telefon gibi: dinleyici henüz hazır değilse yeniden dener.
            var until = DateTime.UtcNow.AddSeconds(25);
            while (DateTime.UtcNow < until && (sink.Frames < 30 || (audio && r.AudioBytes == 0)))
            {
                if (sender is null or { HasExited: true })
                {
                    sender?.Dispose();
                    sender = StartSender(ffmpeg!, transport, port, audio);
                }
                await Task.Delay(200);
            }
            var log = string.Join('\n', r.RecentLog());
            Assert.True(sink.Frames >= 30, $"{sink.Frames} kare geldi. {r.LastError}\n{log}");
            Assert.Equal(W * H * 3 / 2, sink.LastLength);
            Assert.True(sink.Varied, "Kare düz renk: görüntü çözülmemiş");
            Assert.Equal(ReceiverState.Receiving, r.State);
            if (audio) Assert.True(r.AudioBytes > 0, "Ses gelmedi\n" + log);
        }
        finally
        {
            if (sender is { HasExited: false }) sender.Kill();
            sender?.Dispose();
        }
    }

    static Process StartSender(string ffmpeg, Transport t, int port, bool audio)
    {
        var psi = new ProcessStartInfo(ffmpeg) { UseShellExecute = false, CreateNoWindow = true };
        string[] args =
        [
            "-hide_banner", "-loglevel", "quiet", "-nostdin", "-re",
            "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30",
            .. audio ? new[] { "-f", "lavfi", "-i", "sine=sample_rate=48000", "-c:a", "aac" } : [],
            "-c:v", "libx264", "-preset", "ultrafast", "-tune", "zerolatency", "-pix_fmt", "yuv420p", "-g", "30", "-t", "30",
            .. t == Transport.Srt
                ? new[] { "-f", "mpegts", $"srt://127.0.0.1:{port}?mode=caller" }
                : ["-f", "flv", $"rtmp://127.0.0.1:{port}/camlink"],
        ];
        foreach (var a in args) psi.ArgumentList.Add(a);
        return Process.Start(psi)!;
    }

    sealed class CountingSink : IFrameSink
    {
        public volatile int Frames, LastLength;
        public volatile bool Varied;
        public bool WriteNv12(ReadOnlySpan<byte> nv12, int width, int height)
        {
            LastLength = nv12.Length;
            Varied |= nv12[..(width * height)].ContainsAnyExcept(nv12[0]);
            Frames++;
            return true;
        }
    }

    sealed class NullAudio : IAudioSink
    {
        public void Write(ReadOnlySpan<byte> f32Stereo48k) { }
    }
}
